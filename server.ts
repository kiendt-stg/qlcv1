import crypto from "crypto";
import "dotenv/config";
import express from "express";
import fs from "fs";
import http from "http";
import os from "os";
import path from "path";
import PizZip from "pizzip";
import { fileURLToPath } from "url";
import zlib from "zlib";
import { GoogleGenAI, ThinkingLevel, Type } from "@google/genai";
import {
  type CompactContractRecord,
  type ProjectWorkspaceData,
  TELEGRAM_BOT_COMMANDS,
  TELEGRAM_PRESET_TEMPLATES,
  type TelegramInlineKeyboardMarkup,
  type TelegramRecordQuickActionKind,
  answerTelegramProjectQuestion,
  buildMenuIntroReply,
  buildTelegramMenuKeyboard,
  classifyTelegramTextIntent,
  computeRecordMetricsServer,
  computeRenewalInfoServer,
  fetchUserProjectFromFirestore,
  findPairedOwnerFromFirestore,
  formatPresetTelegramReply,
  getVietnamNowInfo,
  invalidateProjectCache,
  normalizeDateIsoServer,
  sanitizeCompactRecord,
  summarizePeriodServer,
} from "./serverTelegramProjectQa.ts";
import {
  MORNING_DIGEST_WINDOW_MINUTES,
  type TelegramContractDraftInput,
  buildCustomerReminderMessage,
  buildMorningDigestReply,
  claimMorningDigestSlotInFirestore,
  claimPeriodicReportSlotInFirestore,
  claimTelegramUpdateInFirestore,
  fetchCustomPresetsFromFirestore,
  fetchFullUserDocFromFirestore,
  fetchMorningDigestConfigFromFirestore,
  fetchPairedTelegramChatsFromFirestore,
  fetchTelegramPollOffsetFromFirestore,
  formatTelegramQuoteReply,
  generateTelegramContractDocx,
  generateTelegramVietQrPhoto,
  listAllActiveMemberDocsFromFirestore,
  matchReceiptToProjectRecords,
  parseCustomerCardWithGemini,
  parsePaymentOrInvoiceReceiptWithGemini,
  releaseMorningDigestSlotInFirestore,
  saveCustomPresetsToFirestore,
  saveMorningDigestConfigToFirestore,
  savePairedTelegramChatsToFirestore,
  transcribeTelegramVoiceWithGemini,
  updateRecordBillingOrPaymentInFirestore,
  upsertSavedCustomerInFirestore,
} from "./serverTelegramFeatures.ts";
import { buildCleanRawSourceZip } from "./serverSourceExporter.ts";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const isProd = process.env.NODE_ENV === "production";

let cachedAudioAiKey = "";
let cachedAudioAiClient: GoogleGenAI | null = null;

function getAudioGeminiClient(): GoogleGenAI | null {
  const apiKey = (process.env.GEMINI_API_KEY || "").trim();
  if (!apiKey || apiKey === "MY_GEMINI_API_KEY") {
    return null;
  }
  if (cachedAudioAiClient && cachedAudioAiKey === apiKey) {
    return cachedAudioAiClient;
  }
  cachedAudioAiKey = apiKey;
  cachedAudioAiClient = new GoogleGenAI({
    apiKey,
    apiVersion: "v1beta",
    httpOptions: {
      headers: {
        "User-Agent": "aistudio-build",
      },
    },
  });
  return cachedAudioAiClient;
}

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = (process.env.GEMINI_API_KEY || "").trim();
  if (!apiKey || apiKey === "MY_GEMINI_API_KEY") {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        "User-Agent": "aistudio-build",
      },
    },
  });
}

function parseDataUrl(
  rawDataUrl: string,
  fallbackMime = "image/jpeg"
): { mimeType: string; base64Data: string } | null {
  const trimmed = String(rawDataUrl || "").trim();
  if (!trimmed) return null;

  const dataUrlMatch = /^data:([^;]+);base64,(.+)$/s.exec(trimmed);
  if (dataUrlMatch) {
    return {
      mimeType: dataUrlMatch[1].trim().toLowerCase(),
      base64Data: dataUrlMatch[2].replace(/\s+/g, ""),
    };
  }

  return {
    mimeType: fallbackMime,
    base64Data: trimmed.replace(/\s+/g, ""),
  };
}

function getErrorStatusCode(err: unknown): number {
  if (typeof err === "object" && err !== null) {
    const rec = err as { status?: unknown; code?: unknown };
    const status = Number(rec.status ?? rec.code);
    if (Number.isFinite(status) && status >= 400) return status;
  }
  const msg = err instanceof Error ? err.message : String(err || "");
  const codeMatch = /"code"\s*:\s*(\d{3})/.exec(msg) || /\b(400|403|404|429|500|502|503|504)\b/.exec(msg);
  return codeMatch ? Number(codeMatch[1]) : 0;
}

function isRetryableGeminiError(err: unknown): boolean {
  const status = getErrorStatusCode(err);
  if (status === 403 || status === 400) return false;
  if (status === 429 || status === 500 || status === 502 || status === 503 || status === 504) {
    return true;
  }
  const lower = (err instanceof Error ? err.message : String(err || "")).toLowerCase();
  if (lower.includes("api_key_invalid") || lower.includes("permission_denied")) {
    return false;
  }
  return (
    lower.includes("unavailable") ||
    lower.includes("high demand") ||
    lower.includes("overloaded") ||
    lower.includes("resource_exhausted") ||
    lower.includes("timeout") ||
    lower.includes("timed out") ||
    lower.includes("econnreset") ||
    lower.includes("fetch failed")
  );
}

const waitMs = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function runWithTimeout<T>(promise: Promise<T>, timeoutMs: number, label: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | null = null;
  const timeoutPromise = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => {
      reject(new Error(`${label} timeout after ${timeoutMs}ms`));
    }, timeoutMs);
  });
  try {
    return await Promise.race([promise, timeoutPromise]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

async function generateOcrWithFallback(
  ai: GoogleGenAI,
  contents: { parts: Array<{ inlineData?: { mimeType: string; data: string }; text?: string }> },
  baseConfig: {
    systemInstruction: string;
    responseMimeType: string;
    responseSchema: Record<string, unknown>;
  },
  options?: {
    firstTimeoutMs?: number;
    retryTimeoutMs?: number;
    preferFastFirst?: boolean;
    maxOutputTokens?: number;
  }
) {
  const firstMs = options?.firstTimeoutMs ?? 11000;
  const retryMs = options?.retryTimeoutMs ?? 14000;
  const attempts: Array<{ model: string; useThinking: boolean; delayBeforeMs: number; timeoutMs: number }> =
    options?.preferFastFirst
      ? [
          { model: "gemini-3.5-flash-lite", useThinking: false, delayBeforeMs: 0, timeoutMs: firstMs },
          { model: "gemini-4-hydrogen", useThinking: false, delayBeforeMs: 250, timeoutMs: retryMs },
          { model: "gemini-3.5-flash-lite", useThinking: false, delayBeforeMs: 600, timeoutMs: Math.max(firstMs, 24000) },
        ]
      : [
          { model: "gemini-4-hydrogen", useThinking: true, delayBeforeMs: 0, timeoutMs: firstMs },
          { model: "gemini-3.5-flash-lite", useThinking: false, delayBeforeMs: 250, timeoutMs: retryMs },
          { model: "gemini-4-hydrogen", useThinking: true, delayBeforeMs: 700, timeoutMs: Math.max(firstMs, 12000) },
          { model: "gemini-3.5-flash-lite", useThinking: false, delayBeforeMs: 1200, timeoutMs: Math.max(retryMs, 15000) },
        ];

  let lastErr: unknown = null;
  for (const attempt of attempts) {
    if (attempt.delayBeforeMs > 0) {
      await waitMs(attempt.delayBeforeMs);
    }
    try {
      const configWithTokens = options?.maxOutputTokens
        ? { ...baseConfig, maxOutputTokens: options.maxOutputTokens }
        : baseConfig;
      return await runWithTimeout(
        ai.models.generateContent({
          model: attempt.model,
          contents,
          config: attempt.useThinking
            ? {
                ...configWithTokens,
                thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
              }
            : configWithTokens,
        }),
        attempt.timeoutMs,
        attempt.model
      );
    } catch (err) {
      lastErr = err;
      if (!isRetryableGeminiError(err)) {
        throw err;
      }
    }
  }
  throw lastErr;
}

function parseJsonWithTruncatedBlocksRecovery(rawText: string): Record<string, unknown> {
  const cleaned = String(rawText || "")
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();
  if (!cleaned) return {};
  try {
    return JSON.parse(cleaned) as Record<string, unknown>;
  } catch {
    const recovered: Record<string, unknown> = {};
    const extractStrField = (key: string) => {
      const m = new RegExp(`"${key}"\\s*:\\s*"((?:[^"\\\\]|\\\\.)*)"`).exec(cleaned);
      if (!m) return undefined;
      try {
        return JSON.parse(`"${m[1]}"`) as string;
      } catch {
        return m[1];
      }
    };
    recovered.templateSummary = extractStrField("templateSummary");
    recovered.detectedServiceName = extractStrField("detectedServiceName");
    recovered.detectedDocKind = extractStrField("detectedDocKind");
    recovered.suggestedTemplateName = extractStrField("suggestedTemplateName");

    const blocksKeyIdx = cleaned.search(/"blocks"\s*:\s*\[/);
    if (blocksKeyIdx !== -1) {
      const arrStart = cleaned.indexOf("[", blocksKeyIdx);
      const blocks: unknown[] = [];
      let depth = 0;
      let inStr = false;
      let escapeNext = false;
      let itemStart = -1;
      for (let i = arrStart + 1; i < cleaned.length; i++) {
        const ch = cleaned[i];
        if (escapeNext) {
          escapeNext = false;
          continue;
        }
        if (ch === "\\" && inStr) {
          escapeNext = true;
          continue;
        }
        if (ch === '"') {
          inStr = !inStr;
          continue;
        }
        if (inStr) continue;
        if (ch === "{") {
          if (depth === 0) itemStart = i;
          depth += 1;
        } else if (ch === "}") {
          depth -= 1;
          if (depth === 0 && itemStart !== -1) {
            const slice = cleaned.slice(itemStart, i + 1);
            try {
              blocks.push(JSON.parse(slice));
            } catch {
              // ignore malformed partial block
            }
            itemStart = -1;
          }
        } else if (ch === "]" && depth === 0) {
          break;
        }
      }
      if (blocks.length > 0) {
        recovered.blocks = blocks;
      }
    }
    return recovered;
  }
}

function sendGeminiErrorResponse(
  res: express.Response,
  err: unknown,
  contextLabel: string
) {
  const status = getErrorStatusCode(err);
  const message = err instanceof Error ? err.message : "Lỗi máy chủ khi xử lý tài liệu.";
  const lower = message.toLowerCase();

  if (status === 403 || lower.includes("api_key_invalid") || lower.includes("permission_denied")) {
    res.status(403).json({
      error:
        "Khóa Gemini API chưa hợp lệ hoặc chưa được cấp quyền. Vui lòng kiểm tra trong Settings > Secrets.",
    });
    return;
  }
  if (status === 429 || lower.includes("resource_exhausted")) {
    res.status(429).json({
      error: `${contextLabel} đang nhận quá nhiều yêu cầu. Vui lòng thử lại sau vài giây.`,
    });
    return;
  }
  if (
    status === 503 ||
    lower.includes("unavailable") ||
    lower.includes("high demand") ||
    lower.includes("overloaded")
  ) {
    res.status(503).json({
      error: `${contextLabel} đang quá tải tạm thời trên máy chủ AI (503). Vui lòng thử lại sau vài giây.`,
    });
    return;
  }
  res.status(500).json({
    error: `${contextLabel} gặp sự cố: ${message.slice(0, 180)}`,
  });
}

async function startServer() {
  const app = express();
  const httpServer = http.createServer(app);
  app.use(express.json({ limit: "35mb" }));

  app.post("/api/ocr/customer", async (req, res) => {
    try {
      const ai = getGeminiClient();
      if (!ai) {
        res.status(503).json({
          error:
            "Chưa cấu hình GEMINI_API_KEY trên máy chủ. Vui lòng thiết lập khóa trong Settings > Secrets.",
        });
        return;
      }

      const { dataUrl, mimeType, sideHint } = (req.body || {}) as {
        dataUrl?: string;
        mimeType?: string;
        sideHint?: string;
      };

      const parsed = parseDataUrl(dataUrl || "", mimeType || "image/jpeg");
      if (!parsed || !parsed.base64Data) {
        res.status(400).json({ error: "Thiếu dữ liệu hình ảnh để trích xuất." });
        return;
      }

      const allowedMimes = new Set([
        "image/jpeg",
        "image/jpg",
        "image/png",
        "image/webp",
        "image/gif",
        "image/heic",
        "image/heif",
        "application/pdf",
      ]);
      const normalizedMime =
        parsed.mimeType === "image/jpg" ? "image/jpeg" : parsed.mimeType;
      if (!allowedMimes.has(normalizedMime)) {
        res.status(400).json({
          error: `Định dạng tệp "${normalizedMime}" chưa hỗ trợ đọc tự động. Vui lòng dùng ảnh (JPG/PNG/WebP) hoặc PDF.`,
        });
        return;
      }

      const cleanSideHint = String(sideHint || "").trim().toUpperCase();
      let sideGuidance =
        "Hãy phân loại giấy tờ (Giấy chứng nhận ĐKKD / Hộ kinh doanh, CCCD / CMND, Hóa đơn giấy / Hóa đơn GTGT, Ủy nhiệm chi) và trích xuất đầy đủ thông tin khách hàng: Tên đơn vị/cá nhân, Mã số thuế hoặc số CCCD/CMND, Địa chỉ trụ sở/thường trú, Người đại diện theo pháp luật & Chức danh, Số điện thoại, Email; nếu là Hóa đơn giấy thì trích xuất thêm Số hóa đơn, Ngày lập (YYYY-MM-DD), Tiền trước thuế và Tên dịch vụ.";

      if (cleanSideHint === "CCCD_FRONT") {
        sideGuidance =
          "Ảnh này là MẶT TRƯỚC thẻ Căn cước công dân (CCCD gắn chip) hoặc Thẻ Căn cước 2024 / CMND Việt Nam.\n" +
          "Hãy đọc chính xác theo đúng vị trí mẫu thẻ chuẩn:\n" +
          "- 'Số / No.' hoặc 'Số định danh cá nhân' (12 chữ số ở phía trên bên phải ảnh chân dung) -> taxId và representativeIdCard.\n" +
          "- 'Họ và tên / Full name' (chữ in hoa) -> customerName và representativeName.\n" +
          "- 'Nơi thường trú / Place of residence' (2 dòng cuối cùng bên phải ở CCCD gắn chip mẫu 2021) -> address.\n" +
          "- Đặt docType = 'CCCD', representativeTitle = 'Cá nhân'.";
      } else if (cleanSideHint === "CCCD_BACK") {
        sideGuidance =
          "Ảnh này là MẶT SAU thẻ CCCD gắn chip 2021 hoặc Thẻ Căn cước 2024 Việt Nam.\n" +
          "Hãy đọc chính xác theo đúng vị trí mẫu mặt sau chuẩn:\n" +
          "- 'Ngày, tháng, năm cấp / Date of issue' (định dạng DD/MM/YYYY ở giữa bên trái hoặc phía trên dấu đỏ) -> chuyển sang YYYY-MM-DD gán vào representativeIdDate.\n" +
          "- Cơ quan cấp (dòng in 'CỤC TRƯỞNG CỤC CẢNH SÁT QUẢN LÝ HÀNH CHÍNH VỀ TRẬT TỰ XÃ HỘI' hoặc 'BỘ CÔNG AN' hoặc 'Cục Cảnh sát ĐKQL cư trú và DLQG về dân cư') -> chuẩn hóa gán vào representativeIdPlace.\n" +
          "- Nếu là Thẻ Căn cước mẫu mới 2024 có dòng 'Nơi cư trú / Place of residence' ở mặt sau -> trích xuất đầy đủ gán vào address.\n" +
          "- Đặt docType = 'CCCD'. Không tự bịa Họ tên hoặc Số CCCD nếu không đọc rõ ở mặt này.";
      } else if (cleanSideHint === "GPKD_PAGE1") {
        sideGuidance =
          "Ảnh này là TỜ 1 Giấy chứng nhận đăng ký doanh nghiệp (mẫu Thông tư 01/2021/TT-BKHĐT) hoặc Giấy chứng nhận đăng ký Hộ kinh doanh.\n" +
          "Hãy đọc chính xác theo bố cục mẫu chuẩn:\n" +
          "- 'Mã số doanh nghiệp' / 'Mã số hộ kinh doanh' (10 hoặc 13 chữ số) -> taxId và businessLicenseNo.\n" +
          "- Mục 1 'Tên công ty viết bằng tiếng Việt' (hoặc Tên hộ kinh doanh) -> customerName.\n" +
          "- Mục 2 'Địa chỉ trụ sở chính' (hoặc Địa điểm kinh doanh) -> address; kèm Điện thoại -> phone, Email -> email (nếu có).\n" +
          "- Mục 4 'Người đại diện theo pháp luật của công ty' / 'Chủ hộ kinh doanh' (nếu in trên tờ 1): Họ tên -> representativeName, Chức danh -> representativeTitle, Số giấy tờ pháp lý cá nhân -> representativeIdCard, Ngày cấp -> representativeIdDate (YYYY-MM-DD), Nơi cấp -> representativeIdPlace.\n" +
          "- Đặt docType = 'DKKD'.";
      } else if (cleanSideHint === "GPKD_PAGE2") {
        sideGuidance =
          "Ảnh này là TỜ TIẾP THEO (Trang 2+) của Giấy chứng nhận đăng ký doanh nghiệp hoặc Giấy chứng nhận đăng ký Hộ kinh doanh.\n" +
          "Hãy tập trung đọc các mục chuyển sang trang sau (đặc biệt là mục Người đại diện theo pháp luật / Chủ hộ kinh doanh / Thành viên góp vốn):\n" +
          "- Họ và tên người đại diện -> representativeName; Chức danh -> representativeTitle.\n" +
          "- Số giấy tờ pháp lý cá nhân (CCCD/CMND/Hộ chiếu) -> representativeIdCard.\n" +
          "- Ngày cấp giấy tờ cá nhân -> representativeIdDate (YYYY-MM-DD); Nơi cấp -> representativeIdPlace.\n" +
          "- Nếu trang có Mã số doanh nghiệp hoặc Tên công ty ở đầu trang/con dấu -> bổ sung taxId, customerName nếu rõ.\n" +
          "- Đặt docType = 'DKKD'.";
      }

      const response = await generateOcrWithFallback(
        ai,
        {
          parts: [
            {
              inlineData: {
                mimeType: normalizedMime,
                data: parsed.base64Data,
              },
            },
            {
              text: sideGuidance,
            },
          ],
        },
        {
          systemInstruction:
            "Bạn là trợ lý OCR chuyên nghiệp cho nhân viên kinh doanh viễn thông VNPT đi thị trường tại Việt Nam.\n" +
            "Nhiệm vụ: Đọc ảnh chụp trực tiếp từ điện thoại hoặc PDF (Giấy chứng nhận đăng ký doanh nghiệp mẫu TT01/2021-BKHĐT, Giấy ĐK Hộ kinh doanh, Căn cước công dân gắn chip 2021, Thẻ Căn cước mẫu 2024, CMND, Hóa đơn, Ủy nhiệm chi) và trích xuất chính xác dữ liệu chuẩn.\n" +
            "Quy tắc chi tiết:\n" +
            "1. docType:\n" +
            "   - 'DKKD': Giấy chứng nhận đăng ký doanh nghiệp, Giấy chứng nhận đăng ký hộ kinh doanh, Giấy phép kinh doanh.\n" +
            "   - 'CCCD': Thẻ Căn cước / Căn cước công dân / CMND.\n" +
            "   - 'INVOICE': Hóa đơn GTGT, hóa đơn bán hàng, biên lai thu tiền.\n" +
            "   - 'UNC': Ủy nhiệm chi, giấy chuyển tiền ngân hàng.\n" +
            "   - 'OTHER': Loại chứng từ khác.\n" +
            "2. Nếu là DKKD (theo mẫu ĐKKD chuẩn trên toàn quốc):\n" +
            "   - customerName: Tên doanh nghiệp viết bằng tiếng Việt (hoặc Tên hộ kinh doanh) ở Mục 1.\n" +
            "   - taxId: Mã số doanh nghiệp / Mã số thuế (10 hoặc 13 chữ số, bỏ 'MST:' và dấu cách thừa).\n" +
            "   - address: Địa chỉ trụ sở chính / Địa điểm kinh doanh đầy đủ ở Mục 2.\n" +
            "   - representativeName: Họ và tên Người đại diện theo pháp luật / Chủ hộ kinh doanh (ở Mục 4 tờ 1 hoặc chuyển sang tờ 2).\n" +
            "   - representativeTitle: Chức danh (ví dụ 'Giám đốc', 'Tổng Giám đốc', 'Chủ tịch HĐTV', 'Chủ tịch HĐQT', 'Chủ hộ kinh doanh').\n" +
            "   - representativeIdCard: Số giấy tờ pháp lý cá nhân (CCCD/CMND/Hộ chiếu) của người đại diện in trên ĐKKD.\n" +
            "   - representativeIdDate: Ngày cấp CCCD/CMND của người đại diện theo chuẩn YYYY-MM-DD (nếu có).\n" +
            "   - representativeIdPlace: Nơi cấp CCCD/CMND của người đại diện (VD: 'Cục CSQLHC về TTXH', 'Bộ Công an', nếu có).\n" +
            "   - businessLicenseNo: Mã số doanh nghiệp / Số giấy ĐKHKD (kèm ngày đăng ký lần đầu nếu cần).\n" +
            "   - phone, email: Lấy nếu có in ở Mục 2 Địa chỉ trụ sở chính.\n" +
            "3. Nếu là CCCD gắn chip 2021 hoặc Thẻ Căn cước mẫu 2024:\n" +
            "   - MẶT TRƯỚC: đọc 'Số/No.' hoặc 'Số định danh cá nhân' (12 số) -> taxId & representativeIdCard; 'Họ và tên' -> customerName & representativeName; 'Nơi thường trú' (dòng cuối góc dưới mặt trước CCCD 2021) -> address; representativeTitle = 'Cá nhân'.\n" +
            "   - MẶT SAU: đọc 'Ngày, tháng, năm cấp / Date of issue' -> representativeIdDate theo chuẩn YYYY-MM-DD; Cơ quan cấp -> representativeIdPlace (chuẩn hóa về 'Cục CSQLHC về TTXH', 'Bộ Công an', hoặc 'Cục Cảnh sát ĐKQL cư trú và DLQG về dân cư'); với Thẻ Căn cước mẫu 2024 có dòng 'Nơi cư trú' ở mặt sau -> gán vào address.\n" +
            "4. Nếu là Hóa đơn / UNC:\n" +
            "   - customerName & taxId & address: Ưu tiên bên mua / khách hàng / đối tác (TUYỆT ĐỐI KHÔNG chọn VNPT / Viễn thông Cần Thơ làm bên mua chính).\n" +
            "   - Nếu có nhiều bên, đưa toàn bộ vào mảng candidates kèm label ('Đơn vị mua hàng', 'Đơn vị bán hàng', 'Chủ tài khoản'...).\n" +
            "   - Nếu là Hóa đơn: lấy thêm invoiceNo (số HĐ), invoiceDate ('YYYY-MM-DD'), feePreTax (số tiền trước thuế VNĐ, số nguyên), serviceDescription (tên hàng hóa/dịch vụ chính), customerCode (mã khách hàng nếu có), phone, email.\n" +
            "5. Chỉ đọc những gì nhìn thấy rõ ràng, giữ nguyên dấu tiếng Việt, không tự bịa. Trường chuỗi không thấy trả về \"\", trường số trả về 0.",
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              docType: {
                type: Type.STRING,
                description: "DKKD, CCCD, INVOICE, UNC, hoặc OTHER.",
              },
              customerName: {
                type: Type.STRING,
                description: "Tên khách hàng / doanh nghiệp / cá nhân chính.",
              },
              taxId: {
                type: Type.STRING,
                description: "Mã số thuế (10/13 số) hoặc số CCCD/CMND.",
              },
              address: {
                type: Type.STRING,
                description: "Địa chỉ trụ sở / nơi thường trú.",
              },
              representativeName: {
                type: Type.STRING,
                description: "Họ tên người đại diện pháp luật / chủ hộ / cá nhân.",
              },
              representativeTitle: {
                type: Type.STRING,
                description: "Chức vụ người đại diện (VD: Giám đốc, Chủ hộ kinh doanh).",
              },
              representativeIdCard: {
                type: Type.STRING,
                description: "Số CCCD/CMND/Hộ chiếu của người đại diện.",
              },
              representativeIdDate: {
                type: Type.STRING,
                description: "Ngày cấp CCCD/CMND chuẩn YYYY-MM-DD (nếu nhìn thấy).",
              },
              representativeIdPlace: {
                type: Type.STRING,
                description: "Nơi cấp CCCD/CMND (nếu nhìn thấy).",
              },
              businessLicenseNo: {
                type: Type.STRING,
                description: "Số giấy chứng nhận ĐKDN / ĐKHKD / ngày cấp lần đầu nếu in trên ĐKKD.",
              },
              customerBankAccount: {
                type: Type.STRING,
                description: "Số tài khoản ngân hàng của khách hàng nếu có.",
              },
              customerBankName: {
                type: Type.STRING,
                description: "Tên ngân hàng của khách hàng nếu có.",
              },
              phone: {
                type: Type.STRING,
                description: "Số điện thoại khách hàng nếu có.",
              },
              email: {
                type: Type.STRING,
                description: "Email khách hàng nếu có.",
              },
              invoiceNo: {
                type: Type.STRING,
                description: "Số hóa đơn nếu chứng từ là hóa đơn.",
              },
              invoiceDate: {
                type: Type.STRING,
                description: "Ngày lập hóa đơn chuẩn YYYY-MM-DD nếu có.",
              },
              feePreTax: {
                type: Type.NUMBER,
                description: "Tổng tiền hàng chưa thuế VNĐ nếu chứng từ là hóa đơn.",
              },
              serviceDescription: {
                type: Type.STRING,
                description: "Tên hàng hóa / dịch vụ chính nếu chứng từ là hóa đơn.",
              },
              customerCode: {
                type: Type.STRING,
                description: "Mã khách hàng / Mã thanh toán nếu có.",
              },
              candidates: {
                type: Type.ARRAY,
                description: "Danh sách các bên đọc được nếu chứng từ có nhiều đơn vị.",
                items: {
                  type: Type.OBJECT,
                  properties: {
                    label: { type: Type.STRING },
                    customerName: { type: Type.STRING },
                    taxId: { type: Type.STRING },
                    address: { type: Type.STRING },
                    representativeName: { type: Type.STRING },
                    representativeTitle: { type: Type.STRING },
                    phone: { type: Type.STRING },
                  },
                  required: ["label", "customerName", "taxId"],
                },
              },
            },
            required: ["docType", "customerName", "taxId"],
          },
        }
      );

      const rawText = (response.text || "{}").trim();
      let extracted: {
        docType?: string;
        customerName?: string;
        taxId?: string;
        address?: string;
        representativeName?: string;
        representativeTitle?: string;
        representativeIdCard?: string;
        representativeIdDate?: string;
        representativeIdPlace?: string;
        businessLicenseNo?: string;
        customerBankAccount?: string;
        customerBankName?: string;
        phone?: string;
        email?: string;
        invoiceNo?: string;
        invoiceDate?: string;
        feePreTax?: number;
        serviceDescription?: string;
        customerCode?: string;
        candidates?: Array<{
          label?: string;
          customerName?: string;
          taxId?: string;
          address?: string;
          representativeName?: string;
          representativeTitle?: string;
          phone?: string;
        }>;
      } = {};
      try {
        extracted = JSON.parse(rawText) as typeof extracted;
      } catch {
        extracted = {};
      }

      const rawCandidates = Array.isArray(extracted.candidates)
        ? extracted.candidates
        : [];
      const seenKeys = new Set<string>();
      const candidates = rawCandidates
        .map((c) => ({
          label: String(c?.label || "Khách hàng").trim(),
          customerName: String(c?.customerName || "").trim(),
          taxId: String(c?.taxId || "").replace(/^mst[:\s]*/i, "").trim(),
          address: String(c?.address || "").trim(),
          representativeName: String(c?.representativeName || "").trim(),
          representativeTitle: String(c?.representativeTitle || "").trim(),
          phone: String(c?.phone || "").trim(),
        }))
        .filter((c) => {
          if (!c.customerName && !c.taxId) return false;
          const key = `${c.customerName.toLowerCase()}__${c.taxId.toLowerCase()}`;
          if (seenKeys.has(key)) return false;
          seenKeys.add(key);
          return true;
        });

      const primaryName =
        String(extracted.customerName || "").trim() ||
        candidates[0]?.customerName ||
        "";
      const primaryTax =
        String(extracted.taxId || "")
          .replace(/^mst[:\s]*/i, "")
          .trim() ||
        candidates[0]?.taxId ||
        "";

      const validDocTypes = new Set(["DKKD", "CCCD", "INVOICE", "UNC", "OTHER"]);
      const normalizedDocType = validDocTypes.has(String(extracted.docType || "").toUpperCase())
        ? String(extracted.docType).toUpperCase()
        : "OTHER";

      res.json({
        docType: normalizedDocType,
        customerName: primaryName,
        taxId: primaryTax,
        address: String(extracted.address || candidates[0]?.address || "").trim(),
        representativeName: String(
          extracted.representativeName || candidates[0]?.representativeName || ""
        ).trim(),
        representativeTitle: String(
          extracted.representativeTitle || candidates[0]?.representativeTitle || ""
        ).trim(),
        representativeIdCard: String(extracted.representativeIdCard || "").trim(),
        representativeIdDate: String(extracted.representativeIdDate || "").trim(),
        representativeIdPlace: String(extracted.representativeIdPlace || "").trim(),
        businessLicenseNo: String(extracted.businessLicenseNo || "").trim(),
        customerBankAccount: String(extracted.customerBankAccount || "").trim(),
        customerBankName: String(extracted.customerBankName || "").trim(),
        phone: String(extracted.phone || candidates[0]?.phone || "").trim(),
        email: String(extracted.email || "").trim(),
        invoiceNo: String(extracted.invoiceNo || "").replace(/^số[:\s]*/i, "").trim(),
        invoiceDate: String(extracted.invoiceDate || "").trim(),
        feePreTax: Math.max(0, Math.round(Number(extracted.feePreTax) || 0)),
        serviceDescription: String(extracted.serviceDescription || "").trim(),
        customerCode: String(extracted.customerCode || "").trim(),
        candidates,
      });
    } catch (err: unknown) {
      sendGeminiErrorResponse(res, err, "Không thể đọc thông tin từ ảnh");
    }
  });

  app.post("/api/ocr/invoice", async (req, res) => {
    try {
      const ai = getGeminiClient();
      if (!ai) {
        res.status(503).json({
          error:
            "Chưa cấu hình GEMINI_API_KEY trên máy chủ để đọc hóa đơn PDF. Bạn vẫn có thể chọn file .XML để đọc trực tiếp.",
        });
        return;
      }

      const { dataUrl, mimeType } = (req.body || {}) as {
        dataUrl?: string;
        mimeType?: string;
      };

      const parsed = parseDataUrl(dataUrl || "", mimeType || "application/pdf");
      if (!parsed || !parsed.base64Data) {
        res.status(400).json({ error: "Thiếu dữ liệu hóa đơn để trích xuất." });
        return;
      }

      const allowedMimes = new Set([
        "application/pdf",
        "image/jpeg",
        "image/jpg",
        "image/png",
        "image/webp",
        "image/gif",
        "image/heic",
        "image/heif",
      ]);
      const normalizedMime =
        parsed.mimeType === "image/jpg" ? "image/jpeg" : parsed.mimeType;
      if (!allowedMimes.has(normalizedMime)) {
        res.status(400).json({
          error: `Định dạng "${normalizedMime}" chưa hỗ trợ cho API đọc hóa đơn. Vui lòng dùng .XML, .PDF hoặc ảnh hóa đơn.`,
        });
        return;
      }

      const response = await generateOcrWithFallback(
        ai,
        {
          parts: [
            {
              inlineData: {
                mimeType: normalizedMime,
                data: parsed.base64Data,
              },
            },
            {
              text: "Hãy trích xuất chính xác thông tin từ Hóa đơn điện tử Việt Nam (VNPT-Invoice / Thông tư 78): Số hóa đơn, Ký hiệu, Ngày xuất hóa đơn (YYYY-MM-DD), Tên khách hàng / Đơn vị mua hàng, Mã số thuế người mua, Địa chỉ người mua, Số điện thoại / Email người mua (nếu có), Tiền trước thuế (Cộng tiền hàng / Tổng tiền chưa có thuế GTGT), Tổng tiền sau thuế, Mã khách hàng / Mã thanh toán (nếu có) và Tên hàng hóa / dịch vụ chính.",
            },
          ],
        },
        {
          systemInstruction:
            "Bạn là chuyên gia trích xuất dữ liệu Hóa đơn điện tử (VNPT-Invoice / Nghị định 123 / Thông tư 78) tại Việt Nam.\n" +
            "Quy tắc bắt buộc:\n" +
            "1. invoiceNo: Chỉ lấy phần Số hóa đơn (ví dụ '0001245' hoặc '1245'), bỏ chữ 'Số:' hoặc 'No:'.\n" +
            "2. invoiceDate: Chuyển ngày lập/xuất hóa đơn sang đúng định dạng 'YYYY-MM-DD' (ví dụ 'Ngày 05 tháng 12 năm 2026' -> '2026-12-05').\n" +
            "3. customerName, taxId, customerAddress, customerPhone, customerEmail: PHẢI lấy thông tin của BÊN MUA ('Đơn vị mua hàng', 'Tên đơn vị', 'Họ tên người mua hàng', 'Mã số thuế', 'Địa chỉ' bên mua). TUYỆT ĐỐI KHÔNG lấy thông tin của Đơn vị bán hàng (như Tập đoàn Bưu chính Viễn thông Việt Nam, VNPT, Viễn thông Cần Thơ, Viễn thông Sóc Trăng...).\n" +
            "4. feePreTax: PHẢI là số tiền TRƯỚC THUẾ ('Cộng tiền hàng', 'Tổng tiền chưa có thuế GTGT', 'Thành tiền' trước VAT), kiểu số nguyên VNĐ (ví dụ 2100000). Không cộng thuế GTGT vào feePreTax.\n" +
            "5. totalAfterTax: Số tiền tổng cộng thanh toán sau thuế ('Tổng cộng tiền thanh toán').\n" +
            "6. serviceDescription: Tóm tắt ngắn gọn tên hàng hóa / dịch vụ chính trên bảng kê (ví dụ 'Dịch vụ chữ ký số VNPT-CA 3 năm').\n" +
            "7. customerCode: Mã khách hàng / Mã thanh toán của người mua nếu có ghi trên hóa đơn.\n" +
            "8. Nếu không tìm thấy trường chuỗi trả về \"\", trường số trả về 0.",
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              invoiceNo: {
                type: Type.STRING,
                description: "Số hóa đơn (ví dụ 0001245).",
              },
              invoiceDate: {
                type: Type.STRING,
                description: "Ngày xuất hóa đơn chuẩn YYYY-MM-DD.",
              },
              serialNo: {
                type: Type.STRING,
                description: "Ký hiệu hóa đơn (ví dụ 1C26TVN).",
              },
              customerName: {
                type: Type.STRING,
                description: "Tên đơn vị mua hàng / Họ tên người mua hàng.",
              },
              taxId: {
                type: Type.STRING,
                description: "Mã số thuế hoặc CCCD của người mua hàng.",
              },
              customerAddress: {
                type: Type.STRING,
                description: "Địa chỉ của người mua hàng.",
              },
              customerPhone: {
                type: Type.STRING,
                description: "Số điện thoại người mua nếu có trên hóa đơn.",
              },
              customerEmail: {
                type: Type.STRING,
                description: "Email người mua nếu có trên hóa đơn.",
              },
              feePreTax: {
                type: Type.NUMBER,
                description: "Tổng tiền hàng hóa dịch vụ chưa có thuế GTGT (VNĐ).",
              },
              totalAfterTax: {
                type: Type.NUMBER,
                description: "Tổng cộng tiền thanh toán đã gồm thuế GTGT (VNĐ).",
              },
              serviceDescription: {
                type: Type.STRING,
                description: "Tên hàng hóa, dịch vụ chính trên hóa đơn.",
              },
              customerCode: {
                type: Type.STRING,
                description: "Mã khách hàng / Mã thanh toán nếu có.",
              },
            },
            required: ["invoiceNo", "invoiceDate", "customerName", "taxId", "feePreTax"],
          },
        }
      );

      const rawText = (response.text || "{}").trim();
      let extracted: {
        invoiceNo?: string;
        invoiceDate?: string;
        serialNo?: string;
        customerName?: string;
        taxId?: string;
        customerAddress?: string;
        customerPhone?: string;
        customerEmail?: string;
        feePreTax?: number;
        totalAfterTax?: number;
        serviceDescription?: string;
        customerCode?: string;
      } = {};
      try {
        extracted = JSON.parse(rawText) as typeof extracted;
      } catch {
        extracted = {};
      }

      res.json({
        invoiceNo: String(extracted.invoiceNo || "").replace(/^số[:\s]*/i, "").trim(),
        invoiceDate: String(extracted.invoiceDate || "").trim(),
        serialNo: String(extracted.serialNo || "").trim(),
        customerName: String(extracted.customerName || "").trim(),
        taxId: String(extracted.taxId || "").replace(/^mst[:\s]*/i, "").trim(),
        customerAddress: String(extracted.customerAddress || "").trim(),
        customerPhone: String(extracted.customerPhone || "").trim(),
        customerEmail: String(extracted.customerEmail || "").trim(),
        feePreTax: Math.max(0, Math.round(Number(extracted.feePreTax) || 0)),
        totalAfterTax: Math.max(0, Math.round(Number(extracted.totalAfterTax) || 0)),
        serviceDescription: String(extracted.serviceDescription || "").trim(),
        customerCode: String(extracted.customerCode || "").trim(),
      });
    } catch (err: unknown) {
      sendGeminiErrorResponse(res, err, "Không thể đọc hóa đơn PDF");
    }
  });

  app.post("/api/quote/parse", async (req, res) => {
    try {
      const ai = getGeminiClient();
      if (!ai) {
        res.status(503).json({
          error:
            "Chưa cấu hình GEMINI_API_KEY trên máy chủ để tự động đọc file báo giá.",
        });
        return;
      }

      const {
        fileName,
        mimeType,
        dataUrl,
        extractedText,
        availableServices,
      } = (req.body || {}) as {
        fileName?: string;
        mimeType?: string;
        dataUrl?: string;
        extractedText?: string;
        availableServices?: string[];
      };

      const cleanFileName = String(fileName || "BaoGia").trim();
      const cleanServices = Array.isArray(availableServices)
        ? availableServices.map((s) => String(s || "").trim()).filter(Boolean).slice(0, 60)
        : [];
      const textBody = String(extractedText || "").trim();

      const parts: Array<{ inlineData?: { mimeType: string; data: string }; text?: string }> = [];

      if (textBody.length > 0) {
        const clippedText = textBody.slice(0, 80000);
        parts.push({
          text:
            `Tên file báo giá: "${cleanFileName}".\n` +
            (cleanServices.length > 0
              ? `Danh sách tên dịch vụ VNPT hiện có trong hệ thống (hãy ưu tiên khớp đúng tên trong danh sách này nếu phù hợp): ${cleanServices.join(", ")}.\n`
              : "") +
            `\nNội dung trích xuất từ file báo giá:\n---\n${clippedText}\n---`,
        });
      } else {
        const parsed = parseDataUrl(dataUrl || "", mimeType || "application/pdf");
        if (!parsed || !parsed.base64Data) {
          res.status(400).json({ error: "Thiếu dữ liệu file báo giá để phân tích gói cước." });
          return;
        }
        const allowedMimes = new Set([
          "application/pdf",
          "image/jpeg",
          "image/jpg",
          "image/png",
          "image/webp",
          "image/gif",
          "image/heic",
          "image/heif",
        ]);
        const normalizedMime =
          parsed.mimeType === "image/jpg" ? "image/jpeg" : parsed.mimeType;
        if (!allowedMimes.has(normalizedMime)) {
          res.status(400).json({
            error: `Định dạng "${normalizedMime}" chưa hỗ trợ đọc trực tiếp trên máy chủ.`,
          });
          return;
        }
        parts.push({
          inlineData: {
            mimeType: normalizedMime,
            data: parsed.base64Data,
          },
        });
        parts.push({
          text:
            `Hãy đọc toàn bộ bảng báo giá / bảng giá dịch vụ trong tài liệu "${cleanFileName}" và trích xuất tất cả các gói cước.\n` +
            (cleanServices.length > 0
              ? `Danh sách tên dịch vụ VNPT hiện có trong hệ thống (ưu tiên khớp đúng tên trong danh sách này nếu phù hợp): ${cleanServices.join(", ")}.`
              : ""),
        });
      }

      const response = await generateOcrWithFallback(
        ai,
        { parts },
        {
          systemInstruction:
            "Bạn là chuyên gia phân tích bảng báo giá dịch vụ viễn thông & CNTT VNPT tại Việt Nam.\n" +
            "Nhiệm vụ: Đọc kỹ nội dung file báo giá (PDF, ảnh chụp bảng giá, Word, Excel) và trích xuất DANH SÁCH CÁC GÓI CƯỚC để gợi ý cho nhân viên kinh doanh khi lập hợp đồng.\n" +
            "Quy tắc bắt buộc:\n" +
            "1. quoteTitle: Đặt tên ngắn gọn, rõ ràng cho tài liệu báo giá (ví dụ 'Bảng giá Chữ ký số VNPT-CA 2026').\n" +
            "2. detectedServiceName: Tên dịch vụ chính của bảng giá, ưu tiên chọn khớp chính xác 1 tên trong danh sách dịch vụ hệ thống cung cấp; nếu bảng giá gồm nhiều dịch vụ khác nhau hoặc không chắc thì trả về 'ALL'.\n" +
            "3. packages: Trích xuất tối đa 40 gói cước / hạng mục tiêu biểu trong bảng giá. Với mỗi gói:\n" +
            "   - packageName: Tên gói cước đầy đủ, dễ phân biệt (VD: 'VNPT-CA Tổ chức Cấp mới 3 năm (gồm Token)', 'HĐĐT 1.000 hóa đơn').\n" +
            "   - serviceName: Tên dịch vụ khớp với danh sách hệ thống (hoặc chuỗi rỗng nếu không xác định).\n" +
            "   - cycleMonths: Chu kỳ sử dụng tính bằng THÁNG (số nguyên: 1 năm = 12, 2 năm = 24, 3 năm = 36, 4 năm = 48, 6 tháng = 6; gói dùng 1 lần/theo số lượng hóa đơn không theo tháng thì để 0).\n" +
            "   - feePreTax: Phí dịch vụ TRƯỚC THUẾ tính bằng VNĐ (số nguyên dương, VD: 1800000). Nếu bảng giá ghi đơn giá theo nghìn đồng (VD '1.800' trong cột ĐVT nghìn đồng) hãy quy đổi ra VNĐ. Nếu bảng giá chỉ có giá trọn gói đã gồm VAT hoặc không tách riêng, hãy ghi rõ trong note.\n" +
            "   - equipmentFee: Phí thiết bị / USB Token / khởi tạo tách riêng trước thuế bằng VNĐ (0 nếu không có).\n" +
            "   - equipmentQty: Số lượng thiết bị đi kèm mặc định (1 nếu gói có kèm Token/thiết bị, 0 nếu không có).\n" +
            "   - note: Tóm tắt ngắn điểm cần lưu ý (VD: 'Chưa VAT 10%', 'Tặng 6 tháng', 'Áp dụng cấp mới', số lượng HĐ/dung lượng).\n" +
            "4. summaryNote: Tóm tắt ngắn 1 câu điều kiện chung của bảng báo giá (VAT, khuyến mãi, hiệu lực nếu có).\n" +
            "5. Chỉ trích xuất các gói thực sự xuất hiện trong tài liệu, tuyệt đối không tự bịa số tiền.",
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              quoteTitle: {
                type: Type.STRING,
                description: "Tên tài liệu báo giá.",
              },
              detectedServiceName: {
                type: Type.STRING,
                description: "Tên dịch vụ chính hoặc 'ALL'.",
              },
              summaryNote: {
                type: Type.STRING,
                description: "Ghi chú điều kiện chung của bảng báo giá.",
              },
              packages: {
                type: Type.ARRAY,
                description: "Danh sách các gói cước đọc được từ báo giá.",
                items: {
                  type: Type.OBJECT,
                  properties: {
                    packageName: { type: Type.STRING },
                    serviceName: { type: Type.STRING },
                    cycleMonths: { type: Type.INTEGER },
                    feePreTax: { type: Type.NUMBER },
                    equipmentFee: { type: Type.NUMBER },
                    equipmentQty: { type: Type.INTEGER },
                    note: { type: Type.STRING },
                  },
                  required: ["packageName", "feePreTax"],
                },
              },
            },
            required: ["quoteTitle", "packages"],
          },
        }
      );

      const rawText = (response.text || "{}").trim();
      let parsedJson: {
        quoteTitle?: string;
        detectedServiceName?: string;
        summaryNote?: string;
        packages?: Array<{
          packageName?: string;
          serviceName?: string;
          cycleMonths?: number;
          feePreTax?: number;
          equipmentFee?: number;
          equipmentQty?: number;
          note?: string;
        }>;
      } = {};
      try {
        parsedJson = JSON.parse(rawText) as typeof parsedJson;
      } catch {
        parsedJson = {};
      }

      const packages = (Array.isArray(parsedJson.packages) ? parsedJson.packages : [])
        .map((pkg, idx) => {
          const packageName = String(pkg?.packageName || "").trim();
          if (!packageName) return null;
          const feePreTax = Math.max(0, Math.round(Number(pkg?.feePreTax) || 0));
          const equipmentFee = Math.max(0, Math.round(Number(pkg?.equipmentFee) || 0));
          const equipmentQty = Math.max(0, Math.round(Number(pkg?.equipmentQty) || 0));
          const cycleMonths = Math.max(0, Math.round(Number(pkg?.cycleMonths) || 0));
          const rawSvc = String(pkg?.serviceName || "").trim();
          const matchedSvc =
            cleanServices.find((s) => s.toLowerCase() === rawSvc.toLowerCase()) ||
            rawSvc;
          return {
            id: `pkg_${Date.now()}_${idx}_${Math.random().toString(36).slice(2, 6)}`,
            packageName,
            ...(matchedSvc ? { serviceName: matchedSvc } : {}),
            ...(cycleMonths > 0 ? { cycleMonths } : {}),
            ...(feePreTax > 0 ? { feePreTax } : {}),
            ...(equipmentFee > 0 ? { equipmentFee } : {}),
            ...(equipmentQty > 0 ? { equipmentQty } : {}),
            ...(String(pkg?.note || "").trim()
              ? { note: String(pkg?.note || "").trim() }
              : {}),
          };
        })
        .filter((p): p is NonNullable<typeof p> => Boolean(p))
        .slice(0, 40);

      const rawDetectedSvc = String(parsedJson.detectedServiceName || "").trim();
      const matchedDetectedSvc =
        rawDetectedSvc === "ALL"
          ? "ALL"
          : cleanServices.find((s) => s.toLowerCase() === rawDetectedSvc.toLowerCase()) ||
            (packages[0]?.serviceName || "ALL");

      res.json({
        quoteTitle: String(parsedJson.quoteTitle || "").trim(),
        detectedServiceName: matchedDetectedSvc || "ALL",
        summaryNote: String(parsedJson.summaryNote || "").trim(),
        packages,
      });
    } catch (err: unknown) {
      sendGeminiErrorResponse(res, err, "Không thể đọc gói cước từ file báo giá");
    }
  });

  type ServerTaxLookupResult = {
    found: boolean;
    taxId: string;
    customerName: string;
    shortName: string;
    internationalName: string;
    address: string;
    representativeName: string;
    businessLicenseNo: string;
    phone?: string;
    status: string;
    source: string;
    sourceUrl: string;
  };

  const TAX_LOOKUP_CACHE_MAX = 500;
  const taxLookupServerCache = new Map<
    string,
    { expiresAt: number; payload: ServerTaxLookupResult }
  >();
  let vietQrCooldownUntil = 0;

  function setBoundedCache<T>(
    cache: Map<string, { expiresAt: number; payload: T }>,
    key: string,
    payload: T,
    ttlMs: number,
    maxEntries: number
  ) {
    if (cache.size >= maxEntries) {
      const oldestKey = cache.keys().next().value;
      if (oldestKey !== undefined) {
        cache.delete(oldestKey);
      }
    }
    cache.set(key, { expiresAt: Date.now() + ttlMs, payload });
  }

  function normalizeEnterpriseTaxInputServer(rawTax: string): {
    normalizedTax: string;
    stripped: string;
    isCccd: boolean;
    valid: boolean;
  } {
    const cleaned = String(rawTax || "")
      .trim()
      .replace(/[\u2010-\u2015\u2212\uFE58\uFE63\uFF0D]/g, "-")
      .replace(/^(?:mã\s*số\s*thuế|ma\s*so\s*thue|mst)[:\s-]*/i, "")
      .replace(/[\s._/]+/g, "")
      .replace(/-+/g, "-")
      .replace(/^-|-$/g, "");
    const digitsOnly = cleaned.replace(/-/g, "");
    let normalizedTax = cleaned;
    if (/^\d{13}$/.test(digitsOnly)) {
      normalizedTax = `${digitsOnly.slice(0, 10)}-${digitsOnly.slice(10)}`;
    } else if (/^\d{10}$/.test(digitsOnly)) {
      normalizedTax = digitsOnly;
    }
    const valid = /^\d{10}(?:-\d{3})?$/.test(normalizedTax);
    const isCccd = /^\d{12}$/.test(digitsOnly) && !valid;
    return { normalizedTax, stripped: digitsOnly, isCccd, valid };
  }

  function decodeHtmlEntitiesServer(input: string): string {
    return String(input || "")
      .replace(/&#x([0-9a-f]+);/gi, (_, hex: string) => {
        const code = parseInt(hex, 16);
        return Number.isFinite(code) ? String.fromCodePoint(code) : "";
      })
      .replace(/&#(\d+);/g, (_, dec: string) => {
        const code = parseInt(dec, 10);
        return Number.isFinite(code) ? String.fromCodePoint(code) : "";
      })
      .replace(/&nbsp;/gi, " ")
      .replace(/&amp;/gi, "&")
      .replace(/&quot;/gi, '"')
      .replace(/&apos;|&#039;/gi, "'")
      .replace(/&lt;/gi, "<")
      .replace(/&gt;/gi, ">")
      .replace(/&ndash;/gi, "-")
      .replace(/&mdash;/gi, "-");
  }

  function stripHtmlToTextServer(html: string): string {
    return decodeHtmlEntitiesServer(
      String(html || "")
        .replace(/<script[\s\S]*?<\/script>/gi, " ")
        .replace(/<style[\s\S]*?<\/style>/gi, " ")
        .replace(/<[^>]+>/g, " ")
    )
      .replace(/\s+/g, " ")
      .trim();
  }

  function cleanCompanyNameServer(name: string): string {
    return decodeHtmlEntitiesServer(String(name || ""))
      .replace(/\s*\(Loại hình(?:\s+doanh nghiệp)?:\s*[^)]*\)\s*$/i, "")
      .replace(/\s*[-–|]\s*Mã số thuế\b.*$/i, "")
      .replace(/\s+/g, " ")
      .trim();
  }

  function cleanRepresentativeNameServer(rep: string): string {
    const cleaned = decodeHtmlEntitiesServer(String(rep || ""))
      .replace(/^(?:ông|bà|mr\.?|ms\.?|người\s*đại\s*diện(?:\s*theo)?(?:\s*pháp\s*luật)?|đại\s*diện(?:\s*theo)?\s*pháp\s*luật)[:\s]*/i, "")
      .replace(/\s*\([^)]*\)\s*$/g, "")
      .replace(/\s+/g, " ")
      .trim();
    if (
      cleaned.length < 4 ||
      !/\s/.test(cleaned) ||
      /^(?:đang\s*cập\s*nhật|chưa\s*cập\s*nhật|không\s*có|n\/a|-+)$/i.test(cleaned)
    ) {
      return "";
    }
    return cleaned;
  }

  function cleanPortalAddressServer(addr: string): string {
    return decodeHtmlEntitiesServer(String(addr || ""))
      .replace(/\s*Thông tin xuất hóa đơn\s*$/i, "")
      .replace(/\s*\(tham khảo\)\s*$/i, "")
      .replace(/\s+/g, " ")
      .trim();
  }

  const VN_LEGAL_STOP_WORDS = new Set([
    "cong",
    "ty",
    "trach",
    "nhiem",
    "huu",
    "han",
    "co",
    "phan",
    "mot",
    "thanh",
    "vien",
    "chi",
    "nhanh",
    "doanh",
    "nghiep",
    "tu",
    "nhan",
    "tap",
    "doan",
    "ho",
    "kinh",
    "tnhh",
    "mtv",
    "cp",
    "cty",
    "dntn",
    "hkd",
    "va",
    "tai",
    "viet",
    "nam",
  ]);

  function normalizeEnterpriseTokensServer(name: string): string[] {
    const norm = String(name || "")
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/đ/g, "d")
      .replace(/[^a-z0-9]+/g, " ")
      .replace(/\bcty\b/g, "cong ty")
      .replace(/\btnhh\b/g, "trach nhiem huu han")
      .replace(/\bmtv\b/g, "mot thanh vien")
      .replace(/\bcp\b/g, "co phan")
      .replace(/\btm\b/g, "thuong mai")
      .replace(/\bdv\b/g, "dich vu")
      .replace(/\bsx\b/g, "san xuat")
      .replace(/\bxd\b/g, "xay dung")
      .replace(/\bcn\b/g, "chi nhanh")
      .replace(/\s+/g, " ")
      .trim();
    if (!norm) return [];
    return norm.split(" ").filter(Boolean);
  }

  function areEnterpriseNamesCompatibleServer(nameA: string, nameB: string): boolean {
    const tokensA = normalizeEnterpriseTokensServer(nameA);
    const tokensB = normalizeEnterpriseTokensServer(nameB);
    if (tokensA.length === 0 || tokensB.length === 0) return false;

    const fullA = tokensA.join(" ");
    const fullB = tokensB.join(" ");
    if (fullA === fullB || fullA.includes(fullB) || fullB.includes(fullA)) {
      return true;
    }

    const coreA = new Set(tokensA.filter((t) => !VN_LEGAL_STOP_WORDS.has(t)));
    const coreB = new Set(tokensB.filter((t) => !VN_LEGAL_STOP_WORDS.has(t)));
    const setA = coreA.size > 0 ? coreA : new Set(tokensA);
    const setB = coreB.size > 0 ? coreB : new Set(tokensB);

    let overlap = 0;
    setA.forEach((token) => {
      if (setB.has(token)) overlap += 1;
    });
    const minSize = Math.min(setA.size, setB.size);
    return minSize > 0 && overlap / minSize >= 0.45;
  }

  function validateAllowedPortalUrl(
    rawUrl: string,
    allowedHostnames: readonly string[],
    requiredPathPrefix?: string
  ): string | null {
    try {
      const parsed = new URL(rawUrl);
      if (parsed.protocol !== "https:") return null;
      const host = parsed.hostname.toLowerCase();
      if (!allowedHostnames.includes(host)) return null;
      if (requiredPathPrefix && !parsed.pathname.startsWith(requiredPathPrefix)) return null;
      return parsed.toString();
    } catch {
      return null;
    }
  }

  const PORTAL_FETCH_HEADERS = {
    "User-Agent":
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
    Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
    "Accept-Language": "vi-VN,vi;q=0.9,en-US;q=0.8,en;q=0.7",
  };

  async function fetchVietQrByTaxServer(
    normalizedTax: string
  ): Promise<ServerTaxLookupResult | null> {
    if (Date.now() < vietQrCooldownUntil) {
      return null;
    }
    try {
      const vietQrResp = await fetch(
        `https://api.vietqr.io/v2/business/${encodeURIComponent(normalizedTax)}`,
        {
          method: "GET",
          headers: { Accept: "application/json" },
          signal: AbortSignal.timeout(3500),
        }
      );

      if (vietQrResp.status === 429) {
        vietQrCooldownUntil = Date.now() + 90_000;
        return null;
      }

      if (!vietQrResp.ok) {
        return null;
      }

      const body = (await vietQrResp.json().catch(() => null)) as {
        code?: string;
        data?: {
          id?: string;
          name?: string;
          shortName?: string | null;
          internationalName?: string | null;
          address?: string;
          status?: string;
        } | null;
        metadata?: {
          source?: string;
        };
      } | null;

      if (body?.code === "00" && body.data?.name) {
        const returnedId = normalizeEnterpriseTaxInputServer(String(body.data.id || normalizedTax))
          .normalizedTax;
        if (returnedId && returnedId !== normalizedTax) {
          return null;
        }
        const customerName = cleanCompanyNameServer(String(body.data.name || ""));
        if (!customerName) return null;
        return {
          found: true,
          taxId: returnedId || normalizedTax,
          customerName,
          shortName: cleanCompanyNameServer(String(body.data.shortName || "")),
          internationalName: cleanCompanyNameServer(String(body.data.internationalName || "")),
          address: cleanPortalAddressServer(String(body.data.address || "")),
          representativeName: "",
          businessLicenseNo: returnedId || normalizedTax,
          status: String(body.data.status || "").trim(),
          source: "Cổng thông tin ĐKDN / Tổng cục Thuế",
          sourceUrl: body.metadata?.source || "https://www.gdt.gov.vn",
        };
      }
    } catch {
      // Fall through to secondary portals
    }
    return null;
  }

  async function fetchInfoDoanhNghiepDetailServer(
    rawDetailUrl: string,
    expectedTax?: string
  ): Promise<ServerTaxLookupResult | null> {
    const safeUrl = validateAllowedPortalUrl(
      rawDetailUrl,
      ["infodoanhnghiep.com", "www.infodoanhnghiep.com"],
      "/thong-tin/"
    );
    if (!safeUrl) return null;

    try {
      const resp = await fetch(safeUrl, {
        method: "GET",
        headers: PORTAL_FETCH_HEADERS,
        signal: AbortSignal.timeout(3500),
      });
      if (!resp.ok) return null;
      const html = await resp.text();

      const cells = Array.from(
        html.matchAll(
          /<div[^>]*class="([^"]*responsive-table-cell[^"]*)"[^>]*>([\s\S]*?)<\/div>/gi
        )
      ).map((m) => ({
        isHead: /responsive-table-cell-head/i.test(m[1]),
        text: stripHtmlToTextServer(m[2]),
      }));

      let customerName = "";
      let shortName = "";
      let internationalName = "";
      let parsedTax = "";
      let status = "";
      let addressNew = "";
      let addressOld = "";
      let representativeName = "";
      let phone = "";

      for (let i = 0; i < cells.length - 1; i += 1) {
        const label = cells[i].text.toLowerCase().replace(/:+$/, "").trim();
        const value = cells[i + 1].text;
        if (!label || !value || cells[i + 1].isHead) continue;

        if (label.startsWith("tên doanh nghiệp") || label.startsWith("tên chính thức")) {
          if (!customerName) customerName = cleanCompanyNameServer(value);
          i += 1;
        } else if (label.startsWith("tên giao dịch") || label.startsWith("tên viết tắt")) {
          if (!shortName) shortName = cleanCompanyNameServer(value);
          i += 1;
        } else if (label.startsWith("tên quốc tế") || label.startsWith("tên nước ngoài")) {
          if (!internationalName) internationalName = cleanCompanyNameServer(value);
          i += 1;
        } else if (label.startsWith("mã số thuế")) {
          if (!parsedTax) parsedTax = normalizeEnterpriseTaxInputServer(value).normalizedTax;
          i += 1;
        } else if (label.startsWith("tình trạng")) {
          if (!status) status = value;
          i += 1;
        } else if (label.includes("địa chỉ") && label.includes("sau sáp nhập")) {
          if (!addressNew) addressNew = cleanPortalAddressServer(value);
          i += 1;
        } else if (label.startsWith("địa chỉ")) {
          if (!addressOld) addressOld = cleanPortalAddressServer(value);
          i += 1;
        } else if (label.includes("đại diện")) {
          if (!representativeName) representativeName = cleanRepresentativeNameServer(value);
          i += 1;
        } else if (label.includes("điện thoại")) {
          if (!phone) phone = value.replace(/[^0-9+().\s-]/g, "").trim();
          i += 1;
        }
      }

      if (!customerName) {
        const h1Match = /<h1[^>]*>([\s\S]*?)<\/h1>/i.exec(html);
        if (h1Match) {
          customerName = cleanCompanyNameServer(stripHtmlToTextServer(h1Match[1]));
        }
      }

      if (expectedTax && parsedTax !== expectedTax) {
        return null;
      }
      if (!customerName || !parsedTax) {
        return null;
      }

      return {
        found: true,
        taxId: parsedTax,
        customerName,
        shortName,
        internationalName,
        address: addressNew || addressOld,
        representativeName,
        businessLicenseNo: parsedTax,
        phone,
        status,
        source: "Cổng tra cứu InfoDoanhNghiep",
        sourceUrl: safeUrl,
      };
    } catch {
      return null;
    }
  }

  async function fetchInfoDoanhNghiepByTaxServer(
    normalizedTax: string
  ): Promise<ServerTaxLookupResult | null> {
    try {
      const searchUrl = `https://infodoanhnghiep.com/tim-kiem/ma-so-thue/${encodeURIComponent(
        normalizedTax
      )}/`;
      const resp = await fetch(searchUrl, {
        method: "GET",
        headers: PORTAL_FETCH_HEADERS,
        signal: AbortSignal.timeout(3200),
      });
      if (!resp.ok) return null;
      const html = await resp.text();

      const candidateUrls: string[] = [];
      const linkMatches = html.matchAll(
        /href=["'](https?:\/\/(?:www\.)?infodoanhnghiep\.com\/thong-tin\/[^"'<>#?]+)["']/gi
      );
      for (const m of linkMatches) {
        const validated = validateAllowedPortalUrl(
          m[1].replace(/^http:/i, "https:"),
          ["infodoanhnghiep.com", "www.infodoanhnghiep.com"],
          "/thong-tin/"
        );
        if (validated && !candidateUrls.includes(validated)) {
          candidateUrls.push(validated);
        }
        if (candidateUrls.length >= 2) break;
      }

      for (const detailUrl of candidateUrls) {
        const parsed = await fetchInfoDoanhNghiepDetailServer(detailUrl, normalizedTax);
        if (parsed) return parsed;
      }
    } catch {
      // Fall through to other portals
    }
    return null;
  }

  function parseTracuuMstDetailHtmlServer(
    html: string,
    finalUrl: string,
    expectedTax?: string
  ): (ServerTaxLookupResult & { urlMatchesTax: boolean }) | null {
    const safeUrl = validateAllowedPortalUrl(finalUrl, ["tracuumst.com", "www.tracuumst.com"]);
    if (!safeUrl) return null;

    let customerName = "";
    let shortName = "";
    let internationalName = "";
    let parsedTax = "";
    let addressNew = "";
    let addressOld = "";
    let representativeName = "";
    let businessLicenseNo = "";
    let status = "";
    let phone = "";

    const rowMatches = html.matchAll(
      /<tr[^>]*>\s*<th[^>]*>([\s\S]*?)<\/th>\s*<td[^>]*>([\s\S]*?)<\/td>\s*<\/tr>/gi
    );
    for (const m of rowMatches) {
      const label = stripHtmlToTextServer(m[1]).toLowerCase().replace(/:+$/, "").trim();
      const value = stripHtmlToTextServer(m[2]);
      if (!label || !value) continue;

      if (label.startsWith("mã số thuế")) {
        if (!parsedTax) parsedTax = normalizeEnterpriseTaxInputServer(value).normalizedTax;
      } else if (label.startsWith("tên quốc tế")) {
        if (!internationalName) internationalName = cleanCompanyNameServer(value);
      } else if (label.startsWith("tên viết tắt") || label.startsWith("tên giao dịch")) {
        if (!shortName) shortName = cleanCompanyNameServer(value);
      } else if (label.startsWith("địa chỉ mới")) {
        if (!addressNew) addressNew = cleanPortalAddressServer(value);
      } else if (label.startsWith("địa chỉ cũ") || label === "địa chỉ") {
        if (!addressOld) addressOld = cleanPortalAddressServer(value);
      } else if (label.includes("đdpl") || label.includes("đại diện")) {
        if (!representativeName) representativeName = cleanRepresentativeNameServer(value);
      } else if (label.includes("giấy phép kinh doanh") || label.includes("số đkkd")) {
        if (!businessLicenseNo) businessLicenseNo = value;
      } else if (label.startsWith("tình trạng")) {
        if (!status) status = value;
      } else if (label.includes("điện thoại")) {
        if (!phone) {
          const cleanedPhone = value.replace(/[^0-9+().\s-]/g, "").trim();
          if (cleanedPhone.length >= 8) phone = cleanedPhone;
        }
      }
    }

    const h1Match = /<h1[^>]*>([\s\S]*?)<\/h1>/i.exec(html);
    if (h1Match) {
      customerName = cleanCompanyNameServer(stripHtmlToTextServer(h1Match[1]));
    }

    if (!customerName || !parsedTax) {
      const jsonLdMatches = html.matchAll(
        /<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi
      );
      for (const jm of jsonLdMatches) {
        try {
          const obj = JSON.parse(jm[1]) as {
            "@type"?: string;
            name?: string;
            taxID?: string;
            address?: { streetAddress?: string } | string;
          };
          if (obj && obj["@type"] === "Organization") {
            if (!customerName && obj.name) customerName = cleanCompanyNameServer(obj.name);
            if (!parsedTax && obj.taxID) {
              parsedTax = normalizeEnterpriseTaxInputServer(obj.taxID).normalizedTax;
            }
            if (!addressNew && !addressOld && obj.address) {
              const addrStr =
                typeof obj.address === "string"
                  ? obj.address
                  : String(obj.address.streetAddress || "");
              addressOld = cleanPortalAddressServer(addrStr);
            }
          }
        } catch {
          // Ignore malformed JSON-LD blocks
        }
      }
    }

    if (expectedTax && parsedTax !== expectedTax) {
      return null;
    }
    if (!customerName || !parsedTax) {
      return null;
    }

    let urlMatchesTax = false;
    try {
      const path = new URL(safeUrl).pathname;
      urlMatchesTax = path.startsWith(`/${parsedTax}-`) || path === `/${parsedTax}`;
    } catch {
      urlMatchesTax = false;
    }

    return {
      found: true,
      taxId: parsedTax,
      customerName,
      shortName,
      internationalName,
      address: addressNew || addressOld,
      representativeName,
      businessLicenseNo: businessLicenseNo || parsedTax,
      phone,
      status,
      source: "Cổng tra cứu MST công khai",
      sourceUrl: safeUrl,
      urlMatchesTax,
    };
  }

  async function fetchTracuuMstByTaxServer(
    normalizedTax: string
  ): Promise<(ServerTaxLookupResult & { urlMatchesTax: boolean }) | null> {
    try {
      const resp = await fetch(
        `https://tracuumst.com/tim-kiem?q=${encodeURIComponent(normalizedTax)}`,
        {
          method: "GET",
          headers: PORTAL_FETCH_HEADERS,
          redirect: "follow",
          signal: AbortSignal.timeout(4000),
        }
      );
      if (!resp.ok) return null;
      const finalUrl = validateAllowedPortalUrl(resp.url, ["tracuumst.com", "www.tracuumst.com"]);
      if (!finalUrl) return null;

      const html = await resp.text();
      const parsedDirect = parseTracuuMstDetailHtmlServer(html, finalUrl, normalizedTax);
      if (parsedDirect) return parsedDirect;

      // If it rendered a search results page instead of redirecting, follow exact MST link once
      const escapedTax = normalizedTax.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const exactHrefMatch = new RegExp(
        `href=["'](https?:\\/\\/(?:www\\.)?tracuumst\\.com\\/${escapedTax}-[^"'<>#?]+)["']`,
        "i"
      ).exec(html);
      if (exactHrefMatch) {
        const detailUrl = validateAllowedPortalUrl(
          exactHrefMatch[1].replace(/^http:/i, "https:"),
          ["tracuumst.com", "www.tracuumst.com"]
        );
        if (detailUrl) {
          const detailResp = await fetch(detailUrl, {
            method: "GET",
            headers: PORTAL_FETCH_HEADERS,
            redirect: "follow",
            signal: AbortSignal.timeout(3000),
          });
          if (detailResp.ok) {
            const detailHtml = await detailResp.text();
            return parseTracuuMstDetailHtmlServer(detailHtml, detailResp.url, normalizedTax);
          }
        }
      }
    } catch {
      // Fall through
    }
    return null;
  }

  async function lookupEnterpriseByTaxServer(
    rawTax: string
  ): Promise<
    | { ok: true; payload: ServerTaxLookupResult }
    | { ok: false; status: number; error: string }
  > {
    const { normalizedTax, isCccd, valid } = normalizeEnterpriseTaxInputServer(rawTax);
    if (!valid) {
      if (isCccd) {
        return {
          ok: false,
          status: 400,
          error:
            "Số có 12 chữ số là CCCD cá nhân. Tra cứu online chỉ hỗ trợ Mã số thuế doanh nghiệp (10 số hoặc 13 số dạng xxxxxxxxxx-xxx).",
        };
      }
      return {
        ok: false,
        status: 400,
        error:
          "Mã số thuế không hợp lệ. Vui lòng nhập đúng 10 chữ số (hoặc 13 số cho chi nhánh).",
      };
    }

    const cachedHit = taxLookupServerCache.get(normalizedTax);
    if (cachedHit && cachedHit.expiresAt > Date.now()) {
      return { ok: true, payload: cachedHit.payload };
    }

    // Query authoritative sources + representative-name enrichment in parallel
    const vietQrPromise = fetchVietQrByTaxServer(normalizedTax);
    const infoDnPromise = fetchInfoDoanhNghiepByTaxServer(normalizedTax);
    const tracuuMstPromise = fetchTracuuMstByTaxServer(normalizedTax);

    const [vietQrRes, infoDnRes] = await Promise.all([vietQrPromise, infoDnPromise]);

    let merged: ServerTaxLookupResult | null = null;

    if (vietQrRes || infoDnRes) {
      const primary = vietQrRes || infoDnRes!;
      const secondary = vietQrRes ? infoDnRes : null;

      merged = {
        found: true,
        taxId: primary.taxId || normalizedTax,
        customerName: primary.customerName || secondary?.customerName || "",
        shortName: primary.shortName || secondary?.shortName || "",
        internationalName: primary.internationalName || secondary?.internationalName || "",
        address: primary.address || secondary?.address || "",
        representativeName: primary.representativeName || secondary?.representativeName || "",
        businessLicenseNo: primary.businessLicenseNo || secondary?.businessLicenseNo || normalizedTax,
        phone: primary.phone || secondary?.phone || "",
        status: primary.status || secondary?.status || "",
        source: primary.source,
        sourceUrl: primary.sourceUrl,
      };

      // Briefly await tracuumst (up to 1.4s) to enrich Người ĐDPL / missing fields,
      // strictly cross-checking company name to block misattributed portal rows.
      const tracuuEnrich = await Promise.race([
        tracuuMstPromise,
        new Promise<null>((resolve) => setTimeout(() => resolve(null), 1400)),
      ]);
      if (
        tracuuEnrich &&
        tracuuEnrich.taxId === normalizedTax &&
        areEnterpriseNamesCompatibleServer(merged.customerName, tracuuEnrich.customerName)
      ) {
        if (!merged.representativeName && tracuuEnrich.representativeName) {
          merged.representativeName = tracuuEnrich.representativeName;
        }
        if (!merged.address && tracuuEnrich.address) {
          merged.address = tracuuEnrich.address;
        }
        if (!merged.status && tracuuEnrich.status) {
          merged.status = tracuuEnrich.status;
        }
        if (!merged.internationalName && tracuuEnrich.internationalName) {
          merged.internationalName = tracuuEnrich.internationalName;
        }
        if (!merged.shortName && tracuuEnrich.shortName) {
          merged.shortName = tracuuEnrich.shortName;
        }
        if (!merged.phone && tracuuEnrich.phone) {
          merged.phone = tracuuEnrich.phone;
        }
      }
    } else {
      const tracuuFallback = await tracuuMstPromise;
      if (tracuuFallback && tracuuFallback.taxId === normalizedTax && tracuuFallback.urlMatchesTax) {
        const { urlMatchesTax: _ignored, ...cleanFallback } = tracuuFallback;
        merged = cleanFallback;
      }
    }

    if (merged && merged.customerName) {
      setBoundedCache(
        taxLookupServerCache,
        normalizedTax,
        merged,
        6 * 60 * 60 * 1000,
        TAX_LOOKUP_CACHE_MAX
      );
      return { ok: true, payload: merged };
    }

    // Last-resort fast Gemini Google Search fallback (single minimal-thinking attempt, 10s cap)
    const ai = getGeminiClient();
    if (ai) {
      const searchPrompt =
        `Tra cứu thông tin doanh nghiệp / hộ kinh doanh tại Việt Nam có Mã số thuế "${normalizedTax}" trên các trang công khai.\n` +
        `Chỉ trả về đúng 1 JSON object hợp lệ:\n` +
        `{\n` +
        `  "found": true,\n` +
        `  "customerName": "Tên công ty viết bằng tiếng Việt đầy đủ",\n` +
        `  "address": "Địa chỉ trụ sở chính đầy đủ",\n` +
        `  "representativeName": "Họ và tên người đại diện theo pháp luật nếu tìm thấy hoặc chuỗi rỗng",\n` +
        `  "status": "Tình trạng hoạt động nếu có hoặc chuỗi rỗng"\n` +
        `}\n` +
        `Nếu không tìm thấy đúng MST ${normalizedTax}, đặt "found": false.`;

      try {
        const interaction = await runWithTimeout(
          ai.interactions.create({
            model: "gemini-helium",
            input: searchPrompt,
            system_instruction:
              "Bạn là chuyên gia tra cứu thông tin doanh nghiệp Việt Nam. Chỉ dựa trên kết quả Google Search thực tế, không bịa đặt thông tin.",
            tools: [{ type: "google_search" }],
            generation_config: { thinking_level: "minimal" },
            store: false,
          }),
          10000,
          "tax-lookup-grounding"
        );

        const text = String(interaction.output_text || "").trim();
        const jsonBlockMatch =
          /```(?:json)?\s*([\s\S]*?)```/i.exec(text) || /(\{[\s\S]*\})/.exec(text);
        if (jsonBlockMatch) {
          const parsed = JSON.parse(jsonBlockMatch[1]) as {
            found?: boolean;
            customerName?: string;
            address?: string;
            representativeName?: string;
            status?: string;
          };
          const foundName = cleanCompanyNameServer(String(parsed.customerName || ""));
          if (parsed.found !== false && foundName) {
            let firstWebUrl = "";
            let firstWebTitle = "";
            for (const step of interaction.steps ?? []) {
              if (step.type === "model_output") {
                for (const block of step.content ?? []) {
                  if (block.type === "text") {
                    for (const ann of block.annotations ?? []) {
                      if (ann.type === "url_citation" && ann.url && !firstWebUrl) {
                        firstWebUrl = ann.url;
                        firstWebTitle = String(ann.title || "").trim();
                      }
                    }
                  }
                }
              }
            }
            const okPayload: ServerTaxLookupResult = {
              found: true,
              taxId: normalizedTax,
              customerName: foundName,
              shortName: "",
              internationalName: "",
              address: cleanPortalAddressServer(String(parsed.address || "")),
              representativeName: cleanRepresentativeNameServer(
                String(parsed.representativeName || "")
              ),
              businessLicenseNo: normalizedTax,
              status: String(parsed.status || "").trim(),
              source: firstWebTitle || "Google Search Grounding",
              sourceUrl: firstWebUrl || "",
            };
            setBoundedCache(
              taxLookupServerCache,
              normalizedTax,
              okPayload,
              6 * 60 * 60 * 1000,
              TAX_LOOKUP_CACHE_MAX
            );
            return { ok: true, payload: okPayload };
          }
        }
      } catch {
        // Fallback unavailable; return clean 404 below
      }
    }

    return {
      ok: false,
      status: 404,
      error: `Không tìm thấy doanh nghiệp mang MST ${normalizedTax} trên hệ thống thuế công khai.`,
    };
  }

  app.post("/api/tax-lookup", async (req, res) => {
    try {
      const rawTax = String((req.body as { taxId?: string } | undefined)?.taxId || "").trim();
      const result = await lookupEnterpriseByTaxServer(rawTax);
      if (!result.ok) {
        res.status(result.status).json(
          result.status === 404 ? { found: false, error: result.error } : { error: result.error }
        );
        return;
      }
      res.json(result.payload);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Lỗi máy chủ khi tra cứu MST.";
      res.status(500).json({ error: `Không thể tra cứu MST: ${msg}` });
    }
  });

  type GroundedEnterpriseCandidate = {
    taxId: string;
    customerName: string;
    address: string;
    representativeName: string;
    representativeTitle: string;
    businessLicenseNo: string;
    phone: string;
    status: string;
    confidence: "HIGH" | "MEDIUM";
  };

  type GroundedEnterpriseLookupPayload = {
    found: boolean;
    searchedQuery: string;
    primary: GroundedEnterpriseCandidate | null;
    candidates: GroundedEnterpriseCandidate[];
    citations: Array<{ url: string; title: string }>;
  };

  const ENTERPRISE_SEARCH_CACHE_MAX = 300;
  const enterpriseSearchGroundingCache = new Map<
    string,
    { expiresAt: number; payload: GroundedEnterpriseLookupPayload }
  >();

  async function searchTracuuMstByNameServer(query: string): Promise<{
    candidates: GroundedEnterpriseCandidate[];
    citations: Array<{ url: string; title: string }>;
  }> {
    const candidates: GroundedEnterpriseCandidate[] = [];
    const citations: Array<{ url: string; title: string }> = [];
    try {
      const searchUrl = `https://tracuumst.com/tim-kiem?q=${encodeURIComponent(query)}`;
      const resp = await fetch(searchUrl, {
        method: "GET",
        headers: PORTAL_FETCH_HEADERS,
        redirect: "follow",
        signal: AbortSignal.timeout(4500),
      });
      if (!resp.ok) return { candidates, citations };
      const finalUrl = validateAllowedPortalUrl(resp.url, ["tracuumst.com", "www.tracuumst.com"]);
      if (!finalUrl) return { candidates, citations };

      const html = await resp.text();

      // If redirected directly to a single enterprise detail page
      const directDetail = parseTracuuMstDetailHtmlServer(html, finalUrl);
      if (directDetail) {
        candidates.push({
          taxId: directDetail.taxId,
          customerName: directDetail.customerName,
          address: directDetail.address,
          representativeName: directDetail.representativeName,
          representativeTitle: "",
          businessLicenseNo: directDetail.businessLicenseNo || directDetail.taxId,
          phone: directDetail.phone || "",
          status: directDetail.status,
          confidence: "HIGH",
        });
        citations.push({
          url: directDetail.sourceUrl,
          title: `Tra cứu MST — ${directDetail.taxId}`,
        });
        return { candidates, citations };
      }

      // Parse ONLY the first <div class="tc-list"> (main search results, ignoring sidebar lists)
      const listStartMatch = /<div[^>]*class="[^"]*\btc-list\b[^"]*"[^>]*>/i.exec(html);
      if (!listStartMatch || listStartMatch.index === undefined) {
        return { candidates, citations };
      }
      const afterListStart = html.slice(listStartMatch.index + listStartMatch[0].length);
      const nextSectionIdx = afterListStart.search(
        /<(?:nav|aside|section|footer)\b|<div[^>]*class="[^"]*\b(?:pagination|tc-pagination|tc-sidebar|tc-section|tc-card|tc-list)\b/i
      );
      const listSlice =
        nextSectionIdx > 0 ? afterListStart.slice(0, nextSectionIdx) : afterListStart.slice(0, 18000);

      const itemChunks = listSlice.split(/<div[^>]*class="[^"]*\btc-item\b[^"]*"[^>]*>/i).slice(1);
      const seenTax = new Set<string>();

      for (const chunk of itemChunks) {
        const nameLinkMatch =
          /<div[^>]*class="[^"]*tc-item__name[^"]*"[^>]*>[\s\S]*?<a[^>]+href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/i.exec(
            chunk
          );
        if (!nameLinkMatch) continue;

        const safeItemUrl = validateAllowedPortalUrl(
          nameLinkMatch[1].replace(/^http:/i, "https:"),
          ["tracuumst.com", "www.tracuumst.com"]
        );
        const customerName = cleanCompanyNameServer(stripHtmlToTextServer(nameLinkMatch[2]));
        const taxMatch = /Mã số thuế:\s*(?:<[^>]+>)*\s*(\d{10}(?:-\d{3})?)/i.exec(chunk);
        const repMatch = /Người đại diện:\s*([^<\n]+)/i.exec(chunk);
        const addrMatch = /Địa chỉ:\s*([^<\n]+)/i.exec(chunk);

        const taxParsed = taxMatch ? normalizeEnterpriseTaxInputServer(taxMatch[1]) : null;
        const taxId = taxParsed?.valid ? taxParsed.normalizedTax : "";
        if (!customerName || !taxId || seenTax.has(taxId)) continue;
        seenTax.add(taxId);

        candidates.push({
          taxId,
          customerName,
          address: addrMatch ? cleanPortalAddressServer(addrMatch[1]) : "",
          representativeName: repMatch ? cleanRepresentativeNameServer(repMatch[1]) : "",
          representativeTitle: "",
          businessLicenseNo: taxId,
          phone: "",
          status: "",
          confidence: candidates.length === 0 ? "HIGH" : "MEDIUM",
        });

        if (safeItemUrl && citations.length < 5) {
          citations.push({
            url: safeItemUrl,
            title: `Tra cứu MST — ${taxId}`,
          });
        }
        if (candidates.length >= 5) break;
      }
    } catch {
      // Fall through
    }
    return { candidates, citations };
  }

  function slugifyVietnameseQueryServer(input: string): string {
    return String(input || "")
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/đ/g, "d")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 100);
  }

  async function searchInfoDoanhNghiepByNameServer(query: string): Promise<{
    candidates: GroundedEnterpriseCandidate[];
    citations: Array<{ url: string; title: string }>;
  }> {
    const candidates: GroundedEnterpriseCandidate[] = [];
    const citations: Array<{ url: string; title: string }> = [];
    const slug = slugifyVietnameseQueryServer(query);
    if (!slug) return { candidates, citations };

    try {
      const resp = await fetch(
        `https://infodoanhnghiep.com/tim-kiem/ten-cong-ty/${encodeURIComponent(slug)}/`,
        {
          method: "GET",
          headers: PORTAL_FETCH_HEADERS,
          signal: AbortSignal.timeout(3500),
        }
      );
      if (!resp.ok) return { candidates, citations };
      const html = await resp.text();

      const urls: string[] = [];
      for (const m of html.matchAll(
        /href=["'](https?:\/\/(?:www\.)?infodoanhnghiep\.com\/thong-tin\/[^"'<>#?]+)["']/gi
      )) {
        const safeUrl = validateAllowedPortalUrl(
          m[1].replace(/^http:/i, "https:"),
          ["infodoanhnghiep.com", "www.infodoanhnghiep.com"],
          "/thong-tin/"
        );
        if (safeUrl && !urls.includes(safeUrl)) {
          urls.push(safeUrl);
        }
        if (urls.length >= 3) break;
      }

      const details = await Promise.all(
        urls.map((u) => fetchInfoDoanhNghiepDetailServer(u))
      );
      for (const detail of details) {
        if (!detail || !detail.taxId) continue;
        candidates.push({
          taxId: detail.taxId,
          customerName: detail.customerName,
          address: detail.address,
          representativeName: detail.representativeName,
          representativeTitle: "",
          businessLicenseNo: detail.businessLicenseNo || detail.taxId,
          phone: detail.phone || "",
          status: detail.status,
          confidence: candidates.length === 0 ? "HIGH" : "MEDIUM",
        });
        citations.push({
          url: detail.sourceUrl,
          title: `InfoDoanhNghiep — ${detail.taxId}`,
        });
      }
    } catch {
      // Fall through
    }
    return { candidates, citations };
  }

  app.post("/api/ai/enterprise-lookup", async (req, res) => {
    try {
      const body = (req.body || {}) as { query?: string; taxId?: string };
      const rawQuery = String(body.query || "").trim().slice(0, 220);
      const rawTaxId = String(body.taxId || "").trim().slice(0, 40);

      if (!rawQuery && !rawTaxId) {
        res.status(400).json({
          error: "Vui lòng nhập Mã số thuế hoặc Tên công ty cần tra cứu.",
        });
        return;
      }

      const parsedTaxFromExplicit = rawTaxId
        ? normalizeEnterpriseTaxInputServer(rawTaxId)
        : null;
      const parsedTaxFromQuery =
        !parsedTaxFromExplicit?.valid && rawQuery
          ? normalizeEnterpriseTaxInputServer(rawQuery)
          : null;

      const resolvedTaxId = parsedTaxFromExplicit?.valid
        ? parsedTaxFromExplicit.normalizedTax
        : parsedTaxFromQuery?.valid
          ? parsedTaxFromQuery.normalizedTax
          : "";

      if (
        !resolvedTaxId &&
        ((parsedTaxFromExplicit?.isCccd && !rawQuery) ||
          (parsedTaxFromQuery?.isCccd && !rawTaxId))
      ) {
        res.status(400).json({
          error:
            "Chuỗi 12 chữ số là số CCCD cá nhân. Công cụ tra cứu chỉ áp dụng cho Mã số thuế doanh nghiệp (10 hoặc 13 số) hoặc Tên doanh nghiệp.",
        });
        return;
      }

      const cleanSearchText = rawQuery && rawQuery !== resolvedTaxId ? rawQuery : "";
      const searchedQuery = resolvedTaxId
        ? cleanSearchText
          ? `${resolvedTaxId} — ${cleanSearchText}`
          : resolvedTaxId
        : cleanSearchText;

      const cacheKey = `${resolvedTaxId}::${cleanSearchText.toLowerCase().replace(/\s+/g, " ")}`;
      const cached = enterpriseSearchGroundingCache.get(cacheKey);
      if (cached && cached.expiresAt > Date.now()) {
        res.json(cached.payload);
        return;
      }

      // Fast path 1: Exact MST lookup through resilient multi-source tax portals (<1s)
      if (resolvedTaxId) {
        const directTaxRes = await lookupEnterpriseByTaxServer(resolvedTaxId);
        if (directTaxRes.ok) {
          const item = directTaxRes.payload;
          const candidate: GroundedEnterpriseCandidate = {
            taxId: item.taxId || resolvedTaxId,
            customerName: item.customerName,
            address: item.address,
            representativeName: item.representativeName || "",
            representativeTitle: "",
            businessLicenseNo: item.businessLicenseNo || item.taxId || resolvedTaxId,
            phone: item.phone || "",
            status: item.status || "",
            confidence: "HIGH",
          };
          const payload: GroundedEnterpriseLookupPayload = {
            found: true,
            searchedQuery,
            primary: candidate,
            candidates: [candidate],
            citations: item.sourceUrl
              ? [{ url: item.sourceUrl, title: item.source || "Cổng tra cứu MST" }]
              : [],
          };
          setBoundedCache(
            enterpriseSearchGroundingCache,
            cacheKey,
            payload,
            30 * 60 * 1000,
            ENTERPRISE_SEARCH_CACHE_MAX
          );
          res.json(payload);
          return;
        }
      }

      // Fast path 2: Direct Vietnamese business directory search by company name (<1s)
      if (cleanSearchText) {
        const [tracuuRes, infoDnRes] = await Promise.all([
          searchTracuuMstByNameServer(cleanSearchText),
          searchInfoDoanhNghiepByNameServer(cleanSearchText),
        ]);

        const seenKeys = new Set<string>();
        const mergedCandidates: GroundedEnterpriseCandidate[] = [];
        const mergedCitations: Array<{ url: string; title: string }> = [];
        const seenCitationUrls = new Set<string>();

        for (const list of [tracuuRes.candidates, infoDnRes.candidates]) {
          for (const cand of list) {
            const key = (cand.taxId || cand.customerName).toLowerCase();
            if (!key || seenKeys.has(key)) continue;
            seenKeys.add(key);
            mergedCandidates.push(cand);
            if (mergedCandidates.length >= 5) break;
          }
          if (mergedCandidates.length >= 5) break;
        }

        for (const list of [tracuuRes.citations, infoDnRes.citations]) {
          for (const cit of list) {
            if (!cit.url || seenCitationUrls.has(cit.url)) continue;
            seenCitationUrls.add(cit.url);
            mergedCitations.push(cit);
            if (mergedCitations.length >= 8) break;
          }
        }

        if (mergedCandidates.length > 0) {
          const payload: GroundedEnterpriseLookupPayload = {
            found: true,
            searchedQuery,
            primary: mergedCandidates[0],
            candidates: mergedCandidates,
            citations: mergedCitations,
          };
          setBoundedCache(
            enterpriseSearchGroundingCache,
            cacheKey,
            payload,
            30 * 60 * 1000,
            ENTERPRISE_SEARCH_CACHE_MAX
          );
          res.json(payload);
          return;
        }
      }

      // Fallback path: Single fast Gemini Google Search grounding call (12s timeout)
      const ai = getGeminiClient();
      if (!ai) {
        res.json({
          found: false,
          searchedQuery,
          primary: null,
          candidates: [],
          citations: [],
        } satisfies GroundedEnterpriseLookupPayload);
        return;
      }

      const searchLines = [
        "Hãy sử dụng công cụ Google Search để tra cứu thông tin đăng ký doanh nghiệp / hộ kinh doanh / đơn vị sự nghiệp tại Việt Nam trên các cổng công khai uy tín.",
        resolvedTaxId ? `- Mã số thuế cần tra cứu chính xác: ${resolvedTaxId}` : "",
        cleanSearchText ? `- Tên công ty / từ khóa tìm kiếm: ${cleanSearchText}` : "",
        "",
        "YÊU CẦU QUAN TRỌNG:",
        resolvedTaxId
          ? `- Ưu tiên tìm đúng doanh nghiệp mang MST ${resolvedTaxId}.`
          : "- Liệt kê tối đa 5 doanh nghiệp khớp nhất.",
        '- KHÔNG bịa đặt bất kỳ trường nào. Trường nào không tìm thấy thì để chuỗi rỗng "".',
        "- Chỉ trả về ĐÚNG 1 khối JSON hợp lệ:",
        "{",
        '  "found": true,',
        '  "candidates": [',
        "    {",
        '      "taxId": "Mã số thuế 10 số hoặc 13 số",',
        '      "customerName": "Tên doanh nghiệp chính thức đầy đủ bằng tiếng Việt",',
        '      "address": "Địa chỉ trụ sở chính đầy đủ",',
        '      "representativeName": "Họ và tên người đại diện theo pháp luật",',
        '      "representativeTitle": "Chức vụ người đại diện nếu tìm thấy",',
        '      "businessLicenseNo": "Số ĐKKD hoặc MST",',
        '      "phone": "Số điện thoại công khai nếu có",',
        '      "status": "Tình trạng hoạt động thuế",',
        '      "confidence": "HIGH"',
        "    }",
        "  ]",
        "}",
        'Nếu không tìm thấy, trả về {"found": false, "candidates": []}.',
      ]
        .filter(Boolean)
        .join("\n");

      let interaction: Awaited<ReturnType<typeof ai.interactions.create>> | null = null;
      try {
        interaction = await runWithTimeout(
          ai.interactions.create({
            model: "gemini-helium",
            input: searchLines,
            system_instruction:
              "Bạn là trợ lý tra cứu pháp lý doanh nghiệp Việt Nam. Dùng Google Search để xác minh thông tin thực tế và trả về đúng JSON hợp lệ.",
            tools: [{ type: "google_search" }],
            generation_config: { thinking_level: "minimal" },
            store: false,
          }),
          12000,
          "ai-enterprise-lookup"
        );
      } catch {
        res.json({
          found: false,
          searchedQuery,
          primary: null,
          candidates: [],
          citations: [],
        } satisfies GroundedEnterpriseLookupPayload);
        return;
      }

      const rawOutput = String(interaction.output_text || "").trim();

      const citationMap = new Map<string, { url: string; title: string }>();
      for (const step of interaction.steps ?? []) {
        if (step.type === "model_output") {
          for (const block of step.content ?? []) {
            if (block.type === "text") {
              for (const ann of block.annotations ?? []) {
                if (ann.type === "url_citation" && ann.url && !citationMap.has(ann.url)) {
                  let fallbackTitle = ann.url;
                  try {
                    fallbackTitle = new URL(ann.url).hostname.replace(/^www\./, "");
                  } catch {
                    fallbackTitle = ann.url;
                  }
                  citationMap.set(ann.url, {
                    url: ann.url,
                    title: String(ann.title || "").trim() || fallbackTitle,
                  });
                }
              }
            }
          }
        }
      }

      let parsed: Record<string, unknown> = {};
      const jsonBlockMatch =
        /```(?:json)?\s*([\s\S]*?)```/i.exec(rawOutput) || /(\{[\s\S]*\})/.exec(rawOutput);
      const candidateJson = jsonBlockMatch ? jsonBlockMatch[1].trim() : rawOutput;
      try {
        parsed = JSON.parse(candidateJson) as Record<string, unknown>;
      } catch {
        parsed = {};
      }

      const rawList: Array<Record<string, unknown>> = Array.isArray(parsed.candidates)
        ? (parsed.candidates as Array<Record<string, unknown>>)
        : parsed.customerName || parsed.taxId
          ? [parsed]
          : [];

      const seenKeys = new Set<string>();
      const candidates: GroundedEnterpriseCandidate[] = [];

      for (const item of rawList) {
        const name = cleanCompanyNameServer(String(item?.customerName || ""));
        const itemTaxRaw = String(item?.taxId || "").trim();
        const itemTaxParsed = itemTaxRaw ? normalizeEnterpriseTaxInputServer(itemTaxRaw) : null;
        const taxNormalized = itemTaxParsed?.valid
          ? itemTaxParsed.normalizedTax
          : itemTaxRaw || resolvedTaxId;

        if (!name && !taxNormalized) continue;

        const dedupKey = (taxNormalized || name).toLowerCase();
        if (seenKeys.has(dedupKey)) continue;
        seenKeys.add(dedupKey);

        const repName = cleanRepresentativeNameServer(String(item?.representativeName || ""));
        const repTitle = String(item?.representativeTitle || "").trim();
        const bizLicense = String(item?.businessLicenseNo || "").trim() || taxNormalized;
        const confidence: "HIGH" | "MEDIUM" =
          String(item?.confidence || "").toUpperCase() === "MEDIUM" ? "MEDIUM" : "HIGH";

        candidates.push({
          taxId: taxNormalized,
          customerName: name,
          address: cleanPortalAddressServer(String(item?.address || "")),
          representativeName: repName,
          representativeTitle: repTitle,
          businessLicenseNo: bizLicense,
          phone: String(item?.phone || "").trim(),
          status: String(item?.status || "").trim(),
          confidence,
        });
        if (candidates.length >= 5) break;
      }

      const payload: GroundedEnterpriseLookupPayload = {
        found: parsed.found !== false && candidates.length > 0,
        searchedQuery,
        primary: candidates[0] || null,
        candidates,
        citations: Array.from(citationMap.values()).slice(0, 8),
      };

      if (payload.found) {
        setBoundedCache(
          enterpriseSearchGroundingCache,
          cacheKey,
          payload,
          30 * 60 * 1000,
          ENTERPRISE_SEARCH_CACHE_MAX
        );
      }

      res.json(payload);
    } catch (err: unknown) {
      sendGeminiErrorResponse(
        res,
        err,
        "Không thể tra cứu thông tin doanh nghiệp lúc này"
      );
    }
  });

  app.post("/api/ai/tax-cross-check", async (req, res) => {
    try {
      const ai = getGeminiClient();
      if (!ai) {
        res.status(503).json({
          error:
            "Chưa cấu hình GEMINI_API_KEY trên máy chủ để AI đối soát tên doanh nghiệp.",
        });
        return;
      }

      const { items } = (req.body || {}) as {
        items?: Array<{
          key?: string;
          taxId?: string;
          currentName?: string;
          officialName?: string;
          officialStatus?: string;
        }>;
      };

      const cleanItems = (Array.isArray(items) ? items : [])
        .slice(0, 40)
        .map((it) => ({
          key: String(it?.key || "").trim(),
          taxId: String(it?.taxId || "").trim(),
          currentName: String(it?.currentName || "").trim().slice(0, 260),
          officialName: String(it?.officialName || "").trim().slice(0, 260),
          officialStatus: String(it?.officialStatus || "").trim().slice(0, 120),
        }))
        .filter((it) => it.key && it.taxId && it.officialName);

      if (cleanItems.length === 0) {
        res.status(400).json({
          error: "Thiếu danh sách cặp Mã số thuế và Tên doanh nghiệp cần đối soát.",
        });
        return;
      }

      const response = await generateOcrWithFallback(
        ai,
        {
          parts: [
            {
              text:
                `Hãy đối soát từng cặp (Tên đang lưu trong hệ thống vs Tên chính thức trên Trang Thuế / ĐKDN) dưới đây:\n` +
                JSON.stringify(cleanItems, null, 2),
            },
          ],
        },
        {
          systemInstruction:
            "Bạn là chuyên gia đối soát dữ liệu Thuế & Đăng ký kinh doanh doanh nghiệp tại Việt Nam.\n" +
            "Nhiệm vụ: So sánh `currentName` (tên đang lưu trong phần mềm) với `officialName` (tên chính thức lấy từ cổng thuế theo đúng `taxId`).\n" +
            "Quy tắc phân loại `verdict` bắt buộc:\n" +
            "1. 'MATCH': Hai tên là MỘT doanh nghiệp hoàn toàn trùng khớp (chỉ khác chữ hoa/thường, dấu chấm phẩy, hoặc viết tắt hợp lệ như 'CTY' = 'CÔNG TY', 'TNHH' = 'TRÁCH NHIỆM HỮU HẠN', 'CP' = 'CỔ PHẦN', 'MTV' = 'MỘT THÀNH VIÊN', 'UBND' = 'ỦY BAN NHÂN DÂN', 'TM DV' = 'THƯƠNG MẠI DỊCH VỤ').\n" +
            "2. 'NAME_DIFFERENT': Cùng một doanh nghiệp/cơ quan nhưng tên đang lưu bị viết thiếu chữ, viết tên cũ trước khi đổi tên, sai chính tả nhỏ, hoặc thiếu chữ 'TNHH'/'Cổ phần'/chi nhánh — nên cảnh báo nhẹ và gợi ý dùng tên chính thức trên trang thuế.\n" +
            "3. 'MISMATCH': Tên đang lưu KHÔNG KHỚP với doanh nghiệp mang MST đó trên trang thuế (khác tên công ty/chủ thể, nhầm MST của đơn vị khác, hoặc `currentName` bị bỏ trống).\n" +
            "4. `suggestedName`: Luôn trả về đúng `officialName` từ trang thuế (chỉ giữ nguyên chữ chuẩn).\n" +
            "5. `reason`: Giải thích ngắn 1 câu tiếng Việt vì sao khớp hoặc lệch (VD: 'Khác tên hoàn toàn: hệ thống ghi Minh Anh nhưng MST thuộc Công ty Xây dựng Hòa Bình' hoặc 'Chỉ viết tắt TNHH').",
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              results: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    key: { type: Type.STRING },
                    verdict: { type: Type.STRING },
                    reason: { type: Type.STRING },
                    suggestedName: { type: Type.STRING },
                  },
                  required: ["key", "verdict", "reason", "suggestedName"],
                },
              },
            },
            required: ["results"],
          },
        }
      );

      const rawText = (response.text || "{}").trim();
      let parsed: {
        results?: Array<{
          key?: string;
          verdict?: string;
          reason?: string;
          suggestedName?: string;
        }>;
      } = {};
      try {
        parsed = JSON.parse(rawText) as typeof parsed;
      } catch {
        parsed = {};
      }

      const byKey = new Map(cleanItems.map((c) => [c.key, c]));
      const results = (Array.isArray(parsed.results) ? parsed.results : [])
        .map((r) => {
          const key = String(r?.key || "").trim();
          const orig = byKey.get(key);
          if (!orig) return null;
          const vRaw = String(r?.verdict || "").trim().toUpperCase();
          const verdict: "MATCH" | "NAME_DIFFERENT" | "MISMATCH" =
            vRaw === "MISMATCH"
              ? "MISMATCH"
              : vRaw === "NAME_DIFFERENT"
              ? "NAME_DIFFERENT"
              : "MATCH";
          return {
            key,
            verdict,
            reason: String(r?.reason || "").trim(),
            suggestedName: String(r?.suggestedName || orig.officialName).trim(),
          };
        })
        .filter((x): x is NonNullable<typeof x> => Boolean(x));

      res.json({ results });
    } catch (err: unknown) {
      sendGeminiErrorResponse(res, err, "Không thể chạy AI đối soát tên doanh nghiệp theo MST");
    }
  });

  type QuotePackageSummaryItem = {
    quoteName?: string;
    serviceName?: string;
    packageName?: string;
    cycleMonths?: number;
    feePreTax?: number;
    equipmentFee?: number;
    equipmentQty?: number;
  };

  type ParsedContractIntakeResult = {
    taxId: string;
    customerName: string;
    customerAddress: string;
    representativeName: string;
    representativeTitle: string;
    representativeIdCard: string;
    phone: string;
    email: string;
    handoverContactName: string;
    handoverContactPhone: string;
    serviceName: string;
    services: string[];
    registrationType: "NEW" | "RENEW";
    packageName: string;
    matchedQuotePackageName: string;
    cycleMonths: number;
    serviceQty: number;
    feePreTax: number;
    equipmentFee: number;
    equipmentQty: number;
    note: string;
    summaryNote: string;
  };

  async function parseContractIntakeWithGemini(params: {
    ai: GoogleGenAI;
    messageText?: string;
    dataUrl?: string;
    mimeType?: string;
    sourceLabel?: string;
    availableServices?: string[];
    quotePackagesSummary?: QuotePackageSummaryItem[];
  }): Promise<ParsedContractIntakeResult> {
    const cleanMsg = String(params.messageText || "").trim().slice(0, 30000);
    const parsedImg = params.dataUrl
      ? parseDataUrl(params.dataUrl, params.mimeType || "image/jpeg")
      : null;

    const cleanServices = Array.isArray(params.availableServices)
      ? params.availableServices.map((s) => String(s || "").trim()).filter(Boolean).slice(0, 80)
      : [];
    const cleanQuotes = Array.isArray(params.quotePackagesSummary)
      ? params.quotePackagesSummary
          .filter((q) => q && q.packageName)
          .slice(0, 80)
          .map((q) => ({
            quoteName: String(q.quoteName || "").trim(),
            serviceName: String(q.serviceName || "").trim(),
            packageName: String(q.packageName || "").trim(),
            cycleMonths: Math.max(0, Math.round(Number(q.cycleMonths) || 0)),
            feePreTax: Math.max(0, Math.round(Number(q.feePreTax) || 0)),
            equipmentFee: Math.max(0, Math.round(Number(q.equipmentFee) || 0)),
            equipmentQty: Math.max(0, Math.round(Number(q.equipmentQty) || 0)),
          }))
      : [];

    const parts: Array<{ inlineData?: { mimeType: string; data: string }; text?: string }> = [];
    if (parsedImg && parsedImg.base64Data) {
      const normalizedMime =
        parsedImg.mimeType === "image/jpg" ? "image/jpeg" : parsedImg.mimeType;
      parts.push({
        inlineData: {
          mimeType: normalizedMime,
          data: parsedImg.base64Data,
        },
      });
    }

    const sourceChannel = params.sourceLabel || "Zalo";
    parts.push({
      text:
        `Hãy đọc kỹ thông tin hợp đồng / tin nhắn từ ${sourceChannel} dưới đây và bóc tách chính xác các thông tin để lập công việc & hợp đồng VNPT.\n` +
        (cleanServices.length > 0
          ? `Danh sách dịch vụ VNPT hiện có trong hệ thống (ưu tiên khớp đúng tên): ${cleanServices.join(", ")}.\n`
          : "") +
        (cleanQuotes.length > 0
          ? `Danh sách gói cước từ Báo giá đã lưu:\n${cleanQuotes
              .map(
                (q, idx) =>
                  `${idx + 1}. [${q.serviceName || "Chung"}] ${q.packageName} | ${
                    q.cycleMonths > 0 ? `${q.cycleMonths} tháng` : "theo gói"
                  } | Giá trước thuế: ${q.feePreTax}đ${
                    q.equipmentFee > 0 ? ` | Thiết bị: ${q.equipmentFee}đ x${q.equipmentQty}` : ""
                  }`
              )
              .join("\n")}\n`
          : "") +
        (cleanMsg
          ? `\nNội dung tin nhắn / tài liệu:\n---\n${cleanMsg}\n---`
          : "\nHãy đọc nội dung từ ảnh / tệp đính kèm."),
    });

    const response = await generateOcrWithFallback(
      params.ai,
      { parts },
      {
        systemInstruction:
          "Bạn là trợ lý kinh doanh AI chuyên nghiệp cho nhân viên VNPT tại Việt Nam.\n" +
          "Nhiệm vụ: Bóc tách tin nhắn, ảnh chụp hoặc tài liệu hợp đồng khách hàng/nhân viên gửi vào thành dữ liệu chuẩn để tìm khách hàng/tra MST và tạo công việc + hợp đồng VNPT.\n" +
          "Quy tắc bắt buộc:\n" +
          "1. taxId: Trích xuất Mã số thuế doanh nghiệp (10 số hoặc 13 số dạng xxxxxxxxxx-xxx) hoặc số CCCD (12 số). Bỏ chữ 'MST:', 'CCCD:' và dấu cách thừa.\n" +
          "2. services & serviceName: Khớp đúng nhất với danh sách dịch vụ hệ thống cung cấp (VD: 'VNPT-CA (Chữ ký số)', 'VNPT-Invoice (Hóa đơn điện tử)', 'VNPT-BHXH (Bảo hiểm xã hội)', 'VNPT-SmartCA (Ký số từ xa)', 'Biên lai điện tử', 'Học bạ điện tử'...). Viết hoa/chuẩn theo danh sách nếu có.\n" +
          "3. registrationType: Chọn 'RENEW' nếu nội dung nói gia hạn / nối hạn / đóng tiếp / sắp hết hạn / nâng cấp tiếp; chọn 'NEW' nếu cấp mới / đăng ký mới / làm mới / lần đầu / chưa rõ.\n" +
          "4. packageName & matchedQuotePackageName: Ghi tên gói cước khách chọn (VD: 'CA 3 năm + Token', 'HĐĐT 1.000 số', 'SmartCA cá nhân 12 tháng'). Nếu khớp với 1 gói trong Danh sách gói cước từ Báo giá, điền đúng tên gói đó vào matchedQuotePackageName và lấy chu kỳ/đơn giá tương ứng.\n" +
          "5. cycleMonths: Số tháng chu kỳ (1 năm = 12, 2 năm = 24, 3 năm = 36, 4 năm = 48, 6 tháng = 6; gói bán theo số lượng hóa đơn/biên lai không theo tháng để 0).\n" +
          "6. serviceQty: Số lượng dịch vụ (mặc định 1).\n" +
          "7. feePreTax, equipmentFee, equipmentQty: Nếu nội dung ghi rõ số tiền trước thuế hoặc khớp từ Báo giá thì điền số nguyên VNĐ, nếu không rõ để 0.\n" +
          "8. Thông tin khách hàng có trong nội dung (không tự bịa nếu không có): customerName, customerAddress, representativeName, representativeTitle, representativeIdCard, phone, email, handoverContactName, handoverContactPhone, note.\n" +
          "9. summaryNote: Tóm tắt ngắn gọn 1 câu những gì đã nhận diện được.",
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            taxId: { type: Type.STRING },
            customerName: { type: Type.STRING },
            customerAddress: { type: Type.STRING },
            representativeName: { type: Type.STRING },
            representativeTitle: { type: Type.STRING },
            representativeIdCard: { type: Type.STRING },
            phone: { type: Type.STRING },
            email: { type: Type.STRING },
            handoverContactName: { type: Type.STRING },
            handoverContactPhone: { type: Type.STRING },
            serviceName: { type: Type.STRING },
            services: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
            },
            registrationType: { type: Type.STRING },
            packageName: { type: Type.STRING },
            matchedQuotePackageName: { type: Type.STRING },
            cycleMonths: { type: Type.INTEGER },
            serviceQty: { type: Type.INTEGER },
            feePreTax: { type: Type.NUMBER },
            equipmentFee: { type: Type.NUMBER },
            equipmentQty: { type: Type.INTEGER },
            note: { type: Type.STRING },
            summaryNote: { type: Type.STRING },
          },
          required: ["taxId", "serviceName", "registrationType", "packageName", "cycleMonths"],
        },
      },
      { firstTimeoutMs: 16000, retryTimeoutMs: 20000 }
    );

    const rawText = (response.text || "{}").trim();
    let parsed: {
      taxId?: string;
      customerName?: string;
      customerAddress?: string;
      representativeName?: string;
      representativeTitle?: string;
      representativeIdCard?: string;
      phone?: string;
      email?: string;
      handoverContactName?: string;
      handoverContactPhone?: string;
      serviceName?: string;
      services?: string[];
      registrationType?: string;
      packageName?: string;
      matchedQuotePackageName?: string;
      cycleMonths?: number;
      serviceQty?: number;
      feePreTax?: number;
      equipmentFee?: number;
      equipmentQty?: number;
      note?: string;
      summaryNote?: string;
    } = {};
    try {
      parsed = JSON.parse(rawText) as typeof parsed;
    } catch {
      parsed = {};
    }

    const rawTax = String(parsed.taxId || "")
      .replace(/^mst[:\s]*/i, "")
      .replace(/\s+/g, "")
      .trim();
    const normalizedTax = /^\d{13}$/.test(rawTax)
      ? `${rawTax.slice(0, 10)}-${rawTax.slice(10)}`
      : rawTax;

    const rawServices = Array.isArray(parsed.services)
      ? parsed.services.map((s) => String(s || "").trim()).filter(Boolean)
      : [];
    const primarySvc = String(parsed.serviceName || rawServices[0] || "").trim();
    const combinedServices = Array.from(new Set([primarySvc, ...rawServices].filter(Boolean))).map(
      (s) =>
        cleanServices.find((avail) => avail.toLowerCase() === s.toLowerCase()) ||
        cleanServices.find(
          (avail) =>
            avail.toLowerCase().includes(s.toLowerCase()) ||
            s.toLowerCase().includes(avail.toLowerCase())
        ) ||
        s
    );

    const regType =
      String(parsed.registrationType || "").trim().toUpperCase() === "RENEW"
        ? "RENEW"
        : "NEW";

    return {
      taxId: normalizedTax,
      customerName: String(parsed.customerName || "").trim(),
      customerAddress: String(parsed.customerAddress || "").trim(),
      representativeName: String(parsed.representativeName || "").trim(),
      representativeTitle: String(parsed.representativeTitle || "").trim(),
      representativeIdCard: String(parsed.representativeIdCard || "").trim(),
      phone: String(parsed.phone || "").trim(),
      email: String(parsed.email || "").trim(),
      handoverContactName: String(parsed.handoverContactName || "").trim(),
      handoverContactPhone: String(parsed.handoverContactPhone || "").trim(),
      serviceName: combinedServices[0] || "",
      services: combinedServices,
      registrationType: regType,
      packageName: String(parsed.packageName || "").trim(),
      matchedQuotePackageName: String(parsed.matchedQuotePackageName || "").trim(),
      cycleMonths: Math.max(0, Math.round(Number(parsed.cycleMonths) || 0)),
      serviceQty: Math.max(1, Math.round(Number(parsed.serviceQty) || 1)),
      feePreTax: Math.max(0, Math.round(Number(parsed.feePreTax) || 0)),
      equipmentFee: Math.max(0, Math.round(Number(parsed.equipmentFee) || 0)),
      equipmentQty: Math.max(0, Math.round(Number(parsed.equipmentQty) || 0)),
      note: String(parsed.note || "").trim(),
      summaryNote: String(parsed.summaryNote || "").trim(),
    };
  }

  app.post("/api/ai/zalo-parse", async (req, res) => {
    try {
      const ai = getGeminiClient();
      if (!ai) {
        res.status(503).json({
          error:
            "Chưa cấu hình GEMINI_API_KEY trên máy chủ để phân tích tin nhắn Zalo bằng AI.",
        });
        return;
      }

      const { messageText, dataUrl, mimeType, availableServices, quotePackagesSummary } =
        (req.body || {}) as {
          messageText?: string;
          dataUrl?: string;
          mimeType?: string;
          availableServices?: string[];
          quotePackagesSummary?: QuotePackageSummaryItem[];
        };

      const cleanMsg = String(messageText || "").trim().slice(0, 15000);
      const parsedImg = dataUrl ? parseDataUrl(dataUrl, mimeType || "image/jpeg") : null;

      if (!cleanMsg && (!parsedImg || !parsedImg.base64Data)) {
        res.status(400).json({
          error: "Vui lòng dán nội dung tin nhắn Zalo hoặc chọn ảnh chụp tin nhắn để AI phân tích.",
        });
        return;
      }

      const result = await parseContractIntakeWithGemini({
        ai,
        messageText: cleanMsg,
        dataUrl,
        mimeType,
        sourceLabel: "Zalo",
        availableServices,
        quotePackagesSummary,
      });

      res.json(result);
    } catch (err: unknown) {
      sendGeminiErrorResponse(res, err, "Không thể phân tích tin nhắn Zalo bằng AI");
    }
  });

  app.post("/api/ai/audit-review", async (req, res) => {
    try {
      const ai = getGeminiClient();
      if (!ai) {
        res.status(503).json({
          error:
            "Chưa cấu hình GEMINI_API_KEY trên máy chủ để chạy kiểm tra hồ sơ bằng AI.",
        });
        return;
      }

      const { periodLabel, summaryStats, findingsSummary } = (req.body || {}) as {
        periodLabel?: string;
        summaryStats?: Record<string, unknown>;
        findingsSummary?: Array<{
          customerName?: string;
          taxId?: string;
          service?: string;
          severity?: string;
          issueTitle?: string;
          detail?: string;
        }>;
      };

      const cleanFindings = Array.isArray(findingsSummary)
        ? findingsSummary.slice(0, 60).map((item, idx) => ({
            stt: idx + 1,
            customerName: String(item?.customerName || "").trim(),
            taxId: String(item?.taxId || "").trim(),
            service: String(item?.service || "").trim(),
            severity: String(item?.severity || "WARNING").trim(),
            issueTitle: String(item?.issueTitle || "").trim(),
            detail: String(item?.detail || "").trim(),
          }))
        : [];

      const response = await generateOcrWithFallback(
        ai,
        {
          parts: [
            {
              text:
                `Kỳ kiểm tra: "${String(periodLabel || "Toàn bộ").trim()}".\n` +
                `Thống kê tổng quan:\n${JSON.stringify(summaryStats || {}, null, 2)}\n\n` +
                `Danh sách các điểm phát hiện khi kiểm tra chéo (tối đa 60 dòng):\n` +
                (cleanFindings.length > 0
                  ? JSON.stringify(cleanFindings, null, 2)
                  : "Không có lỗi hay cảnh báo nào được phát hiện."),
            },
          ],
        },
        {
          systemInstruction:
            "Bạn là chuyên viên kiểm soát hồ sơ hợp đồng & chốt sổ doanh thu VNPT tại Việt Nam.\n" +
            "Nhiệm vụ: Đánh giá danh sách lỗi/cảnh báo đối chiếu chéo (giữa ĐKKD, CCCD, Danh bạ khách hàng, Mã HĐ, Hóa đơn, Thanh toán) trước khi xuất hợp đồng hoặc chốt sổ kỳ lương.\n" +
            "Quy tắc bắt buộc:\n" +
            "1. overallReadiness: Chọn 'READY' nếu không có lỗi nghiêm trọng và hồ sơ sạch; 'NEED_ATTENTION' nếu có cảnh báo thiếu mã/sai lệch nhẹ cần rà lại; 'BLOCKED' nếu có lỗi nghiêm trọng (trùng mã HĐ, sai MST/CCCD, đã thanh toán nhưng thiếu hóa đơn, thiếu thông tin pháp lý bắt buộc).\n" +
            "2. executiveSummary: Tóm tắt ngắn gọn 2–3 câu bằng tiếng Việt tự nhiên, nêu rõ tình trạng sẵn sàng chốt sổ/in hợp đồng dựa hoàn toàn trên số liệu được cung cấp.\n" +
            "3. priorityActions: Liệt kê 3–5 việc cần xử lý ưu tiên nhất (priority: 'HIGH' | 'MEDIUM' | 'LOW', title ngắn gọn, actionStep hướng dẫn thao tác cụ thể trong app).\n" +
            "4. closingChecklist: 3–5 gạch đầu dòng ngắn gọn để nhân viên kiểm tra trước khi chốt sổ.",
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              overallReadiness: { type: Type.STRING },
              executiveSummary: { type: Type.STRING },
              priorityActions: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    priority: { type: Type.STRING },
                    title: { type: Type.STRING },
                    actionStep: { type: Type.STRING },
                  },
                  required: ["priority", "title", "actionStep"],
                },
              },
              closingChecklist: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
              },
            },
            required: ["overallReadiness", "executiveSummary", "priorityActions", "closingChecklist"],
          },
        }
      );

      const rawText = (response.text || "{}").trim();
      let parsed: {
        overallReadiness?: string;
        executiveSummary?: string;
        priorityActions?: Array<{ priority?: string; title?: string; actionStep?: string }>;
        closingChecklist?: string[];
      } = {};
      try {
        parsed = JSON.parse(rawText) as typeof parsed;
      } catch {
        parsed = {};
      }

      const readinessRaw = String(parsed.overallReadiness || "").trim().toUpperCase();
      const overallReadiness =
        readinessRaw === "READY" || readinessRaw === "BLOCKED" ? readinessRaw : "NEED_ATTENTION";

      res.json({
        overallReadiness,
        executiveSummary: String(parsed.executiveSummary || "").trim(),
        priorityActions: (Array.isArray(parsed.priorityActions) ? parsed.priorityActions : [])
          .slice(0, 6)
          .map((a) => ({
            priority:
              String(a?.priority || "").toUpperCase() === "HIGH"
                ? "HIGH"
                : String(a?.priority || "").toUpperCase() === "LOW"
                ? "LOW"
                : "MEDIUM",
            title: String(a?.title || "").trim(),
            actionStep: String(a?.actionStep || "").trim(),
          }))
          .filter((a) => a.title && a.actionStep),
        closingChecklist: (Array.isArray(parsed.closingChecklist) ? parsed.closingChecklist : [])
          .map((s) => String(s || "").trim())
          .filter(Boolean)
          .slice(0, 6),
      });
    } catch (err: unknown) {
      sendGeminiErrorResponse(res, err, "Không thể chạy phân tích kiểm tra hồ sơ AI");
    }
  });

  app.post("/api/ai/analytics-qa", async (req, res) => {
    try {
      const ai = getGeminiClient();
      if (!ai) {
        res.status(503).json({
          error:
            "Chưa cấu hình GEMINI_API_KEY trên máy chủ để trả lời câu hỏi số liệu bằng AI.",
        });
        return;
      }

      const { question, history, contextSnapshot } = (req.body || {}) as {
        question?: string;
        history?: Array<{ role?: string; text?: string }>;
        contextSnapshot?: Record<string, unknown>;
      };

      const cleanQuestion = String(question || "").trim().slice(0, 2000);
      if (!cleanQuestion) {
        res.status(400).json({ error: "Vui lòng nhập câu hỏi bằng tiếng Việt để AI phân tích." });
        return;
      }

      const cleanHistory = Array.isArray(history)
        ? history
            .slice(-6)
            .map((h) => `${h?.role === "assistant" ? "Trợ lý" : "Nhân viên"}: ${String(h?.text || "").slice(0, 600)}`)
            .join("\n")
        : "";

      const snapshotJson = JSON.stringify(contextSnapshot || {}).slice(0, 95000);

      const response = await generateOcrWithFallback(
        ai,
        {
          parts: [
            {
              text:
                `DỮ LIỆU THỰC TẾ HIỆN CÓ CỦA NHÂN VIÊN (JSON):\n${snapshotJson}\n\n` +
                (cleanHistory ? `LỊCH SỬ HỘI THOẠI GẦN ĐÂY:\n${cleanHistory}\n\n` : "") +
                `CÂU HỎI HIỆN TẠI CỦA NHÂN VIÊN:\n${cleanQuestion}`,
            },
          ],
        },
        {
          systemInstruction:
            "Bạn là Trợ lý phân tích số liệu kinh doanh, KPI và khách hàng VNPT thông minh.\n" +
            "Nhiệm vụ: Trả lời chính xác câu hỏi tiếng Việt của nhân viên dựa TUYỆT ĐỐI vào dữ liệu thực tế được cung cấp trong contextSnapshot.\n" +
            "Quy tắc bắt buộc:\n" +
            "1. Không tự bịa số tiền, tên khách hàng hay ID không có trong dữ liệu. Định dạng tiền VNĐ rõ ràng (VD: 12.500.000đ).\n" +
            "2. answer: Trả lời mạch lạc, đi thẳng vào trọng tâm bằng tiếng Việt, dùng xuống dòng ngắn gọn dễ đọc.\n" +
            "3. highlightMetrics: Trích xuất tối đa 4 con số chốt nổi bật nhất liên quan trực tiếp đến câu hỏi (mỗi mục gồm label và value).\n" +
            "4. matchedRecordIds: Nếu câu hỏi nhắc đến danh sách hợp đồng/khách hàng cụ thể (sắp hết hạn, chưa thanh toán, chưa hóa đơn, dịch vụ cụ thể...), trả về đúng mảng các `id` có trong `recordsCompact` hoặc `expiringRenewals` (tối đa 15 id) để người dùng bấm vào xem/sửa ngay.\n" +
            "5. followUpQuestions: Gợi ý 2–3 câu hỏi tiếp theo ngắn gọn, hữu ích.",
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              answer: { type: Type.STRING },
              highlightMetrics: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    label: { type: Type.STRING },
                    value: { type: Type.STRING },
                  },
                  required: ["label", "value"],
                },
              },
              matchedRecordIds: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
              },
              followUpQuestions: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
              },
            },
            required: ["answer", "highlightMetrics", "matchedRecordIds", "followUpQuestions"],
          },
        }
      );

      const rawText = (response.text || "{}").trim();
      let parsed: {
        answer?: string;
        highlightMetrics?: Array<{ label?: string; value?: string }>;
        matchedRecordIds?: string[];
        followUpQuestions?: string[];
      } = {};
      try {
        parsed = JSON.parse(rawText) as typeof parsed;
      } catch {
        parsed = {};
      }

      res.json({
        answer:
          String(parsed.answer || "").trim() ||
          "Chưa tổng hợp được câu trả lời rõ ràng từ dữ liệu hiện tại.",
        highlightMetrics: (Array.isArray(parsed.highlightMetrics) ? parsed.highlightMetrics : [])
          .slice(0, 4)
          .map((m) => ({
            label: String(m?.label || "").trim(),
            value: String(m?.value || "").trim(),
          }))
          .filter((m) => m.label && m.value),
        matchedRecordIds: (Array.isArray(parsed.matchedRecordIds) ? parsed.matchedRecordIds : [])
          .map((id) => String(id || "").trim())
          .filter(Boolean)
          .slice(0, 20),
        followUpQuestions: (Array.isArray(parsed.followUpQuestions) ? parsed.followUpQuestions : [])
          .map((q) => String(q || "").trim())
          .filter(Boolean)
          .slice(0, 3),
      });
    } catch (err: unknown) {
      sendGeminiErrorResponse(res, err, "Không thể trả lời câu hỏi số liệu AI");
    }
  });

  app.post("/api/ai/contract-document-parse", async (req, res) => {
    try {
      const ai = getGeminiClient();
      if (!ai) {
        res.status(503).json({
          error:
            "Chưa cấu hình GEMINI_API_KEY trên máy chủ để đọc hợp đồng/biên bản bằng AI.",
        });
        return;
      }

      const { fileName, mimeType, dataUrl, extractedText, availableServices } =
        (req.body || {}) as {
          fileName?: string;
          mimeType?: string;
          dataUrl?: string;
          extractedText?: string;
          availableServices?: string[];
        };

      const cleanFileName = String(fileName || "HoSoCu").trim();
      const cleanServices = Array.isArray(availableServices)
        ? availableServices.map((s) => String(s || "").trim()).filter(Boolean).slice(0, 80)
        : [];
      const textBody = String(extractedText || "").trim();

      const parts: Array<{ inlineData?: { mimeType: string; data: string }; text?: string }> = [];

      if (textBody.length > 0) {
        parts.push({
          text:
            `Tên tài liệu: "${cleanFileName}".\n` +
            (cleanServices.length > 0
              ? `Danh sách dịch vụ VNPT trong hệ thống (ưu tiên khớp đúng tên): ${cleanServices.join(", ")}.\n`
              : "") +
            `\nNội dung trích xuất từ Hợp đồng / Biên bản nghiệm thu / Bàn giao:\n---\n${textBody.slice(0, 80000)}\n---`,
        });
      } else {
        const parsedImg = parseDataUrl(dataUrl || "", mimeType || "application/pdf");
        if (!parsedImg || !parsedImg.base64Data) {
          res.status(400).json({
            error: "Thiếu dữ liệu file hợp đồng hoặc biên bản nghiệm thu để phân tích.",
          });
          return;
        }
        const allowedMimes = new Set([
          "application/pdf",
          "image/jpeg",
          "image/jpg",
          "image/png",
          "image/webp",
          "image/gif",
          "image/heic",
          "image/heif",
        ]);
        const normalizedMime =
          parsedImg.mimeType === "image/jpg" ? "image/jpeg" : parsedImg.mimeType;
        if (!allowedMimes.has(normalizedMime)) {
          res.status(400).json({
            error: `Định dạng "${normalizedMime}" chưa hỗ trợ đọc trực tiếp. Vui lòng chọn Word (.docx), PDF hoặc ảnh chụp.`,
          });
          return;
        }
        parts.push({
          inlineData: {
            mimeType: normalizedMime,
            data: parsedImg.base64Data,
          },
        });
        parts.push({
          text:
            `Hãy đọc toàn bộ Hợp đồng dịch vụ / Biên bản nghiệm thu / Biên bản bàn giao trong tài liệu "${cleanFileName}" và bóc tách dữ liệu để nhập ngược vào hệ thống quản lý VNPT.\n` +
            (cleanServices.length > 0
              ? `Danh sách dịch vụ VNPT trong hệ thống (ưu tiên khớp đúng tên): ${cleanServices.join(", ")}.`
              : ""),
        });
      }

      const response = await generateOcrWithFallback(
        ai,
        { parts },
        {
          systemInstruction:
            "Bạn là chuyên gia bóc tách dữ liệu Hợp đồng cung cấp dịch vụ CNTT/Viễn thông VNPT và Biên bản nghiệm thu / bàn giao tại Việt Nam.\n" +
            "Quy tắc bắt buộc:\n" +
            "1. TUYỆT ĐỐI phân biệt BÊN A (Bên sử dụng dịch vụ / Khách hàng) và BÊN B (Bên cung cấp dịch vụ - VNPT / Viễn thông tỉnh/thành phố / Trung tâm Kinh doanh VNPT). Tất cả thông tin customerName, taxId, customerAddress, representativeName, representativeTitle, representativeIdCard, phone, email PHẢI lấy của BÊN A (Khách hàng), KHÔNG lấy thông tin của VNPT.\n" +
            "2. documentType: Phân loại rõ ('Hợp đồng dịch vụ', 'Biên bản nghiệm thu', 'Phụ lục gia hạn', 'Biên bản bàn giao', hoặc 'Hồ sơ khác').\n" +
            "3. contractNumber: Số hợp đồng đầy đủ nếu có (VD: '251201-01/VNPT VNP-CTO-NNM/HD CA').\n" +
            "4. contractDate & acceptanceDate: Định dạng chuẩn 'YYYY-MM-DD' (nếu chỉ có ngày ký/nghiệm thu lấy ngày đó).\n" +
            "5. subscriberCode & paymentCode: Tìm kỹ các trường 'Mã thuê bao', 'Account', 'Tài khoản dịch vụ', 'Mã khách hàng', 'Mã thanh toán' (của dịch vụ VNPT trong biên bản nghiệm thu/hợp đồng).\n" +
            "6. handoverContactName, handoverContactTitle, handoverContactIdCard, handoverContactPhone, handoverContactEmail: Đầu mối nhận bàn giao / cán bộ phụ trách sử dụng / người ký nhận bên A (nếu khác hoặc giống người đại diện).\n" +
            "7. services & serviceName: Khớp đúng tên dịch vụ VNPT trong danh sách hệ thống nếu phù hợp; registrationType là 'RENEW' nếu gia hạn, ngược lại 'NEW'.\n" +
            "8. packageName, cycleMonths, serviceQty, feePreTax, equipmentFee, equipmentQty, invoiceNo, invoiceDate: Bắt buộc bóc tách kỹ! Quy đổi chu kỳ sang tháng (1 năm = 12, 2 năm = 24, 3 năm = 36, 6 tháng = 6); quy đổi số tiền (VD '1.800.000đ' hoặc '1tr8' -> 1800000) vào feePreTax (trước VAT) hoặc equipmentFee nếu tách riêng Token/thiết bị.\n" +
            "9. summaryNote: Tóm tắt ngắn gọn 1–2 câu nội dung hồ sơ vừa đọc được.",
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              documentType: { type: Type.STRING },
              contractNumber: { type: Type.STRING },
              contractDate: { type: Type.STRING },
              acceptanceDate: { type: Type.STRING },
              taxId: { type: Type.STRING },
              customerName: { type: Type.STRING },
              customerAddress: { type: Type.STRING },
              representativeName: { type: Type.STRING },
              representativeTitle: { type: Type.STRING },
              representativeIdCard: { type: Type.STRING },
              representativeIdDate: { type: Type.STRING },
              representativeIdPlace: { type: Type.STRING },
              phone: { type: Type.STRING },
              email: { type: Type.STRING },
              handoverContactName: { type: Type.STRING },
              handoverContactTitle: { type: Type.STRING },
              handoverContactIdCard: { type: Type.STRING },
              handoverContactPhone: { type: Type.STRING },
              handoverContactEmail: { type: Type.STRING },
              serviceName: { type: Type.STRING },
              services: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
              },
              registrationType: { type: Type.STRING },
              packageName: { type: Type.STRING },
              cycleMonths: { type: Type.INTEGER },
              serviceQty: { type: Type.INTEGER },
              feePreTax: { type: Type.NUMBER },
              equipmentFee: { type: Type.NUMBER },
              equipmentQty: { type: Type.INTEGER },
              paymentCode: { type: Type.STRING },
              subscriberCode: { type: Type.STRING },
              invoiceNo: { type: Type.STRING },
              invoiceDate: { type: Type.STRING },
              note: { type: Type.STRING },
              summaryNote: { type: Type.STRING },
            },
            required: [
              "documentType",
              "customerName",
              "taxId",
              "serviceName",
              "packageName",
              "cycleMonths",
              "feePreTax",
            ],
          },
        }
      );

      const rawText = (response.text || "{}").trim();
      let parsed: Record<string, unknown> = {};
      try {
        parsed = JSON.parse(rawText) as Record<string, unknown>;
      } catch {
        parsed = {};
      }

      const rawTax = String(parsed.taxId || "")
        .replace(/^mst[:\s]*/i, "")
        .replace(/\s+/g, "")
        .trim();
      const normalizedTax = /^\d{13}$/.test(rawTax)
        ? `${rawTax.slice(0, 10)}-${rawTax.slice(10)}`
        : rawTax;

      const rawServices = Array.isArray(parsed.services)
        ? parsed.services.map((s) => String(s || "").trim()).filter(Boolean)
        : [];
      const primarySvc = String(parsed.serviceName || rawServices[0] || "").trim();
      const combinedServices = Array.from(
        new Set([primarySvc, ...rawServices].filter(Boolean))
      ).map(
        (s) =>
          cleanServices.find((avail) => avail.toLowerCase() === s.toLowerCase()) ||
          cleanServices.find(
            (avail) =>
              avail.toLowerCase().includes(s.toLowerCase()) ||
              s.toLowerCase().includes(avail.toLowerCase())
          ) ||
          s
      );

      const regType =
        String(parsed.registrationType || "").trim().toUpperCase() === "RENEW"
          ? "RENEW"
          : "NEW";

      res.json({
        documentType: String(parsed.documentType || "Hợp đồng / Biên bản").trim(),
        contractNumber: String(parsed.contractNumber || "").trim(),
        contractDate: String(parsed.contractDate || "").trim(),
        acceptanceDate: String(parsed.acceptanceDate || "").trim(),
        taxId: normalizedTax,
        customerName: String(parsed.customerName || "").trim(),
        customerAddress: String(parsed.customerAddress || "").trim(),
        representativeName: String(parsed.representativeName || "").trim(),
        representativeTitle: String(parsed.representativeTitle || "").trim(),
        representativeIdCard: String(parsed.representativeIdCard || "").trim(),
        representativeIdDate: String(parsed.representativeIdDate || "").trim(),
        representativeIdPlace: String(parsed.representativeIdPlace || "").trim(),
        phone: String(parsed.phone || "").trim(),
        email: String(parsed.email || "").trim(),
        handoverContactName: String(parsed.handoverContactName || "").trim(),
        handoverContactTitle: String(parsed.handoverContactTitle || "").trim(),
        handoverContactIdCard: String(parsed.handoverContactIdCard || "").trim(),
        handoverContactPhone: String(parsed.handoverContactPhone || "").trim(),
        handoverContactEmail: String(parsed.handoverContactEmail || "").trim(),
        serviceName: combinedServices[0] || "",
        services: combinedServices,
        registrationType: regType,
        packageName: String(parsed.packageName || "").trim(),
        cycleMonths: Math.max(0, Math.round(Number(parsed.cycleMonths) || 0)),
        serviceQty: Math.max(1, Math.round(Number(parsed.serviceQty) || 1)),
        feePreTax: Math.max(0, Math.round(Number(parsed.feePreTax) || 0)),
        equipmentFee: Math.max(0, Math.round(Number(parsed.equipmentFee) || 0)),
        equipmentQty: Math.max(0, Math.round(Number(parsed.equipmentQty) || 0)),
        paymentCode: String(parsed.paymentCode || "").trim(),
        subscriberCode: String(parsed.subscriberCode || "").trim(),
        invoiceNo: String(parsed.invoiceNo || "").trim(),
        invoiceDate: String(parsed.invoiceDate || "").trim(),
        note: String(parsed.note || "").trim(),
        summaryNote: String(parsed.summaryNote || "").trim(),
      });
    } catch (err: unknown) {
      sendGeminiErrorResponse(res, err, "Không thể đọc hợp đồng / biên bản nghiệm thu");
    }
  });

  app.post("/api/ai/compose-zalo", async (req, res) => {
    try {
      const ai = getGeminiClient();
      if (!ai) {
        res.status(503).json({
          error: "Chưa cấu hình GEMINI_API_KEY trên máy chủ để soạn tin nhắn Zalo bằng AI.",
        });
        return;
      }

      const {
        goal,
        tone,
        customer,
        availableServices,
        quotePackagesSummary,
        extraInstruction,
        senderName,
      } = (req.body || {}) as {
        goal?: string;
        tone?: string;
        customer?: Record<string, unknown>;
        availableServices?: string[];
        quotePackagesSummary?: Array<{
          serviceName?: string;
          packageName?: string;
          cycleMonths?: number;
          feePreTax?: number;
        }>;
        extraInstruction?: string;
        senderName?: string;
      };

      const cleanServices = Array.isArray(availableServices)
        ? availableServices.map((s) => String(s || "").trim()).filter(Boolean).slice(0, 60)
        : [];
      const cleanQuotes = Array.isArray(quotePackagesSummary)
        ? quotePackagesSummary
            .filter((q) => q && q.packageName)
            .slice(0, 40)
            .map((q) => ({
              serviceName: String(q.serviceName || "").trim(),
              packageName: String(q.packageName || "").trim(),
              cycleMonths: Math.max(0, Math.round(Number(q.cycleMonths) || 0)),
              feePreTax: Math.max(0, Math.round(Number(q.feePreTax) || 0)),
            }))
        : [];

      const response = await generateOcrWithFallback(
        ai,
        {
          parts: [
            {
              text:
                `Mục tiêu nhắn tin: ${String(goal || "RENEWAL").trim()}\n` +
                `Giọng văn mong muốn: ${String(tone || "POLITE").trim()}\n` +
                `Người gửi (Nhân viên VNPT): ${String(senderName || "Nhân viên VNPT").trim()}\n` +
                (extraInstruction
                  ? `Ghi chú / ưu đãi riêng cần lồng ghép: ${String(extraInstruction).trim()}\n`
                  : "") +
                `\nHồ sơ khách hàng thực tế:\n${JSON.stringify(customer || {}, null, 2)}\n\n` +
                (cleanServices.length > 0
                  ? `Danh mục dịch vụ VNPT có thể chào bán thêm: ${cleanServices.join(", ")}\n`
                  : "") +
                (cleanQuotes.length > 0
                  ? `Các gói cước tham khảo từ Báo giá:\n${cleanQuotes
                      .map(
                        (q) =>
                          `- [${q.serviceName || "VNPT"}] ${q.packageName} (${q.cycleMonths} tháng): ${q.feePreTax}đ trước thuế`
                      )
                      .join("\n")}`
                  : ""),
            },
          ],
        },
        {
          systemInstruction:
            "Bạn là chuyên viên chăm sóc khách hàng doanh nghiệp & kinh doanh dịch vụ số VNPT tại Việt Nam.\n" +
            "Nhiệm vụ: Soạn 3 phương án tin nhắn Zalo thực tế, tự nhiên, lịch sự, đúng nghiệp vụ dựa trên đúng thông tin hợp đồng / hóa đơn / công nợ / ngày hết hạn của khách hàng.\n" +
            "Quy tắc bắt buộc:\n" +
            "1. Tuyệt đối dùng đúng tên khách hàng, MST, tên dịch vụ, mã thuê bao, số hóa đơn, số tiền thực tế được cung cấp (không tự bịa số tiền hay ngày tháng).\n" +
            "2. variants: Trả về 3 mẫu tin nhắn sẵn sàng copy gửi Zalo ngay:\n" +
            "   - Mẫu 1: 'Chuẩn chuyên nghiệp' (đầy đủ thông tin mã TB/MST/hóa đơn/hạn).\n" +
            "   - Mẫu 2: 'Ngắn gọn Zalo' (3-4 dòng súc tích để khách đọc nhanh trên điện thoại).\n" +
            "   - Mẫu 3: 'Chăm sóc & Gợi ý nâng cấp/bán chéo' (lồng ghép khéo léo gói cước hoặc dịch vụ bổ sung VNPT phù hợp).\n" +
            "3. crossSellSuggestions: Đề xuất 2-3 dịch vụ VNPT bổ sung phù hợp nhất với khách hàng này (VD: khách đang có VNPT-CA thì gợi ý Hóa đơn điện tử, BHXH, Biên lai điện tử, SmartCA...), nêu rõ lý do ngắn gọn và gói tham khảo.\n" +
            "4. callTip: 1 lời khuyên ngắn về thời điểm/cách chốt nhanh qua điện thoại hoặc Zalo.",
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              variants: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    label: { type: Type.STRING },
                    message: { type: Type.STRING },
                  },
                  required: ["label", "message"],
                },
              },
              crossSellSuggestions: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    serviceName: { type: Type.STRING },
                    recommendedPackage: { type: Type.STRING },
                    reason: { type: Type.STRING },
                    estimatedFeePreTax: { type: Type.NUMBER },
                  },
                  required: ["serviceName", "reason"],
                },
              },
              callTip: { type: Type.STRING },
            },
            required: ["variants", "crossSellSuggestions", "callTip"],
          },
        }
      );

      const rawText = (response.text || "{}").trim();
      let parsed: {
        variants?: Array<{ label?: string; message?: string }>;
        crossSellSuggestions?: Array<{
          serviceName?: string;
          recommendedPackage?: string;
          reason?: string;
          estimatedFeePreTax?: number;
        }>;
        callTip?: string;
      } = {};
      try {
        parsed = JSON.parse(rawText) as typeof parsed;
      } catch {
        parsed = {};
      }

      res.json({
        variants: (Array.isArray(parsed.variants) ? parsed.variants : [])
          .map((v) => ({
            label: String(v?.label || "Mẫu tin nhắn").trim(),
            message: String(v?.message || "").trim(),
          }))
          .filter((v) => v.message)
          .slice(0, 3),
        crossSellSuggestions: (Array.isArray(parsed.crossSellSuggestions)
          ? parsed.crossSellSuggestions
          : []
        )
          .map((s) => ({
            serviceName: String(s?.serviceName || "").trim(),
            recommendedPackage: String(s?.recommendedPackage || "").trim(),
            reason: String(s?.reason || "").trim(),
            estimatedFeePreTax: Math.max(0, Math.round(Number(s?.estimatedFeePreTax) || 0)),
          }))
          .filter((s) => s.serviceName && s.reason)
          .slice(0, 3),
        callTip: String(parsed.callTip || "").trim(),
      });
    } catch (err: unknown) {
      sendGeminiErrorResponse(res, err, "Không thể soạn tin nhắn Zalo bằng AI");
    }
  });

  app.post("/api/ai/quote-advisor", async (req, res) => {
    try {
      const ai = getGeminiClient();
      if (!ai) {
        res.status(503).json({
          error: "Chưa cấu hình GEMINI_API_KEY trên máy chủ để tư vấn báo giá bằng AI.",
        });
        return;
      }

      const {
        customerNeed,
        customerSegment,
        customerName,
        taxId,
        availableServices,
        quotePackages,
      } = (req.body || {}) as {
        customerNeed?: string;
        customerSegment?: string;
        customerName?: string;
        taxId?: string;
        availableServices?: string[];
        quotePackages?: Array<{
          quoteName?: string;
          serviceName?: string;
          packageName?: string;
          cycleMonths?: number;
          feePreTax?: number;
          equipmentFee?: number;
          equipmentQty?: number;
          note?: string;
        }>;
      };

      const cleanNeed = String(customerNeed || "").trim().slice(0, 4000);
      if (!cleanNeed) {
        res.status(400).json({
          error: "Vui lòng mô tả nhu cầu của khách hàng để AI tư vấn gói cước và lập báo giá.",
        });
        return;
      }

      const cleanServices = Array.isArray(availableServices)
        ? availableServices.map((s) => String(s || "").trim()).filter(Boolean).slice(0, 80)
        : [];
      const cleanQuotes = Array.isArray(quotePackages)
        ? quotePackages
            .filter((q) => q && q.packageName)
            .slice(0, 80)
            .map((q) => ({
              quoteName: String(q.quoteName || "").trim(),
              serviceName: String(q.serviceName || "").trim(),
              packageName: String(q.packageName || "").trim(),
              cycleMonths: Math.max(0, Math.round(Number(q.cycleMonths) || 0)),
              feePreTax: Math.max(0, Math.round(Number(q.feePreTax) || 0)),
              equipmentFee: Math.max(0, Math.round(Number(q.equipmentFee) || 0)),
              equipmentQty: Math.max(0, Math.round(Number(q.equipmentQty) || 0)),
              note: String(q.note || "").trim(),
            }))
        : [];

      const response = await generateOcrWithFallback(
        ai,
        {
          parts: [
            {
              text:
                `Loại hình khách hàng: ${String(customerSegment || "Doanh nghiệp").trim()}\n` +
                (customerName ? `Tên khách hàng: ${String(customerName).trim()}\n` : "") +
                (taxId ? `MST/CCCD: ${String(taxId).trim()}\n` : "") +
                `Nhu cầu chi tiết khách hàng hỏi:\n---\n${cleanNeed}\n---\n\n` +
                (cleanServices.length > 0
                  ? `Danh mục dịch vụ VNPT hiện có trong hệ thống (ưu tiên khớp đúng tên): ${cleanServices.join(", ")}\n\n`
                  : "") +
                (cleanQuotes.length > 0
                  ? `Kho bảng giá đã tải lên (${cleanQuotes.length} gói):\n${cleanQuotes
                      .map(
                        (q, idx) =>
                          `${idx + 1}. [${q.serviceName || "Chung"}] ${q.packageName} | ${
                            q.cycleMonths > 0 ? `${q.cycleMonths} tháng` : "Theo gói"
                          } | Phí DV trước thuế: ${q.feePreTax}đ${
                            q.equipmentFee > 0 ? ` | Thiết bị: ${q.equipmentFee}đ (SL ${q.equipmentQty || 1})` : ""
                          }${q.note ? ` | ${q.note}` : ""}`
                      )
                      .join("\n")}`
                  : "Chưa có file bảng giá tải lên — hãy tư vấn gói tiêu chuẩn VNPT hợp lý và ghi rõ để nhân viên kiểm tra lại đơn giá chính thức."),
            },
          ],
        },
        {
          systemInstruction:
            "Bạn là chuyên gia tư vấn giải pháp & báo giá dịch vụ VNPT (VNPT-CA, SmartCA, Hóa đơn điện tử VNPT-Invoice, BHXH, Biên lai điện tử, Học bạ điện tử, Phần mềm kế toán, Hóa đơn từ máy tính tiền...).\n" +
            "Nhiệm vụ: Đọc nhu cầu khách hàng và đối chiếu với Kho bảng giá đã tải lên để đề xuất 2–3 phương án gói cước tối ưu + soạn sẵn tin nhắn báo giá gửi Zalo.\n" +
            "Quy tắc bắt buộc:\n" +
            "1. needSummary: Tóm tắt ngắn gọn 1-2 câu nhu cầu cốt lõi & số lượng ước tính.\n" +
            "2. plans: Đề xuất 2-3 phương án (VD: 'Phương án Tiết kiệm', 'Phương án Khuyên dùng', 'Phương án Dài hạn 3 năm'). Mỗi phương án gồm:\n" +
            "   - planName, badge ('Tiết kiệm' | 'Khuyên dùng' | 'Trọn gói'), summary (lợi ích ngắn gọn)\n" +
            "   - services: mảng tên dịch vụ khớp đúng danh mục hệ thống\n" +
            "   - packageName: tên gói tổng hợp hoặc gói chính (ưu tiên khớp từ Kho bảng giá)\n" +
            "   - cycleMonths: chu kỳ (12, 24, 36, 0 nếu theo số lượng)\n" +
            "   - serviceQty: số lượng dịch vụ (mặc định 1)\n" +
            "   - feePreTax: tổng phí dịch vụ trước thuế (VNĐ, ưu tiên lấy đúng từ Kho bảng giá nếu có)\n" +
            "   - equipmentFee: phí thiết bị / USB Token trước thuế (0 nếu không có)\n" +
            "   - equipmentQty: số lượng thiết bị\n" +
            "   - priceSourceNote: ghi rõ giá lấy theo bảng giá đã tải lên hay giá tham khảo cần rà lại.\n" +
            `3. zaloQuoteMessage: Tin nhắn báo giá chuyên nghiệp, trình bày đẹp bằng text thuần sẵn sàng copy gửi Zalo cho khách (gồm bảng kê phương án, đơn giá trước thuế, VAT ${
              new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' }).format(new Date()) >=
              '2027-01-01'
                ? '10'
                : '8'
            }%, tổng thanh toán, hồ sơ cần chuẩn bị).`,
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              needSummary: { type: Type.STRING },
              plans: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    planName: { type: Type.STRING },
                    badge: { type: Type.STRING },
                    summary: { type: Type.STRING },
                    services: {
                      type: Type.ARRAY,
                      items: { type: Type.STRING },
                    },
                    packageName: { type: Type.STRING },
                    cycleMonths: { type: Type.INTEGER },
                    serviceQty: { type: Type.INTEGER },
                    feePreTax: { type: Type.NUMBER },
                    equipmentFee: { type: Type.NUMBER },
                    equipmentQty: { type: Type.INTEGER },
                    priceSourceNote: { type: Type.STRING },
                  },
                  required: [
                    "planName",
                    "summary",
                    "services",
                    "packageName",
                    "cycleMonths",
                    "feePreTax",
                  ],
                },
              },
              zaloQuoteMessage: { type: Type.STRING },
            },
            required: ["needSummary", "plans", "zaloQuoteMessage"],
          },
        }
      );

      const rawText = (response.text || "{}").trim();
      let parsed: {
        needSummary?: string;
        plans?: Array<{
          planName?: string;
          badge?: string;
          summary?: string;
          services?: string[];
          packageName?: string;
          cycleMonths?: number;
          serviceQty?: number;
          feePreTax?: number;
          equipmentFee?: number;
          equipmentQty?: number;
          priceSourceNote?: string;
        }>;
        zaloQuoteMessage?: string;
      } = {};
      try {
        parsed = JSON.parse(rawText) as typeof parsed;
      } catch {
        parsed = {};
      }

      const plans = (Array.isArray(parsed.plans) ? parsed.plans : [])
        .map((p) => {
          const svcs = (Array.isArray(p?.services) ? p.services : [])
            .map((s) => String(s || "").trim())
            .filter(Boolean)
            .map(
              (s) =>
                cleanServices.find((avail) => avail.toLowerCase() === s.toLowerCase()) ||
                cleanServices.find(
                  (avail) =>
                    avail.toLowerCase().includes(s.toLowerCase()) ||
                    s.toLowerCase().includes(avail.toLowerCase())
                ) ||
                s
            );
          return {
            planName: String(p?.planName || "Phương án đề xuất").trim(),
            badge: String(p?.badge || "Đề xuất").trim(),
            summary: String(p?.summary || "").trim(),
            services: Array.from(new Set(svcs)),
            packageName: String(p?.packageName || "").trim(),
            cycleMonths: Math.max(0, Math.round(Number(p?.cycleMonths) || 0)),
            serviceQty: Math.max(1, Math.round(Number(p?.serviceQty) || 1)),
            feePreTax: Math.max(0, Math.round(Number(p?.feePreTax) || 0)),
            equipmentFee: Math.max(0, Math.round(Number(p?.equipmentFee) || 0)),
            equipmentQty: Math.max(0, Math.round(Number(p?.equipmentQty) || 0)),
            priceSourceNote: String(p?.priceSourceNote || "").trim(),
          };
        })
        .filter((p) => p.planName && p.packageName)
        .slice(0, 3);

      res.json({
        needSummary: String(parsed.needSummary || "").trim(),
        plans,
        zaloQuoteMessage: String(parsed.zaloQuoteMessage || "").trim(),
      });
    } catch (err: unknown) {
      sendGeminiErrorResponse(res, err, "Không thể tư vấn gói cước & báo giá AI");
    }
  });

  app.post("/api/ai/reconcile-payments", async (req, res) => {
    try {
      const ai = getGeminiClient();
      if (!ai) {
        res.status(503).json({
          error: "Chưa cấu hình GEMINI_API_KEY trên máy chủ để đối soát chuyển khoản bằng AI.",
        });
        return;
      }

      const { statementText, images, unpaidRecords } = (req.body || {}) as {
        statementText?: string;
        images?: Array<{ dataUrl?: string; mimeType?: string; name?: string }>;
        unpaidRecords?: Array<{
          id?: string;
          customerName?: string;
          taxId?: string;
          service?: string;
          contractDate?: string;
          invoiceNo?: string;
          invoiceDate?: string;
          paymentCode?: string;
          subscriberCode?: string;
          feePreTax?: number;
          feeAfterTax?: number;
        }>;
      };

      const cleanText = String(statementText || "").trim().slice(0, 60000);
      const cleanImages = (Array.isArray(images) ? images : []).slice(0, 5);
      const cleanUnpaid = (Array.isArray(unpaidRecords) ? unpaidRecords : [])
        .filter((r) => r && r.id)
        .slice(0, 180)
        .map((r) => ({
          id: String(r.id || "").trim(),
          customerName: String(r.customerName || "").trim(),
          taxId: String(r.taxId || "").trim(),
          service: String(r.service || "").trim(),
          contractDate: String(r.contractDate || "").trim(),
          invoiceNo: String(r.invoiceNo || "").trim(),
          invoiceDate: String(r.invoiceDate || "").trim(),
          paymentCode: String(r.paymentCode || "").trim(),
          subscriberCode: String(r.subscriberCode || "").trim(),
          feePreTax: Math.max(0, Math.round(Number(r.feePreTax) || 0)),
          feeAfterTax: Math.max(0, Math.round(Number(r.feeAfterTax) || 0)),
        }));

      if (!cleanText && cleanImages.length === 0) {
        res.status(400).json({
          error: "Vui lòng dán nội dung sao kê/SMS ngân hàng hoặc tải lên ảnh Ủy nhiệm chi để đối soát.",
        });
        return;
      }

      const parts: Array<{ inlineData?: { mimeType: string; data: string }; text?: string }> = [];
      for (const img of cleanImages) {
        const parsedImg = parseDataUrl(img?.dataUrl || "", img?.mimeType || "image/jpeg");
        if (parsedImg && parsedImg.base64Data) {
          const normalizedMime =
            parsedImg.mimeType === "image/jpg" ? "image/jpeg" : parsedImg.mimeType;
          parts.push({
            inlineData: {
              mimeType: normalizedMime,
              data: parsedImg.base64Data,
            },
          });
        }
      }

      parts.push({
        text:
          `DANH SÁCH HỒ SƠ CÔNG VIỆC CHƯA GHI NHẬN THANH TOÁN (${cleanUnpaid.length} hồ sơ):\n` +
          `${JSON.stringify(cleanUnpaid)}\n\n` +
          (cleanText
            ? `NỘI DUNG SAO KÊ / BIẾN ĐỘNG SỐ DƯ NGÂN HÀNG:\n---\n${cleanText}\n---`
            : "Hãy đọc tất cả các ảnh chuyển khoản / Ủy nhiệm chi đính kèm và đối chiếu với danh sách hồ sơ chưa thanh toán ở trên."),
      });

      const response = await generateOcrWithFallback(
        ai,
        { parts },
        {
          systemInstruction:
            "Bạn là chuyên viên kế toán đối soát công nợ & sao kê ngân hàng của VNPT.\n" +
            "Nhiệm vụ: Đọc các giao dịch tiền vào từ SMS/sao kê ngân hàng hoặc ảnh chụp màn hình chuyển khoản / Ủy nhiệm chi, rồi ghép từng giao dịch với đúng `id` hồ sơ công việc chưa thanh toán.\n" +
            "Quy tắc bắt buộc:\n" +
            "1. Chỉ trích xuất các giao dịch tiền vào / thanh toán dịch vụ có thật trong ảnh hoặc văn bản.\n" +
            "2. Với mỗi giao dịch, đối chiếu theo thứ tự ưu tiên: (a) Mã thanh toán / Mã thuê bao / Số hóa đơn / MST xuất hiện trong nội dung CK, (b) Tên khách hàng (kể cả viết tắt / không dấu), (c) Số tiền khớp với `feeAfterTax` (sau VAT) hoặc `feePreTax` (trước VAT).\n" +
            "3. transferDate: Ngày giao dịch chuẩn 'YYYY-MM-DD' (nếu thiếu năm thì suy luận theo ngữ cảnh, nếu không rõ ngày để '').\n" +
            "4. confidence: 'HIGH' nếu khớp cả số tiền và tên/mã đối soát; 'MEDIUM' nếu khớp số tiền hoặc tên gần đúng; 'LOW' nếu chỉ đoán hoặc chưa khớp hồ sơ nào.\n" +
            "5. matchedRecordId: PHẢI là `id` có thật trong danh sách `unpaidRecords` gửi lên, hoặc '' nếu không khớp hồ sơ nào.\n" +
            "6. summary: 1 câu tóm tắt kết quả đối soát.",
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              summary: { type: Type.STRING },
              matches: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    transferDate: { type: Type.STRING },
                    amount: { type: Type.NUMBER },
                    payerName: { type: Type.STRING },
                    description: { type: Type.STRING },
                    matchedRecordId: { type: Type.STRING },
                    confidence: { type: Type.STRING },
                    matchReason: { type: Type.STRING },
                  },
                  required: ["amount", "description", "matchedRecordId", "confidence", "matchReason"],
                },
              },
            },
            required: ["summary", "matches"],
          },
        }
      );

      const rawText = (response.text || "{}").trim();
      let parsed: {
        summary?: string;
        matches?: Array<{
          transferDate?: string;
          amount?: number;
          payerName?: string;
          description?: string;
          matchedRecordId?: string;
          confidence?: string;
          matchReason?: string;
        }>;
      } = {};
      try {
        parsed = JSON.parse(rawText) as typeof parsed;
      } catch {
        parsed = {};
      }

      const validIds = new Set(cleanUnpaid.map((r) => r.id));
      const matches = (Array.isArray(parsed.matches) ? parsed.matches : [])
        .map((m, idx) => {
          const recId = String(m?.matchedRecordId || "").trim();
          const rawConf = String(m?.confidence || "").trim().toUpperCase();
          const confidence =
            rawConf === "HIGH" || rawConf === "MEDIUM" ? rawConf : "LOW";
          return {
            id: `tx_${Date.now()}_${idx}`,
            transferDate: String(m?.transferDate || "").trim(),
            amount: Math.max(0, Math.round(Number(m?.amount) || 0)),
            payerName: String(m?.payerName || "").trim(),
            description: String(m?.description || "").trim(),
            matchedRecordId: validIds.has(recId) ? recId : "",
            confidence: (validIds.has(recId) ? confidence : "LOW") as "HIGH" | "MEDIUM" | "LOW",
            matchReason: String(m?.matchReason || "").trim(),
          };
        })
        .filter((m) => m.amount > 0 || m.description)
        .slice(0, 50);

      res.json({
        summary: String(parsed.summary || "").trim(),
        matches,
      });
    } catch (err: unknown) {
      sendGeminiErrorResponse(res, err, "Không thể đối soát chuyển khoản bằng AI");
    }
  });

  app.post("/api/ai/kpi-action-plan", async (req, res) => {
    try {
      const ai = getGeminiClient();
      if (!ai) {
        res.status(503).json({
          error: "Chưa cấu hình GEMINI_API_KEY trên máy chủ để lập kế hoạch KPI bằng AI.",
        });
        return;
      }

      const { reportStyle, contextSnapshot, senderName } = (req.body || {}) as {
        reportStyle?: string;
        contextSnapshot?: Record<string, unknown>;
        senderName?: string;
      };

      const snapshotJson = JSON.stringify(contextSnapshot || {}).slice(0, 90000);
      const response = await generateOcrWithFallback(
        ai,
        {
          parts: [
            {
              text:
                `Phong cách báo cáo: ${String(reportStyle || "WEEKLY_ZALO").trim()}\n` +
                `Nhân sự báo cáo: ${String(senderName || "Chuyên viên kinh doanh VNPT").trim()}\n\n` +
                `DỮ LIỆU KPI & HỒ SƠ THỰC TẾ:\n${snapshotJson}`,
            },
          ],
        },
        {
          systemInstruction:
            "Bạn là Trưởng nhóm Kinh doanh dịch vụ số VNPT kiêm trợ lý phân tích hiệu suất KPI.\n" +
            "Nhiệm vụ: Dựa hoàn toàn trên số liệu thực tế trong `contextSnapshot`, hãy lập (1) Bản báo cáo kết quả kinh doanh gửi nhóm Zalo/lãnh đạo, và (2) Kế hoạch hành động cụ thể ưu tiên các khách hàng/hợp đồng có thật để tăng doanh thu, xuất hóa đơn, thu tiền và tái ký gia hạn.\n" +
            "Quy tắc bắt buộc:\n" +
            "1. executiveSummary: Nhận xét ngắn 2-3 câu về tiến độ chỉ tiêu KPI, điểm mạnh dịch vụ và điểm nghẽn (công nợ/chưa hóa đơn/hết hạn).\n" +
            "2. zaloReportText: Mẫu báo cáo chuẩn gửi nhóm Zalo công việc (rõ ràng bằng văn bản thuần có số liệu thực tế: Số HĐ, Doanh thu trước thuế, % đạt chỉ tiêu, Đã thu / Chưa hóa đơn / Công nợ, Kế hoạch tuần tới).\n" +
            "3. actionItems: Liệt kê 4-6 đầu việc cụ thể cần làm ngay (priority: 'HIGH' | 'MEDIUM' | 'LOW', category: 'RENEWAL' | 'COLLECTION' | 'BILLING' | 'UPSELL', title, detail, targetValueText, recordIds tham chiếu từ recordsCompact/expiringRenewals).",
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              executiveSummary: { type: Type.STRING },
              zaloReportText: { type: Type.STRING },
              actionItems: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    priority: { type: Type.STRING },
                    category: { type: Type.STRING },
                    title: { type: Type.STRING },
                    detail: { type: Type.STRING },
                    targetValueText: { type: Type.STRING },
                    recordIds: {
                      type: Type.ARRAY,
                      items: { type: Type.STRING },
                    },
                  },
                  required: ["priority", "category", "title", "detail", "recordIds"],
                },
              },
            },
            required: ["executiveSummary", "zaloReportText", "actionItems"],
          },
        }
      );

      const rawText = (response.text || "{}").trim();
      let parsed: {
        executiveSummary?: string;
        zaloReportText?: string;
        actionItems?: Array<{
          priority?: string;
          category?: string;
          title?: string;
          detail?: string;
          targetValueText?: string;
          recordIds?: string[];
        }>;
      } = {};
      try {
        parsed = JSON.parse(rawText) as typeof parsed;
      } catch {
        parsed = {};
      }

      res.json({
        executiveSummary: String(parsed.executiveSummary || "").trim(),
        zaloReportText: String(parsed.zaloReportText || "").trim(),
        actionItems: (Array.isArray(parsed.actionItems) ? parsed.actionItems : [])
          .slice(0, 8)
          .map((a) => ({
            priority: (
              String(a?.priority || "").toUpperCase() === "HIGH"
                ? "HIGH"
                : String(a?.priority || "").toUpperCase() === "LOW"
                ? "LOW"
                : "MEDIUM"
            ) as "HIGH" | "MEDIUM" | "LOW",
            category: String(a?.category || "UPSELL").trim().toUpperCase(),
            title: String(a?.title || "").trim(),
            detail: String(a?.detail || "").trim(),
            targetValueText: String(a?.targetValueText || "").trim(),
            recordIds: (Array.isArray(a?.recordIds) ? a.recordIds : [])
              .map((id) => String(id || "").trim())
              .filter(Boolean)
              .slice(0, 10),
          }))
          .filter((a) => a.title && a.detail),
      });
    } catch (err: unknown) {
      sendGeminiErrorResponse(res, err, "Không thể lập báo cáo & kế hoạch KPI bằng AI");
    }
  });

  app.post("/api/ai/template-auto-tag", async (req, res) => {
    try {
      const ai = getGeminiClient();
      if (!ai) {
        res.status(503).json({
          error:
            "Chưa cấu hình GEMINI_API_KEY trên máy chủ để tự động gắn biến trộn Word bằng AI.",
        });
        return;
      }

      const { templateName, docKind, serviceName, availableServices, slots, tagCatalog } = (req.body || {}) as {
        templateName?: string;
        docKind?: string;
        serviceName?: string;
        availableServices?: string[];
        slots?: Array<{
          slotId?: string;
          text?: string;
          contextHint?: string;
          isEmptyCell?: boolean;
          alreadyHasTags?: boolean;
        }>;
        tagCatalog?: Array<{
          tag?: string;
          label?: string;
          example?: string;
        }>;
      };

      const rawSlots = Array.isArray(slots) ? slots.slice(0, 450) : [];
      const rawCatalog = Array.isArray(tagCatalog) ? tagCatalog.slice(0, 140) : [];
      const cleanServices = Array.isArray(availableServices)
        ? availableServices.map((s) => String(s || "").trim()).filter(Boolean).slice(0, 80)
        : [];

      if (rawSlots.length === 0) {
        res.status(400).json({
          error: "Không trích xuất được dòng văn bản hay ô bảng nào từ file Word (.docx).",
        });
        return;
      }
      if (rawCatalog.length === 0) {
        res.status(400).json({
          error: "Thiếu danh sách mã biến chuẩn để đối chiếu.",
        });
        return;
      }

      const slotMap = new Map<
        string,
        {
          slotId: string;
          text: string;
          contextHint: string;
          isEmptyCell: boolean;
          alreadyHasTags: boolean;
        }
      >();
      const cleanSlots = rawSlots
        .map((s) => {
          const slotId = String(s?.slotId || "").trim();
          if (!slotId) return null;
          const item = {
            slotId,
            text: String(s?.text || "").slice(0, 500),
            contextHint: String(s?.contextHint || "").trim().slice(0, 180),
            isEmptyCell: Boolean(s?.isEmptyCell),
            alreadyHasTags: Boolean(s?.alreadyHasTags),
          };
          slotMap.set(slotId, item);
          return item;
        })
        .filter((s): s is NonNullable<typeof s> => Boolean(s));

      const allowedTags = new Map<string, string>();
      const catalogLines: string[] = [];
      for (const item of rawCatalog) {
        const rawTag = String(item?.tag || "").trim();
        if (!rawTag || rawTag.startsWith("{#") || rawTag.startsWith("{/")) continue;
        const normalizedTag =
          rawTag.startsWith("{") && rawTag.endsWith("}") ? rawTag : `{${rawTag.replace(/[{}]/g, "")}}`;
        allowedTags.set(normalizedTag.toLowerCase(), normalizedTag);
        catalogLines.push(
          `${normalizedTag} : ${String(item?.label || "").trim()} (VD: ${String(
            item?.example || ""
          ).trim()})`
        );
      }

      const slotLines = cleanSlots
        .map((s) => {
          const flags: string[] = [];
          if (s.isEmptyCell) flags.push("Ô_BẢNG_TRỐNG");
          if (s.alreadyHasTags) flags.push("ĐÃ_CÓ_BIẾN");
          if (s.contextHint) flags.push(s.contextHint);
          const meta = flags.length > 0 ? ` [${flags.join(" | ")}]` : "";
          return `[${s.slotId}]${meta} ${s.isEmptyCell ? "(trống)" : s.text}`;
        })
        .join("\n");

      const docKindLabel =
        docKind === "DRAFT_INVOICE"
          ? "Hóa đơn GTGT nháp / Hóa đơn bán hàng mẫu"
          : docKind === "HANDOVER"
          ? "Biên bản bàn giao / nghiệm thu"
          : docKind === "LIQUIDATION"
          ? "Biên bản thanh lý hợp đồng"
          : docKind === "APPENDIX"
          ? "Phụ lục gia hạn / bổ sung"
          : docKind === "CONTRACT"
          ? "Hợp đồng cung cấp dịch vụ"
          : "Tự nhận diện theo nội dung file Word";

      const response = await generateOcrWithFallback(
        ai,
        {
          parts: [
            {
              text:
                `Tên file/mẫu Word: "${String(templateName || "MauHopDong.docx").trim()}"\n` +
                `Loại văn bản gợi ý: ${docKindLabel} | Dịch vụ gợi ý: ${String(
                  serviceName || "Tự nhận diện"
                ).trim()}\n` +
                (cleanServices.length > 0
                  ? `Danh sách dịch vụ VNPT trong hệ thống (ưu tiên khớp tên): ${cleanServices.join(", ")}\n`
                  : "") +
                `\nDANH MỤC MÃ BIẾN HỢP LỆ (CHỈ ĐƯỢC CHỌN TRONG DANH SÁCH NÀY):\n` +
                `${catalogLines.join("\n")}\n\n` +
                `NỘI DUNG CÁC DÒNG / Ô TRONG FILE WORD (.docx):\n` +
                `${slotLines.slice(0, 65000)}`,
            },
          ],
        },
        {
          systemInstruction:
            "Bạn là chuyên gia chuẩn hóa Hợp đồng & Biên bản VNPT (Docxtemplater) tại Việt Nam.\n" +
            "Nhiệm vụ: Nhận 1 file hợp đồng/biên bản Word (.docx) của BẤT KỲ dịch vụ VNPT nào — có thể là:\n" +
            "  (A) File MẪU TRỐNG có dấu chấm `.....`, gạch dưới `_____`, ô vuông `☐` / `□`, ô bảng trống; HOẶC\n" +
            "  (B) File HỢP ĐỒNG ĐÃ ĐIỀN ĐẦY ĐỦ THÔNG TIN CỦA 1 KHÁCH HÀNG CŨ THỰC TẾ (có tên công ty cụ thể, MST cụ thể, địa chỉ, SĐT, email, người đại diện, số hợp đồng, ngày ký, gói cước, chu kỳ, đơn giá/thành tiền/VAT/tổng tiền/bằng chữ cụ thể, ô đã tích ☑ hoặc ☒).\n" +
            "Hãy bốc tách toàn bộ các chỗ trống HOẶC các giá trị cụ thể của hợp đồng đó để chuyển thành biến trộn `{...}` chuẩn nhằm tái sử dụng làm Hợp đồng mẫu!\n\n" +
            "QUY TẮC BẮT BUỘC:\n" +
            "1. CHỈ sử dụng `suggestedTag` nằm đúng trong DANH MỤC MÃ BIẾN HỢP LỆ (giữ nguyên dấu ngoặc `{...}`). Tuyệt đối không tự chế tên biến mới.\n" +
            "2. ĐỐI VỚI HỢP ĐỒNG ĐÃ ĐIỀN SẴN GIÁ TRỊ CỤ THỂ:\n" +
            "   - Bắt buộc nhận diện và trích xuất chính xác giá trị thực tế làm `targetSnippet` (VD: `CÔNG TY TNHH ABC`, `0312345678`, `Số 12 Nguyễn Trãi...`, `Nguyễn Văn A`, `Giám đốc`, `12/05/2025`, `1.800.000`, `Một triệu chín trăm bốn mươi bốn nghìn đồng`, `VNPT-CA 3 năm`, `☑`/`☒`).\n" +
            "   - Với ngày tháng năm dạng `ngày 15 tháng 03 năm 2025`, thay từng phần `15` -> `{ngay}`, `03` -> `{thang}`, `2025` -> `{nam}`, hoặc cả cụm sau `tại` -> `{ngay_thang_nam}`.\n" +
            "   - Lưu ý phân biệt số tiền dịch vụ trước thuế (`{tien_truoc_thue_so}` hoặc `{tien_truoc_thue}`), thiết bị (`{phi_thiet_bi_so}`), VAT (`{tien_vat_so}`), tổng thanh toán (`{tong_sau_thue_so}` hoặc `{tong_sau_thue}`), bằng chữ (`{tien_bang_chu}`). Dùng biến đuôi `_so` nếu dòng gốc đã có sẵn chữ `đồng`/`VNĐ` ở ngay sau số tiền.\n" +
            "3. PHÂN BIỆT RÕ BÊN A (Khách hàng) vs BÊN B (VNPT) vs ĐẦU MỐI BÀN GIAO:\n" +
            "   - Khu vực BÊN A / Khách hàng / Tổ chức sử dụng: `{ten_khach_hang}` (hoặc `{ten_khach_hang_hoa}` nếu dòng đang viết IN HOA ở tiêu đề/ký tên), `{mst}`, `{dia_chi}`, `{nguoi_dai_dien}`, `{chuc_vu}`, `{cccd_dai_dien}`, `{ngay_cap_cccd}`, `{noi_cap_cccd}`, `{sdt_kh}`, `{email_kh}`, `{website_kh}`, `{stk_kh}`, `{ngan_hang_kh}`, `{so_dkdn}`, `{giay_uy_quyen}`.\n" +
            "   - Khu vực Đầu mối bàn giao / Cán bộ sử dụng: `{ten_dau_moi}`, `{chuc_vu_dau_moi}`, `{cccd_dau_moi}`, `{ngay_cap_cccd_dau_moi}`, `{sdt_dau_moi}`, `{email_dau_moi}`.\n" +
            "   - Khu vực BÊN B (VNPT): Nếu thông tin VNPT là thông tin đại diện/chức vụ/nhân viên/địa chỉ đơn vị VNPT cụ thể hoặc chỗ `....` muốn biến hóa theo cấu hình tài khoản, gắn `{don_vi}`, `{noi_lam_viec}`, `{nguoi_ky_b}`, `{chuc_vu_ky_b}`, `{nguoi_lap}`, `{ma_nv}`, `{sdt_nv}`. Giữ nguyên thông tin pháp lý cố định của VNPT nếu không cần đổi (nhưng nếu là tên chuyên viên/giám đốc chi nhánh cụ thể hoặc chỗ chấm trống thì nên gắn biến).\n" +
            "4. XỬ LÝ NHIỀU VỊ TRÍ TRÊN CÙNG 1 DÒNG:\n" +
            "   - Đặt `actionType` = 'REPLACE_TEXT'. `targetSnippet` CHỈ LÀ ĐOẠN GIÁ TRỊ/DẤU CHẤM/Ô VUÔNG CẦN THAY (KHÔNG bao gồm nhãn đứng trước như `Mã số thuế:` hay `Địa chỉ:`).\n" +
            "   - `anchorText` là đoạn ngắn trích nguyên văn từ dòng đó chứa cả nhãn + `targetSnippet` để định vị chính xác.\n" +
            "5. Ô BẢNG TRỐNG `[Ô_BẢNG_TRỐNG]`: đặt `actionType` = 'FILL_EMPTY', `anchorText` = '', `targetSnippet` = ''.\n" +
            "6. Bỏ qua các vị trí `[ĐÃ_CÓ_BIẾN]` đã có sẵn `{...}` cho trường đó.\n" +
            "7. Tự nhận diện metadata mẫu hợp đồng:\n" +
            "   - `detectedServiceName`: Khớp đúng 1 tên trong Danh sách dịch vụ VNPT nếu tài liệu nói rõ về dịch vụ đó (VD: `VNPT-CA (Chữ ký số)`, `VNPT-Invoice (Hóa đơn điện tử)`, `VNPT-BHXH (Bảo hiểm xã hội)`...), nếu dùng chung nhiều dịch vụ trả `'ALL'`.\n" +
            "   - `detectedDocKind`: Trả đúng 1 trong 5 mã `'CONTRACT'`, `'HANDOVER'`, `'LIQUIDATION'`, `'APPENDIX'`, `'DRAFT_INVOICE'` (chọn `'DRAFT_INVOICE'` nếu là hóa đơn GTGT/hóa đơn bán hàng/biên lai mẫu).\n" +
            "   - Nếu là Hóa đơn GTGT/Hóa đơn nháp, ưu tiên gắn các biến hóa đơn (`{mau_so_hoa_don}`, `{ky_hieu_hoa_don}`, `{so_hoa_don_nhap}`, `{ngay_hd}`, `{thang_hd}`, `{nam_hd}`, `{hinh_thuc_thanh_toan}`, `{ten_don_vi_ban}`, `{mst_don_vi_ban}`, `{dia_chi_don_vi_ban}`, `{ten_nguoi_mua_hang}`, `{ten_don_vi_mua}`, `{mst_nguoi_mua}`, `{dia_chi_nguoi_mua}`, `{stk_nguoi_mua}`, `{tong_tien_hang_so}`, `{thue_suat_gtgt}`, `{tien_thue_gtgt_so}`, `{tong_tien_thanh_toan_so}`, `{tien_bang_chu}`).\n" +
            "   - `suggestedTemplateName`: Đặt tên mẫu gọn đẹp bằng tiếng Việt (VD: `Mẫu Hợp đồng VNPT-CA (Chuẩn biến trộn)` hoặc `Mẫu Hóa đơn GTGT VNPT (Nháp)`).\n" +
            "   - `templateSummary`: 1-2 câu tiếng Việt tóm tắt dạng tài liệu (mẫu trống hay đã điền), loại chứng từ nhận diện và số biến đã tách.",
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              templateSummary: { type: Type.STRING },
              detectedServiceName: { type: Type.STRING },
              detectedDocKind: { type: Type.STRING },
              suggestedTemplateName: { type: Type.STRING },
              mappings: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    slotId: { type: Type.STRING },
                    actionType: { type: Type.STRING },
                    anchorText: { type: Type.STRING },
                    targetSnippet: { type: Type.STRING },
                    suggestedTag: { type: Type.STRING },
                    confidence: { type: Type.STRING },
                    reason: { type: Type.STRING },
                  },
                  required: [
                    "slotId",
                    "actionType",
                    "anchorText",
                    "targetSnippet",
                    "suggestedTag",
                    "confidence",
                    "reason",
                  ],
                },
              },
            },
            required: [
              "templateSummary",
              "detectedServiceName",
              "detectedDocKind",
              "suggestedTemplateName",
              "mappings",
            ],
          },
        },
        { firstTimeoutMs: 24000, retryTimeoutMs: 24000, preferFastFirst: true, maxOutputTokens: 16384 }
      );

      const rawText = (response.text || "{}").trim();
      const parsed = parseJsonWithTruncatedBlocksRecovery(rawText) as {
        templateSummary?: string;
        detectedServiceName?: string;
        detectedDocKind?: string;
        suggestedTemplateName?: string;
        mappings?: Array<{
          slotId?: string;
          actionType?: string;
          anchorText?: string;
          targetSnippet?: string;
          suggestedTag?: string;
          confidence?: string;
          reason?: string;
        }>;
      };

      const rawKind = String(parsed.detectedDocKind || docKind || "CONTRACT")
        .trim()
        .toUpperCase();
      const detectedDocKind:
        | "CONTRACT"
        | "HANDOVER"
        | "LIQUIDATION"
        | "APPENDIX"
        | "DRAFT_INVOICE" =
        rawKind === "DRAFT_INVOICE"
          ? "DRAFT_INVOICE"
          : rawKind === "HANDOVER"
          ? "HANDOVER"
          : rawKind === "LIQUIDATION"
          ? "LIQUIDATION"
          : rawKind === "APPENDIX"
          ? "APPENDIX"
          : "CONTRACT";

      const rawSvc = String(parsed.detectedServiceName || serviceName || "ALL").trim();
      const detectedServiceName =
        rawSvc.toUpperCase() === "ALL"
          ? "ALL"
          : cleanServices.find((s) => s.toLowerCase() === rawSvc.toLowerCase()) ||
            cleanServices.find((s) => s.toLowerCase().includes(rawSvc.toLowerCase()) || rawSvc.toLowerCase().includes(s.toLowerCase())) ||
            rawSvc ||
            "ALL";

      const seenKeys = new Set<string>();
      const validMappings = (Array.isArray(parsed.mappings) ? parsed.mappings : [])
        .map((m, idx) => {
          const slotId = String(m?.slotId || "").trim();
          const slot = slotMap.get(slotId);
          if (!slot) return null;

          const rawTag = String(m?.suggestedTag || "").trim();
          const normTagKey = (
            rawTag.startsWith("{") && rawTag.endsWith("}")
              ? rawTag
              : `{${rawTag.replace(/[{}]/g, "")}}`
          ).toLowerCase();
          const canonicalTag = allowedTags.get(normTagKey);
          if (!canonicalTag) return null;

          let actionType: "REPLACE_TEXT" | "FILL_EMPTY" =
            String(m?.actionType || "").trim().toUpperCase() === "FILL_EMPTY"
              ? "FILL_EMPTY"
              : "REPLACE_TEXT";
          if (slot.isEmptyCell) {
            actionType = "FILL_EMPTY";
          }

          const targetSnippet = actionType === "FILL_EMPTY" ? "" : String(m?.targetSnippet || "");
          const anchorText = actionType === "FILL_EMPTY" ? "" : String(m?.anchorText || "");

          if (actionType === "REPLACE_TEXT" && !targetSnippet.trim()) {
            return null;
          }

          const dedupeKey = `${slotId}::${actionType}::${anchorText}::${targetSnippet}::${canonicalTag}`;
          if (seenKeys.has(dedupeKey)) return null;
          seenKeys.add(dedupeKey);

          const confidence =
            String(m?.confidence || "").trim().toUpperCase() === "MEDIUM" ? "MEDIUM" : "HIGH";

          return {
            id: `autotag_${Date.now()}_${idx}`,
            slotId,
            actionType,
            anchorText,
            targetSnippet,
            suggestedTag: canonicalTag,
            confidence: confidence as "HIGH" | "MEDIUM",
            reason: String(m?.reason || "").trim(),
          };
        })
        .filter((item): item is NonNullable<typeof item> => Boolean(item))
        .slice(0, 120);

      res.json({
        templateSummary:
          String(parsed.templateSummary || "").trim() ||
          `Đã quét ${cleanSlots.length} dòng/ô bảng và đề xuất ${validMappings.length} vị trí gắn biến trộn.`,
        detectedServiceName,
        detectedDocKind,
        suggestedTemplateName: String(parsed.suggestedTemplateName || templateName || "").trim(),
        mappings: validMappings,
      });
    } catch (err: unknown) {
      sendGeminiErrorResponse(res, err, "Không thể tự động phân tích biến trộn cho mẫu Word");
    }
  });

  app.post("/api/ai/template-convert-to-blocks", async (req, res) => {
    try {
      const ai = getGeminiClient();
      if (!ai) {
        res.status(503).json({
          error:
            "Chưa cấu hình GEMINI_API_KEY trên máy chủ để đọc và dựng mẫu hợp đồng bằng AI.",
        });
        return;
      }

      const {
        fileName,
        docKind,
        serviceName,
        availableServices,
        tagCatalog,
        extractedText,
        files,
      } = (req.body || {}) as {
        fileName?: string;
        docKind?: string;
        serviceName?: string;
        availableServices?: string[];
        tagCatalog?: Array<{ tag?: string; label?: string; example?: string }>;
        extractedText?: string;
        files?: Array<{ dataUrl?: string; mimeType?: string }>;
      };

      const cleanFileName = String(fileName || "HopDong").trim();
      const rawCatalog = Array.isArray(tagCatalog) ? tagCatalog.slice(0, 140) : [];
      const cleanServices = Array.isArray(availableServices)
        ? availableServices.map((s) => String(s || "").trim()).filter(Boolean).slice(0, 80)
        : [];
      const textBody = String(extractedText || "").trim();
      const rawFiles = Array.isArray(files) ? files.slice(0, 6) : [];

      if (rawCatalog.length === 0) {
        res.status(400).json({ error: "Thiếu danh sách mã biến chuẩn để đối chiếu." });
        return;
      }
      if (!textBody && rawFiles.length === 0) {
        res.status(400).json({
          error: "Thiếu nội dung file hợp đồng (PDF, ảnh chụp, DOC hoặc văn bản) để bốc tách.",
        });
        return;
      }

      const allowedTags = new Map<string, string>();
      const catalogLines: string[] = [];
      for (const item of rawCatalog) {
        const rawTag = String(item?.tag || "").trim();
        if (!rawTag || rawTag.startsWith("{#") || rawTag.startsWith("{/")) continue;
        const normalizedTag =
          rawTag.startsWith("{") && rawTag.endsWith("}")
            ? rawTag
            : `{${rawTag.replace(/[{}]/g, "")}}`;
        allowedTags.set(normalizedTag.toLowerCase(), normalizedTag);
        catalogLines.push(
          `${normalizedTag} : ${String(item?.label || "").trim()} (VD: ${String(
            item?.example || ""
          ).trim()})`
        );
      }

      const normalizePdfFontName = (rawName: string): string => {
        let name = String(rawName || "")
          .trim()
          .replace(/^\/+/, "")
          .replace(/^[A-Z]{6}\+/, "")
          .split("#")[0];
        if (!name) return "";
        const lower = name.toLowerCase();
        if (
          lower.includes("wingdings") ||
          lower.includes("webdings") ||
          lower === "symbol" ||
          lower.includes("zapfdingbats")
        ) {
          return "";
        }
        name = name
          .replace(
            /[-_,](Regular|Roman|Normal|Book|Light|Medium|SemiBold|DemiBold|Bold|Italic|Oblique|BoldItalic|BoldOblique|PSMT|MT|PS)$/i,
            ""
          )
          .replace(
            /[-_,](Regular|Roman|Normal|Book|Light|Medium|SemiBold|DemiBold|Bold|Italic|Oblique|MT|PS)+$/i,
            ""
          )
          .trim();

        const norm = name.toLowerCase().replace(/[\s_-]+/g, "");
        if (
          norm.startsWith("timesnewroman") ||
          norm === "times" ||
          norm.startsWith("timesroman") ||
          norm.startsWith("liberationserif") ||
          norm.startsWith("nimbusrom") ||
          norm.startsWith("tinos")
        ) {
          return "Times New Roman";
        }
        if (
          norm.startsWith("arial") ||
          norm.startsWith("liberationsans") ||
          norm.startsWith("arimo") ||
          norm.startsWith("freesans") ||
          norm.startsWith("nimbussan")
        ) {
          return "Arial";
        }
        if (norm.startsWith("helvetica")) return "Helvetica";
        if (norm.startsWith("calibri") || norm.startsWith("carlito")) return "Calibri";
        if (norm.startsWith("cambria") || norm.startsWith("caladea")) return "Cambria";
        if (norm.startsWith("tahoma")) return "Tahoma";
        if (norm.startsWith("verdana")) return "Verdana";
        if (norm.startsWith("segoeui")) return "Segoe UI";
        if (norm.startsWith("roboto")) return "Roboto";
        if (norm.startsWith("opensans")) return "Open Sans";
        if (norm.startsWith("notosans")) return "Noto Sans";
        if (norm.startsWith("notoserif")) return "Noto Serif";
        if (norm.startsWith("dejavusans")) return "DejaVu Sans";
        if (norm.startsWith("dejavuserif")) return "DejaVu Serif";
        if (norm.startsWith("courier")) return "Courier New";
        if (norm.startsWith("georgia")) return "Georgia";
        if (norm.startsWith("vnitimes")) return "VNI-Times";
        if (norm.startsWith("vntime") || norm === ".vntime") return ".VnTime";

        if (/^[A-Za-z]+$/.test(name)) {
          return name.replace(/([a-z])([A-Z])/g, "$1 $2").trim();
        }
        return name;
      };

      const extractPdfFontMetadata = (
        pdfBuffer: Buffer
      ): {
        primaryFontFamily: string | null;
        detectedFonts: Array<{ name: string; count: number }>;
      } => {
        const fontCounts = new Map<string, number>();
        const scanTextForFonts = (chunk: string) => {
          const regex = /\/(?:BaseFont|FontName)\s*\/([^\s/<>\[\]()]+)/g;
          let match: RegExpExecArray | null;
          while ((match = regex.exec(chunk)) !== null) {
            const normalized = normalizePdfFontName(match[1]);
            if (normalized) {
              fontCounts.set(normalized, (fontCounts.get(normalized) || 0) + 1);
            }
          }
        };

        try {
          const latin = pdfBuffer.toString("latin1");
          scanTextForFonts(latin);

          // Also inflate FlateDecode object streams (/ObjStm) where modern PDFs store Font objects
          let cursor = 0;
          let streamChecked = 0;
          while (streamChecked < 140) {
            const streamStart = latin.indexOf("stream", cursor);
            if (streamStart === -1) break;
            cursor = streamStart + 6;
            if (latin[cursor] === "\r" && latin[cursor + 1] === "\n") cursor += 2;
            else if (latin[cursor] === "\n" || latin[cursor] === "\r") cursor += 1;
            const streamEnd = latin.indexOf("endstream", cursor);
            if (streamEnd === -1) break;
            streamChecked += 1;
            const rawSlice = pdfBuffer.subarray(cursor, streamEnd);
            cursor = streamEnd + 9;
            if (rawSlice.length >= 6 && rawSlice.length <= 2 * 1024 * 1024) {
              try {
                const inflated = zlib.inflateSync(rawSlice);
                const inflatedStr = inflated.toString("latin1");
                if (inflatedStr.includes("BaseFont") || inflatedStr.includes("FontName")) {
                  scanTextForFonts(inflatedStr);
                }
              } catch {
                // Ignore non-deflated or image binary streams
              }
            }
          }
        } catch {
          // Non-fatal PDF inspection failure
        }

        const detectedFonts = Array.from(fontCounts.entries())
          .map(([name, count]) => ({ name, count }))
          .sort((a, b) => b.count - a.count);

        return {
          primaryFontFamily: detectedFonts[0]?.name || null,
          detectedFonts,
        };
      };

      const detectedPdfFontCounts = new Map<string, number>();
      const parts: Array<{ inlineData?: { mimeType: string; data: string }; text?: string }> = [];
      if (rawFiles.length > 0) {
        const allowedMimes = new Set([
          "application/pdf",
          "image/jpeg",
          "image/jpg",
          "image/png",
          "image/webp",
          "image/gif",
          "image/heic",
          "image/heif",
        ]);
        for (const f of rawFiles) {
          const parsed = parseDataUrl(f?.dataUrl || "", f?.mimeType || "application/pdf");
          if (!parsed || !parsed.base64Data) continue;
          const normalizedMime =
            parsed.mimeType === "image/jpg" ? "image/jpeg" : parsed.mimeType;
          if (!allowedMimes.has(normalizedMime)) {
            res.status(400).json({
              error: `Định dạng "${normalizedMime}" chưa hỗ trợ đọc trực tiếp.`,
            });
            return;
          }
          if (normalizedMime === "application/pdf") {
            const pdfMeta = extractPdfFontMetadata(Buffer.from(parsed.base64Data, "base64"));
            for (const df of pdfMeta.detectedFonts) {
              detectedPdfFontCounts.set(
                df.name,
                (detectedPdfFontCounts.get(df.name) || 0) + df.count
              );
            }
          }
          parts.push({
            inlineData: {
              mimeType: normalizedMime,
              data: parsed.base64Data,
            },
          });
        }
      }

      const sortedPdfFonts = Array.from(detectedPdfFontCounts.entries())
        .map(([name, count]) => ({ name, count }))
        .sort((a, b) => b.count - a.count);
      const pdfPrimaryFont = sortedPdfFonts[0]?.name || null;

      if (parts.length === 0 && !textBody) {
        res.status(400).json({
          error: "Dữ liệu tệp tải lên không hợp lệ hoặc bị trống.",
        });
        return;
      }

      const docKindLabel =
        docKind === "DRAFT_INVOICE"
          ? "Hóa đơn GTGT nháp / Hóa đơn bán hàng mẫu"
          : docKind === "HANDOVER"
          ? "Biên bản bàn giao / nghiệm thu"
          : docKind === "LIQUIDATION"
          ? "Biên bản thanh lý hợp đồng"
          : docKind === "APPENDIX"
          ? "Phụ lục gia hạn / bổ sung"
          : docKind === "CONTRACT"
          ? "Hợp đồng cung cấp dịch vụ"
          : "Tự nhận diện theo nội dung tài liệu";

      parts.push({
        text:
          `Tên tệp tải lên: "${cleanFileName}"\n` +
          `Loại văn bản gợi ý: ${docKindLabel} | Dịch vụ gợi ý: ${String(
            serviceName || "Tự nhận diện"
          ).trim()}\n` +
          (sortedPdfFonts.length > 0
            ? `PHÔNG CHỮ NHÚNG TRÍCH XUẤT TRỰC TIẾP TỪ FILE PDF GỐC: ${sortedPdfFonts
                .map((f) => `${f.name} (${f.count} đối tượng)`)
                .join(", ")}. BẮT BUỘC sử dụng đúng các tên font này (mặc định: ${pdfPrimaryFont}) cho defaultFontFamily và từng block/cell để không bị đổi về Times New Roman nếu gốc là Arial/Calibri/Tahoma/Roboto...\n`
            : "") +
          (cleanServices.length > 0
            ? `Danh sách dịch vụ VNPT trong hệ thống (ưu tiên khớp đúng tên): ${cleanServices.join(", ")}\n`
            : "") +
          `\nDANH MỤC MÃ BIẾN HỢP LỆ (CHỈ ĐƯỢC CHỌN TRONG DANH SÁCH NÀY):\n` +
          `${catalogLines.join("\n")}\n\n` +
          (textBody
            ? `NỘI DUNG VĂN BẢN TRÍCH XUẤT TỪ FILE:\n---\n${textBody.slice(0, 75000)}\n---`
            : "Hãy đọc toàn bộ các trang PDF / ảnh chụp đính kèm theo đúng thứ tự từ trên xuống dưới, giữ nguyên phông chữ, cỡ chữ, căn lề, đậm/nghiêng và màu chữ gốc."),
      });

      const replacementItemSchema = {
        type: Type.OBJECT,
        properties: {
          targetSnippet: { type: Type.STRING },
          suggestedTag: { type: Type.STRING },
          confidence: { type: Type.STRING },
          reason: { type: Type.STRING },
        },
        required: ["targetSnippet", "suggestedTag", "confidence", "reason"],
      };

      const response = await generateOcrWithFallback(
        ai,
        { parts },
        {
          systemInstruction:
            "Bạn là chuyên gia số hóa & chuẩn hóa Hợp đồng / Hóa đơn VNPT (Docxtemplater) tại Việt Nam.\n" +
            "Nhiệm vụ: Nhận 1 tài liệu từ PDF, ảnh chụp nhiều trang, file .doc, Excel hoặc văn bản thô — sau đó:\n" +
            "1) Tái dựng ĐẦY ĐỦ 100% NGUYÊN VĂN toàn bộ nội dung văn bản thành danh sách `blocks` theo đúng thứ tự từ trang đầu đến hết trang cuối để hệ thống dựng thành file Word (.docx) đầy đủ.\n" +
            "2) GIỮ ĐÚNG PHÔNG CHỮ VÀ KIỂU CHỮ GỐC CỦA PDF/TÀI LIỆU: Điền `defaultFontFamily` (VD: `Arial`, `Calibri`, `Tahoma`, `Times New Roman`, `Roboto`, `Segoe UI`, `Verdana`, `Helvetica`) và `defaultFontSizePt` (VD: `10`, `11`, `12`, `13`) đúng như tài liệu gốc (nếu đã có danh sách font trích xuất từ PDF, ưu tiên tuyệt đối đúng tên font đó, KHÔNG tự ý đổi sang Times New Roman nếu gốc dùng font khác!). Ngoài ra trên từng block và từng cell, điền thêm `fontFamily`, `fontSizePt`, `alignment` (`'LEFT' | 'CENTER' | 'RIGHT' | 'JUSTIFY'`), `bold`, `italic`, `colorHex` (mã hex 6 ký tự như `005AAB`, `0F172A`, `DC2626`).\n" +
            "3) TUYỆT ĐỐI KHÔNG TÓM TẮT, KHÔNG LƯỢC BỎ, KHÔNG TÁCH LƯỢT hay thay bằng \"...\" bất kỳ điều khoản, đoạn văn bản, quy định, ghi chú hoặc trang nào không có biến.\n" +
            "4) Đồng thời bốc tách các chỗ trống (`.....`, `_____`, `☐`) HOẶC thông tin cụ thể (tên đơn vị, MST, địa chỉ, SĐT, email, đại diện, số hóa đơn/hợp đồng, ngày ký/lập, mặt hàng/gói cước, số tiền trước thuế/VAT/tổng tiền/bằng chữ, ô tích ☑) thành `replacements` dùng đúng mã biến `{...}` trong DANH MỤC MÃ BIẾN HỢP LỆ.\n\n" +
            "QUY TẮC TÁI DỰNG BLOCKS:\n" +
            "- `blockType` chỉ nhận 1 trong 5 giá trị: `'TITLE'`, `'CENTER_BOLD'`, `'HEADING'`, `'PARAGRAPH'`, `'TABLE'`.\n" +
            "- Với `'TITLE'`, `'CENTER_BOLD'`, `'HEADING'`, `'PARAGRAPH'`: điền `text` là nội dung nguyên văn của dòng/đoạn đó (KHÔNG thay biến thẳng vào `text`), đặt `rows: []`.\n" +
            "- Với `'TABLE'`: đặt `text: ''`, điền `rows` (mỗi row có `cells`: `{ text, isHeader, replacements, fontFamily, fontSizePt, bold, italic, alignment, colorHex }`). Giữ đúng số cột của từng hàng.\n" +
            "- Trong `replacements`, `targetSnippet` BẮT BUỘC là chuỗi con xuất hiện nguyên văn bên trong `text` của block/cell đó.\n" +
            "- Điền `detectedServiceName`, `detectedDocKind` (`'CONTRACT' | 'HANDOVER' | 'LIQUIDATION' | 'APPENDIX' | 'DRAFT_INVOICE'`), `suggestedTemplateName`, `templateSummary`, `defaultFontFamily`, `defaultFontSizePt`.",
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              templateSummary: { type: Type.STRING },
              detectedServiceName: { type: Type.STRING },
              detectedDocKind: { type: Type.STRING },
              suggestedTemplateName: { type: Type.STRING },
              defaultFontFamily: { type: Type.STRING },
              defaultFontSizePt: { type: Type.NUMBER },
              blocks: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    blockType: { type: Type.STRING },
                    text: { type: Type.STRING },
                    fontFamily: { type: Type.STRING },
                    fontSizePt: { type: Type.NUMBER },
                    alignment: { type: Type.STRING },
                    bold: { type: Type.BOOLEAN },
                    italic: { type: Type.BOOLEAN },
                    colorHex: { type: Type.STRING },
                    replacements: {
                      type: Type.ARRAY,
                      items: replacementItemSchema,
                    },
                    rows: {
                      type: Type.ARRAY,
                      items: {
                        type: Type.OBJECT,
                        properties: {
                          cells: {
                            type: Type.ARRAY,
                            items: {
                              type: Type.OBJECT,
                              properties: {
                                text: { type: Type.STRING },
                                isHeader: { type: Type.BOOLEAN },
                                fontFamily: { type: Type.STRING },
                                fontSizePt: { type: Type.NUMBER },
                                alignment: { type: Type.STRING },
                                bold: { type: Type.BOOLEAN },
                                italic: { type: Type.BOOLEAN },
                                colorHex: { type: Type.STRING },
                                replacements: {
                                  type: Type.ARRAY,
                                  items: replacementItemSchema,
                                },
                              },
                              required: ["text", "isHeader", "replacements"],
                            },
                          },
                        },
                        required: ["cells"],
                      },
                    },
                  },
                  required: ["blockType", "text", "replacements", "rows"],
                },
              },
            },
            required: [
              "templateSummary",
              "detectedServiceName",
              "detectedDocKind",
              "suggestedTemplateName",
              "defaultFontFamily",
              "blocks",
            ],
          },
        },
        { firstTimeoutMs: 32000, retryTimeoutMs: 32000, preferFastFirst: true, maxOutputTokens: 65536 }
      );

      const rawText = (response.text || "{}").trim();
      const parsed = parseJsonWithTruncatedBlocksRecovery(rawText) as {
        templateSummary?: string;
        detectedServiceName?: string;
        detectedDocKind?: string;
        suggestedTemplateName?: string;
        defaultFontFamily?: string;
        defaultFontSizePt?: number;
        blocks?: Array<{
          blockType?: string;
          text?: string;
          fontFamily?: string;
          fontSizePt?: number;
          alignment?: string;
          bold?: boolean;
          italic?: boolean;
          colorHex?: string;
          replacements?: Array<{
            targetSnippet?: string;
            suggestedTag?: string;
            confidence?: string;
            reason?: string;
          }>;
          rows?: Array<{
            cells?: Array<{
              text?: string;
              isHeader?: boolean;
              fontFamily?: string;
              fontSizePt?: number;
              alignment?: string;
              bold?: boolean;
              italic?: boolean;
              colorHex?: string;
              replacements?: Array<{
                targetSnippet?: string;
                suggestedTag?: string;
                confidence?: string;
                reason?: string;
              }>;
            }>;
          }>;
        }>;
      };

      const sanitizeColorHex = (raw?: string): string | undefined => {
        const clean = String(raw || "")
          .trim()
          .replace(/^#/, "")
          .toUpperCase();
        return /^[0-9A-F]{6}$/.test(clean) ? clean : undefined;
      };

      const sanitizeAlignment = (
        raw?: string
      ): "LEFT" | "CENTER" | "RIGHT" | "JUSTIFY" | undefined => {
        const upper = String(raw || "").trim().toUpperCase();
        if (upper === "CENTER" || upper === "RIGHT" || upper === "JUSTIFY" || upper === "LEFT") {
          return upper;
        }
        return undefined;
      };

      const sanitizeFontSize = (raw?: number): number | undefined => {
        const num = Number(raw);
        if (!Number.isFinite(num) || num < 7 || num > 40) return undefined;
        return Math.round(num * 2) / 2;
      };

      const aiDefaultFont = normalizePdfFontName(parsed.defaultFontFamily || "");
      const resolvedDefaultFontFamily =
        pdfPrimaryFont &&
        (!aiDefaultFont ||
          (aiDefaultFont === "Times New Roman" &&
            pdfPrimaryFont !== "Times New Roman" &&
            !sortedPdfFonts.some((f) => f.name === "Times New Roman")))
          ? pdfPrimaryFont
          : aiDefaultFont || pdfPrimaryFont || "Times New Roman";

      const resolvedDefaultFontSizePt =
        sanitizeFontSize(parsed.defaultFontSizePt) || 12;

      const resolveBlockFont = (rawFont?: string): string | undefined => {
        const norm = normalizePdfFontName(rawFont || "");
        if (!norm) return undefined;
        if (
          norm === "Times New Roman" &&
          pdfPrimaryFont &&
          pdfPrimaryFont !== "Times New Roman" &&
          !sortedPdfFonts.some((f) => f.name === "Times New Roman")
        ) {
          return pdfPrimaryFont;
        }
        return norm;
      };

      const sanitizeReplacements = (
        list?: Array<{
          targetSnippet?: string;
          suggestedTag?: string;
          confidence?: string;
          reason?: string;
        }>
      ) => {
        if (!Array.isArray(list)) return [];
        const seen = new Set<string>();
        const out: Array<{
          targetSnippet: string;
          suggestedTag: string;
          confidence: "HIGH" | "MEDIUM";
          reason: string;
        }> = [];
        for (const r of list) {
          const snippet = String(r?.targetSnippet || "");
          if (!snippet.trim()) continue;
          const rawTag = String(r?.suggestedTag || "").trim();
          const normKey = (
            rawTag.startsWith("{") && rawTag.endsWith("}")
              ? rawTag
              : `{${rawTag.replace(/[{}]/g, "")}}`
          ).toLowerCase();
          const canonical = allowedTags.get(normKey);
          if (!canonical) continue;
          const dedupe = `${snippet}::${canonical}`;
          if (seen.has(dedupe)) continue;
          seen.add(dedupe);
          out.push({
            targetSnippet: snippet,
            suggestedTag: canonical,
            confidence:
              String(r?.confidence || "").trim().toUpperCase() === "MEDIUM"
                ? "MEDIUM"
                : "HIGH",
            reason: String(r?.reason || "").trim(),
          });
        }
        return out;
      };

      const validBlocks = (Array.isArray(parsed.blocks) ? parsed.blocks : [])
        .map((b) => {
          const rawType = String(b?.blockType || "PARAGRAPH").trim().toUpperCase();
          const blockType: "TITLE" | "CENTER_BOLD" | "HEADING" | "PARAGRAPH" | "TABLE" =
            rawType === "TITLE" ||
            rawType === "CENTER_BOLD" ||
            rawType === "HEADING" ||
            rawType === "TABLE"
              ? (rawType as "TITLE" | "CENTER_BOLD" | "HEADING" | "TABLE")
              : "PARAGRAPH";

          if (blockType === "TABLE") {
            const cleanRows = (Array.isArray(b?.rows) ? b.rows : [])
              .map((row) => ({
                cells: (Array.isArray(row?.cells) ? row.cells : []).map((cell) => {
                  const cFont = resolveBlockFont(cell?.fontFamily);
                  const cSize = sanitizeFontSize(cell?.fontSizePt);
                  const cAlign = sanitizeAlignment(cell?.alignment);
                  const cColor = sanitizeColorHex(cell?.colorHex);
                  return {
                    text: String(cell?.text ?? ""),
                    isHeader: Boolean(cell?.isHeader),
                    ...(cFont ? { fontFamily: cFont } : {}),
                    ...(cSize ? { fontSizePt: cSize } : {}),
                    ...(cAlign ? { alignment: cAlign } : {}),
                    ...(typeof cell?.bold === "boolean" ? { bold: cell.bold } : {}),
                    ...(typeof cell?.italic === "boolean" ? { italic: cell.italic } : {}),
                    ...(cColor ? { colorHex: cColor } : {}),
                    replacements: sanitizeReplacements(cell?.replacements),
                  };
                }),
              }))
              .filter((r) => r.cells.length > 0);
            if (cleanRows.length === 0) return null;
            return {
              blockType: "TABLE" as const,
              rows: cleanRows,
            };
          }

          const text = String(b?.text || "").trimEnd();
          if (!text.trim()) return null;
          const bFont = resolveBlockFont(b?.fontFamily);
          const bSize = sanitizeFontSize(b?.fontSizePt);
          const bAlign = sanitizeAlignment(b?.alignment);
          const bColor = sanitizeColorHex(b?.colorHex);
          return {
            blockType,
            text,
            ...(bFont ? { fontFamily: bFont } : {}),
            ...(bSize ? { fontSizePt: bSize } : {}),
            ...(bAlign ? { alignment: bAlign } : {}),
            ...(typeof b?.bold === "boolean" ? { bold: b.bold } : {}),
            ...(typeof b?.italic === "boolean" ? { italic: b.italic } : {}),
            ...(bColor ? { colorHex: bColor } : {}),
            replacements: sanitizeReplacements(b?.replacements),
          };
        })
        .filter((b): b is NonNullable<typeof b> => Boolean(b))
        .slice(0, 260);

      if (validBlocks.length === 0) {
        res.status(422).json({
          error:
            "Không đọc được nội dung văn bản rõ ràng từ tệp tải lên. Vui lòng kiểm tra file không bị trống hoặc ảnh không quá mờ.",
        });
        return;
      }

      const rawKind = String(parsed.detectedDocKind || docKind || "CONTRACT")
        .trim()
        .toUpperCase();
      const detectedDocKind:
        | "CONTRACT"
        | "HANDOVER"
        | "LIQUIDATION"
        | "APPENDIX"
        | "DRAFT_INVOICE" =
        rawKind === "DRAFT_INVOICE"
          ? "DRAFT_INVOICE"
          : rawKind === "HANDOVER"
          ? "HANDOVER"
          : rawKind === "LIQUIDATION"
          ? "LIQUIDATION"
          : rawKind === "APPENDIX"
          ? "APPENDIX"
          : "CONTRACT";

      const rawSvc = String(parsed.detectedServiceName || serviceName || "ALL").trim();
      const detectedServiceName =
        rawSvc.toUpperCase() === "ALL"
          ? "ALL"
          : cleanServices.find((s) => s.toLowerCase() === rawSvc.toLowerCase()) ||
            cleanServices.find(
              (s) =>
                s.toLowerCase().includes(rawSvc.toLowerCase()) ||
                rawSvc.toLowerCase().includes(s.toLowerCase())
            ) ||
            rawSvc ||
            "ALL";

      res.json({
        templateSummary:
          String(parsed.templateSummary || "").trim() ||
          `Đã chuyển đổi tệp "${cleanFileName}" thành ${validBlocks.length} khối nội dung Word (.docx) (Font: ${resolvedDefaultFontFamily}).`,
        detectedServiceName,
        detectedDocKind,
        suggestedTemplateName: String(
          parsed.suggestedTemplateName || cleanFileName.replace(/\.[^.]+$/, "")
        ).trim(),
        defaultFontFamily: resolvedDefaultFontFamily,
        defaultFontSizePt: resolvedDefaultFontSizePt,
        detectedPdfFonts: sortedPdfFonts.map((f) => f.name),
        blocks: validBlocks,
      });
    } catch (err: unknown) {
      sendGeminiErrorResponse(res, err, "Không thể đọc và chuyển đổi hợp đồng sang mẫu Word");
    }
  });

  app.post("/api/ai/pdf-overlay-suggest", async (req, res) => {
    try {
      const { fileName, docKind, serviceName, availableServices, spans, tagCatalog } =
        (req.body || {}) as {
          fileName?: string;
          docKind?: string;
          serviceName?: string;
          availableServices?: string[];
          spans?: Array<{
            id?: string;
            pageIndex?: number;
            text?: string;
            contextText?: string;
            fontFamily?: string;
            fontSizePt?: number;
            bold?: boolean;
            italic?: boolean;
            xPct?: number;
            yPct?: number;
          }>;
          tagCatalog?: Array<{ tag?: string; label?: string; example?: string }>;
        };

      const cleanFileName = String(fileName || "MauPDF").trim();
      const rawSpans = Array.isArray(spans) ? spans.slice(0, 450) : [];
      const rawCatalog = Array.isArray(tagCatalog) ? tagCatalog.slice(0, 160) : [];
      const cleanServices = Array.isArray(availableServices)
        ? availableServices.map((s) => String(s || "").trim()).filter(Boolean).slice(0, 80)
        : [];

      if (rawSpans.length === 0) {
        res.status(400).json({ error: "Không có vùng chữ nào được trích xuất từ file PDF." });
        return;
      }

      const spanMap = new Map<string, (typeof rawSpans)[number]>();
      rawSpans.forEach((s) => {
        if (s?.id) spanMap.set(String(s.id), s);
      });

      const isInvoiceHint =
        docKind === "DRAFT_INVOICE" ||
        rawSpans.some((s) =>
          /hóa đơn|vat invoice|ký hiệu|mã tra cứu|cộng tiền hàng|thuế suất/i.test(
            `${s?.text || ""} ${s?.contextText || ""}`
          )
        );

      // Deterministic heuristic matcher so standard Vietnamese e-invoice / contract fields never miss
      const heuristicMappings = new Map<
        string,
        { spanId: string; tag: string; align?: "left" | "center" | "right"; reason: string }
      >();

      const lowerJoin = (a?: string, b?: string) =>
        `${String(a || "")} ${String(b || "")}`.toLowerCase();

      for (const sp of rawSpans) {
        const id = String(sp?.id || "");
        const txt = String(sp?.text || "").trim();
        const ctx = String(sp?.contextText || "").trim();
        const ctxLower = ctx.toLowerCase();
        const txtLower = txt.toLowerCase();
        if (!id || !txt) continue;

        if (/^ngày\s*\(?date\)?\s*\d{1,2}\s*tháng/i.test(txt)) {
          heuristicMappings.set(id, {
            spanId: id,
            tag: "Ngày (date) {ngay_hd} tháng (month) {thang_hd} năm (year) {nam_hd}",
            align: "center",
            reason: "Nhận diện dòng ngày tháng năm lập hóa đơn",
          });
        } else if (ctxLower.includes("ký hiệu") && !txtLower.includes("serial") && !txtLower.includes("ký hiệu")) {
          heuristicMappings.set(id, {
            spanId: id,
            tag: "{ky_hieu_hoa_don}",
            reason: "Ký hiệu hóa đơn",
          });
        } else if (
          (ctxLower.includes("số (no") || ctxLower === "số" || /^số\b/i.test(ctxLower)) &&
          /^\d{4,}$/.test(txt)
        ) {
          heuristicMappings.set(id, {
            spanId: id,
            tag: "{so_hoa_don_nhap}",
            reason: "Số hóa đơn dự kiến / nháp",
          });
        } else if (ctxLower.includes("tên người mua") && !txtLower.includes("buyer")) {
          heuristicMappings.set(id, {
            spanId: id,
            tag: "{ten_don_vi_mua}",
            reason: "Tên đơn vị / người mua hàng",
          });
        } else if (
          (ctxLower.includes("mã số thuế") || ctxLower.includes("tax code")) &&
          (sp.yPct || 0) > 25 &&
          /^\d{10}(-\d{3})?$/.test(txt.replace(/\s+/g, ""))
        ) {
          heuristicMappings.set(id, {
            spanId: id,
            tag: "{mst_nguoi_mua}",
            reason: "Mã số thuế người mua",
          });
        } else if (
          (ctxLower.includes("địa chỉ") || ctxLower.includes("address")) &&
          (sp.yPct || 0) > 25 &&
          !txtLower.includes("address")
        ) {
          heuristicMappings.set(id, {
            spanId: id,
            tag: "{dia_chi_nguoi_mua}",
            reason: "Địa chỉ người mua",
          });
        } else if (ctxLower.includes("hình thức thanh toán") && !txtLower.includes("payment")) {
          heuristicMappings.set(id, {
            spanId: id,
            tag: "{hinh_thuc_thanh_toan}",
            reason: "Hình thức thanh toán",
          });
        } else if (ctxLower.includes("mã khách hàng") && !txtLower.includes("customer code")) {
          heuristicMappings.set(id, {
            spanId: id,
            tag: "{ma_thanh_toan}",
            reason: "Mã khách hàng / Mã thanh toán",
          });
        } else if (ctxLower.includes("cộng tiền hàng") && /^[\d.,]+$/.test(txt)) {
          heuristicMappings.set(id, {
            spanId: id,
            tag: "{tong_tien_hang_so}",
            align: "right",
            reason: "Cộng tiền hàng chưa thuế",
          });
        } else if (ctxLower.includes("thuế suất") && /^\d{1,2}\s*%$/.test(txt)) {
          heuristicMappings.set(id, {
            spanId: id,
            tag: "{thue_suat_gtgt}",
            reason: "Thuế suất GTGT",
          });
        } else if (ctxLower.includes("tiền thuế gtgt") && /^[\d.,]+$/.test(txt)) {
          heuristicMappings.set(id, {
            spanId: id,
            tag: "{tien_thue_gtgt_so}",
            align: "right",
            reason: "Tiền thuế GTGT",
          });
        } else if (ctxLower.includes("tổng cộng tiền thanh toán") && /^[\d.,]+$/.test(txt)) {
          heuristicMappings.set(id, {
            spanId: id,
            tag: "{tong_tien_thanh_toan_so}",
            align: "right",
            reason: "Tổng cộng tiền thanh toán",
          });
        } else if (ctxLower.includes("viết bằng chữ") && txt.length > 5 && !txtLower.includes("in words")) {
          heuristicMappings.set(id, {
            spanId: id,
            tag: "{tien_bang_chu}",
            reason: "Số tiền viết bằng chữ",
          });
        } else if (ctxLower.includes("mã tra cứu") && !txtLower.includes("lookup code")) {
          heuristicMappings.set(id, {
            spanId: id,
            tag: "{ma_tra_cuu}",
            reason: "Mã tra cứu hóa đơn",
          });
        }
      }

      const ai = getGeminiClient();
      if (!ai) {
        res.json({
          templateSummary: `Đã giữ nguyên 100% file PDF gốc "${cleanFileName}" và tự động nhận diện ${heuristicMappings.size} vùng điền biến.`,
          detectedDocKind: isInvoiceHint ? "DRAFT_INVOICE" : docKind === "AUTO" ? "CONTRACT" : docKind || "CONTRACT",
          detectedServiceName: serviceName && serviceName !== "Tự nhận diện" ? serviceName : "ALL",
          suggestedTemplateName: cleanFileName.replace(/\.[^.]+$/, "").trim(),
          mappings: Array.from(heuristicMappings.values()),
        });
        return;
      }

      const catalogLines = rawCatalog
        .filter((it) => it?.tag && !String(it.tag).startsWith("{#") && !String(it.tag).startsWith("{/"))
        .map((it) => `${it.tag} : ${it.label || ""} (VD: ${it.example || ""})`);
      if (isInvoiceHint) {
        catalogLines.push(
          "{stt} : Số thứ tự dòng hàng hóa 1 (VD: 1)",
          "{ten_hh_dv} : Tên hàng hóa / dịch vụ dòng 1",
          "{dvt} : Đơn vị tính dòng 1 (VD: Gói)",
          "{so_luong} : Số lượng dòng 1 (VD: 13)",
          "{don_gia} : Đơn giá dòng 1 (VD: 50.000)",
          "{thanh_tien} : Thành tiền dòng 1 (VD: 650.000)"
        );
      }

      const compactSpans = rawSpans
        .filter((s) => s?.id && String(s.text || "").trim())
        .slice(0, 220)
        .map((s) => ({
          id: s.id,
          pageIndex: s.pageIndex ?? 0,
          text: String(s.text || "").trim(),
          contextText: String(s.contextText || "").trim(),
          yPct: Number((s.yPct || 0).toFixed(1)),
          xPct: Number((s.xPct || 0).toFixed(1)),
        }));

      const response = await generateOcrWithFallback(
        ai,
        {
          parts: [
            {
              text:
                `Tên file PDF gốc: "${cleanFileName}" | Gợi ý loại: ${docKind || "AUTO"} | Dịch vụ gợi ý: ${serviceName || "AUTO"}\n` +
                (cleanServices.length > 0 ? `Dịch vụ hệ thống: ${cleanServices.join(", ")}\n` : "") +
                `\nDANH MỤC BIẾN HỢP LỆ:\n${catalogLines.join("\n")}\n\n` +
                `DANH SÁCH CÁC VÙNG CHỮ TRÍCH XUẤT TỪ FILE PDF (JSON):\n${JSON.stringify(compactSpans)}`,
            },
          ],
        },
        {
          systemInstruction:
            "Bạn là chuyên gia nhận diện vùng điền biến trực tiếp trên bản gốc PDF (Hóa đơn GTGT / Hợp đồng / Biên bản VNPT).\n" +
            "Hệ thống sẽ GIỮ NGUYÊN 100% file PDF gốc (viền, logo, hình nền, phông chữ), chỉ dán đè giá trị biến lên đúng tọa độ `span.id` của dữ liệu động cần thay.\n" +
            "QUY TẮC:\n" +
            "1. CHỈ chọn các `id` chứa DỮ LIỆU ĐỘNG cụ thể (tên khách hàng/đơn vị mua, MST người mua, địa chỉ mua, số hóa đơn, ký hiệu, ngày tháng năm, mã khách hàng, dòng hàng hóa STT/Tên/ĐVT/SL/Đơn giá/Thành tiền, cộng tiền hàng, thuế suất, tiền thuế, tổng thanh toán, tiền bằng chữ, mã tra cứu, số hợp đồng, đại diện Bên A...).\n" +
            "2. TUYỆT ĐỐI KHÔNG chọn tiêu đề cố định hay nhãn tiếng Việt/Anh như 'Tên người mua', '(Buyer)', 'Mã số thuế', '(Tax code)', 'Cộng tiền hàng', 'NGƯỜI MUA HÀNG'.\n" +
            "3. Nếu `text` chứa nhiều biến ghép (VD: 'Ngày (date) 03 tháng (month) 12 năm (year) 2026'), trả `tag` là chuỗi giữ khung cố định và chèn nhiều biến: `'Ngày (date) {ngay_hd} tháng (month) {thang_hd} năm (year) {nam_hd}'`.\n" +
            "4. Với dòng hàng hóa đầu tiên trong bảng hóa đơn, dùng `{stt}`, `{ten_hh_dv}`, `{dvt}`, `{so_luong}`, `{don_gia}`, `{thanh_tien}`.\n" +
            "5. Với các số tiền/số lượng bên phải, đặt `align: 'right'`; ngày tiêu đề giữa đặt `align: 'center'`; còn lại `align: 'left'`.",
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              templateSummary: { type: Type.STRING },
              detectedServiceName: { type: Type.STRING },
              detectedDocKind: { type: Type.STRING },
              suggestedTemplateName: { type: Type.STRING },
              mappings: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    spanId: { type: Type.STRING },
                    tag: { type: Type.STRING },
                    align: { type: Type.STRING },
                    reason: { type: Type.STRING },
                  },
                  required: ["spanId", "tag", "reason"],
                },
              },
            },
            required: ["templateSummary", "detectedDocKind", "suggestedTemplateName", "mappings"],
          },
        },
        { firstTimeoutMs: 22000, retryTimeoutMs: 22000, preferFastFirst: true }
      );

      let parsed: {
        templateSummary?: string;
        detectedServiceName?: string;
        detectedDocKind?: string;
        suggestedTemplateName?: string;
        mappings?: Array<{
          spanId?: string;
          tag?: string;
          align?: string;
          reason?: string;
        }>;
      } = {};
      try {
        parsed = JSON.parse((response.text || "{}").trim()) as typeof parsed;
      } catch {
        parsed = {};
      }

      const combined = new Map(heuristicMappings);
      for (const m of Array.isArray(parsed.mappings) ? parsed.mappings : []) {
        const sid = String(m?.spanId || "").trim();
        const tag = String(m?.tag || "").trim();
        if (!sid || !tag || !spanMap.has(sid) || !tag.includes("{")) continue;
        const rawAlign = String(m?.align || "").toLowerCase();
        const align: "left" | "center" | "right" =
          rawAlign === "center" ? "center" : rawAlign === "right" ? "right" : "left";
        combined.set(sid, {
          spanId: sid,
          tag,
          align,
          reason: String(m?.reason || "AI gợi ý tự động").trim(),
        });
      }

      const rawKind = String(parsed.detectedDocKind || (isInvoiceHint ? "DRAFT_INVOICE" : docKind || "CONTRACT"))
        .trim()
        .toUpperCase();
      const detectedDocKind =
        rawKind === "DRAFT_INVOICE"
          ? "DRAFT_INVOICE"
          : rawKind === "HANDOVER"
          ? "HANDOVER"
          : rawKind === "LIQUIDATION"
          ? "LIQUIDATION"
          : rawKind === "APPENDIX"
          ? "APPENDIX"
          : "CONTRACT";

      const rawSvc = String(parsed.detectedServiceName || serviceName || "ALL").trim();
      const detectedServiceName =
        rawSvc.toUpperCase() === "ALL" || rawSvc === "Tự nhận diện"
          ? "ALL"
          : cleanServices.find((s) => lowerJoin(s) === lowerJoin(rawSvc)) || rawSvc || "ALL";

      res.json({
        templateSummary:
          String(parsed.templateSummary || "").trim() ||
          `Đã giữ nguyên 100% file PDF gốc "${cleanFileName}" và bốc tách ${combined.size} vùng biến trực tiếp trên bản gốc.`,
        detectedDocKind,
        detectedServiceName,
        suggestedTemplateName:
          String(parsed.suggestedTemplateName || "").trim() ||
          cleanFileName.replace(/\.[^.]+$/, "").trim(),
        mappings: Array.from(combined.values()),
      });
    } catch (err: unknown) {
      sendGeminiErrorResponse(res, err, "Không thể phân tích vùng gắn biến trên PDF gốc");
    }
  });

  app.post("/api/ai/industry-proposal", async (req, res) => {
    try {
      const ai = getGeminiClient();
      if (!ai) {
        res.status(503).json({
          error:
            "Chưa cấu hình GEMINI_API_KEY trên máy chủ để tạo đề xuất giải pháp theo ngành.",
        });
        return;
      }

      const {
        industryName,
        companyScale,
        customerName,
        taxId,
        extraNeed,
        senderName,
        availableServices,
        quotePackages,
      } = (req.body || {}) as {
        industryName?: string;
        companyScale?: string;
        customerName?: string;
        taxId?: string;
        extraNeed?: string;
        senderName?: string;
        availableServices?: string[];
        quotePackages?: Array<{
          quoteName?: string;
          serviceName?: string;
          packageName?: string;
          cycleMonths?: number;
          feePreTax?: number;
          equipmentFee?: number;
          note?: string;
        }>;
      };

      const cleanIndustry = String(industryName || "").trim();
      if (!cleanIndustry) {
        res.status(400).json({
          error: "Vui lòng chọn hoặc nhập ngành nghề / lĩnh vực của khách hàng.",
        });
        return;
      }

      const cleanServices = Array.isArray(availableServices)
        ? availableServices.map((s) => String(s || "").trim()).filter(Boolean).slice(0, 80)
        : [];
      const cleanQuotes = Array.isArray(quotePackages) ? quotePackages.slice(0, 120) : [];
      const quoteCatalogText =
        cleanQuotes.length > 0
          ? cleanQuotes
              .map(
                (q, idx) =>
                  `${idx + 1}. Dịch vụ: ${q.serviceName || "Chung"} | Gói: ${
                    q.packageName || q.quoteName || ""
                  } | Chu kỳ: ${q.cycleMonths || 12}T | Phí DV trước thuế: ${
                    q.feePreTax || 0
                  }đ | Phí TB: ${q.equipmentFee || 0}đ${q.note ? ` | Ghi chú: ${q.note}` : ""}`
              )
              .join("\n")
          : "(Kho báo giá chưa có sẵn bảng giá chi tiết — hãy ước tính hợp lý theo mặt bằng VNPT và ghi rõ 'Ước tính tham khảo')";

      const response = await generateOcrWithFallback(
        ai,
        {
          parts: [
            {
              text:
                `Ngành nghề / Lĩnh vực khách hàng: ${cleanIndustry}\n` +
                `Quy mô đơn vị: ${String(companyScale || "Vừa & nhỏ").trim()}\n` +
                (customerName ? `Tên khách hàng: ${String(customerName).trim()}\n` : "") +
                (taxId ? `MST/CCCD: ${String(taxId).trim()}\n` : "") +
                (extraNeed ? `Yêu cầu/Bối cảnh bổ sung: ${String(extraNeed).trim()}\n` : "") +
                (senderName ? `Chuyên viên VNPT phụ trách: ${String(senderName).trim()}\n` : "") +
                `\nDANH SÁCH DỊCH VỤ VNPT TRONG HỆ THỐNG (ưu tiên khớp tên):\n${
                  cleanServices.join(", ") || "VNPT-CA, VNPT-Invoice, VNPT-BHXH, VNPT SmartCA, Biên lai điện tử"
                }\n\n` +
                `KHO BÁO GIÁ ĐÃ LƯU TRONG HỆ THỐNG:\n${quoteCatalogText}`,
            },
          ],
        },
        {
          systemInstruction:
            "Bạn là Chuyên gia Tư vấn Giải pháp Chuyển đổi số & B2B của VNPT tại Việt Nam.\n" +
            "Nhiệm vụ: Dựa trên ngành nghề cụ thể của khách hàng (Trường học, Phòng khám/Nhà thuốc, Doanh nghiệp xây dựng, Hộ kinh doanh, Hợp tác xã, F&B, Cơ quan nhà nước...), thiết kế 1 Đề xuất giải pháp tổng thể & Combo gói cước VNPT thuyết phục, thực tế theo quy định pháp luật Việt Nam hiện hành.\n\n" +
            "QUY TẮC BẮT BUỘC:\n" +
            "1. `solutionTitle`: Tiêu đề bộ giải pháp chuyên nghiệp bằng tiếng Việt.\n" +
            "2. `industryOverview`: 2–3 câu phân tích đặc thù vận hành & yêu cầu tuân thủ pháp luật/chuyển đổi số của ngành này.\n" +
            "3. `painPoints`: 3–4 điểm đau / quy định bắt buộc ngành đó hay gặp (VD: Thông tư 78/NĐ123 hóa đơn máy tính tiền cho F&B/Nhà thuốc; Học bạ số & Biên lai điện tử cho Trường học; Ký số hồ sơ nghiệm thu/đấu thầu qua mạng cho Xây dựng).\n" +
            "4. `recommendedServices`: 2–4 dịch vụ VNPT cốt lõi tạo thành combo (khớp đúng tên trong DANH SÁCH DỊCH VỤ VNPT nếu có). Nếu có gói khớp trong KHO BÁO GIÁ thì lấy đúng tên gói, chu kỳ, `estimatedFeePreTax`, `equipmentFee` và ghi `priceSourceNote: 'Theo kho báo giá hệ thống'`; nếu chưa có thì ước tính hợp lý và ghi `priceSourceNote: 'Ước tính tham khảo VNPT'`.\n" +
            "5. `comboBenefits`: 3–4 lợi ích khi dùng đồng bộ hệ sinh thái VNPT.\n" +
            "6. `implementationTimeline`: Lộ trình triển khai ngắn gọn (VD: 'Ngày 1: Ký hợp đồng & cấp tài khoản; Ngày 2: Tập huấn & nghiệm thu').\n" +
            "7. `zaloProposalMessage`: 1 tin nhắn Zalo hoàn chỉnh, lịch sự, trình bày rõ combo + tổng chi phí dự kiến để nhân viên gửi ngay cho khách.",
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              solutionTitle: { type: Type.STRING },
              industryOverview: { type: Type.STRING },
              painPoints: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
              },
              recommendedServices: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    serviceName: { type: Type.STRING },
                    packageName: { type: Type.STRING },
                    cycleMonths: { type: Type.INTEGER },
                    estimatedFeePreTax: { type: Type.NUMBER },
                    equipmentFee: { type: Type.NUMBER },
                    whyThisIndustryNeedsIt: { type: Type.STRING },
                    priceSourceNote: { type: Type.STRING },
                  },
                  required: [
                    "serviceName",
                    "packageName",
                    "cycleMonths",
                    "estimatedFeePreTax",
                    "equipmentFee",
                    "whyThisIndustryNeedsIt",
                    "priceSourceNote",
                  ],
                },
              },
              comboBenefits: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
              },
              implementationTimeline: { type: Type.STRING },
              zaloProposalMessage: { type: Type.STRING },
            },
            required: [
              "solutionTitle",
              "industryOverview",
              "painPoints",
              "recommendedServices",
              "comboBenefits",
              "implementationTimeline",
              "zaloProposalMessage",
            ],
          },
        }
      );

      const rawText = (response.text || "{}").trim();
      let parsed: Record<string, unknown> = {};
      try {
        parsed = JSON.parse(rawText) as Record<string, unknown>;
      } catch {
        parsed = {};
      }

      const rawItems = Array.isArray(parsed.recommendedServices)
        ? (parsed.recommendedServices as Array<Record<string, unknown>>)
        : [];
      const recommendedServices = rawItems
        .map((item) => {
          const rawSvc = String(item?.serviceName || "").trim();
          const matchedSvc =
            cleanServices.find((s) => s.toLowerCase() === rawSvc.toLowerCase()) ||
            cleanServices.find(
              (s) =>
                s.toLowerCase().includes(rawSvc.toLowerCase()) ||
                rawSvc.toLowerCase().includes(s.toLowerCase())
            ) ||
            rawSvc;
          return {
            serviceName: matchedSvc || "Dịch vụ VNPT",
            packageName: String(item?.packageName || "").trim(),
            cycleMonths: Math.max(1, Math.round(Number(item?.cycleMonths) || 12)),
            estimatedFeePreTax: Math.max(0, Math.round(Number(item?.estimatedFeePreTax) || 0)),
            equipmentFee: Math.max(0, Math.round(Number(item?.equipmentFee) || 0)),
            whyThisIndustryNeedsIt: String(item?.whyThisIndustryNeedsIt || "").trim(),
            priceSourceNote: String(item?.priceSourceNote || "").trim(),
          };
        })
        .slice(0, 6);

      const totalEstimatedPreTax = recommendedServices.reduce(
        (sum, s) => sum + s.estimatedFeePreTax + s.equipmentFee,
        0
      );

      res.json({
        solutionTitle:
          String(parsed.solutionTitle || "").trim() ||
          `Giải pháp Chuyển đổi số VNPT cho ${cleanIndustry}`,
        industryOverview: String(parsed.industryOverview || "").trim(),
        painPoints: Array.isArray(parsed.painPoints)
          ? parsed.painPoints.map((x) => String(x || "").trim()).filter(Boolean)
          : [],
        recommendedServices,
        totalEstimatedPreTax,
        comboBenefits: Array.isArray(parsed.comboBenefits)
          ? parsed.comboBenefits.map((x) => String(x || "").trim()).filter(Boolean)
          : [],
        implementationTimeline: String(parsed.implementationTimeline || "").trim(),
        zaloProposalMessage: String(parsed.zaloProposalMessage || "").trim(),
      });
    } catch (err: unknown) {
      sendGeminiErrorResponse(res, err, "Không thể lập đề xuất giải pháp theo ngành bằng AI");
    }
  });

  app.post("/api/ai/rfq-checklist", async (req, res) => {
    try {
      const ai = getGeminiClient();
      if (!ai) {
        res.status(503).json({
          error:
            "Chưa cấu hình GEMINI_API_KEY trên máy chủ để đọc công văn / hồ sơ chào giá.",
        });
        return;
      }

      const { fileName, extractedText, files, extraNote, availableServices } =
        (req.body || {}) as {
          fileName?: string;
          extractedText?: string;
          files?: Array<{ dataUrl?: string; mimeType?: string }>;
          extraNote?: string;
          availableServices?: string[];
        };

      const cleanFileName = String(fileName || "CongVanChaoGia").trim();
      const textBody = String(extractedText || "").trim();
      const rawFiles = Array.isArray(files) ? files.slice(0, 6) : [];
      const cleanServices = Array.isArray(availableServices)
        ? availableServices.map((s) => String(s || "").trim()).filter(Boolean).slice(0, 80)
        : [];

      if (!textBody && rawFiles.length === 0) {
        res.status(400).json({
          error: "Vui lòng tải file công văn/thư mời chào giá hoặc dán nội dung yêu cầu.",
        });
        return;
      }

      const parts: Array<{ inlineData?: { mimeType: string; data: string }; text?: string }> = [];
      if (rawFiles.length > 0) {
        const allowedMimes = new Set([
          "application/pdf",
          "image/jpeg",
          "image/jpg",
          "image/png",
          "image/webp",
          "image/gif",
          "image/heic",
          "image/heif",
        ]);
        for (const f of rawFiles) {
          const parsed = parseDataUrl(f?.dataUrl || "", f?.mimeType || "application/pdf");
          if (!parsed || !parsed.base64Data) continue;
          const normalizedMime =
            parsed.mimeType === "image/jpg" ? "image/jpeg" : parsed.mimeType;
          if (!allowedMimes.has(normalizedMime)) {
            res.status(400).json({
              error: `Định dạng "${normalizedMime}" chưa hỗ trợ đọc trực tiếp.`,
            });
            return;
          }
          parts.push({
            inlineData: {
              mimeType: normalizedMime,
              data: parsed.base64Data,
            },
          });
        }
      }

      parts.push({
        text:
          `Tên tệp/tài liệu: "${cleanFileName}"\n` +
          (extraNote ? `Ghi chú thêm từ chuyên viên VNPT: ${String(extraNote).trim()}\n` : "") +
          (cleanServices.length > 0
            ? `Danh sách dịch vụ VNPT trong hệ thống (ưu tiên khớp tên): ${cleanServices.join(", ")}\n`
            : "") +
          (textBody
            ? `\nNỘI DUNG CÔNG VĂN / YÊU CẦU BÁO GIÁ:\n---\n${textBody.slice(0, 75000)}\n---`
            : "\nHãy đọc toàn bộ các trang công văn / thư mời chào giá đính kèm và trích xuất checklist chuẩn bị hồ sơ."),
      });

      const response = await generateOcrWithFallback(
        ai,
        { parts },
        {
          systemInstruction:
            "Bạn là Chuyên viên Hồ sơ Thầu & B2B của VNPT tại Việt Nam.\n" +
            "Nhiệm vụ: Đọc Công văn / Thư mời chào giá / Yêu cầu kỹ thuật / Hồ sơ mời cung cấp dịch vụ CNTT-Viễn thông, rồi bốc tách thành Checklist công việc & giấy tờ cần chuẩn bị để không bị thiếu sót hoặc trượt hạn.\n\n" +
            "QUY TẮC BẮT BUỘC:\n" +
            "1. `documentTitle`: Tiêu đề ngắn gọn của công văn / gói chào giá.\n" +
            "2. `documentNumber`: Số ký hiệu công văn (nếu có).\n" +
            "3. `issuingOrganization`: Tên cơ quan / trường học / doanh nghiệp phát hành công văn (đơn vị mời).\n" +
            "4. `submissionDeadline`: Hạn chót nộp hồ sơ / thời gian thực hiện ghi trong văn bản (nếu không ghi rõ trả 'Không nêu rõ trong văn bản').\n" +
            "5. `estimatedBudgetText` & `estimatedFeePreTax`: Dự toán kinh phí / giá gói ghi trong công văn (số nguyên VND nếu có, không có thì 0).\n" +
            "6. `matchedServices`: Danh sách dịch vụ VNPT liên quan (khớp với DANH SÁCH DỊCH VỤ VNPT trong hệ thống nếu phù hợp).\n" +
            "7. `executiveSummary`: 2–3 câu tóm tắt yêu cầu trọng tâm.\n" +
            "8. `checklistItems`: Danh sách 5–15 đầu việc cụ thể cần chuẩn bị. Mỗi item gồm:\n" +
            "   - `category`: ĐÚNG 1 trong 4 nhóm: `'Hồ sơ pháp lý'`, `'Kỹ thuật & Dịch vụ'`, `'Tài chính & Báo giá'`, `'Nghiệm thu & Bàn giao'`.\n" +
            "   - `priority`: `'CRITICAL'` (bắt buộc không thể thiếu), `'HIGH'` (quan trọng), `'NORMAL'`.\n" +
            "   - `title`: Tên hạng mục ngắn gọn.\n" +
            "   - `detail`: Yêu cầu chi tiết từ văn bản.\n" +
            "   - `dueHint`: Mốc cần xong (VD: 'Trước ngày nộp hồ sơ 1 ngày', 'Khi ký hợp đồng').\n" +
            "   - `preparationTip`: Gợi ý cách VNPT chuẩn bị nhanh (VD: 'Dùng Kho báo giá', 'Đính kèm GPKD + ủy quyền VNPT tỉnh').\n" +
            "9. `riskWarnings`: 1–4 lưu ý đặc biệt / điều kiện dễ sai sót (niêm phong phong bì, hiệu lực báo giá, chữ ký nháy, VAT, chứng chỉ kỹ thuật...).\n" +
            "10. `draftConfirmMessage`: Tin nhắn Zalo / Email lịch sự xác nhận đã nhận công văn và hẹn gửi báo giá / khảo sát.",
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              documentTitle: { type: Type.STRING },
              documentNumber: { type: Type.STRING },
              issuingOrganization: { type: Type.STRING },
              submissionDeadline: { type: Type.STRING },
              estimatedBudgetText: { type: Type.STRING },
              estimatedFeePreTax: { type: Type.NUMBER },
              matchedServices: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
              },
              executiveSummary: { type: Type.STRING },
              checklistItems: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    category: { type: Type.STRING },
                    priority: { type: Type.STRING },
                    title: { type: Type.STRING },
                    detail: { type: Type.STRING },
                    dueHint: { type: Type.STRING },
                    preparationTip: { type: Type.STRING },
                  },
                  required: [
                    "category",
                    "priority",
                    "title",
                    "detail",
                    "dueHint",
                    "preparationTip",
                  ],
                },
              },
              riskWarnings: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
              },
              draftConfirmMessage: { type: Type.STRING },
            },
            required: [
              "documentTitle",
              "documentNumber",
              "issuingOrganization",
              "submissionDeadline",
              "estimatedBudgetText",
              "estimatedFeePreTax",
              "matchedServices",
              "executiveSummary",
              "checklistItems",
              "riskWarnings",
              "draftConfirmMessage",
            ],
          },
        },
        { firstTimeoutMs: 25000, retryTimeoutMs: 28000 }
      );

      const rawText = (response.text || "{}").trim();
      let parsed: Record<string, unknown> = {};
      try {
        parsed = JSON.parse(rawText) as Record<string, unknown>;
      } catch {
        parsed = {};
      }

      const rawSvcs = Array.isArray(parsed.matchedServices)
        ? parsed.matchedServices.map((s) => String(s || "").trim()).filter(Boolean)
        : [];
      const matchedServices = Array.from(
        new Set(
          rawSvcs.map(
            (s) =>
              cleanServices.find((avail) => avail.toLowerCase() === s.toLowerCase()) ||
              cleanServices.find(
                (avail) =>
                  avail.toLowerCase().includes(s.toLowerCase()) ||
                  s.toLowerCase().includes(avail.toLowerCase())
              ) ||
              s
          )
        )
      );

      const allowedCategories = new Set([
        "Hồ sơ pháp lý",
        "Kỹ thuật & Dịch vụ",
        "Tài chính & Báo giá",
        "Nghiệm thu & Bàn giao",
      ]);

      const rawChecklist = Array.isArray(parsed.checklistItems)
        ? (parsed.checklistItems as Array<Record<string, unknown>>)
        : [];
      const checklistItems = rawChecklist
        .map((item, idx) => {
          const catRaw = String(item?.category || "").trim();
          const category = allowedCategories.has(catRaw) ? catRaw : "Hồ sơ pháp lý";
          const prioRaw = String(item?.priority || "").trim().toUpperCase();
          const priority: "CRITICAL" | "HIGH" | "NORMAL" =
            prioRaw === "CRITICAL"
              ? "CRITICAL"
              : prioRaw === "HIGH"
              ? "HIGH"
              : "NORMAL";
          const title = String(item?.title || "").trim();
          if (!title) return null;
          return {
            id: `chk_${Date.now()}_${idx}`,
            category,
            priority,
            title,
            detail: String(item?.detail || "").trim(),
            dueHint: String(item?.dueHint || "").trim(),
            preparationTip: String(item?.preparationTip || "").trim(),
          };
        })
        .filter((x): x is NonNullable<typeof x> => Boolean(x))
        .slice(0, 30);

      res.json({
        documentTitle:
          String(parsed.documentTitle || "").trim() ||
          `Yêu cầu báo giá / Công văn (${cleanFileName})`,
        documentNumber: String(parsed.documentNumber || "").trim(),
        issuingOrganization: String(parsed.issuingOrganization || "").trim(),
        submissionDeadline: String(parsed.submissionDeadline || "").trim(),
        estimatedBudgetText: String(parsed.estimatedBudgetText || "").trim(),
        estimatedFeePreTax: Math.max(0, Math.round(Number(parsed.estimatedFeePreTax) || 0)),
        matchedServices,
        executiveSummary: String(parsed.executiveSummary || "").trim(),
        checklistItems,
        riskWarnings: Array.isArray(parsed.riskWarnings)
          ? parsed.riskWarnings.map((x) => String(x || "").trim()).filter(Boolean)
          : [],
        draftConfirmMessage: String(parsed.draftConfirmMessage || "").trim(),
      });
    } catch (err: unknown) {
      sendGeminiErrorResponse(res, err, "Không thể đọc công văn / tách checklist hồ sơ");
    }
  });

  // =========================================================================
  // NEW MULTIMODAL AI ROUTES (Interactions API: Search Grounding, Poster Copy,
  // Voice Transcribe STT v1beta, Executive KPI Briefing TTS v1beta)
  // =========================================================================

  app.post("/api/ai/company-research", async (req, res) => {
    try {
      const ai = getGeminiClient();
      if (!ai) {
        return res.status(503).json({
          error: "Hệ thống AI chưa sẵn sàng. Vui lòng kiểm tra cấu hình GEMINI_API_KEY.",
        });
      }

      const {
        query,
        taxId,
        existingServices,
        availableServices,
        senderName,
      } = (req.body || {}) as {
        query?: string;
        taxId?: string;
        existingServices?: string[];
        availableServices?: string[];
        senderName?: string;
      };

      const cleanQuery = String(query || "").trim();
      const cleanTaxId = String(taxId || "").trim();
      if (!cleanQuery && !cleanTaxId) {
        return res.status(400).json({
          error: "Vui lòng nhập tên doanh nghiệp, mã số thuế hoặc lĩnh vực cần tra cứu.",
        });
      }

      const cleanExisting = Array.isArray(existingServices)
        ? existingServices.map((s) => String(s || "").trim()).filter(Boolean)
        : [];
      const cleanAvailable = Array.isArray(availableServices)
        ? availableServices.map((s) => String(s || "").trim()).filter(Boolean).slice(0, 30)
        : [
            "VNPT-CA",
            "VNPT SmartCA",
            "VNPT-Invoice (Hóa đơn điện tử)",
            "VNPT-BHXH",
            "FiberVNN Doanh nghiệp",
            "VNPT Cloud / SmartCloud",
            "VNPT eContract",
          ];

      const prompt = [
        "Hãy sử dụng công cụ Google Search để tra cứu thông tin thực tế mới nhất về doanh nghiệp/tổ chức tại Việt Nam dưới đây và tư vấn cơ hội bán chéo dịch vụ chuyển đổi số VNPT.",
        cleanQuery ? `- Tên doanh nghiệp / Từ khóa: ${cleanQuery}` : "",
        cleanTaxId ? `- Mã số thuế: ${cleanTaxId}` : "",
        cleanExisting.length > 0
          ? `- Dịch vụ VNPT khách hàng đang sử dụng: ${cleanExisting.join(", ")}`
          : "- Dịch vụ VNPT đang sử dụng: Chưa ghi nhận",
        `- Danh mục dịch vụ VNPT có thể chào bán: ${cleanAvailable.join(", ")}`,
        senderName ? `- Nhân viên tư vấn: ${senderName}` : "",
        "",
        "YÊU CẦU ĐẦU RA: Trả về ĐÚNG 1 khối JSON hợp lệ (không thêm giải thích ngoài JSON) theo cấu trúc sau (bằng tiếng Việt chuẩn xác, không bịa đặt nếu tìm kiếm không thấy thông tin công khai thì ghi rõ chưa có thông tin công khai):",
        "{",
        '  "companyName": "Tên đầy đủ của doanh nghiệp tìm được",',
        '  "taxIdFound": "Mã số thuế nếu tìm thấy, ngược lại để rỗng",',
        '  "industry": "Ngành nghề / lĩnh vực hoạt động chính",',
        '  "location": "Tỉnh/thành phố hoặc địa chỉ trụ sở chính",',
        '  "scaleEstimate": "Ước lượng quy mô / tình trạng hoạt động",',
        '  "summary": "Tóm tắt 2-4 câu về hoạt động, sản phẩm hoặc tin tức đáng chú ý mới nhất",',
        '  "digitalSignals": ["3-5 dấu hiệu nhu cầu chuyển đổi số cụ thể của doanh nghiệp này"],',
        '  "recommendedServices": [',
        '    { "serviceName": "Tên gói dịch vụ VNPT ưu tiên bán chéo", "priority": "HIGH|MEDIUM", "reason": "Lý do thực tế gắn với ngành nghề/quy mô của doanh nghiệp", "suggestedPitch": "Câu mở lời ngắn gọn 1-2 câu" }',
        "  ],",
        '  "zaloOutreachScript": "Tin nhắn Zalo chuyên nghiệp, thân thiện, cá nhân hóa (120-180 chữ) gửi cho khách hàng này",',
        '  "callOpeningScript": "Kịch bản 30 giây mở đầu cuộc gọi tư vấn"',
        "}",
      ]
        .filter(Boolean)
        .join("\n");

      const interaction = await runWithTimeout(
        ai.interactions.create({
          model: "gemini-4-hydrogen",
          input: prompt,
          system_instruction:
            "Bạn là chuyên gia phân tích khách hàng doanh nghiệp B2B của VNPT. Luôn dựa vào kết quả tìm kiếm Google Search thực tế, trung thực, không bịa đặt số liệu. Trả lời bằng tiếng Việt chuyên nghiệp.",
          tools: [{ type: "google_search" }],
          store: false,
        }),
        32000,
        "ai-company-research"
      );

      const rawOutput = (interaction.output_text || "").trim();

      // Extract grounded web citations from model_output annotations
      const citationMap = new Map<string, { url: string; title: string }>();
      for (const step of interaction.steps ?? []) {
        if (step.type === "model_output") {
          for (const block of step.content ?? []) {
            if (block.type === "text") {
              for (const ann of block.annotations ?? []) {
                if (ann.type === "url_citation" && ann.url && !citationMap.has(ann.url)) {
                  let fallbackTitle = ann.url;
                  try {
                    fallbackTitle = new URL(ann.url).hostname.replace(/^www\./, "");
                  } catch {
                    fallbackTitle = ann.url;
                  }
                  citationMap.set(ann.url, {
                    url: ann.url,
                    title: (ann.title || "").trim() || fallbackTitle,
                  });
                }
              }
            }
          }
        }
      }

      let parsed: Record<string, unknown> = {};
      const jsonBlockMatch =
        /```(?:json)?\s*([\s\S]*?)```/i.exec(rawOutput) || /(\{[\s\S]*\})/.exec(rawOutput);
      const candidateJson = jsonBlockMatch ? jsonBlockMatch[1].trim() : rawOutput;
      try {
        parsed = JSON.parse(candidateJson) as Record<string, unknown>;
      } catch {
        parsed = {};
      }

      const rawRecs = Array.isArray(parsed.recommendedServices)
        ? (parsed.recommendedServices as Array<Record<string, unknown>>)
        : [];
      const recommendedServices = rawRecs
        .map((item) => {
          const serviceName = String(item?.serviceName || "").trim();
          if (!serviceName) return null;
          const prio = String(item?.priority || "").toUpperCase() === "HIGH" ? "HIGH" : "MEDIUM";
          return {
            serviceName,
            priority: prio as "HIGH" | "MEDIUM",
            reason: String(item?.reason || "").trim(),
            suggestedPitch: String(item?.suggestedPitch || "").trim(),
          };
        })
        .filter((x): x is NonNullable<typeof x> => Boolean(x))
        .slice(0, 6);

      res.json({
        companyName: String(parsed.companyName || "").trim() || cleanQuery || cleanTaxId,
        taxIdFound: String(parsed.taxIdFound || "").trim() || cleanTaxId,
        industry: String(parsed.industry || "").trim() || "Doanh nghiệp / Tổ chức",
        location: String(parsed.location || "").trim(),
        scaleEstimate: String(parsed.scaleEstimate || "").trim(),
        summary: String(parsed.summary || "").trim() || rawOutput,
        digitalSignals: Array.isArray(parsed.digitalSignals)
          ? parsed.digitalSignals.map((s) => String(s || "").trim()).filter(Boolean).slice(0, 6)
          : [],
        recommendedServices,
        zaloOutreachScript: String(parsed.zaloOutreachScript || "").trim(),
        callOpeningScript: String(parsed.callOpeningScript || "").trim(),
        citations: Array.from(citationMap.values()).slice(0, 10),
        rawFallbackMarkdown: Object.keys(parsed).length === 0 ? rawOutput : "",
      });
    } catch (err: unknown) {
      sendGeminiErrorResponse(res, err, "Không thể tra cứu doanh nghiệp qua Google Search AI");
    }
  });

  app.post("/api/ai/poster-copy", async (req, res) => {
    try {
      const ai = getGeminiClient();
      if (!ai) {
        return res.status(503).json({
          error: "Hệ thống AI chưa sẵn sàng. Vui lòng kiểm tra cấu hình GEMINI_API_KEY.",
        });
      }

      const {
        serviceKey,
        serviceLabel,
        promoMessage,
        targetAudience,
        tone,
        editInstruction,
        previousCopy,
        senderName,
        senderPhone,
        unitName,
      } = (req.body || {}) as {
        serviceKey?: string;
        serviceLabel?: string;
        promoMessage?: string;
        targetAudience?: string;
        tone?: string;
        editInstruction?: string;
        previousCopy?: Record<string, unknown>;
        senderName?: string;
        senderPhone?: string;
        unitName?: string;
      };

      const cleanService = String(serviceLabel || serviceKey || "VNPT-CA").trim();
      const prompt = [
        `Hãy biên tập nội dung Poster / Banner quảng bá thương hiệu VNPT chuyên nghiệp cho dịch vụ: ${cleanService}.`,
        promoMessage ? `- Thông điệp khuyến mãi / ưu đãi trọng tâm: ${String(promoMessage).trim()}` : "",
        targetAudience ? `- Nhóm khách hàng mục tiêu: ${String(targetAudience).trim()}` : "",
        tone ? `- Phong cách truyền thông: ${String(tone).trim()}` : "",
        senderName ? `- Nhân viên phụ trách: ${String(senderName).trim()}` : "",
        senderPhone ? `- Số điện thoại / Zalo tư vấn: ${String(senderPhone).trim()}` : "",
        unitName ? `- Đơn vị VNPT: ${String(unitName).trim()}` : "",
        editInstruction
          ? `- YÊU CẦU CHỈNH SỬA TỪ NGƯỜI DÙNG (ưu tiên áp dụng vào bản trước): ${String(editInstruction).trim()}`
          : "",
        previousCopy
          ? `- Bản nội dung trước đó: ${JSON.stringify(previousCopy).slice(0, 1500)}`
          : "",
        "",
        "Yêu cầu ngắn gọn, súc tích để trình bày đẹp trên poster đồ họa (không dài dòng):",
        "- badgeText: nhãn nhỏ 2-5 từ (VD: GIẢI PHÁP SỐ VNPT)",
        "- headline: tiêu đề chính cực kỳ thu hút, tối đa 9 từ, viết hoa chữ đầu tự nhiên",
        "- subheadline: mô tả phụ 1 câu ngắn tối đa 18 từ",
        "- priceHighlight: điểm nhấn ưu đãi/giá ngắn gọn tối đa 8 từ (VD: Tặng thêm 6 tháng sử dụng)",
        "- benefits: mảng đúng 3 gạch đầu dòng lợi ích cốt lõi, mỗi ý tối đa 10 từ",
        "- ctaText: nút kêu gọi hành động 3-6 từ (VD: Đăng ký lắp đặt trong ngày)",
        "- zaloCaption: bài đăng Zalo/Facebook 80-140 chữ kèm lời mời liên hệ nhân viên và 3-4 hashtag VNPT",
      ]
        .filter(Boolean)
        .join("\n");

      const interaction = await runWithTimeout(
        ai.interactions.create({
          model: "gemini-4-hydrogen",
          input: prompt,
          system_instruction:
            "Bạn là giám đốc sáng tạo nội dung truyền thông doanh nghiệp của VNPT. Viết tiếng Việt sắc nét, chuẩn mực thương hiệu viễn thông số VNPT, tối ưu hiển thị trên poster đồ họa và tin đăng Zalo.",
          store: false,
          response_format: {
            type: "text",
            mime_type: "application/json",
            schema: {
              type: "object",
              properties: {
                badgeText: { type: "string" },
                headline: { type: "string" },
                subheadline: { type: "string" },
                priceHighlight: { type: "string" },
                benefits: {
                  type: "array",
                  items: { type: "string" },
                },
                ctaText: { type: "string" },
                zaloCaption: { type: "string" },
                recommendedTheme: { type: "string" },
              },
              required: [
                "badgeText",
                "headline",
                "subheadline",
                "priceHighlight",
                "benefits",
                "ctaText",
                "zaloCaption",
              ],
            },
          },
        }),
        22000,
        "ai-poster-copy"
      );

      const parsed = JSON.parse((interaction.output_text || "{}").trim()) as Record<string, unknown>;
      const rawBenefits = Array.isArray(parsed.benefits)
        ? parsed.benefits.map((b) => String(b || "").trim()).filter(Boolean).slice(0, 4)
        : [];

      res.json({
        badgeText: String(parsed.badgeText || "").trim() || "GIẢI PHÁP SỐ VNPT",
        headline: String(parsed.headline || "").trim() || `${cleanService} — Chuẩn Số Doanh Nghiệp`,
        subheadline:
          String(parsed.subheadline || "").trim() ||
          "Triển khai nhanh chóng, bảo mật chuẩn quốc gia, hỗ trợ kỹ thuật 24/7.",
        priceHighlight: String(parsed.priceHighlight || "").trim() || "Ưu đãi doanh nghiệp tháng này",
        benefits:
          rawBenefits.length > 0
            ? rawBenefits
            : [
                "Khởi tạo nhanh trong ngày, thủ tục gọn nhẹ",
                "Bảo mật chuẩn Bộ TT&TT, pháp lý đầy đủ",
                "Hỗ trợ kỹ thuật tận nơi từ đội ngũ VNPT",
              ],
        ctaText: String(parsed.ctaText || "").trim() || "Liên hệ tư vấn & báo giá ngay",
        zaloCaption: String(parsed.zaloCaption || "").trim(),
        recommendedTheme: String(parsed.recommendedTheme || "").trim(),
      });
    } catch (err: unknown) {
      sendGeminiErrorResponse(res, err, "Không thể tạo nội dung Poster VNPT AI");
    }
  });

  app.post("/api/ai/voice-transcribe", async (req, res) => {
    try {
      const audioAi = getAudioGeminiClient();
      if (!audioAi) {
        return res.status(503).json({
          error: "Hệ thống AI chưa sẵn sàng. Vui lòng kiểm tra cấu hình GEMINI_API_KEY.",
        });
      }

      const { audioDataUrl, mimeType } = (req.body || {}) as {
        audioDataUrl?: string;
        mimeType?: string;
      };

      const parsedAudio = parseDataUrl(String(audioDataUrl || ""), String(mimeType || "audio/webm"));
      if (!parsedAudio || !parsedAudio.base64Data) {
        return res.status(400).json({
          error: "Không nhận được dữ liệu âm thanh để nhận diện giọng nói.",
        });
      }

      // Strip codec suffixes such as "audio/webm;codecs=opus" -> "audio/webm"
      const cleanMime = (parsedAudio.mimeType || "audio/webm").split(";")[0].trim().toLowerCase();
      const allowedAudioMimes = new Set([
        "audio/webm",
        "audio/mp3",
        "audio/mpeg",
        "audio/wav",
        "audio/x-wav",
        "audio/ogg",
        "audio/mp4",
        "audio/m4a",
        "audio/aac",
        "audio/flac",
      ]);
      const finalMime = allowedAudioMimes.has(cleanMime) ? cleanMime : "audio/webm";

      const interaction = await runWithTimeout(
        audioAi.interactions.create({
          model: "gemini-3.5-transcribe",
          input: [
            {
              type: "audio",
              data: parsedAudio.base64Data,
              mime_type: finalMime,
            },
            {
              type: "text",
              text: "Chuyển chính xác đoạn ghi âm tiếng Việt này thành văn bản có dấu đầy đủ. Chú ý giữ chính xác các mã số thuế (10 hoặc 13 chữ số), số điện thoại, số tiền VNĐ và tên dịch vụ viễn thông VNPT như VNPT-CA, SmartCA, VNPT-Invoice, Hóa đơn điện tử, BHXH, FiberVNN, VNPT Cloud. Chỉ trả về phần nội dung văn bản đã chép, không thêm lời bình.",
            },
          ],
          store: false,
        }),
        28000,
        "ai-voice-transcribe"
      );

      const transcript = (interaction.output_text || "").trim();
      if (!transcript) {
        return res.status(422).json({
          error: "Không nghe rõ nội dung giọng nói. Vui lòng thử ghi âm lại gần micro hơn.",
        });
      }

      res.json({ transcript });
    } catch (err: unknown) {
      sendGeminiErrorResponse(res, err, "Không thể nhận diện giọng nói AI");
    }
  });

  app.post("/api/ai/tts-briefing", async (req, res) => {
    try {
      const ai = getGeminiClient();
      const audioAi = getAudioGeminiClient();
      if (!ai || !audioAi) {
        return res.status(503).json({
          error: "Hệ thống AI chưa sẵn sàng. Vui lòng kiểm tra cấu hình GEMINI_API_KEY.",
        });
      }

      const {
        customScript,
        voice,
        speakerStyle,
        contextSummary,
        senderName,
      } = (req.body || {}) as {
        customScript?: string;
        voice?: string;
        speakerStyle?: string;
        contextSummary?: {
          periodLabel?: string;
          billedContractCount?: number;
          unbilledContractCount?: number;
          totalRevenuePreTax?: number;
          totalRevenueAfterTax?: number;
          unpaidDebt?: number;
          unpaidCount?: number;
          monthlyTarget?: number;
          targetProgressPct?: number;
          expiringCount?: number;
          topUrgentItems?: string[];
        };
        senderName?: string;
      };

      const allowedVoices = new Set(["Kore", "Puck", "Zephyr", "Fenrir", "Charon"]);
      const selectedVoice = allowedVoices.has(String(voice || "")) ? String(voice) : "Kore";

      let scriptText = String(customScript || "").trim();

      if (!scriptText) {
        const ctx = contextSummary || {};
        const urgentList = Array.isArray(ctx.topUrgentItems)
          ? ctx.topUrgentItems.map((s) => String(s || "").trim()).filter(Boolean).slice(0, 4)
          : [];

        const scriptPrompt = [
          "Hãy viết một bản tin điều hành ngắn gọn bằng tiếng Việt (khoảng 95 đến 135 từ, đọc trong 40-55 giây) để đọc thành tiếng cho nhân viên kinh doanh VNPT nghe nhanh đầu giờ làm việc.",
          `Nhân viên: ${senderName || "Anh/Chị"}`,
          `Kỳ đang xem: ${ctx.periodLabel || "Hiện tại"}`,
          `Số thuê bao đã xuất hóa đơn (tính doanh thu): ${Number(ctx.billedContractCount) || 0} hợp đồng`,
          `Số thuê bao chưa xuất hóa đơn (chưa tính vào doanh thu & công nợ): ${Number(ctx.unbilledContractCount) || 0} hợp đồng`,
          `Doanh thu trước thuế (đã xuất HĐ): ${Math.round(Number(ctx.totalRevenuePreTax) || 0).toLocaleString("vi-VN")} đồng`,
          `Tổng doanh thu sau thuế (đã xuất HĐ): ${Math.round(Number(ctx.totalRevenueAfterTax) || 0).toLocaleString("vi-VN")} đồng`,
          `Công nợ chưa thu (đã xuất HĐ): ${Math.round(Number(ctx.unpaidDebt) || 0).toLocaleString("vi-VN")} đồng (${Number(ctx.unpaidCount) || 0} hợp đồng)`,
          Number(ctx.monthlyTarget) > 0
            ? `Chỉ tiêu KPI tháng: ${Math.round(Number(ctx.monthlyTarget)).toLocaleString("vi-VN")} đồng (đạt ${Number(ctx.targetProgressPct) || 0}%)`
            : "Chỉ tiêu KPI tháng: Chưa thiết lập",
          `Hợp đồng sắp hết hạn / cần gia hạn: ${Number(ctx.expiringCount) || 0} hồ sơ`,
          urgentList.length > 0 ? `Việc cần ưu tiên: ${urgentList.join("; ")}` : "",
          "",
          "Quy tắc viết lời đọc:",
          "- Văn phong tự nhiên như phát thanh viên bản tin nội bộ thân thiện, rõ ràng, truyền năng lượng tích cực.",
          "- Không dùng ký hiệu markdown, không dùng dấu sao, không gạch đầu dòng, không viết tắt khó đọc (viết thành chữ dễ đọc như 'triệu đồng', 'phần trăm', 'hợp đồng').",
          "- Chỉ trả về đúng đoạn văn bản lời đọc.",
        ]
          .filter(Boolean)
          .join("\n");

        const scriptInteraction = await runWithTimeout(
          ai.interactions.create({
            model: "gemini-4-hydrogen",
            input: scriptPrompt,
            system_instruction:
              "Bạn là biên tập viên bản tin điều hành kinh doanh VNPT. Viết lời đọc tiếng Việt mượt mà, dễ nghe, ngắn gọn, chính xác số liệu.",
            store: false,
          }),
          18000,
          "ai-tts-script"
        );
        scriptText = (scriptInteraction.output_text || "").replace(/[*#_`]/g, "").trim();
      }

      if (!scriptText) {
        return res.status(400).json({
          error: "Không có nội dung bản tin để chuyển thành giọng nói.",
        });
      }

      // Cap script length for fast reliable unary WAV output
      const cappedScript = scriptText.slice(0, 1400);

      const ttsInteraction = await runWithTimeout(
        audioAi.interactions.create({
          model: "gemini-3.8-flash-lite-tts",
          input: [
            {
              type: "text",
              text: cappedScript,
              annotations: [
                {
                  type: "speech_metadata",
                  style:
                    String(speakerStyle || "").trim() ||
                    "Clear, warm, professional Vietnamese corporate briefing announcer",
                },
              ],
            },
          ],
          response_format: { type: "audio" },
          generation_config: {
            speech_config: [
              {
                language: "vi-VN",
                voice: selectedVoice,
              },
            ],
          },
          store: false,
        }),
        32000,
        "ai-tts-audio"
      );

      const outputAudio = ttsInteraction.output_audio;
      if (!outputAudio?.data) {
        return res.status(502).json({
          error: "Mô hình đọc giọng nói không trả về dữ liệu âm thanh. Vui lòng thử lại.",
        });
      }

      res.json({
        scriptText: cappedScript,
        audioBase64: outputAudio.data,
        mimeType: outputAudio.mime_type || "audio/wav",
        voice: selectedVoice,
      });
    } catch (err: unknown) {
      sendGeminiErrorResponse(res, err, "Không thể tạo bản tin giọng nói AI");
    }
  });

  const smsCooldownByUser = new Map<string, number>();
  const smsRequestsByIp = new Map<string, number[]>();

  function isPrivateOrLoopbackHost(hostname: string): boolean {
    const h = hostname.trim().toLowerCase().replace(/^\[|\]$/g, '');
    if (!h || h === 'localhost' || h === '::1' || h === '0.0.0.0') return true;
    if (h.startsWith('127.') || h.startsWith('10.') || h.startsWith('169.254.')) return true;
    if (h.startsWith('192.168.')) return true;
    const m172 = /^172\.(\d+)\./.exec(h);
    if (m172) {
      const oct2 = Number(m172[1]);
      if (oct2 >= 16 && oct2 <= 31) return true;
    }
    return false;
  }

  function normalizeServerPhoneVN(rawPhone: string): string {
    const cleaned = String(rawPhone || '').replace(/[\s.\-()]/g, '').trim();
    if (!cleaned) return '';
    if (cleaned.startsWith('+84')) return `0${cleaned.slice(3)}`;
    if (cleaned.startsWith('84') && cleaned.length >= 11) return `0${cleaned.slice(2)}`;
    return cleaned;
  }

  app.post("/api/auth/send-temp-password-sms", async (req, res) => {
    try {
      const { phone, username, displayName, tempPassword } = (req.body || {}) as {
        phone?: string;
        username?: string;
        displayName?: string;
        tempPassword?: string;
      };

      const cleanUsername = String(username || "").trim().toLowerCase();
      const localPhone = normalizeServerPhoneVN(String(phone || ""));
      const cleanCode = String(tempPassword || "").trim();

      if (!/^[a-z0-9._-]{1,64}$/.test(cleanUsername)) {
        res.status(400).json({ error: "Tên đăng nhập không hợp lệ." });
        return;
      }
      if (!/^0\d{9,10}$/.test(localPhone)) {
        res.status(400).json({ error: "Số điện thoại nhân viên không hợp lệ." });
        return;
      }
      if (!/^\d{8}$/.test(cleanCode)) {
        res.status(400).json({ error: "Mật khẩu tạm thời phải gồm đúng 8 chữ số." });
        return;
      }

      const now = Date.now();
      const clientIp =
        String(req.headers["x-forwarded-for"] || req.socket.remoteAddress || "unknown")
          .split(",")[0]
          .trim();

      // Prune expired rate-limit entries
      for (const [k, ts] of smsCooldownByUser.entries()) {
        if (now - ts > 60_000) smsCooldownByUser.delete(k);
      }
      for (const [ipKey, stamps] of smsRequestsByIp.entries()) {
        const recent = stamps.filter((t) => now - t < 15 * 60_000);
        if (recent.length === 0) smsRequestsByIp.delete(ipKey);
        else smsRequestsByIp.set(ipKey, recent);
      }

      const userCooldownKey = `${cleanUsername}:${localPhone}`;
      const lastUserSentAt = smsCooldownByUser.get(userCooldownKey) || 0;
      const cooldownLeftSec = Math.ceil((60_000 - (now - lastUserSentAt)) / 1000);
      if (cooldownLeftSec > 0) {
        res.status(429).json({
          error: `Vui lòng đợi ${cooldownLeftSec} giây trước khi yêu cầu gửi lại SMS.`,
        });
        return;
      }

      const ipStamps = smsRequestsByIp.get(clientIp) || [];
      if (ipStamps.length >= 10) {
        res.status(429).json({
          error: "Quá nhiều yêu cầu gửi SMS trong thời gian ngắn. Vui lòng thử lại sau ít phút.",
        });
        return;
      }

      const phoneE164 = `+84${localPhone.slice(1)}`;
      const smsContent = `[VNPT Worklog] Mat khau tam thoi cua tai khoan @${cleanUsername} la: ${cleanCode}. Vui long dang nhap va doi mat khau moi ngay.`;

      const esmsKey = (process.env.ESMS_API_KEY || "").trim();
      const esmsSecret = (process.env.ESMS_SECRET_KEY || "").trim();
      const esmsBrand = (process.env.ESMS_BRANDNAME || "").trim();

      const speedSmsToken = (process.env.SPEEDSMS_ACCESS_TOKEN || "").trim();
      const speedSmsSender = (process.env.SPEEDSMS_SENDER || "").trim();

      const twilioSid = (process.env.TWILIO_ACCOUNT_SID || "").trim();
      const twilioToken = (process.env.TWILIO_AUTH_TOKEN || "").trim();
      const twilioFrom = (process.env.TWILIO_FROM_NUMBER || "").trim();

      const webhookUrl = (process.env.SMS_WEBHOOK_URL || "").trim();
      const webhookSecret = (process.env.SMS_WEBHOOK_SECRET || "").trim();

      let providerUsed = "";

      if (esmsKey && esmsSecret) {
        const resp = await fetch(
          "https://rest.esms.vn/MainService.svc/json/SendMultipleMessage_V4_post_json/",
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              ApiKey: esmsKey,
              SecretKey: esmsSecret,
              Phone: localPhone,
              Content: smsContent,
              SmsType: esmsBrand ? "2" : "8",
              ...(esmsBrand ? { Brandname: esmsBrand } : {}),
            }),
          }
        );
        const body = (await resp.json().catch(() => ({}))) as {
          CodeResult?: string;
          ErrorMessage?: string;
        };
        if (!resp.ok || (body.CodeResult && body.CodeResult !== "100")) {
          res.status(502).json({
            error: `Không thể gửi SMS qua cổng eSMS (${body.ErrorMessage || resp.status}).`,
          });
          return;
        }
        providerUsed = "eSMS";
      } else if (speedSmsToken) {
        const basic = Buffer.from(`${speedSmsToken}:x`).toString("base64");
        const resp = await fetch("https://api.speedsms.vn/index.php/sms/send", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Basic ${basic}`,
          },
          body: JSON.stringify({
            to: [localPhone],
            content: smsContent,
            sms_type: speedSmsSender ? 2 : 5,
            ...(speedSmsSender ? { sender: speedSmsSender } : {}),
          }),
        });
        const body = (await resp.json().catch(() => ({}))) as {
          status?: string;
          message?: string;
        };
        if (!resp.ok || body.status === "error") {
          res.status(502).json({
            error: `Không thể gửi SMS qua cổng SpeedSMS (${body.message || resp.status}).`,
          });
          return;
        }
        providerUsed = "SpeedSMS";
      } else if (twilioSid && twilioToken && twilioFrom) {
        const basic = Buffer.from(`${twilioSid}:${twilioToken}`).toString("base64");
        const form = new URLSearchParams({
          To: phoneE164,
          From: twilioFrom,
          Body: smsContent,
        });
        const resp = await fetch(
          `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(twilioSid)}/Messages.json`,
          {
            method: "POST",
            headers: {
              Authorization: `Basic ${basic}`,
              "Content-Type": "application/x-www-form-urlencoded",
            },
            body: form.toString(),
          }
        );
        if (!resp.ok) {
          res.status(502).json({
            error: `Không thể gửi SMS qua cổng Twilio (HTTP ${resp.status}).`,
          });
          return;
        }
        providerUsed = "Twilio";
      } else if (webhookUrl) {
        let parsedUrl: URL;
        try {
          parsedUrl = new URL(webhookUrl);
        } catch {
          res.status(500).json({ error: "Cấu hình SMS_WEBHOOK_URL không hợp lệ." });
          return;
        }
        if (
          (parsedUrl.protocol !== "https:" && parsedUrl.protocol !== "http:") ||
          isPrivateOrLoopbackHost(parsedUrl.hostname)
        ) {
          res.status(500).json({ error: "SMS_WEBHOOK_URL không được phép trỏ tới địa chỉ nội bộ." });
          return;
        }
        const resp = await fetch(parsedUrl.toString(), {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            ...(webhookSecret ? { Authorization: `Bearer ${webhookSecret}` } : {}),
          },
          body: JSON.stringify({
            phone: localPhone,
            phoneE164,
            username: cleanUsername,
            displayName: String(displayName || cleanUsername).slice(0, 120),
            message: smsContent,
            tempPassword: cleanCode,
            sentAt: new Date().toISOString(),
          }),
        });
        if (!resp.ok) {
          res.status(502).json({
            error: `Cổng SMS Webhook phản hồi lỗi (HTTP ${resp.status}).`,
          });
          return;
        }
        providerUsed = "SMS Webhook";
      } else {
        res.status(503).json({
          code: "SMS_NOT_CONFIGURED",
          error:
            "Chưa cấu hình cổng gửi SMS (ESMS_API_KEY, SPEEDSMS_ACCESS_TOKEN, TWILIO_* hoặc SMS_WEBHOOK_URL) trong Settings > Secrets.",
        });
        return;
      }

      smsCooldownByUser.set(userCooldownKey, now);
      smsRequestsByIp.set(clientIp, [...ipStamps, now]);

      res.json({
        sent: true,
        provider: providerUsed,
        maskedPhone: `${localPhone.slice(0, 4)}***${localPhone.slice(-3)}`,
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Lỗi máy chủ khi gửi SMS.";
      res.status(500).json({ error: `Không thể gửi tin nhắn SMS: ${msg}` });
    }
  });

  // ==================== SERVER SESSION AUTH & RBAC ====================
  const resolveServerSessionSecret = (): string => {
    const envSecret = (process.env.SESSION_SECRET || "").trim();
    if (envSecret) return envSecret;
    const secretFile = path.join(os.tmpdir(), "vnpt-app-session-secret.key");
    try {
      if (fs.existsSync(secretFile)) {
        const stored = fs.readFileSync(secretFile, "utf-8").trim();
        if (stored.length >= 32) return stored;
      }
      const generated = crypto.randomBytes(32).toString("hex");
      fs.writeFileSync(secretFile, generated, { mode: 0o600 });
      return generated;
    } catch {
      return crypto.randomBytes(32).toString("hex");
    }
  };
  const APP_SESSION_SECRET = resolveServerSessionSecret();
  const APP_SESSION_TTL_MS = 24 * 60 * 60 * 1000;
  const MORNING_DIGEST_DEFAULT_OWNER =
    String(process.env.TELEGRAM_MORNING_DIGEST_USER || "kiendt.stg")
      .trim()
      .toLowerCase() || "kiendt.stg";
  const authFailuresByKey = new Map<string, number[]>();

  interface VerifiedAppSession {
    username: string;
    isAdmin: boolean;
  }

  function safeTimingEqualString(a: string, b: string): boolean {
    const aBuf = Buffer.from(a, "utf-8");
    const bBuf = Buffer.from(b, "utf-8");
    if (aBuf.length !== bBuf.length) {
      crypto.timingSafeEqual(aBuf, aBuf);
      return false;
    }
    return crypto.timingSafeEqual(aBuf, bBuf);
  }

  function signAppSessionToken(
    username: string,
    isAdmin: boolean
  ): { token: string; expiresAt: string } {
    const now = Date.now();
    const exp = now + APP_SESSION_TTL_MS;
    const payloadB64 = Buffer.from(
      JSON.stringify({ u: username, a: isAdmin, iat: now, exp }),
      "utf-8"
    ).toString("base64url");
    const sig = crypto
      .createHmac("sha256", APP_SESSION_SECRET)
      .update(payloadB64)
      .digest("base64url");
    return {
      token: `${payloadB64}.${sig}`,
      expiresAt: new Date(exp).toISOString(),
    };
  }

  function verifyAppSessionToken(rawToken: string): VerifiedAppSession | null {
    const trimmed = String(rawToken || "").trim();
    const dotIdx = trimmed.indexOf(".");
    if (dotIdx <= 0 || dotIdx >= trimmed.length - 1) return null;
    const payloadB64 = trimmed.slice(0, dotIdx);
    const sig = trimmed.slice(dotIdx + 1);
    const expectedSig = crypto
      .createHmac("sha256", APP_SESSION_SECRET)
      .update(payloadB64)
      .digest("base64url");
    if (!safeTimingEqualString(sig, expectedSig)) return null;
    try {
      const parsed = JSON.parse(
        Buffer.from(payloadB64, "base64url").toString("utf-8")
      ) as { u?: string; a?: boolean; exp?: number };
      const u = String(parsed.u || "").trim().toLowerCase();
      if (!/^[a-z0-9._-]{1,64}$/.test(u)) return null;
      if (!parsed.exp || Date.now() > Number(parsed.exp)) return null;
      return { username: u, isAdmin: Boolean(parsed.a) };
    } catch {
      return null;
    }
  }

  function extractAppSession(req: express.Request): VerifiedAppSession | null {
    const authHeader = String(req.headers.authorization || "").trim();
    if (!authHeader.toLowerCase().startsWith("bearer ")) return null;
    return verifyAppSessionToken(authHeader.slice(7).trim());
  }

  function requireAppSession(
    req: express.Request,
    res: express.Response
  ): VerifiedAppSession | null {
    const session = extractAppSession(req);
    if (!session) {
      res.status(401).json({
        error: "Phiên đăng nhập chưa được xác thực hoặc đã hết hạn. Vui lòng đăng nhập lại.",
      });
      return null;
    }
    return session;
  }

  function requireAdminSession(
    req: express.Request,
    res: express.Response
  ): VerifiedAppSession | null {
    const session = requireAppSession(req, res);
    if (!session) return null;
    if (!session.isAdmin) {
      res.status(403).json({
        error: "Chỉ tài khoản Admin mới có quyền quản lý hoặc thay đổi cấu hình Bot Telegram.",
      });
      return null;
    }
    return session;
  }

  app.post("/api/auth/session", async (req, res) => {
    try {
      const { username, password } = (req.body || {}) as {
        username?: string;
        password?: string;
      };
      const uname = String(username || "").trim().toLowerCase();
      const pwd = String(password || "");
      if (!/^[a-z0-9._-]{1,64}$/.test(uname) || !pwd) {
        res.status(400).json({ error: "Thông tin đăng nhập không hợp lệ." });
        return;
      }

      const clientIp =
        String(req.headers["x-forwarded-for"] || req.socket.remoteAddress || "unknown")
          .split(",")[0]
          .trim() || "unknown";
      const rateKey = `${clientIp}:${uname}`;
      const now = Date.now();
      const recentFails = (authFailuresByKey.get(rateKey) || []).filter(
        (ts) => now - ts < 5 * 60 * 1000
      );
      if (recentFails.length >= 20) {
        res.status(429).json({
          error: "Quá nhiều lần xác thực thất bại. Vui lòng thử lại sau 5 phút.",
        });
        return;
      }

      const doc = await fetchFullUserDocFromFirestore(uname);
      if (!doc || !doc.data || doc.data.deletedAt) {
        authFailuresByKey.set(rateKey, [...recentFails, now]);
        res.status(401).json({ error: "Tài khoản không tồn tại hoặc đã bị xóa." });
        return;
      }

      const lockedUntilMs =
        uname === "admin" && doc.data.lockedUntil
          ? new Date(String(doc.data.lockedUntil)).getTime()
          : 0;
      const adminCooldownExpired =
        uname === "admin" &&
        Boolean(doc.data.isLocked) &&
        Number.isFinite(lockedUntilMs) &&
        lockedUntilMs > 0 &&
        now >= lockedUntilMs;

      if (doc.data.isLocked && !adminCooldownExpired) {
        res.status(403).json({ error: "Tài khoản đang bị tạm khóa." });
        return;
      }

      const storedPassword = String(doc.data.password || "");
      if (!storedPassword || !safeTimingEqualString(pwd, storedPassword)) {
        authFailuresByKey.set(rateKey, [...recentFails, now]);
        res.status(401).json({ error: "Mật khẩu không chính xác." });
        return;
      }

      authFailuresByKey.delete(rateKey);
      const isAdmin = uname === "admin" || String(doc.data.role || "").toLowerCase() === "admin";
      const issued = signAppSessionToken(uname, isAdmin);
      maybeTriggerScheduledTelegramDigests(resolveAppPublicBaseUrl(req));
      res.json({
        ok: true,
        username: uname,
        isAdmin,
        token: issued.token,
        expiresAt: issued.expiresAt,
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Không thể khởi tạo phiên xác thực.";
      res.status(500).json({ error: msg });
    }
  });

  // ==================== TELEGRAM BOT INTEGRATION ====================
  interface PairedTelegramChat {
    chatId: string;
    title: string;
    username: string;
    pairedAt: string;
    ownerUsername?: string;
  }

  interface TelegramInboxItem {
    id: string;
    updateId: number;
    messageId: number;
    chatId: string;
    chatTitle: string;
    senderName: string;
    senderUsername: string;
    targetOwnerUsername?: string;
    receivedAt: string;
    sourceKind: "TEXT" | "PHOTO" | "PDF" | "DOCX" | "TEXT_FILE";
    fileName?: string;
    rawText: string;
    parsed: ParsedContractIntakeResult;
    taxLookup: ServerTaxLookupResult | null;
    status: "NEW" | "LINKED" | "IGNORED" | "REJECTED" | "DELETED";
    linkedContractNote?: string;
    linkedAt?: string;
    dismissedReason?: string;
    dismissedAt?: string;
    dismissedBy?: string;
  }

  interface TelegramMorningDigestConfig {
    enabled: boolean;
    hourVN: number;
    minuteVN: number;
    lastSentByChat: Record<string, string>;
  }

  interface TelegramCustomPreset {
    id: string;
    trigger: string;
    label: string;
    description: string;
    template: string;
    defaultOwner?: string;
    enabled: boolean;
    updatedAt: string;
  }

  interface TelegramPeriodicReportConfig {
    weeklyEnabled: boolean;
    monthlyEnabled: boolean;
    hourVN: number;
    minuteVN: number;
    lastWeeklySentKey: string;
    lastMonthlySentKey: string;
  }

  interface TelegramPersistedState {
    updateOffset: number;
    pairedChats: PairedTelegramChat[];
    items: TelegramInboxItem[];
    activeOwnerUsername?: string;
    workspaceCache?: Record<string, ProjectWorkspaceData>;
    morningDigest?: TelegramMorningDigestConfig;
    periodicReport?: TelegramPeriodicReportConfig;
    customPresets?: TelegramCustomPreset[];
  }

  function sanitizePeriodicReportConfig(
    raw?: Partial<TelegramPeriodicReportConfig>
  ): TelegramPeriodicReportConfig {
    const h = Number(raw?.hourVN);
    const m = Number(raw?.minuteVN);
    return {
      weeklyEnabled: raw?.weeklyEnabled !== false,
      monthlyEnabled: raw?.monthlyEnabled !== false,
      hourVN: Number.isFinite(h) && h >= 0 && h <= 23 ? Math.floor(h) : 17,
      minuteVN: Number.isFinite(m) && m >= 0 && m <= 59 ? Math.floor(m) : 0,
      lastWeeklySentKey: String(raw?.lastWeeklySentKey || "").trim(),
      lastMonthlySentKey: String(raw?.lastMonthlySentKey || "").trim(),
    };
  }

  const TELEGRAM_CUSTOM_VARIABLES = [
    {
      key: "{{ds_mst_kh}}",
      label: "Danh sách MST & tên KH",
      description:
        "Hiện toàn bộ MST & tên khách hàng đã lưu; nếu gõ kèm tên gần đúng sau lệnh (vd: mst tuyết nga) sẽ tự động lọc gần đúng.",
    },
    {
      key: "{{tim_kh}}",
      label: "Chi tiết KH gần đúng",
      description:
        "Tìm khách hàng theo tên gần đúng hoặc MST, hiển thị MST, Tên, Đại diện, SĐT và Địa chỉ.",
    },
    {
      key: "{{tong_kh}}",
      label: "Tổng số khách hàng",
      description: "Tổng số khách hàng đã lưu trong danh bạ.",
    },
    {
      key: "{{doanh_thu_thang}}",
      label: "Doanh thu tháng này",
      description: "Tổng doanh thu trước thuế trong tháng hiện tại (VNĐ).",
    },
    {
      key: "{{kpi_thang}}",
      label: "% KPI tháng",
      description: "Tỷ lệ % hoàn thành chỉ tiêu doanh thu tháng hiện tại.",
    },
    {
      key: "{{so_hd_thang}}",
      label: "Số HĐ tháng này",
      description: "Tổng số hợp đồng phát sinh trong tháng hiện tại.",
    },
    {
      key: "{{cong_no}}",
      label: "Công nợ chưa thu",
      description: "Tổng số tiền & số hồ sơ đã xuất hóa đơn nhưng chưa thu tiền.",
    },
    {
      key: "{{chua_xuat_hd}}",
      label: "Chưa xuất hóa đơn",
      description: "Số hồ sơ hợp đồng chưa xuất hóa đơn.",
    },
    {
      key: "{{sap_het_han}}",
      label: "Sắp hết hạn (45 ngày)",
      description: "Số hồ sơ sắp hết hạn hoặc quá hạn trong 45 ngày tới.",
    },
    {
      key: "{{tai_khoan}}",
      label: "Tài khoản tra cứu",
      description: "Tên tài khoản đang lấy dữ liệu (vd: @kiendt.stg).",
    },
    {
      key: "{{tu_khoa}}",
      label: "Từ khóa gõ kèm",
      description: "Phần chữ người dùng gõ phía sau lệnh (vd: tuyết nga).",
    },
    {
      key: "{{ngay_hom_nay}}",
      label: "Ngày hôm nay",
      description: "Ngày hiện tại theo giờ Việt Nam (dd/mm/yyyy).",
    },
  ] as const;

  const DEFAULT_CUSTOM_TELEGRAM_PRESETS: TelegramCustomPreset[] = [
    {
      id: "preset_mst_default",
      trigger: "mst",
      label: "Tra cứu MST & Danh sách khách hàng",
      description:
        "Gõ 'mst' để hiện toàn bộ mã số thuế & tên khách hàng đã lưu, hoặc gõ 'mst <tên gần đúng>' (hay nhắn trực tiếp tên khách hàng gần đúng) để hiện ngay MST.",
      template:
        "🧾 TRA CỨU MÃ SỐ THUẾ KHÁCH HÀNG ({{tai_khoan}} • {{tong_kh}} KH)\n{{ds_mst_kh}}",
      defaultOwner: "kiendt.stg",
      enabled: true,
      updatedAt: new Date(0).toISOString(),
    },
  ];

  function sanitizeCustomTelegramPresets(raw?: unknown): TelegramCustomPreset[] {
    if (!Array.isArray(raw)) {
      return DEFAULT_CUSTOM_TELEGRAM_PRESETS.map((p) => ({ ...p }));
    }
    const seen = new Set<string>();
    const out: TelegramCustomPreset[] = [];
    for (const entry of raw) {
      if (!entry || typeof entry !== "object") continue;
      const e = entry as Partial<TelegramCustomPreset>;
      const trigger = String(e.trigger || "")
        .trim()
        .replace(/^\/+/, "")
        .toLowerCase()
        .replace(/\s+/g, "_");
      if (!/^[a-z0-9._-]{1,40}$/.test(trigger) || seen.has(trigger)) continue;
      seen.add(trigger);
      const id =
        String(e.id || "").trim().slice(0, 64) ||
        `preset_${trigger}_${crypto.randomBytes(2).toString("hex")}`;
      const defaultOwnerRaw = String(e.defaultOwner || "").trim().toLowerCase();
      out.push({
        id,
        trigger,
        label: String(e.label || trigger.toUpperCase()).trim().slice(0, 80) || trigger.toUpperCase(),
        description: String(e.description || "").trim().slice(0, 240),
        template: String(e.template || "").trim().slice(0, 2000),
        ...(defaultOwnerRaw && /^[a-z0-9._-]{1,64}$/.test(defaultOwnerRaw)
          ? { defaultOwner: defaultOwnerRaw }
          : {}),
        enabled: e.enabled !== false,
        updatedAt: String(e.updatedAt || new Date().toISOString()),
      });
      if (out.length >= 40) break;
    }
    return out;
  }

  interface TelegramUser {
    id: number;
    is_bot?: boolean;
    first_name?: string;
    last_name?: string;
    username?: string;
  }

  interface TelegramChat {
    id: number;
    type: string;
    title?: string;
    username?: string;
    first_name?: string;
    last_name?: string;
  }

  interface TelegramPhotoSize {
    file_id: string;
    file_size?: number;
    width?: number;
    height?: number;
  }

  interface TelegramDocument {
    file_id: string;
    file_name?: string;
    mime_type?: string;
    file_size?: number;
  }

  interface TelegramVoiceOrAudio {
    file_id: string;
    duration?: number;
    mime_type?: string;
    file_size?: number;
    file_name?: string;
  }

  interface TelegramMessage {
    message_id: number;
    date: number;
    from?: TelegramUser;
    chat: TelegramChat;
    text?: string;
    caption?: string;
    photo?: TelegramPhotoSize[];
    document?: TelegramDocument;
    voice?: TelegramVoiceOrAudio;
    audio?: TelegramVoiceOrAudio;
  }

  interface TelegramCallbackQuery {
    id: string;
    from: TelegramUser;
    message?: TelegramMessage;
    data?: string;
  }

  interface TelegramUpdate {
    update_id: number;
    message?: TelegramMessage;
    channel_post?: TelegramMessage;
    callback_query?: TelegramCallbackQuery;
  }

  const TELEGRAM_STATE_FILE = path.join(os.tmpdir(), "vnpt-telegram-bot-state.json");
  const MAX_TELEGRAM_ITEMS = 60;
  const MAX_TELEGRAM_FILE_BYTES = 15 * 1024 * 1024;

  function sanitizeMorningDigestConfig(
    raw?: Partial<TelegramMorningDigestConfig>
  ): TelegramMorningDigestConfig {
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

  function loadTelegramState(): TelegramPersistedState {
    try {
      if (fs.existsSync(TELEGRAM_STATE_FILE)) {
        const raw = fs.readFileSync(TELEGRAM_STATE_FILE, "utf-8");
        const parsed = JSON.parse(raw) as Partial<TelegramPersistedState>;
        const envOwner = String(process.env.TELEGRAM_PROJECT_USER || "").trim().toLowerCase();
        return {
          updateOffset: Number(parsed.updateOffset) || 0,
          pairedChats: Array.isArray(parsed.pairedChats) ? parsed.pairedChats.slice(0, 50) : [],
          items: Array.isArray(parsed.items) ? parsed.items.slice(0, MAX_TELEGRAM_ITEMS) : [],
          activeOwnerUsername:
            String(parsed.activeOwnerUsername || envOwner || "").trim().toLowerCase() || undefined,
          workspaceCache:
            parsed.workspaceCache && typeof parsed.workspaceCache === "object"
              ? parsed.workspaceCache
              : {},
          morningDigest: sanitizeMorningDigestConfig(parsed.morningDigest),
          periodicReport: sanitizePeriodicReportConfig(parsed.periodicReport),
          customPresets: sanitizeCustomTelegramPresets(parsed.customPresets),
        };
      }
    } catch (err) {
      console.warn("[Telegram] Failed to load state file:", err);
    }
    const envOwner = String(process.env.TELEGRAM_PROJECT_USER || "").trim().toLowerCase();
    return {
      updateOffset: 0,
      pairedChats: [],
      items: [],
      ...(envOwner ? { activeOwnerUsername: envOwner } : {}),
      workspaceCache: {},
      morningDigest: sanitizeMorningDigestConfig(),
      periodicReport: sanitizePeriodicReportConfig(),
      customPresets: DEFAULT_CUSTOM_TELEGRAM_PRESETS.map((p) => ({ ...p })),
    };
  }

  const telegramState: TelegramPersistedState = loadTelegramState();

  function saveTelegramState() {
    try {
      const payload = JSON.stringify(
        {
          updateOffset: telegramState.updateOffset,
          pairedChats: telegramState.pairedChats.slice(0, 50),
          items: telegramState.items.slice(0, MAX_TELEGRAM_ITEMS),
          ...(telegramState.activeOwnerUsername
            ? { activeOwnerUsername: telegramState.activeOwnerUsername }
            : {}),
          ...(telegramState.workspaceCache ? { workspaceCache: telegramState.workspaceCache } : {}),
          ...(telegramState.morningDigest ? { morningDigest: telegramState.morningDigest } : {}),
          periodicReport: sanitizePeriodicReportConfig(telegramState.periodicReport),
          customPresets: sanitizeCustomTelegramPresets(telegramState.customPresets),
        },
        null,
        2
      );
      const tmpPath = `${TELEGRAM_STATE_FILE}.tmp`;
      fs.writeFileSync(tmpPath, payload, "utf-8");
      fs.renameSync(tmpPath, TELEGRAM_STATE_FILE);
    } catch (err) {
      console.warn("[Telegram] Failed to persist state file:", err);
    }
  }

  let cachedBotMeta: {
    expiresAt: number;
    username: string;
    firstName: string;
    canJoinGroups: boolean;
    webhookUrl: string;
  } | null = null;

  let activePairingCode: { code: string; expiresAt: number } | null = null;
  let lastTelegramSyncAt = "";
  let lastTelegramSyncError = "";
  let isSyncingTelegram = false;
  let isDispatchingMorningDigest = false;
  const morningDigestSentMemory = new Set<string>();
  const processedTelegramUpdateIds = new Set<number>(
    telegramState.items.map((it) => it.updateId).filter((n) => Number.isFinite(n) && n > 0)
  );
  const processedTelegramMsgKeys = new Set<string>();
  const linkFailuresByChat = new Map<string, number[]>();
  let customPresetsSyncedFromCloud = false;
  let lastPairedChatsHydrateAt = 0;
  let pairedChatsHydratePromise: Promise<void> | null = null;
  let lastScheduledDigestWakeAt = 0;

  async function ensurePairedChatsHydratedFromFirestore(force = false): Promise<void> {
    const now = Date.now();
    const needsFetch =
      force ||
      telegramState.pairedChats.length === 0 ||
      now - lastPairedChatsHydrateAt > 3 * 60_000;
    if (!needsFetch) return;
    if (pairedChatsHydratePromise) {
      await pairedChatsHydratePromise;
      return;
    }
    pairedChatsHydratePromise = (async () => {
      try {
        const remoteChats = await fetchPairedTelegramChatsFromFirestore([
          MORNING_DIGEST_DEFAULT_OWNER,
          telegramState.activeOwnerUsername || "",
        ]).catch(() => []);
        lastPairedChatsHydrateAt = Date.now();
        if (!remoteChats.length) return;
        let changed = false;
        for (const item of remoteChats) {
          const existing = telegramState.pairedChats.find((c) => c.chatId === item.chatId);
          if (!existing) {
            telegramState.pairedChats.push({
              chatId: item.chatId,
              title: item.title,
              username: item.username || "",
              pairedAt: item.pairedAt,
              ...(item.ownerUsername ? { ownerUsername: item.ownerUsername } : {}),
            });
            changed = true;
          } else if (item.ownerUsername && !existing.ownerUsername) {
            existing.ownerUsername = item.ownerUsername;
            changed = true;
          }
        }
        if (changed) {
          saveTelegramState();
        }
      } finally {
        pairedChatsHydratePromise = null;
      }
    })();
    await pairedChatsHydratePromise;
  }

  async function ensureCustomPresetsSyncedFromFirestore(): Promise<TelegramCustomPreset[]> {
    if (!customPresetsSyncedFromCloud) {
      customPresetsSyncedFromCloud = true;
      const remote = await fetchCustomPresetsFromFirestore().catch(() => null);
      if (Array.isArray(remote) && remote.length > 0) {
        telegramState.customPresets = sanitizeCustomTelegramPresets(remote);
        saveTelegramState();
      }
    }
    return sanitizeCustomTelegramPresets(telegramState.customPresets);
  }

  let telegramCatalogContext: {
    availableServices: string[];
    quotePackagesSummary: QuotePackageSummaryItem[];
  } = {
    availableServices: [
      "VNPT-CA (Chữ ký số)",
      "VNPT-Invoice (Hóa đơn điện tử)",
      "VNPT-BHXH (Bảo hiểm xã hội)",
      "VNPT-SmartCA (Ký số từ xa)",
      "Biên lai điện tử",
      "Hợp đồng điện tử (VNPT eContract)",
      "VNPT-HKD",
      "Internet FiberVNN",
    ],
    quotePackagesSummary: [],
  };

  function getTelegramBotToken(): string {
    return (process.env.TELEGRAM_BOT_TOKEN || "").trim();
  }

  function getTelegramAllowedEnvChatIds(): Set<string> {
    const raw = (process.env.TELEGRAM_ALLOWED_CHAT_IDS || "").trim();
    return new Set(
      raw
        .split(/[,\s;]+/)
        .map((s) => s.trim())
        .filter((s) => /^-?\d+$/.test(s))
    );
  }

  function isTelegramChatAuthorized(chatId: string): boolean {
    if (getTelegramAllowedEnvChatIds().has(chatId)) return true;
    return telegramState.pairedChats.some((c) => c.chatId === chatId);
  }

  function getTelegramWebhookSecret(botToken: string): string {
    const envSecret = (process.env.TELEGRAM_WEBHOOK_SECRET || "").trim();
    if (envSecret) return envSecret.slice(0, 128);
    return crypto
      .createHmac("sha256", botToken)
      .update("vnpt-tg-webhook-secret-v1")
      .digest("hex")
      .slice(0, 32);
  }

  function resolveAppPublicBaseUrl(req?: express.Request): string {
    const envUrl = (process.env.APP_URL || "").trim();
    if (envUrl && envUrl !== "MY_APP_URL" && /^https?:\/\//i.test(envUrl)) {
      return envUrl.replace(/\/+$/, "");
    }
    if (req) {
      const origin = String(req.headers.origin || "").trim();
      if (/^https?:\/\//i.test(origin)) return origin.replace(/\/+$/, "");
      const host = String(req.headers["x-forwarded-host"] || req.headers.host || "").trim();
      const proto = String(req.headers["x-forwarded-proto"] || "https").split(",")[0].trim();
      if (host) return `${proto}://${host}`.replace(/\/+$/, "");
    }
    return "";
  }

  function escapeTelegramHtml(text: string): string {
    return String(text || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function formatVndServer(num: number): string {
    return `${new Intl.NumberFormat("vi-VN").format(Math.max(0, Math.round(num || 0)))}đ`;
  }

  async function callTelegramApi<T>(
    botToken: string,
    method: string,
    payload?: Record<string, unknown>,
    timeoutMs = 12000
  ): Promise<T> {
    const resp = await fetch(`https://api.telegram.org/bot${botToken}/${method}`, {
      method: payload ? "POST" : "GET",
      headers: payload ? { "Content-Type": "application/json" } : undefined,
      body: payload ? JSON.stringify(payload) : undefined,
      signal: AbortSignal.timeout(timeoutMs),
    });
    const data = (await resp.json().catch(() => null)) as {
      ok?: boolean;
      result?: T;
      description?: string;
    } | null;
    if (!resp.ok || !data?.ok || data.result === undefined) {
      throw new Error(data?.description || `Telegram API ${method} HTTP ${resp.status}`);
    }
    return data.result;
  }

  async function sendTelegramMessage(
    botToken: string,
    chatId: string,
    htmlText: string,
    options?: {
      replyToMessageId?: number;
      inlineUrl?: string;
      inlineLabel?: string;
      replyMarkup?: TelegramInlineKeyboardMarkup;
    }
  ): Promise<void> {
    const replyMarkup =
      options?.replyMarkup ||
      (options?.inlineUrl && /^https:\/\//i.test(options.inlineUrl)
        ? {
            inline_keyboard: [
              [
                {
                  text: options.inlineLabel || "🔗 Mở & Tạo Hợp đồng ngay",
                  url: options.inlineUrl,
                },
              ],
            ],
          }
        : undefined);

    const basePayload: Record<string, unknown> = {
      chat_id: chatId,
      text: htmlText.slice(0, 4000),
      parse_mode: "HTML",
      disable_web_page_preview: true,
      ...(options?.replyToMessageId ? { reply_to_message_id: options.replyToMessageId } : {}),
      ...(replyMarkup ? { reply_markup: replyMarkup } : {}),
    };

    try {
      await callTelegramApi(botToken, "sendMessage", basePayload);
    } catch {
      const plain = htmlText.replace(/<[^>]+>/g, "");
      await callTelegramApi(botToken, "sendMessage", {
        chat_id: chatId,
        text: plain.slice(0, 4000),
        disable_web_page_preview: true,
        ...(options?.replyToMessageId ? { reply_to_message_id: options.replyToMessageId } : {}),
      }).catch(() => undefined);
    }
  }

  async function sendTelegramDocument(
    botToken: string,
    chatId: string,
    buffer: Buffer,
    fileName: string,
    captionHtml?: string,
    options?: {
      replyToMessageId?: number;
      replyMarkup?: TelegramInlineKeyboardMarkup;
    }
  ): Promise<void> {
    const form = new FormData();
    form.append("chat_id", chatId);
    form.append(
      "document",
      new Blob([new Uint8Array(buffer)], {
        type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      }),
      fileName
    );
    if (captionHtml) {
      form.append("caption", captionHtml.slice(0, 1000));
      form.append("parse_mode", "HTML");
    }
    if (options?.replyToMessageId) {
      form.append("reply_to_message_id", String(options.replyToMessageId));
    }
    if (options?.replyMarkup) {
      form.append("reply_markup", JSON.stringify(options.replyMarkup));
    }
    const resp = await fetch(`https://api.telegram.org/bot${botToken}/sendDocument`, {
      method: "POST",
      body: form,
      signal: AbortSignal.timeout(22000),
    });
    const data = (await resp.json().catch(() => null)) as {
      ok?: boolean;
      description?: string;
    } | null;
    if (!resp.ok || !data?.ok) {
      throw new Error(data?.description || `Telegram sendDocument HTTP ${resp.status}`);
    }
  }

  async function sendTelegramPhoto(
    botToken: string,
    chatId: string,
    pngBuffer: Buffer,
    fileName: string,
    captionHtml?: string,
    options?: {
      replyToMessageId?: number;
      replyMarkup?: TelegramInlineKeyboardMarkup;
    }
  ): Promise<void> {
    const form = new FormData();
    form.append("chat_id", chatId);
    form.append("photo", new Blob([new Uint8Array(pngBuffer)], { type: "image/png" }), fileName);
    if (captionHtml) {
      form.append("caption", captionHtml.slice(0, 1000));
      form.append("parse_mode", "HTML");
    }
    if (options?.replyToMessageId) {
      form.append("reply_to_message_id", String(options.replyToMessageId));
    }
    if (options?.replyMarkup) {
      form.append("reply_markup", JSON.stringify(options.replyMarkup));
    }
    const resp = await fetch(`https://api.telegram.org/bot${botToken}/sendPhoto`, {
      method: "POST",
      body: form,
      signal: AbortSignal.timeout(22000),
    });
    const data = (await resp.json().catch(() => null)) as {
      ok?: boolean;
      description?: string;
    } | null;
    if (!resp.ok || !data?.ok) {
      throw new Error(data?.description || `Telegram sendPhoto HTTP ${resp.status}`);
    }
  }

  interface PendingTelegramRecordAction {
    kind: TelegramRecordQuickActionKind | "rec_pay" | "rec_inv";
    record: CompactContractRecord;
    ownerUsername?: string;
    dateISO?: string;
    invoiceNo?: string;
    createdAt: number;
  }

  const telegramActionCache = new Map<string, PendingTelegramRecordAction>();

  function registerTelegramAction(
    action: Omit<PendingTelegramRecordAction, "createdAt">
  ): string {
    const token = crypto.randomBytes(4).toString("hex");
    telegramActionCache.set(token, { ...action, createdAt: Date.now() });
    if (telegramActionCache.size > 400) {
      const oldest = telegramActionCache.keys().next().value;
      if (typeof oldest === "string") telegramActionCache.delete(oldest);
    }
    return token;
  }

  function normalizeLooseTextServer(s: string): string {
    return String(s || "")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/đ/g, "d")
      .replace(/Đ/g, "D")
      .toLowerCase();
  }

  function findMatchingRecordsForQuery(
    records: CompactContractRecord[],
    query: string
  ): CompactContractRecord[] {
    const q = normalizeLooseTextServer(query).trim();
    if (!q) return [];
    const tokens = q.split(/\s+/).filter(Boolean);
    return records
      .map((r) => {
        const hay = normalizeLooseTextServer(
          [
            r.customerName,
            r.taxId,
            r.paymentCode,
            r.subscriberCode,
            r.contractNumber || "",
            r.invoiceNo,
            r.packageName,
            r.services.join(" "),
            r.service,
          ].join(" ")
        );
        let score = 0;
        if (r.taxId && q.replace(/[\s-]+/g, "") === r.taxId.replace(/[\s-]+/g, "").toLowerCase()) {
          score += 100;
        }
        if (hay.includes(q)) score += 60;
        for (const t of tokens) {
          if (hay.includes(t)) score += 15;
        }
        return { r, score };
      })
      .filter((x) => x.score > 0)
      .sort((a, b) => {
        if (b.score !== a.score) return b.score - a.score;
        return (b.r.contractDate || "").localeCompare(a.r.contractDate || "");
      })
      .map((x) => x.r);
  }

  function draftFromTelegramInboxItem(it: TelegramInboxItem): TelegramContractDraftInput {
    const p = it.parsed;
    const tax = it.taxLookup;
    const resolvedTaxId = p.taxId || tax?.taxId || "";
    const cleanTax = resolvedTaxId.replace(/[\s-]+/g, "");
    return {
      id: it.id,
      customerName: p.customerName || tax?.customerName || "",
      taxId: resolvedTaxId,
      customerAddress: p.customerAddress || tax?.address || "",
      representativeName: p.representativeName || tax?.representativeName || "",
      representativeTitle: p.representativeTitle || "",
      representativeIdCard: p.representativeIdCard || "",
      phone: p.phone || "",
      email: p.email || "",
      customerCategory: /^\d{12}$/.test(cleanTax) ? "INDIVIDUAL" : "ORG",
      registrationType: p.registrationType || "NEW",
      handoverContactName: p.handoverContactName || "",
      handoverContactPhone: p.handoverContactPhone || "",
      services:
        p.services.length > 0 ? p.services : p.serviceName ? [p.serviceName] : ["VNPT-CA (Chữ ký số)"],
      serviceName: p.serviceName || p.services[0] || "VNPT-CA (Chữ ký số)",
      packageName: p.packageName || "",
      cycleMonths: p.cycleMonths || 12,
      serviceQty: p.serviceQty || 1,
      feePreTax: p.feePreTax || 0,
      equipmentFee: p.equipmentFee || 0,
      equipmentQty: p.equipmentQty || 0,
      contractDate: getVietnamNowInfo().todayISO,
      note: p.note || p.summaryNote || "",
    };
  }

  async function draftFromCompactRecord(
    rec: CompactContractRecord,
    ownerUsername?: string
  ): Promise<TelegramContractDraftInput> {
    let custExtra: Record<string, unknown> | undefined;
    if (ownerUsername) {
      const fullDoc = await fetchFullUserDocFromFirestore(ownerUsername).catch(() => null);
      if (fullDoc && Array.isArray(fullDoc.data.savedCustomers)) {
        const normTax = String(rec.taxId || "").replace(/[\s-]+/g, "").toLowerCase();
        const normName = String(rec.customerName || "").trim().toLowerCase();
        custExtra = (fullDoc.data.savedCustomers as Array<Record<string, unknown>>).find((c) => {
          const cTax = String(c?.taxId || "").replace(/[\s-]+/g, "").toLowerCase();
          const cName = String(c?.customerName || "").trim().toLowerCase();
          if (normTax && cTax && normTax === cTax) return true;
          if (normName && cName && normName === cName) return true;
          return false;
        });
      }
    }

    const svcList =
      rec.services && rec.services.length > 0
        ? rec.services
        : rec.service
          ? [rec.service]
          : ["VNPT-CA (Chữ ký số)"];

    return {
      id: rec.id,
      customerName: rec.customerName || String(custExtra?.customerName || ""),
      taxId: rec.taxId || String(custExtra?.taxId || ""),
      customerAddress: String(custExtra?.customerAddress || ""),
      representativeName: String(custExtra?.representativeName || ""),
      representativeTitle: String(custExtra?.representativeTitle || ""),
      representativeIdCard: String(custExtra?.representativeIdCard || ""),
      representativeIdDate: String(custExtra?.representativeIdDate || ""),
      representativeIdPlace: String(custExtra?.representativeIdPlace || ""),
      phone: rec.customerPhone || String(custExtra?.customerPhone || ""),
      email: String(custExtra?.customerEmail || ""),
      customerCategory:
        custExtra?.customerCategory === "INDIVIDUAL" ||
        custExtra?.customerCategory === "INDIVIDUAL_IN_ORG"
          ? custExtra.customerCategory
          : "ORG",
      registrationType: "NEW",
      services: svcList,
      serviceName: svcList[0] || rec.service || "VNPT-CA (Chữ ký số)",
      packageName: rec.packageName || "",
      cycleMonths: rec.cycleMonths || 12,
      serviceQty: 1,
      feePreTax: rec.feePreTax || 0,
      equipmentFee: rec.equipmentFee || 0,
      equipmentQty: rec.equipmentQty || 0,
      contractDate: rec.contractDate || getVietnamNowInfo().todayISO,
      contractNumber: rec.contractNumber || "",
      paymentCode: rec.paymentCode || "",
      subscriberCode: rec.subscriberCode || "",
      invoiceDate: rec.invoiceDate || "",
      invoiceNo: rec.invoiceNo || "",
      paymentDate: rec.paymentDate || "",
      note: rec.note || "",
    };
  }

  function syncWorkspaceCacheRecordBilling(
    ownerUsername: string,
    recordId: string,
    mode: "PAY" | "INVOICE",
    dateISO: string,
    invoiceNo?: string
  ) {
    const uname = String(ownerUsername || "").trim().toLowerCase();
    const ws = telegramState.workspaceCache?.[uname];
    if (!ws) return;
    ws.records = ws.records.map((r) => {
      if (r.id !== recordId) return r;
      if (mode === "PAY") {
        return {
          ...r,
          paymentDate: dateISO,
          invoiceDate: r.invoiceDate || dateISO,
        };
      }
      return {
        ...r,
        invoiceDate: dateISO,
        ...(invoiceNo ? { invoiceNo } : {}),
      };
    });
    ws.syncedAt = new Date().toISOString();
    saveTelegramState();
  }

  let telegramCommandsRegistered = false;

  async function refreshBotMeta(botToken: string, force = false) {
    if (!botToken) return null;
    if (!force && cachedBotMeta && cachedBotMeta.expiresAt > Date.now()) {
      return cachedBotMeta;
    }
    const [me, webhookInfo] = await Promise.all([
      callTelegramApi<{ username?: string; first_name?: string; can_join_groups?: boolean }>(
        botToken,
        "getMe"
      ),
      callTelegramApi<{ url?: string }>(botToken, "getWebhookInfo").catch(() => ({ url: "" })),
    ]);
    if (!telegramCommandsRegistered || force) {
      telegramCommandsRegistered = true;
      void callTelegramApi(botToken, "setMyCommands", {
        commands: TELEGRAM_BOT_COMMANDS,
      }).catch(() => {
        telegramCommandsRegistered = false;
      });
    }
    cachedBotMeta = {
      expiresAt: Date.now() + 30_000,
      username: String(me.username || "").trim(),
      firstName: String(me.first_name || "VNPT Contract Bot").trim(),
      canJoinGroups: Boolean(me.can_join_groups),
      webhookUrl: String(webhookInfo.url || "").trim(),
    };
    return cachedBotMeta;
  }

  const telegramAccountCache = new Map<
    string,
    { exists: boolean; displayName: string; isAdmin: boolean; expiresAt: number }
  >();

  async function verifyAccountExistsInFirestore(
    rawUsername: string
  ): Promise<{ exists: boolean; displayName: string; isAdmin: boolean }> {
    const uname = String(rawUsername || "").trim().toLowerCase();
    if (!/^[a-z0-9._-]{1,64}$/.test(uname)) {
      return { exists: false, displayName: "", isAdmin: false };
    }
    const cached = telegramAccountCache.get(uname);
    if (cached && cached.expiresAt > Date.now()) {
      return {
        exists: cached.exists,
        displayName: cached.displayName,
        isAdmin: cached.isAdmin,
      };
    }
    const doc = await fetchFullUserDocFromFirestore(uname).catch(() => null);
    const exists = Boolean(doc && doc.data && !doc.data.deletedAt);
    const displayName = exists ? String(doc?.data?.displayName || uname).trim() : "";
    const isAdmin =
      exists && (uname === "admin" || String(doc?.data?.role || "").toLowerCase() === "admin");
    telegramAccountCache.set(uname, {
      exists,
      displayName,
      isAdmin,
      expiresAt: Date.now() + 60_000,
    });
    if (telegramAccountCache.size > 300) {
      const oldest = telegramAccountCache.keys().next().value;
      if (typeof oldest === "string") telegramAccountCache.delete(oldest);
    }
    return { exists, displayName, isAdmin };
  }

  function extractExplicitTargetUser(
    rawText: string,
    botUsername = ""
  ): { explicitUsername: string; cleanedText: string; hadExplicitSyntax: boolean } {
    const text = String(rawText || "").trim();
    if (!text) {
      return { explicitUsername: "", cleanedText: "", hadExplicitSyntax: false };
    }
    const cleanBotUname = botUsername.trim().replace(/^@/, "").toLowerCase();

    // 1. Leading explicit keyword syntax: "tài khoản kiendt.stg tạo hợp đồng...", "user kiendt.stg ...", "gửi cho tài khoản kiendt.stg ..."
    const leadingKeywordMatch = text.match(
      /^(?:(?:g[ửu]i|chuy[ểe]n)\s+(?:v[ềe]\s+|cho\s+)?|cho\s+)?(?:t[àa]i\s*kho[ảa]n|tk|user|username|nh[âa]n\s*vi[êe]n|nv)\s*[:\-]?\s*@?([a-zA-Z0-9][a-zA-Z0-9._-]{1,48})\b(?:\s*[:,\-–]\s*|\s+)?([\s\S]*)$/i
    );
    if (leadingKeywordMatch) {
      const candidate = String(leadingKeywordMatch[1] || "").trim().toLowerCase();
      if (candidate && candidate !== cleanBotUname && !/^\d{9,14}$/.test(candidate)) {
        return {
          explicitUsername: candidate,
          cleanedText: String(leadingKeywordMatch[2] || "").trim(),
          hadExplicitSyntax: true,
        };
      }
    }

    // 2. Leading @username syntax: "@kiendt.stg tạo hợp đồng..."
    const leadingAtMatch = text.match(/^@([a-zA-Z0-9][a-zA-Z0-9._-]{1,48})\b(?:\s*[:,\-–]\s*|\s+)?([\s\S]*)$/i);
    if (leadingAtMatch) {
      const candidate = String(leadingAtMatch[1] || "").trim().toLowerCase();
      if (candidate && candidate !== cleanBotUname && !/^\d{9,14}$/.test(candidate)) {
        return {
          explicitUsername: candidate,
          cleanedText: String(leadingAtMatch[2] || "").trim(),
          hadExplicitSyntax: true,
        };
      }
    }

    // 3. Inline explicit keyword syntax: "tạo hợp đồng cho tài khoản kiendt.stg Công ty ABC..."
    const inlineKeywordMatch = text.match(
      /(?:^|[\s,;(])(?:(?:g[ửu]i|chuy[ểe]n)\s+(?:v[ềe]\s+|cho\s+)?|(?:c[ủu]a|cho|v[ềe])\s+)?(?:t[àa]i\s*kho[ảa]n|user|username)\s*[:\-]?\s*@?([a-zA-Z0-9][a-zA-Z0-9._-]{1,48})\b/i
    );
    if (inlineKeywordMatch) {
      const candidate = String(inlineKeywordMatch[1] || "").trim().toLowerCase();
      if (candidate && candidate !== cleanBotUname && !/^\d{9,14}$/.test(candidate)) {
        const cleaned = text
          .replace(inlineKeywordMatch[0], " ")
          .replace(/\s{2,}/g, " ")
          .trim();
        return {
          explicitUsername: candidate,
          cleanedText: cleaned,
          hadExplicitSyntax: true,
        };
      }
    }

    return { explicitUsername: "", cleanedText: text, hadExplicitSyntax: false };
  }

  function isAdminTelegramChat(chatId: string): boolean {
    if (getTelegramAllowedEnvChatIds().has(chatId)) return true;
    const paired = telegramState.pairedChats.find((c) => c.chatId === chatId);
    if (!paired) return false;
    const assigned = String(paired.ownerUsername || "").trim().toLowerCase();
    return !assigned || assigned === "admin";
  }

  async function resolveProjectDataForTelegramChat(
    chatId: string,
    overrideOwnerUsername?: string
  ): Promise<ProjectWorkspaceData | null> {
    const cleanOverride = String(overrideOwnerUsername || "").trim().toLowerCase();
    if (/^[a-z0-9._-]{1,64}$/.test(cleanOverride)) {
      const fromFirestore = await fetchUserProjectFromFirestore(cleanOverride);
      if (fromFirestore) return fromFirestore;
      return telegramState.workspaceCache?.[cleanOverride] || null;
    }

    const paired = telegramState.pairedChats.find((c) => c.chatId === chatId);
    const envOwner = String(process.env.TELEGRAM_PROJECT_USER || "").trim().toLowerCase();
    let owner =
      paired?.ownerUsername || telegramState.activeOwnerUsername || envOwner || "";

    if (!owner) {
      const discovered = await findPairedOwnerFromFirestore(chatId);
      if (discovered) {
        owner = discovered;
      }
    }

    if (!owner) return null;

    const fromFirestore = await fetchUserProjectFromFirestore(owner);
    if (fromFirestore) return fromFirestore;
    return telegramState.workspaceCache?.[owner] || null;
  }

  async function downloadTelegramFile(
    botToken: string,
    fileId: string,
    fallbackMime: string
  ): Promise<{ buffer: Buffer; filePath: string; mimeType: string }> {
    const fileInfo = await callTelegramApi<{ file_path?: string; file_size?: number }>(
      botToken,
      "getFile",
      { file_id: fileId }
    );
    const filePath = String(fileInfo.file_path || "").trim();
    if (!filePath || filePath.includes("..")) {
      throw new Error("Không lấy được đường dẫn tệp hợp lệ từ Telegram.");
    }
    if (Number(fileInfo.file_size || 0) > MAX_TELEGRAM_FILE_BYTES) {
      throw new Error("Tệp vượt quá giới hạn 15MB.");
    }

    const resp = await fetch(`https://api.telegram.org/file/bot${botToken}/${filePath}`, {
      method: "GET",
      signal: AbortSignal.timeout(20000),
    });
    if (!resp.ok) {
      throw new Error(`Không thể tải tệp từ Telegram (HTTP ${resp.status}).`);
    }
    const arrBuf = await resp.arrayBuffer();
    if (arrBuf.byteLength > MAX_TELEGRAM_FILE_BYTES) {
      throw new Error("Tệp vượt quá giới hạn 15MB.");
    }
    const respMime = String(resp.headers.get("content-type") || "").split(";")[0].trim().toLowerCase();
    return {
      buffer: Buffer.from(arrBuf),
      filePath,
      mimeType: respMime && respMime !== "application/octet-stream" ? respMime : fallbackMime,
    };
  }

  function extractTextFromDocxBuffer(buf: Buffer): string {
    const zip = new PizZip(buf);
    const xmlFiles = Object.keys(zip.files)
      .filter((name) => !zip.files[name].dir && /^word\/(document|header\d+|footer\d+)\.xml$/i.test(name))
      .sort((a, b) => {
        if (a === "word/document.xml") return -1;
        if (b === "word/document.xml") return 1;
        return a.localeCompare(b);
      });
    const chunks: string[] = [];
    for (const fileName of xmlFiles) {
      const xml = zip.file(fileName)?.asText() || "";
      const text = xml
        .replace(/<\/w:p>/gi, "\n")
        .replace(/<\/w:tr>/gi, "\n")
        .replace(/<\/w:tc>/gi, "\t")
        .replace(/<w:tab[^>]*\/>/gi, "\t")
        .replace(/<w:br[^>]*\/>/gi, "\n")
        .replace(/<[^>]+>/g, "")
        .replace(/&amp;/g, "&")
        .replace(/&lt;/g, "<")
        .replace(/&gt;/g, ">")
        .replace(/&quot;/g, '"')
        .replace(/&apos;/g, "'")
        .replace(/\n{3,}/g, "\n\n")
        .trim();
      if (text) chunks.push(text);
    }
    return chunks.join("\n\n").trim();
  }

  interface DirectoryCustomerLite {
    customerName: string;
    taxId: string;
    customerAddress: string;
    representativeName: string;
    customerPhone: string;
  }

  function normalizeLookupTextServer(s: string): string {
    return String(s || "")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/đ/g, "d")
      .replace(/Đ/g, "D")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, " ")
      .trim();
  }

  function levenshteinSmallServer(a: string, b: string): number {
    if (a === b) return 0;
    if (!a.length) return b.length;
    if (!b.length) return a.length;
    if (Math.abs(a.length - b.length) > 2) return 3;
    const dp: number[] = Array.from({ length: b.length + 1 }, (_, j) => j);
    for (let i = 1; i <= a.length; i++) {
      let prev = dp[0];
      dp[0] = i;
      for (let j = 1; j <= b.length; j++) {
        const temp = dp[j];
        const cost = a[i - 1] === b[j - 1] ? 0 : 1;
        dp[j] = Math.min(dp[j] + 1, dp[j - 1] + 1, prev + cost);
        prev = temp;
      }
    }
    return dp[b.length];
  }

  function pushDirectoryCustomer(
    map: Map<string, DirectoryCustomerLite>,
    c: Partial<DirectoryCustomerLite>
  ) {
    const name = String(c.customerName || "").trim();
    const tax = String(c.taxId || "").trim();
    if (!name && !tax) return;
    const taxKey = tax.replace(/[\s-]+/g, "").toLowerCase();
    const nameKey = normalizeLookupTextServer(name);
    const key = taxKey ? `t:${taxKey}` : `n:${nameKey}`;
    const existing = map.get(key);
    if (!existing) {
      map.set(key, {
        customerName: name || tax,
        taxId: tax,
        customerAddress: String(c.customerAddress || "").trim(),
        representativeName: String(c.representativeName || "").trim(),
        customerPhone: String(c.customerPhone || "").trim(),
      });
    } else {
      if (!existing.taxId && tax) existing.taxId = tax;
      if (name.length > existing.customerName.length) existing.customerName = name;
      if (!existing.customerAddress && c.customerAddress) {
        existing.customerAddress = String(c.customerAddress).trim();
      }
      if (!existing.representativeName && c.representativeName) {
        existing.representativeName = String(c.representativeName).trim();
      }
      if (!existing.customerPhone && c.customerPhone) {
        existing.customerPhone = String(c.customerPhone).trim();
      }
    }
  }

  async function loadOwnerCustomersForLookup(
    ownerUsername: string
  ): Promise<DirectoryCustomerLite[]> {
    const uname = String(ownerUsername || "").trim().toLowerCase();
    const map = new Map<string, DirectoryCustomerLite>();
    const fullDoc = uname ? await fetchFullUserDocFromFirestore(uname).catch(() => null) : null;
    if (fullDoc?.data) {
      if (Array.isArray(fullDoc.data.savedCustomers)) {
        for (const rawC of fullDoc.data.savedCustomers as Array<Record<string, unknown>>) {
          pushDirectoryCustomer(map, {
            customerName: String(rawC?.customerName || ""),
            taxId: String(rawC?.taxId || ""),
            customerAddress: String(rawC?.customerAddress || ""),
            representativeName: String(rawC?.representativeName || ""),
            customerPhone: String(rawC?.customerPhone || ""),
          });
        }
      }
      if (Array.isArray(fullDoc.data.records)) {
        for (const rawR of fullDoc.data.records as Array<Record<string, unknown>>) {
          pushDirectoryCustomer(map, {
            customerName: String(rawR?.customerName || ""),
            taxId: String(rawR?.taxId || ""),
            customerAddress: String(rawR?.customerAddress || ""),
            representativeName: String(rawR?.representativeName || ""),
            customerPhone: String(rawR?.customerPhone || ""),
          });
        }
      }
    }
    const ws = uname ? telegramState.workspaceCache?.[uname] : undefined;
    if (ws?.records) {
      for (const r of ws.records) {
        pushDirectoryCustomer(map, {
          customerName: r.customerName,
          taxId: r.taxId,
          customerPhone: r.customerPhone,
        });
      }
    }
    return Array.from(map.values()).sort((a, b) =>
      a.customerName.localeCompare(b.customerName, "vi")
    );
  }

  async function loadCustomersWithFallback(
    preferredOwner: string,
    explicitOwner?: string
  ): Promise<{ ownerUsername: string; customers: DirectoryCustomerLite[] }> {
    const cleanExplicit = String(explicitOwner || "").trim().toLowerCase();
    if (cleanExplicit) {
      return {
        ownerUsername: cleanExplicit,
        customers: await loadOwnerCustomersForLookup(cleanExplicit),
      };
    }

    const cleanPreferred =
      String(preferredOwner || "").trim().toLowerCase() || MORNING_DIGEST_DEFAULT_OWNER;
    let customers = await loadOwnerCustomersForLookup(cleanPreferred);
    let effectiveOwner = cleanPreferred;

    if (
      (customers.length === 0 || (cleanPreferred === "admin" && customers.length <= 1)) &&
      cleanPreferred !== MORNING_DIGEST_DEFAULT_OWNER
    ) {
      const defaultCusts = await loadOwnerCustomersForLookup(MORNING_DIGEST_DEFAULT_OWNER);
      if (defaultCusts.length > customers.length) {
        customers = defaultCusts;
        effectiveOwner = MORNING_DIGEST_DEFAULT_OWNER;
      }
    }

    if (customers.length === 0) {
      const members = await listAllActiveMemberDocsFromFirestore().catch(() => []);
      const combined = new Map<string, DirectoryCustomerLite>();
      for (const m of members) {
        const list = await loadOwnerCustomersForLookup(m.username);
        for (const c of list) pushDirectoryCustomer(combined, c);
      }
      if (combined.size > 0) {
        customers = Array.from(combined.values()).sort((a, b) =>
          a.customerName.localeCompare(b.customerName, "vi")
        );
        effectiveOwner = "toàn nhóm";
      }
    }

    return { ownerUsername: effectiveOwner, customers };
  }

  function fuzzyMatchCustomersList(
    customers: DirectoryCustomerLite[],
    rawQuery: string
  ): Array<{ customer: DirectoryCustomerLite; score: number }> {
    const normQ = normalizeLookupTextServer(rawQuery);
    const qDigits = String(rawQuery || "").replace(/[\s-]+/g, "").toLowerCase();
    if (!normQ && !qDigits) return [];
    const qTokens = normQ.split(" ").filter((t) => t.length >= 2);

    const scored: Array<{ customer: DirectoryCustomerLite; score: number }> = [];
    for (const c of customers) {
      const cTax = c.taxId.replace(/[\s-]+/g, "").toLowerCase();
      const cNameNorm = normalizeLookupTextServer(c.customerName);
      const cNameCompact = cNameNorm.replace(/\s+/g, "");
      const qCompact = normQ.replace(/\s+/g, "");
      const cTokens = cNameNorm.split(" ").filter(Boolean);

      let score = 0;
      if (qDigits.length >= 4 && cTax) {
        if (cTax === qDigits) score = Math.max(score, 100);
        else if (cTax.includes(qDigits)) score = Math.max(score, 96);
      }
      if (normQ.length >= 2 && cNameNorm) {
        if (cNameNorm === normQ) score = Math.max(score, 99);
        else if (cNameNorm.includes(normQ)) score = Math.max(score, 94);
        else if (qCompact.length >= 4 && cNameCompact.includes(qCompact)) {
          score = Math.max(score, 90);
        } else if (qTokens.length > 0) {
          let matchedTokens = 0;
          let strongMatches = 0;
          for (const qt of qTokens) {
            const exactOrSub = cTokens.some(
              (ct) => ct === qt || (qt.length >= 3 && ct.includes(qt))
            );
            if (exactOrSub) {
              matchedTokens += 1;
              strongMatches += 1;
              continue;
            }
            if (qt.length >= 4) {
              const typoOk = cTokens.some(
                (ct) => ct.length >= 4 && levenshteinSmallServer(qt, ct) <= 1
              );
              if (typoOk) {
                matchedTokens += 0.85;
              }
            }
          }
          const ratio = matchedTokens / qTokens.length;
          if (ratio >= 0.99) {
            score = Math.max(score, strongMatches === qTokens.length ? 88 : 80);
          } else if (ratio >= 0.65 && matchedTokens >= 2) {
            score = Math.max(score, Math.round(62 + ratio * 20));
          } else if (qTokens.length === 1 && ratio >= 0.8) {
            score = Math.max(score, 74);
          }
        }
      }
      if (score >= 60) {
        scored.push({ customer: c, score });
      }
    }
    scored.sort(
      (a, b) =>
        b.score - a.score || a.customer.customerName.localeCompare(b.customer.customerName, "vi")
    );
    return scored;
  }

  function formatCustomerMstResultHtml(
    customers: DirectoryCustomerLite[],
    query: string,
    ownerLabel: string,
    detailed = false
  ): string {
    const cleanQ = String(query || "").trim();
    if (cleanQ) {
      const matches = fuzzyMatchCustomersList(customers, cleanQ);
      if (matches.length === 0) {
        return (
          `⚠️ Không tìm thấy khách hàng nào khớp với <b>"${escapeTelegramHtml(
            cleanQ
          )}"</b> trong danh bạ (${escapeTelegramHtml(ownerLabel)}).\n` +
          `💡 Bấm nút <b>DS Mã số thuế (MST)</b> hoặc gõ <code>/mst</code> để xem toàn bộ danh sách khách hàng đã lưu.`
        );
      }
      const top = matches.slice(0, 15);
      const lines = top.map((m, idx) => {
        const c = m.customer;
        const mstStr = c.taxId
          ? `<code>${escapeTelegramHtml(c.taxId)}</code>`
          : `<i>(Chưa có MST)</i>`;
        if (detailed || top.length <= 5) {
          return (
            `${idx + 1}. <b>${escapeTelegramHtml(c.customerName)}</b>\n` +
            `   • MST/CCCD: ${mstStr}` +
            (c.customerPhone ? ` • SĐT: <code>${escapeTelegramHtml(c.customerPhone)}</code>` : "") +
            (c.representativeName
              ? `\n   • Đại diện: ${escapeTelegramHtml(c.representativeName)}`
              : "") +
            (c.customerAddress ? `\n   • Đ/c: ${escapeTelegramHtml(c.customerAddress)}` : "")
          );
        }
        return `${idx + 1}. ${mstStr} — <b>${escapeTelegramHtml(c.customerName)}</b>`;
      });
      const extra =
        matches.length > top.length
          ? `\n<i>... và còn ${matches.length - top.length} kết quả khác, hãy gõ tên cụ thể hơn.</i>`
          : "";
      return (
        `🔎 <b>Tìm thấy ${matches.length} khách hàng khớp "${escapeTelegramHtml(cleanQ)}":</b>\n` +
        lines.join("\n") +
        extra
      );
    }

    if (customers.length === 0) {
      return `📭 Danh bạ tài khoản <b>${escapeTelegramHtml(ownerLabel)}</b> chưa có khách hàng nào được lưu.`;
    }
    const lines = customers.map((c, idx) => {
      const mstStr = c.taxId
        ? `<code>${escapeTelegramHtml(c.taxId)}</code>`
        : `<i>(Chưa có MST)</i>`;
      return `${idx + 1}. ${mstStr} — <b>${escapeTelegramHtml(c.customerName)}</b>`;
    });
    return (
      lines.join("\n") +
      `\n\n💡 <i>Mẹo: Chạm vào mã số thuế để sao chép nhanh, hoặc nhắn <code>mst tên_khách_hàng</code> (gần đúng) để lọc ngay.</i>`
    );
  }

  async function sendTelegramLongHtml(
    botToken: string,
    targetChatId: string,
    htmlText: string,
    replyToMsgId?: number,
    replyMarkup?: TelegramInlineKeyboardMarkup
  ) {
    const MAX_CHUNK = 3700;
    if (htmlText.length <= MAX_CHUNK) {
      await sendTelegramMessage(botToken, targetChatId, htmlText, {
        ...(replyToMsgId ? { replyToMessageId: replyToMsgId } : {}),
        ...(replyMarkup ? { replyMarkup } : {}),
      });
      return;
    }
    const rawLines = htmlText.split("\n");
    const chunks: string[] = [];
    let current = "";
    for (const line of rawLines) {
      const candidate = current ? `${current}\n${line}` : line;
      if (candidate.length > MAX_CHUNK && current) {
        chunks.push(current);
        current = line;
      } else {
        current = candidate;
      }
    }
    if (current) chunks.push(current);
    for (let i = 0; i < chunks.length; i++) {
      await sendTelegramMessage(botToken, targetChatId, chunks[i], {
        ...(i === 0 && replyToMsgId ? { replyToMessageId: replyToMsgId } : {}),
        ...(i === chunks.length - 1 && replyMarkup ? { replyMarkup } : {}),
      });
    }
  }

  async function buildCustomerMstResponseHtml(params: {
    preferredOwner: string;
    explicitOwner?: string;
    queryArg?: string;
  }): Promise<string> {
    const cleanQ = String(params.queryArg || "").trim();
    const { ownerUsername, customers } = await loadCustomersWithFallback(
      params.preferredOwner,
      params.explicitOwner
    );
    const ownerLabel = ownerUsername.startsWith("@") || ownerUsername === "toàn nhóm"
      ? ownerUsername
      : `@${ownerUsername}`;

    if (cleanQ && /^\d{10}(?:\d{3})?$/.test(cleanQ.replace(/[\s-]+/g, ""))) {
      const localMatches = fuzzyMatchCustomersList(customers, cleanQ);
      const taxRes = await lookupEnterpriseByTaxServer(cleanQ).catch(() => null);
      const sections: string[] = [];
      if (localMatches.length > 0) {
        sections.push(formatCustomerMstResultHtml(customers, cleanQ, ownerLabel, true));
      }
      if (taxRes?.ok) {
        const p = taxRes.payload;
        sections.push(
          `🏛️ <b>Thông tin Thuế doanh nghiệp</b>\n` +
            `• Tên: <b>${escapeTelegramHtml(p.customerName)}</b>\n` +
            `• MST: <code>${escapeTelegramHtml(p.taxId)}</code>\n` +
            (p.address ? `• Địa chỉ: ${escapeTelegramHtml(p.address)}\n` : "") +
            (p.representativeName ? `• Đại diện: ${escapeTelegramHtml(p.representativeName)}\n` : "") +
            (p.status ? `• Trạng thái: ${escapeTelegramHtml(p.status)}\n` : "") +
            `<i>Nguồn: ${escapeTelegramHtml(p.source)}</i>`
        );
      }
      if (sections.length > 0) {
        return sections.join("\n\n");
      }
      if (taxRes && !taxRes.ok) {
        return `⚠️ ${escapeTelegramHtml(taxRes.error)}`;
      }
    }

    if (!cleanQ) {
      return (
        `🧾 <b>DANH SÁCH MÃ SỐ THUẾ KHÁCH HÀNG (${escapeTelegramHtml(
          ownerLabel
        )} • ${customers.length} KH)</b>\n\n` +
        formatCustomerMstResultHtml(customers, "", ownerLabel, false)
      );
    }

    return formatCustomerMstResultHtml(customers, cleanQ, ownerLabel, false);
  }

  async function processTelegramUpdate(
    botToken: string,
    update: TelegramUpdate,
    appBaseUrlHint?: string
  ): Promise<TelegramInboxItem | null> {
    if (!update || typeof update.update_id !== "number") return null;
    if (processedTelegramUpdateIds.has(update.update_id)) {
      return null;
    }

    const dedupMsg = update.message || update.channel_post;
    const dedupKey = update.callback_query
      ? `cq:${update.callback_query.id}`
      : dedupMsg?.chat?.id && dedupMsg?.message_id
        ? `msg:${dedupMsg.chat.id}:${dedupMsg.message_id}`
        : `upd:${update.update_id}`;

    if (processedTelegramMsgKeys.has(dedupKey)) {
      return null;
    }

    processedTelegramUpdateIds.add(update.update_id);
    if (processedTelegramUpdateIds.size > 400) {
      const oldest = processedTelegramUpdateIds.values().next().value;
      if (typeof oldest === "number") processedTelegramUpdateIds.delete(oldest);
    }
    processedTelegramMsgKeys.add(dedupKey);
    if (processedTelegramMsgKeys.size > 400) {
      const oldestKey = processedTelegramMsgKeys.values().next().value;
      if (typeof oldestKey === "string") processedTelegramMsgKeys.delete(oldestKey);
    }

    const claim = await claimTelegramUpdateInFirestore({
      updateId: update.update_id,
      dedupKey,
    });
    const nextOffset = Math.max(telegramState.updateOffset, claim.nextOffset, update.update_id + 1);
    if (nextOffset > telegramState.updateOffset) {
      telegramState.updateOffset = nextOffset;
      saveTelegramState();
    }
    if (!claim.claimed) {
      return null;
    }

    if (update.callback_query) {
      const cq = update.callback_query;
      const cqChatId = cq.message?.chat?.id ? String(cq.message.chat.id) : "";
      const cbData = String(cq.data || "").trim();
      await callTelegramApi(botToken, "answerCallbackQuery", {
        callback_query_id: cq.id,
      }).catch(() => undefined);
      if (cqChatId && !isTelegramChatAuthorized(cqChatId)) {
        await ensurePairedChatsHydratedFromFirestore(true);
      }
      if (!cqChatId || !isTelegramChatAuthorized(cqChatId)) {
        return null;
      }

      const appBaseUrl = appBaseUrlHint || resolveAppPublicBaseUrl();
      const projectData = await resolveProjectDataForTelegramChat(cqChatId);
      const ownerForChat =
        projectData?.ownerUsername || telegramState.activeOwnerUsername || "admin";

      if (cbData === "act:cancel") {
        await sendTelegramMessage(botToken, cqChatId, "✖️ Đã hủy thao tác.");
        return null;
      }

      if (cbData === "q:menu") {
        const menuReply = buildMenuIntroReply(projectData, appBaseUrl);
        await sendTelegramMessage(botToken, cqChatId, menuReply.html, {
          replyMarkup: menuReply.replyMarkup,
        });
        return null;
      }

      if (cbData === "q:mst_list") {
        await callTelegramApi(botToken, "sendChatAction", {
          chat_id: cqChatId,
          action: "typing",
        }).catch(() => undefined);
        const activePresets = await ensureCustomPresetsSyncedFromFirestore();
        const mstPreset = activePresets.find((p) => p.trigger === "mst" && p.enabled);
        const preferredOwner =
          (mstPreset?.defaultOwner || "").trim().toLowerCase() ||
          (ownerForChat !== "admin" ? ownerForChat : "") ||
          MORNING_DIGEST_DEFAULT_OWNER;
        const html = await buildCustomerMstResponseHtml({
          preferredOwner,
        });
        await sendTelegramLongHtml(botToken, cqChatId, html);
        return null;
      }

      if (cbData === "q:quote_all") {
        const qReply = await formatTelegramQuoteReply({
          query: "",
          ownerUsername: ownerForChat,
          memoryPackages: telegramCatalogContext.quotePackagesSummary,
          appBaseUrl,
        });
        await sendTelegramMessage(botToken, cqChatId, qReply.html);
        return null;
      }

      if (cbData === "q:digest_now") {
        const digestProject = await resolveProjectDataForTelegramChat(
          cqChatId,
          MORNING_DIGEST_DEFAULT_OWNER
        );
        if (!digestProject) {
          await sendTelegramMessage(
            botToken,
            cqChatId,
            `⚠️ Chưa đồng bộ được dữ liệu dự án của tài khoản <b>@${escapeTelegramHtml(
              MORNING_DIGEST_DEFAULT_OWNER
            )}</b> để tạo bản tin nhắc việc.`
          );
          return null;
        }
        const digest = buildMorningDigestReply(digestProject, appBaseUrl);
        await sendTelegramMessage(botToken, cqChatId, digest.html, {
          replyMarkup: digest.replyMarkup,
        });
        return null;
      }

      if (cbData.startsWith("q:")) {
        const presetId = cbData.slice(2);
        if (!projectData) {
          await sendTelegramMessage(
            botToken,
            cqChatId,
            "⚠️ Chưa đồng bộ được dữ liệu dự án. Hãy mở lại web app 1 lần để tự động đồng bộ."
          );
          return null;
        }
        const reply = formatPresetTelegramReply(presetId, projectData, {
          appBaseUrl,
          registerAction: (act) =>
            registerTelegramAction({ ...act, ownerUsername: projectData.ownerUsername }),
        });
        await sendTelegramMessage(botToken, cqChatId, reply.html, {
          replyMarkup: reply.replyMarkup,
        });
        return null;
      }

      if (cbData.startsWith("w:")) {
        const itemId = cbData.slice(2);
        const foundItem = telegramState.items.find((it) => it.id === itemId);
        const itemOwner = String(foundItem?.targetOwnerUsername || "admin").toLowerCase();
        const canAccessItem =
          Boolean(foundItem) &&
          (isAdminTelegramChat(cqChatId) ||
            foundItem!.chatId === cqChatId ||
            itemOwner === ownerForChat.toLowerCase());
        if (!foundItem || !canAccessItem) {
          await sendTelegramMessage(
            botToken,
            cqChatId,
            "⚠️ Yêu cầu hợp đồng này không còn trong danh sách gần đây hoặc không thuộc tài khoản này."
          );
          return null;
        }
        await callTelegramApi(botToken, "sendChatAction", {
          chat_id: cqChatId,
          action: "upload_document",
        }).catch(() => undefined);
        const draft = draftFromTelegramInboxItem(foundItem);
        const docRes = await generateTelegramContractDocx({
          ownerUsername: foundItem.targetOwnerUsername || ownerForChat,
          draft,
        });
        await sendTelegramDocument(
          botToken,
          cqChatId,
          docRes.buffer,
          docRes.fileName,
          `📄 <b>Hợp đồng Word (.docx)</b>\n• Khách hàng: <b>${escapeTelegramHtml(
            draft.customerName || draft.taxId || "Khách hàng"
          )}</b>\n• Tài khoản nhận: <b>@${escapeTelegramHtml(
            foundItem.targetOwnerUsername || "admin"
          )}</b>\n• Mẫu sử dụng: <i>${escapeTelegramHtml(docRes.templateName)}</i>`
        );
        return null;
      }

      if (cbData.startsWith("act:")) {
        const parts = cbData.split(":");
        const op = parts[1] || "";
        const tok = parts[2] || "";
        const pending = telegramActionCache.get(tok);
        if (!pending) {
          await sendTelegramMessage(
            botToken,
            cqChatId,
            "⚠️ Nút thao tác nhanh này đã hết hạn. Vui lòng gõ lại lệnh (vd: <code>/congno</code>, <code>/chuaxuathd</code>, <code>/hdgannhat</code>)."
          );
          return null;
        }
        const rec = pending.record;
        const ownerUname = pending.ownerUsername || ownerForChat;
        const afterTax = computeRecordMetricsServer(rec, "ALL").feeAfterTax;
        const custLabel = rec.customerName || rec.taxId || "Khách hàng";
        const todayInfo = getVietnamNowInfo();

        if (op === "qr") {
          await callTelegramApi(botToken, "sendChatAction", {
            chat_id: cqChatId,
            action: "upload_photo",
          }).catch(() => undefined);
          const qr = await generateTelegramVietQrPhoto({
            customerName: custLabel,
            amountAfterTax: afterTax,
            paymentCode: rec.paymentCode,
            invoiceNo: rec.invoiceNo,
            serviceLabel: rec.services.join(", ") || rec.service,
          });
          await sendTelegramPhoto(
            botToken,
            cqChatId,
            qr.pngBuffer,
            `vietqr_${rec.taxId || "vnpt"}.png`,
            qr.captionHtml
          );
          return null;
        }

        if (op === "msg") {
          const msgReply = buildCustomerReminderMessage({
            record: rec,
            kind: pending.kind === "msg_renew" ? "RENEWAL" : "DEBT",
          });
          await sendTelegramMessage(botToken, cqChatId, msgReply.html);
          return null;
        }

        if (op === "word") {
          await callTelegramApi(botToken, "sendChatAction", {
            chat_id: cqChatId,
            action: "upload_document",
          }).catch(() => undefined);
          const draft = await draftFromCompactRecord(rec, ownerUname);
          const docRes = await generateTelegramContractDocx({
            ownerUsername: ownerUname,
            draft,
          });
          await sendTelegramDocument(
            botToken,
            cqChatId,
            docRes.buffer,
            docRes.fileName,
            `📄 <b>Hợp đồng Word (.docx)</b>\n• Khách hàng: <b>${escapeTelegramHtml(
              custLabel
            )}</b>\n• Mẫu sử dụng: <i>${escapeTelegramHtml(docRes.templateName)}</i>`
          );
          return null;
        }

        if (op === "pay") {
          await sendTelegramMessage(
            botToken,
            cqChatId,
            `⏳ <b>XÁC NHẬN THU TIỀN</b>\n` +
              `Đánh dấu <b>ĐÃ THU TIỀN</b> cho hợp đồng:\n` +
              `• Khách hàng: <b>${escapeTelegramHtml(custLabel)}</b>\n` +
              `• Số tiền sau thuế: <b>${escapeTelegramHtml(formatVndServer(afterTax))}</b>\n` +
              `• Ngày thanh toán ghi nhận: <b>${todayInfo.todayVN}</b>`,
            {
              replyMarkup: {
                inline_keyboard: [
                  [
                    { text: "✅ Xác nhận Đã thu tiền", callback_data: `act:payok:${tok}` },
                    { text: "❌ Hủy", callback_data: "act:cancel" },
                  ],
                ],
              },
            }
          );
          return null;
        }

        if (op === "inv") {
          await sendTelegramMessage(
            botToken,
            cqChatId,
            `🧾 <b>XÁC NHẬN XUẤT HÓA ĐƠN</b>\n` +
              `Cập nhật <b>ĐÃ XUẤT HÓA ĐƠN</b> cho hợp đồng:\n` +
              `• Khách hàng: <b>${escapeTelegramHtml(custLabel)}</b>\n` +
              `• Giá trị sau thuế: <b>${escapeTelegramHtml(formatVndServer(afterTax))}</b>\n` +
              `• Ngày xuất HĐ ghi nhận: <b>${todayInfo.todayVN}</b>`,
            {
              replyMarkup: {
                inline_keyboard: [
                  [
                    { text: "🧾 Xác nhận Đã xuất HĐ", callback_data: `act:invok:${tok}` },
                    { text: "❌ Hủy", callback_data: "act:cancel" },
                  ],
                ],
              },
            }
          );
          return null;
        }

        if (op === "payok" || op === "invok" || op === "recok") {
          const mode: "PAY" | "INVOICE" =
            op === "invok" || pending.kind === "rec_inv" || pending.kind === "inv"
              ? "INVOICE"
              : "PAY";
          const targetDateISO = pending.dateISO || todayInfo.todayISO;
          const updRes = await updateRecordBillingOrPaymentInFirestore({
            username: ownerUname,
            recordId: rec.id,
            mode,
            dateISO: targetDateISO,
            invoiceNo: pending.invoiceNo,
          });
          telegramActionCache.delete(tok);
          if (!updRes.ok) {
            await sendTelegramMessage(
              botToken,
              cqChatId,
              `⚠️ Không thể cập nhật trên hệ thống: ${escapeTelegramHtml(
                updRes.error || "Lỗi không xác định"
              )}`
            );
            return null;
          }
          syncWorkspaceCacheRecordBilling(
            ownerUname,
            rec.id,
            mode,
            targetDateISO,
            pending.invoiceNo
          );
          const vnDate = `${targetDateISO.slice(8, 10)}/${targetDateISO.slice(
            5,
            7
          )}/${targetDateISO.slice(0, 4)}`;
          await sendTelegramMessage(
            botToken,
            cqChatId,
            mode === "PAY"
              ? `✅ <b>ĐÃ GẠCH NỢ THU TIỀN THÀNH CÔNG!</b>\n` +
                  `• Khách hàng: <b>${escapeTelegramHtml(updRes.customerName || custLabel)}</b>\n` +
                  `• Số tiền: <b>${escapeTelegramHtml(
                    formatVndServer(updRes.amountAfterTax || afterTax)
                  )}</b>\n` +
                  `• Ngày thu: <b>${vnDate}</b> (đã đồng bộ ngay về Web App)`
              : `🧾 <b>ĐÃ CẬP NHẬT XUẤT HÓA ĐƠN THÀNH CÔNG!</b>\n` +
                  `• Khách hàng: <b>${escapeTelegramHtml(updRes.customerName || custLabel)}</b>\n` +
                  (pending.invoiceNo
                    ? `• Số hóa đơn: <code>${escapeTelegramHtml(pending.invoiceNo)}</code>\n`
                    : "") +
                  `• Ngày xuất HĐ: <b>${vnDate}</b> (đã đồng bộ ngay về Web App)`
          );
          return null;
        }
      }
      return null;
    }

    const msg = update.message || update.channel_post;
    if (!msg || !msg.chat) return null;

    const chatId = String(msg.chat.id);
    const isGroupChat = msg.chat.type === "group" || msg.chat.type === "supergroup";
    const chatTitle =
      msg.chat.title ||
      [msg.chat.first_name, msg.chat.last_name].filter(Boolean).join(" ").trim() ||
      (msg.chat.username ? `@${msg.chat.username}` : `Chat ${chatId}`);
    const senderName =
      [msg.from?.first_name, msg.from?.last_name].filter(Boolean).join(" ").trim() || chatTitle;
    const senderUsername = msg.from?.username ? `@${msg.from.username}` : "";

    const rawTextOrCaption = String(msg.text || msg.caption || "").trim();
    const cmdText = String(msg.text || msg.caption || "").trim();
    const cleanCmd = cmdText.split(/\s+/)[0]?.split("@")[0]?.toLowerCase() || "";
    const cmdArg = cmdText.replace(/^\/\S+(?:@\S+)?\s*/, "").trim();
    const appBaseUrl = appBaseUrlHint || resolveAppPublicBaseUrl();

    if (cleanCmd === "/start" || cleanCmd === "/help") {
      if (!isTelegramChatAuthorized(chatId)) {
        await ensurePairedChatsHydratedFromFirestore(true);
      }
      const authorized = isTelegramChatAuthorized(chatId);
      const helpMsg =
        `<b>Xin chào ${escapeTelegramHtml(senderName)}!</b>\n` +
        `Tôi là Bot trợ lý dự án &amp; hợp đồng VNPT.\n\n` +
        `• Chat ID của bạn: <code>${escapeTelegramHtml(chatId)}</code>\n` +
        `• Trạng thái quyền: ${authorized ? "✅ <b>Đã kết nối</b>" : "⏳ <b>Chưa ghép nối</b>"}\n\n` +
        `<b>Bạn có thể làm gì ngay tại đây?</b>\n` +
        (authorized
          ? `1. <b>Gọi đích danh tài khoản nhận:</b> Bắt đầu bằng <code>tài khoản ten_user ...</code> (VD: <code>tài khoản kiendt.stg tạo hợp đồng CKS 3 năm cho Công ty ABC</code> hoặc <code>/taohd kiendt.stg ...</code>) — Bot chỉ gửi về đúng tài khoản đó.\n` +
            `2. <b>Hỏi số liệu &amp; giọng nói (Voice):</b> Nhắn tự nhiên, gọi kèm tên tài khoản (VD: <code>tài khoản kiendt.stg doanh thu tháng này</code>) hoặc bấm <code>/menu</code>.\n` +
            `3. <b>Công cụ nghiệp vụ 1 chạm:</b>\n` +
            `   • <code>/baogia [từ khóa]</code> — Tra bảng giá gói cước VNPT.\n` +
            `   • <code>/qr [tên/MST/số tiền]</code> — Tạo ảnh mã VietQR thu tiền.\n` +
            `   • <code>/xuatword [tên/MST]</code> — Xuất &amp; gửi file Word (.docx) hợp đồng.\n` +
            `   • <code>/nhackh [tên/MST]</code> — Soạn mẫu tin nhắn Zalo nhắc nợ / gia hạn.\n` +
            `   • <code>/luukh [ảnh GPKD/CCCD hoặc chữ]</code> — Lưu khách hàng vào Danh bạ.\n` +
            `   • <code>/nhacviec [test]</code> — Bản tin nhắc việc buổi sáng (chỉ Admin thay đổi lịch).\n` +
            `   • <b>Gửi ảnh UNC / Hóa đơn</b> kèm chữ <i>"đối soát"</i> hoặc <i>"đã thu"</i> để gạch nợ 1 chạm.\n` +
            `4. <b>Danh sách MST &amp; tên KH:</b> Bấm nút <b>🧾 DS Mã số thuế (MST)</b> hoặc gõ <code>/mst</code> (hay <code>mst tên_gần_đúng</code>) • <code>/recent</code> xem 3 HĐ gần nhất.`
          : `1. Đăng nhập tài khoản <b>Admin</b> trên phần mềm → mở <b>Bot Telegram</b> → bấm <b>Tạo mã ghép nối</b>.\n` +
            `2. Gửi lệnh <code>/link MÃ_GHÉP_NỐI</code> tại đây để cấp quyền sử dụng lâu dài.`);
      await sendTelegramMessage(botToken, chatId, helpMsg, {
        replyToMessageId: msg.message_id,
        ...(authorized ? { replyMarkup: buildTelegramMenuKeyboard(appBaseUrl) } : {}),
      });
      return null;
    }

    if (cleanCmd === "/link" || cleanCmd === "/pair") {
      const now = Date.now();
      const recentFails = (linkFailuresByChat.get(chatId) || []).filter(
        (t) => now - t < 5 * 60 * 1000
      );
      if (recentFails.length >= 5) {
        await sendTelegramMessage(
          botToken,
          chatId,
          "⚠️ Bạn đã nhập sai mã ghép nối quá nhiều lần. Vui lòng thử lại sau 5 phút.",
          { replyToMessageId: msg.message_id }
        );
        return null;
      }

      const submittedCode = cmdArg.toUpperCase();
      if (
        !submittedCode ||
        !activePairingCode ||
        now > activePairingCode.expiresAt ||
        activePairingCode.code.length !== submittedCode.length ||
        !crypto.timingSafeEqual(
          Buffer.from(activePairingCode.code),
          Buffer.from(submittedCode)
        )
      ) {
        linkFailuresByChat.set(chatId, [...recentFails, now]);
        await sendTelegramMessage(
          botToken,
          chatId,
          "❌ Mã ghép nối không đúng hoặc đã hết hạn. Vui lòng tạo mã mới trong <b>Trợ lý AI → Bot Telegram</b>.",
          { replyToMessageId: msg.message_id }
        );
        return null;
      }

      linkFailuresByChat.delete(chatId);
      const existingIdx = telegramState.pairedChats.findIndex((c) => c.chatId === chatId);
      const pairedRecord: PairedTelegramChat = {
        chatId,
        title: chatTitle,
        username: senderUsername,
        pairedAt: new Date().toISOString(),
        ...(telegramState.activeOwnerUsername
          ? { ownerUsername: telegramState.activeOwnerUsername }
          : {}),
      };
      if (existingIdx >= 0) {
        telegramState.pairedChats[existingIdx] = pairedRecord;
      } else {
        telegramState.pairedChats.push(pairedRecord);
      }
      saveTelegramState();
      void savePairedTelegramChatsToFirestore(telegramState.pairedChats, "admin").catch(
        () => undefined
      );

      const openUrl = appBaseUrl ? `${appBaseUrl}/?tab=ai&aiTab=telegram` : "";
      await sendTelegramMessage(
        botToken,
        chatId,
        `✅ <b>Đã ghép nối thành công (sử dụng lâu dài)!</b>\n` +
          `• Để hỏi đáp dự án: nhắn tự nhiên, gửi Voice hoặc gõ <code>/menu</code>.\n` +
          `• Để tạo hợp đồng VNPT: nhắn bắt đầu bằng <code>tạo hợp đồng ...</code>, gõ <code>/taohd ...</code> hoặc gửi ảnh/PDF/Word.` +
          (openUrl ? `\n\n🔗 Mở hộp thư Telegram trong app:\n${escapeTelegramHtml(openUrl)}` : ""),
        {
          replyToMessageId: msg.message_id,
          inlineUrl: openUrl || undefined,
          inlineLabel: "🚀 Mở Hộp thư Bot Telegram",
        }
      );
      return null;
    }

    if (!isTelegramChatAuthorized(chatId)) {
      await ensurePairedChatsHydratedFromFirestore(true);
    }
    if (!isTelegramChatAuthorized(chatId)) {
      if (!isGroupChat || cleanCmd.startsWith("/")) {
        await sendTelegramMessage(
          botToken,
          chatId,
          `🔒 Chat <code>${escapeTelegramHtml(chatId)}</code> chưa được ghép nối với phần mềm.\n` +
            `Vui lòng mở <b>Trợ lý AI → Bot Telegram</b> để lấy mã và gửi <code>/link MÃ</code> vào đây.`,
          { replyToMessageId: msg.message_id }
        );
      }
      return null;
    }

    // Resolve explicit target account called in the message (e.g. "tài khoản kiendt.stg tạo hợp đồng ..." or "/taohd kiendt.stg ...")
    const botUnameForMention = cachedBotMeta?.username || "";
    let explicitTargetUsername = "";
    let effectiveCmdArg = cmdArg;
    let effectiveTextWithoutTarget = rawTextOrCaption;

    const COMMON_NON_USERNAME_TOKENS = new Set([
      "tao", "lap", "lam", "xem", "gui", "cho", "bao", "cong", "hop", "khach",
      "doanh", "luong", "tim", "nhac", "hi", "hello", "hey", "ok", "okay",
      "chao", "cam", "anh", "chi", "em", "moi", "gia", "mst", "cccd", "sdt",
      "vnpt", "hoa", "don", "hd", "ca", "bhxh", "fiber", "hddt", "menu",
      "help", "start", "test", "on", "off", "now", "ngay", "hom", "thang",
      "quy", "nam", "top", "danh", "ba", "tra", "cuu", "xuat", "file", "word",
      "qr", "unc", "so", "tien", "thu", "no", "han", "giahan", "capmoi",
    ]);

    const extractFromTextOrArg = async (input: string, allowBareLeadingUsername: boolean) => {
      const parsedUser = extractExplicitTargetUser(input, botUnameForMention);
      if (parsedUser.hadExplicitSyntax && parsedUser.explicitUsername) {
        const check = await verifyAccountExistsInFirestore(parsedUser.explicitUsername);
        if (!check.exists) {
          return {
            notFoundUsername: parsedUser.explicitUsername,
            resolvedUsername: "",
            cleaned: parsedUser.cleanedText,
          };
        }
        return {
          notFoundUsername: "",
          resolvedUsername: parsedUser.explicitUsername,
          cleaned: parsedUser.cleanedText,
        };
      }
      if (allowBareLeadingUsername && input) {
        // 1. Bare leading username: "kiendt.stg tạo hợp đồng...", "kiendt.stg: ...", "kiendt.stg - ..."
        const firstTokMatch = input.match(
          /^@?([a-zA-Z][a-zA-Z0-9._-]{1,48})(?:(?:\s*[:,\-–]\s*|\s+)([\s\S]*))?$/
        );
        if (firstTokMatch) {
          const cand = String(firstTokMatch[1] || "").trim().toLowerCase();
          if (
            cand &&
            cand !== botUnameForMention.toLowerCase() &&
            !/^\d+$/.test(cand) &&
            !COMMON_NON_USERNAME_TOKENS.has(cand)
          ) {
            const check = await verifyAccountExistsInFirestore(cand);
            if (check.exists) {
              return {
                notFoundUsername: "",
                resolvedUsername: cand,
                cleaned: String(firstTokMatch[2] || "").trim(),
              };
            }
          }
        }

        // 2. Inline bare username after action/preposition: "tạo hợp đồng kiendt.stg ...", "tạo hợp đồng cho kiendt.stg ...", "doanh thu của kiendt.stg"
        const inlineBareRegex =
          /(?:^|[\s,;(])(?:(?:t[aạ]o|l[aậ]p|l[aà]m)\s+(?:h[oợ]p\s*[đd][oồ]ng|h[đd])\s+(?:(?:cho|v[ềe]|c[ủu]a)\s+)?|(?:g[ửu]i|chuy[ểe]n)\s+(?:(?:cho|v[ềe])\s+)?|(?:cho|c[ủu]a|v[ềe])\s+)@?([a-zA-Z][a-zA-Z0-9._-]{1,48})\b/gi;
        let m: RegExpExecArray | null;
        while ((m = inlineBareRegex.exec(input)) !== null) {
          const cand = String(m[1] || "").trim().toLowerCase();
          if (
            !cand ||
            cand === botUnameForMention.toLowerCase() ||
            /^\d+$/.test(cand) ||
            COMMON_NON_USERNAME_TOKENS.has(cand)
          ) {
            continue;
          }
          const check = await verifyAccountExistsInFirestore(cand);
          if (check.exists) {
            const escapedCand = cand.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
            const cleaned = input
              .replace(new RegExp(`(?:\\b(?:cho|v[ềe]|c[ủu]a)\\s+)?@?${escapedCand}\\b`, "i"), " ")
              .replace(/\s{2,}/g, " ")
              .trim();
            return {
              notFoundUsername: "",
              resolvedUsername: cand,
              cleaned,
            };
          }
        }
      }
      return { notFoundUsername: "", resolvedUsername: "", cleaned: input };
    };

    const commandsSupportingLeadingUser = new Set([
      "/taohd",
      "/taohopdong",
      "/hopdong",
      "/doanhthu",
      "/kpi",
      "/homnay",
      "/thangtruoc",
      "/congno",
      "/chuaxuathd",
      "/hethan",
      "/topkh",
      "/luong",
      "/dichvu",
      "/hdgannhat",
      "/tim",
      "/search",
      "/qr",
      "/xuatword",
      "/word",
      "/fileword",
      "/nhackh",
      "/tinnhan",
      "/nhac",
      "/luukh",
      "/savekh",
      "/recent",
      "/nhacviec",
      "/digest",
      "/mst",
    ]);

    if (cleanCmd.startsWith("/")) {
      if (commandsSupportingLeadingUser.has(cleanCmd) && cmdArg) {
        const extracted = await extractFromTextOrArg(cmdArg, true);
        if (extracted.notFoundUsername) {
          await sendTelegramMessage(
            botToken,
            chatId,
            `⚠️ Không tìm thấy tài khoản <b>${escapeTelegramHtml(
              extracted.notFoundUsername
            )}</b> trên hệ thống.\nVui lòng kiểm tra lại đúng tên đăng nhập trước khi gửi.`,
            { replyToMessageId: msg.message_id }
          );
          return null;
        }
        if (extracted.resolvedUsername) {
          explicitTargetUsername = extracted.resolvedUsername;
          effectiveCmdArg = extracted.cleaned;
        }
      }
    } else if (rawTextOrCaption) {
      const extracted = await extractFromTextOrArg(rawTextOrCaption, true);
      if (extracted.notFoundUsername) {
        await sendTelegramMessage(
          botToken,
          chatId,
          `⚠️ Không tìm thấy tài khoản <b>${escapeTelegramHtml(
            extracted.notFoundUsername
          )}</b> trên hệ thống.\nVui lòng kiểm tra lại đúng tên đăng nhập (VD: <code>kiendt.stg tạo hợp đồng ...</code>).`,
          { replyToMessageId: msg.message_id }
        );
        return null;
      }
      if (extracted.resolvedUsername) {
        explicitTargetUsername = extracted.resolvedUsername;
        effectiveTextWithoutTarget = extracted.cleaned;
      }
    }

    const commandPresetMap: Record<string, string> = {
      "/doanhthu": "revenue_now",
      "/kpi": "kpi_month",
      "/homnay": "today",
      "/thangtruoc": "prev_month",
      "/congno": "unpaid",
      "/chuaxuathd": "unbilled",
      "/hethan": "expiring",
      "/topkh": "top_customers",
      "/luong": "salary",
      "/dichvu": "services",
      "/hdgannhat": "recent_contracts",
      "/tim": "search_customer",
      "/search": "search_customer",
    };

    if (
      cleanCmd === "/menu" ||
      cleanCmd === "/hoidap" ||
      cleanCmd === "/cauhoi" ||
      cleanCmd === "/mau" ||
      cleanCmd === "/templates"
    ) {
      const projectData = await resolveProjectDataForTelegramChat(chatId, explicitTargetUsername);
      const menuReply = buildMenuIntroReply(projectData, appBaseUrl);
      await sendTelegramMessage(botToken, chatId, menuReply.html, {
        replyToMessageId: msg.message_id,
        replyMarkup: menuReply.replyMarkup,
      });
      return null;
    }

    const renderCustomTelegramPresetHtml = async (
      preset: TelegramCustomPreset,
      opts: { ownerUsername: string; queryArg: string; chatIdForFallback?: string }
    ): Promise<string> => {
      const preferredOwner =
        String(opts.ownerUsername || "").trim().toLowerCase() ||
        String(preset.defaultOwner || "").trim().toLowerCase() ||
        MORNING_DIGEST_DEFAULT_OWNER;

      const [{ ownerUsername: effectiveOwner, customers }, projectData] = await Promise.all([
        loadCustomersWithFallback(preferredOwner, opts.ownerUsername),
        resolveProjectDataForTelegramChat(opts.chatIdForFallback || "", preferredOwner),
      ]);

      const nowInfo = getVietnamNowInfo();
      const recordsList = projectData?.records || [];
      const currentMonth = nowInfo.currentMonth;
      const monthSum = summarizePeriodServer(recordsList, currentMonth);
      const allSum = summarizePeriodServer(recordsList, "ALL");
      const monthPreTax = monthSum.totalFeePreTax;
      const monthCount = monthSum.billedCount;
      const unpaidCount = allSum.unpaidBilledCount;
      const unpaidTotal = allSum.unpaidBilledAfterTax;
      const unbilledCount = allSum.unbilledCount;
      const expiringCount = recordsList.filter((r) => {
        const ren = computeRenewalInfoServer(r, nowInfo.todayISO);
        return ren.status === "EXPIRED" || ren.status === "EXPIRING_60";
      }).length;

      const target = projectData?.monthlyTarget || 30_000_000;
      const kpiPct = target > 0 ? Math.round((monthPreTax / target) * 1000) / 10 : 0;
      const ownerDisplay =
        effectiveOwner === "toàn nhóm" ? "toàn nhóm" : `@${effectiveOwner}`;

      const vars: Record<string, string> = {
        "{{ds_mst_kh}}": formatCustomerMstResultHtml(customers, opts.queryArg, ownerDisplay, false),
        "{{tim_kh}}": formatCustomerMstResultHtml(customers, opts.queryArg, ownerDisplay, true),
        "{{tong_kh}}": `<b>${customers.length}</b>`,
        "{{doanh_thu_thang}}": `<b>${escapeTelegramHtml(formatVndServer(monthPreTax))}</b>`,
        "{{kpi_thang}}": `<b>${kpiPct}%</b>`,
        "{{so_hd_thang}}": `<b>${monthCount}</b>`,
        "{{cong_no}}": `<b>${escapeTelegramHtml(formatVndServer(unpaidTotal))}</b> (${unpaidCount} HS)`,
        "{{chua_xuat_hd}}": `<b>${unbilledCount}</b> hồ sơ`,
        "{{sap_het_han}}": `<b>${expiringCount}</b> hồ sơ`,
        "{{tai_khoan}}": `<b>${escapeTelegramHtml(ownerDisplay)}</b>`,
        "{{tu_khoa}}": escapeTelegramHtml(opts.queryArg || "(không có)"),
        "{{ngay_hom_nay}}": `<b>${escapeTelegramHtml(nowInfo.todayVN)}</b>`,
      };

      let rendered = escapeTelegramHtml(preset.template || "{{ds_mst_kh}}");
      for (const [token, val] of Object.entries(vars)) {
        rendered = rendered.split(token).join(val);
      }
      return rendered;
    };

    const syncedCustomPresets = await ensureCustomPresetsSyncedFromFirestore();
    const activeCustomPresets = syncedCustomPresets.filter((p) => p.enabled);
    const hasInlinePhoto = Array.isArray(msg.photo) && msg.photo.length > 0;
    const hasInlineDoc = Boolean(msg.document?.file_id);
    if (!hasInlinePhoto && !hasInlineDoc && (cleanCmd || effectiveTextWithoutTarget)) {
      const trimmedInput = cleanCmd
        ? `${cleanCmd.replace(/^\/+/, "")}${effectiveCmdArg ? ` ${effectiveCmdArg}` : ""}`.trim()
        : effectiveTextWithoutTarget.trim();
      const firstWordMatch = trimmedInput.match(/^([^\s:,\-–]+)(?:(?:\s*[:,\-–]\s*|\s+)([\s\S]*))?$/);
      const firstWordNorm = firstWordMatch
        ? String(firstWordMatch[1] || "")
            .replace(/^\/+/, "")
            .toLowerCase()
        : "";
      const restQueryArg = firstWordMatch ? String(firstWordMatch[2] || "").trim() : "";

      // Also match natural Vietnamese phrasing for built-in "mst" preset: "mã số thuế ...", "tìm mst ..."
      let matchedPreset = activeCustomPresets.find((p) => p.trigger === firstWordNorm);
      let presetQueryArg = restQueryArg;
      if (!matchedPreset) {
        const naturalMstMatch = trimmedInput.match(
          /^(?:t[ìi]m\s+|xem\s+|tra\s*(?:c[ứu]u\s+)?)?(?:m[ãa]\s*s[ốo]\s*thu[ếe]|mst)(?:\s+(?:c[ủu]a\s+|kh[áa]ch\s*h[àa]ng\s+|kh\s+)?)?([\s\S]*)$/i
        );
        if (naturalMstMatch) {
          matchedPreset = activeCustomPresets.find((p) => p.trigger === "mst");
          presetQueryArg = String(naturalMstMatch[1] || "").trim();
        }
      }

      if (matchedPreset) {
        await callTelegramApi(botToken, "sendChatAction", {
          chat_id: chatId,
          action: "typing",
        }).catch(() => undefined);
        // Check if first word of query arg is an explicit target account (e.g. "/mst kiendt.stg tuyết nga")
        let targetForPreset = explicitTargetUsername;
        if (!targetForPreset && presetQueryArg) {
          const subUser = await extractFromTextOrArg(presetQueryArg, true);
          if (subUser.resolvedUsername) {
            targetForPreset = subUser.resolvedUsername;
            presetQueryArg = subUser.cleaned;
          }
        }
        // If user entered a pure 10/13-digit tax ID on /mst, include Tax Authority lookup too
        if (
          matchedPreset.trigger === "mst" &&
          presetQueryArg &&
          /^\d{10}(?:\d{3})?$/.test(presetQueryArg.replace(/[\s-]+/g, ""))
        ) {
          const combinedHtml = await buildCustomerMstResponseHtml({
            preferredOwner:
              (matchedPreset.defaultOwner || "").trim().toLowerCase() || MORNING_DIGEST_DEFAULT_OWNER,
            explicitOwner: targetForPreset,
            queryArg: presetQueryArg,
          });
          await sendTelegramLongHtml(botToken, chatId, combinedHtml, msg.message_id);
          return null;
        }
        const html = await renderCustomTelegramPresetHtml(matchedPreset, {
          ownerUsername: targetForPreset,
          queryArg: presetQueryArg,
          chatIdForFallback: chatId,
        });
        await sendTelegramLongHtml(botToken, chatId, html, msg.message_id);
        return null;
      }
    }

    // Admin Team Overview, Debt Ranking & Pending ChatBot Lookup (Commands + Natural Vietnamese)
    if (!hasInlinePhoto && !hasInlineDoc && (cleanCmd || effectiveTextWithoutTarget)) {
      const rawQueryLower = (effectiveTextWithoutTarget || "").toLowerCase();
      let teamMode: "all" | "debt" | "chatbot" | "weekly" | "monthly" | null = null;
      if (cleanCmd === "/tonghop" || cleanCmd === "/toanto") {
        teamMode = "all";
      } else if (cleanCmd === "/baocaotuan" || cleanCmd === "/tuan") {
        teamMode = "weekly";
      } else if (cleanCmd === "/baocaothang" || cleanCmd === "/thang") {
        teamMode = "monthly";
      } else if (cleanCmd === "/congno_nhom" || cleanCmd === "/tondong") {
        teamMode = "debt";
      } else if (cleanCmd === "/chatbot_ton" || cleanCmd === "/chatbot") {
        teamMode = "chatbot";
      } else if (!cleanCmd && rawQueryLower) {
        if (
          /(?:ai\s+(?:đang\s+)?(?:c[òo]n|n[ợo]|c[óo]).*(?:c[ôo]ng\s*n[ợo]|n[ợo]\s*nhi[ềe]u)|c[ôo]ng\s*n[ợo]\s+(?:c[áa]c\s*t[àa]i\s*kho[ảa]n|to[àa]n\s*(?:t[ổo]|nh[óo]m)|nh[âa]n\s*vi[êe]n))/i.test(
            rawQueryLower
          )
        ) {
          teamMode = "debt";
        } else if (
          /(?:(?:ai|t[àa]i\s*kho[ảa]n\s*n[àa]o|nh[âa]n\s*vi[êe]n\s*n[àa]o).*(?:chatbot|chat\s*bot|bot\s*tele).*(?:ch[ưu]a\s*x[ửu]\s*l[ýy]|t[ồo]n|ch[ưu]a\s*xong|c[òo]n)|(?:h[ợo]p\s*[đd][ồo]ng|h[đd])\s*(?:t[ừu]\s*)?(?:chatbot|chat\s*bot)\s*(?:ch[ưu]a\s*x[ửu]\s*l[ýy]|t[ồo]n\s*[đd][ọo]ng|c[áa]c\s*t[àa]i\s*kho[ảa]n))/i.test(
            rawQueryLower
          )
        ) {
          teamMode = "chatbot";
        } else if (
          /(?:b[áa]o\s*c[áa]o\s*(?:t[ổo]ng\s*h[ợo]p\s*)?cu[ốo]i\s*tu[ầa]n|b[áa]o\s*c[áa]o\s*tu[ầa]n)/i.test(
            rawQueryLower
          )
        ) {
          teamMode = "weekly";
        } else if (
          /(?:b[áa]o\s*c[áa]o\s*(?:t[ổo]ng\s*h[ợo]p\s*)?cu[ốo]i\s*th[áa]ng|t[ổo]ng\s*k[ếe]t\s*cu[ốo]i\s*th[áa]ng)/i.test(
            rawQueryLower
          )
        ) {
          teamMode = "monthly";
        } else if (
          /(?:t[ổo]ng\s*h[ợo]p\s+(?:to[àa]n\s*(?:t[ổo]|nh[óo]m)|c[áa]c\s*t[àa]i\s*kho[ảa]n|nh[âa]n\s*vi[êe]n))/i.test(
            rawQueryLower
          )
        ) {
          teamMode = "all";
        }
      }

      if (teamMode) {
        await callTelegramApi(botToken, "sendChatAction", {
          chat_id: chatId,
          action: "typing",
        }).catch(() => undefined);
        const reportHtml = await buildAdminTeamSummaryHtml(teamMode);
        await sendTelegramLongHtml(botToken, chatId, reportHtml, msg.message_id);
        return null;
      }
    }

    if (commandPresetMap[cleanCmd]) {
      await callTelegramApi(botToken, "sendChatAction", {
        chat_id: chatId,
        action: "typing",
      }).catch(() => undefined);
      const projectData = await resolveProjectDataForTelegramChat(chatId, explicitTargetUsername);
      if (!projectData) {
        await sendTelegramMessage(
          botToken,
          chatId,
          explicitTargetUsername
            ? `⚠️ Chưa tìm thấy dữ liệu dự án của tài khoản <b>@${escapeTelegramHtml(
                explicitTargetUsername
              )}</b>.`
            : "⚠️ Chưa tìm thấy dữ liệu dự án liên kết với Telegram này. Hãy gọi đích danh tài khoản (VD: <code>/doanhthu kiendt.stg</code>) hoặc để Admin gán tài khoản cho chat.",
          { replyToMessageId: msg.message_id }
        );
        return null;
      }
      const presetReply = formatPresetTelegramReply(commandPresetMap[cleanCmd], projectData, {
        appBaseUrl,
        searchQuery: effectiveCmdArg,
        registerAction: (act) =>
          registerTelegramAction({ ...act, ownerUsername: projectData.ownerUsername }),
      });
      await sendTelegramMessage(botToken, chatId, presetReply.html, {
        replyToMessageId: msg.message_id,
        replyMarkup: presetReply.replyMarkup,
      });
      return null;
    }

    if (cleanCmd === "/baogia" || cleanCmd === "/gia" || cleanCmd === "/quote") {
      await callTelegramApi(botToken, "sendChatAction", {
        chat_id: chatId,
        action: "typing",
      }).catch(() => undefined);
      const projectData = await resolveProjectDataForTelegramChat(chatId, explicitTargetUsername);
      const ownerUname =
        explicitTargetUsername ||
        projectData?.ownerUsername ||
        telegramState.activeOwnerUsername ||
        "admin";
      const quoteReply = await formatTelegramQuoteReply({
        query: effectiveCmdArg,
        ownerUsername: ownerUname,
        memoryPackages: telegramCatalogContext.quotePackagesSummary,
        appBaseUrl,
      });
      await sendTelegramMessage(botToken, chatId, quoteReply.html, {
        replyToMessageId: msg.message_id,
      });
      return null;
    }

    if (cleanCmd === "/qr") {
      if (!effectiveCmdArg) {
        await sendTelegramMessage(
          botToken,
          chatId,
          `💳 <b>TẠO ẢNH VIETQR THU TIỀN NHANH</b>\n` +
            `• Theo khách hàng/MST: <code>/qr Công ty ABC</code> hoặc <code>/qr 1801234567</code>\n` +
            `• Theo tài khoản cụ thể: <code>/qr kiendt.stg Công ty ABC</code>\n` +
            `• Theo số tiền trực tiếp: <code>/qr 1500000 Gia hạn CKS</code>`,
          { replyToMessageId: msg.message_id }
        );
        return null;
      }
      await callTelegramApi(botToken, "sendChatAction", {
        chat_id: chatId,
        action: "upload_photo",
      }).catch(() => undefined);
      const projectData = await resolveProjectDataForTelegramChat(chatId, explicitTargetUsername);
      const rawAmtMatch = effectiveCmdArg.match(/^(\d[\d.,]{2,})(?:\s+(.*))?$/);
      const parsedNumericStr = rawAmtMatch ? rawAmtMatch[1].replace(/[.,]/g, "") : "";
      const looksLikeTaxId = /^\d{10}(?:\d{3})?$/.test(parsedNumericStr);

      let matchedRec: CompactContractRecord | undefined;
      if (projectData && (looksLikeTaxId || !rawAmtMatch)) {
        const hits = findMatchingRecordsForQuery(projectData.records, effectiveCmdArg);
        matchedRec =
          hits.find((r) => Boolean(r.invoiceDate?.trim()) && !r.paymentDate?.trim()) || hits[0];
      }

      if (matchedRec) {
        const afterTax = computeRecordMetricsServer(matchedRec, "ALL").feeAfterTax;
        const qr = await generateTelegramVietQrPhoto({
          customerName: matchedRec.customerName || matchedRec.taxId || "Khách hàng",
          amountAfterTax: afterTax,
          paymentCode: matchedRec.paymentCode,
          invoiceNo: matchedRec.invoiceNo,
          serviceLabel: matchedRec.services.join(", ") || matchedRec.service,
        });
        await sendTelegramPhoto(
          botToken,
          chatId,
          qr.pngBuffer,
          `vietqr_${matchedRec.taxId || "vnpt"}.png`,
          qr.captionHtml,
          { replyToMessageId: msg.message_id }
        );
        return null;
      }

      if (rawAmtMatch && !looksLikeTaxId) {
        const amt = Math.max(0, Number(parsedNumericStr) || 0);
        const note = String(rawAmtMatch[2] || "Thanh toán dịch vụ VNPT").trim();
        const qr = await generateTelegramVietQrPhoto({
          customerName: note,
          amountAfterTax: amt,
          paymentCode: note,
        });
        await sendTelegramPhoto(botToken, chatId, qr.pngBuffer, "vietqr_vnpt.png", qr.captionHtml, {
          replyToMessageId: msg.message_id,
        });
        return null;
      }

      await sendTelegramMessage(
        botToken,
        chatId,
        `🔎 Không tìm thấy hồ sơ khớp với <b>"${escapeTelegramHtml(
          effectiveCmdArg
        )}"</b>. Bạn có thể gõ kèm số tiền, ví dụ: <code>/qr 1500000 ${escapeTelegramHtml(
          effectiveCmdArg.slice(0, 30)
        )}</code>.`,
        { replyToMessageId: msg.message_id }
      );
      return null;
    }

    if (cleanCmd === "/xuatword" || cleanCmd === "/word" || cleanCmd === "/fileword") {
      if (!effectiveCmdArg) {
        await sendTelegramMessage(
          botToken,
          chatId,
          `📄 <b>XUẤT FILE WORD HỢP ĐỒNG (.DOCX)</b>\nGõ <code>/xuatword tên_khách_hàng</code> hoặc <code>/xuatword ten_user tên_khách_hàng</code> để xuất và tải ngay file Word chuẩn mẫu.`,
          { replyToMessageId: msg.message_id }
        );
        return null;
      }
      await callTelegramApi(botToken, "sendChatAction", {
        chat_id: chatId,
        action: "upload_document",
      }).catch(() => undefined);
      const projectData = await resolveProjectDataForTelegramChat(chatId, explicitTargetUsername);
      const ownerUname =
        explicitTargetUsername ||
        projectData?.ownerUsername ||
        telegramState.activeOwnerUsername ||
        "admin";
      const hits = projectData ? findMatchingRecordsForQuery(projectData.records, effectiveCmdArg) : [];
      if (hits.length > 0) {
        const primary = hits[0];
        const draft = await draftFromCompactRecord(primary, ownerUname);
        const docRes = await generateTelegramContractDocx({ ownerUsername: ownerUname, draft });
        const extraRows = hits.slice(1, 3).map((r, i) => {
          const tok = registerTelegramAction({ kind: "word", record: r, ownerUsername: ownerUname });
          return [
            {
              text: `📄 Xuất thêm #${i + 2}: ${String(r.packageName || r.service || r.customerName).slice(
                0,
                22
              )}`,
              callback_data: `act:word:${tok}`,
            },
          ];
        });
        await sendTelegramDocument(
          botToken,
          chatId,
          docRes.buffer,
          docRes.fileName,
          `📄 <b>Hợp đồng Word (.docx)</b>\n• Khách hàng: <b>${escapeTelegramHtml(
            draft.customerName || draft.taxId
          )}</b>\n• Dịch vụ: ${escapeTelegramHtml(draft.services.join(", "))}\n• Mẫu: <i>${escapeTelegramHtml(
            docRes.templateName
          )}</i>`,
          {
            replyToMessageId: msg.message_id,
            ...(extraRows.length > 0 ? { replyMarkup: { inline_keyboard: extraRows } } : {}),
          }
        );
        return null;
      }

      const normQ = normalizeLooseTextServer(effectiveCmdArg);
      const inboxMatch = telegramState.items.find((it) => {
        const itemOwner = String(it.targetOwnerUsername || "admin").toLowerCase();
        if (explicitTargetUsername && itemOwner !== explicitTargetUsername) return false;
        if (!explicitTargetUsername && !isAdminTelegramChat(chatId) && itemOwner !== ownerUname.toLowerCase()) {
          return false;
        }
        return normalizeLooseTextServer(
          `${it.parsed.customerName} ${it.parsed.taxId} ${it.taxLookup?.customerName || ""}`
        ).includes(normQ);
      });
      if (inboxMatch) {
        const draft = draftFromTelegramInboxItem(inboxMatch);
        const docRes = await generateTelegramContractDocx({
          ownerUsername: inboxMatch.targetOwnerUsername || ownerUname,
          draft,
        });
        await sendTelegramDocument(
          botToken,
          chatId,
          docRes.buffer,
          docRes.fileName,
          `📄 <b>Hợp đồng Word (.docx) từ hộp thư Telegram</b>\n• Khách hàng: <b>${escapeTelegramHtml(
            draft.customerName || draft.taxId
          )}</b>`,
          { replyToMessageId: msg.message_id }
        );
        return null;
      }

      await sendTelegramMessage(
        botToken,
        chatId,
        `🔎 Không tìm thấy hợp đồng khớp với <b>"${escapeTelegramHtml(effectiveCmdArg)}"</b> để xuất Word.`,
        { replyToMessageId: msg.message_id }
      );
      return null;
    }

    if (cleanCmd === "/nhackh" || cleanCmd === "/tinnhan" || cleanCmd === "/nhac") {
      if (!effectiveCmdArg) {
        await sendTelegramMessage(
          botToken,
          chatId,
          `✉️ <b>SOẠN TIN NHẮC GỬI KHÁCH HÀNG</b>\nGõ <code>/nhackh tên_khách_hàng</code> hoặc <code>/nhackh ten_user tên_khách_hàng</code> — Bot tự nhận diện đang còn công nợ hay sắp gia hạn để soạn mẫu tin nhắn copy gửi Zalo.`,
          { replyToMessageId: msg.message_id }
        );
        return null;
      }
      const projectData = await resolveProjectDataForTelegramChat(chatId, explicitTargetUsername);
      const hits = projectData ? findMatchingRecordsForQuery(projectData.records, effectiveCmdArg) : [];
      if (hits.length === 0) {
        await sendTelegramMessage(
          botToken,
          chatId,
          `🔎 Không tìm thấy hồ sơ khớp với <b>"${escapeTelegramHtml(effectiveCmdArg)}"</b>.`,
          { replyToMessageId: msg.message_id }
        );
        return null;
      }
      const targetRec =
        hits.find((r) => Boolean(r.invoiceDate?.trim()) && !r.paymentDate?.trim()) || hits[0];
      const kind =
        Boolean(targetRec.invoiceDate?.trim()) && !targetRec.paymentDate?.trim()
          ? "DEBT"
          : "RENEWAL";
      const msgReply = buildCustomerReminderMessage({ record: targetRec, kind });
      await sendTelegramMessage(botToken, chatId, msgReply.html, {
        replyToMessageId: msg.message_id,
      });
      return null;
    }

    if (cleanCmd === "/nhacviec" || cleanCmd === "/digest") {
      const argLower = effectiveCmdArg.toLowerCase();
      const digestTargetOwner = explicitTargetUsername || MORNING_DIGEST_DEFAULT_OWNER;
      const projectForCfg = await resolveProjectDataForTelegramChat(chatId, digestTargetOwner);
      const ownerForCfg = MORNING_DIGEST_DEFAULT_OWNER;
      const remoteCfg = ownerForCfg
        ? await fetchMorningDigestConfigFromFirestore(ownerForCfg).catch(() => null)
        : null;
      const digestCfg = sanitizeMorningDigestConfig(remoteCfg || telegramState.morningDigest);

      if (argLower === "test" || argLower === "ngay" || argLower === "now") {
        if (!projectForCfg) {
          await sendTelegramMessage(
            botToken,
            chatId,
            `⚠️ Chưa tìm thấy dữ liệu dự án của tài khoản <b>@${escapeTelegramHtml(
              digestTargetOwner
            )}</b> để tạo bản tin nhắc việc.`,
            { replyToMessageId: msg.message_id }
          );
          return null;
        }
        const digest = buildMorningDigestReply(projectForCfg, appBaseUrl);
        await sendTelegramMessage(botToken, chatId, digest.html, {
          replyToMessageId: msg.message_id,
          replyMarkup: digest.replyMarkup,
        });
        return null;
      }

      const wantsConfigChange =
        argLower === "off" ||
        argLower === "tat" ||
        argLower === "tắt" ||
        argLower === "on" ||
        argLower === "bat" ||
        argLower === "bật" ||
        /^(\d{1,2})[:hH](\d{2})$/.test(argLower);

      if (wantsConfigChange && !isAdminTelegramChat(chatId)) {
        await sendTelegramMessage(
          botToken,
          chatId,
          "🔒 Chỉ tài khoản <b>Admin</b> mới có quyền bật/tắt hoặc thay đổi lịch cấu hình Bot Telegram.",
          { replyToMessageId: msg.message_id }
        );
        return null;
      }

      if (argLower === "off" || argLower === "tat" || argLower === "tắt") {
        digestCfg.enabled = false;
        telegramState.morningDigest = digestCfg;
        saveTelegramState();
        if (ownerForCfg) {
          await saveMorningDigestConfigToFirestore(ownerForCfg, { enabled: false }).catch(
            () => null
          );
        }
        await sendTelegramMessage(
          botToken,
          chatId,
          "🔕 Đã <b>tắt</b> bản tin nhắc việc tự động buổi sáng. Admin có thể bật lại bằng <code>/nhacviec on</code>.",
          { replyToMessageId: msg.message_id }
        );
        return null;
      }

      if (argLower === "on" || argLower === "bat" || argLower === "bật") {
        digestCfg.enabled = true;
        telegramState.morningDigest = digestCfg;
        saveTelegramState();
        if (ownerForCfg) {
          await saveMorningDigestConfigToFirestore(ownerForCfg, { enabled: true }).catch(
            () => null
          );
        }
        const hh = String(digestCfg.hourVN).padStart(2, "0");
        const mm = String(digestCfg.minuteVN).padStart(2, "0");
        await sendTelegramMessage(
          botToken,
          chatId,
          `☀️ Đã <b>bật</b> bản tin nhắc việc buổi sáng: <b>1 tin/ngày lúc ${hh}:${mm}</b> (chỉ Thứ 2 – Thứ 6).`,
          { replyToMessageId: msg.message_id }
        );
        return null;
      }

      const timeMatch = argLower.match(/^(\d{1,2})[:hH](\d{2})$/);
      if (timeMatch) {
        const hh = Number(timeMatch[1]);
        const mm = Number(timeMatch[2]);
        if (hh >= 0 && hh <= 23 && mm >= 0 && mm <= 59) {
          digestCfg.enabled = true;
          digestCfg.hourVN = hh;
          digestCfg.minuteVN = mm;
          telegramState.morningDigest = digestCfg;
          saveTelegramState();
          if (ownerForCfg) {
            await saveMorningDigestConfigToFirestore(ownerForCfg, {
              enabled: true,
              hourVN: hh,
              minuteVN: mm,
            }).catch(() => null);
          }
          await sendTelegramMessage(
            botToken,
            chatId,
            `☀️ Đã hẹn giờ gửi bản tin nhắc việc: <b>1 tin/ngày lúc ${String(hh).padStart(2, "0")}:${String(
              mm
            ).padStart(2, "0")}</b> (Thứ 2 – Thứ 6 giờ Việt Nam).`,
            { replyToMessageId: msg.message_id }
          );
          return null;
        }
      }

      const hh = String(digestCfg.hourVN).padStart(2, "0");
      const mm = String(digestCfg.minuteVN).padStart(2, "0");
      await sendTelegramMessage(
        botToken,
        chatId,
        `☀️ <b>CÀI ĐẶT NHẮC VIỆC BUỔI SÁNG</b>\n` +
          `• Trạng thái: ${digestCfg.enabled ? "✅ <b>Đang bật</b>" : "🔕 <b>Đang tắt</b>"}\n` +
          `• Lịch gửi: <b>1 tin/ngày lúc ${hh}:${mm}</b> (chỉ Thứ 2 – Thứ 6, giờ VN)\n\n` +
          (isAdminTelegramChat(chatId)
            ? `• Đổi giờ: <code>/nhacviec 08:00</code>\n• Bật / Tắt: <code>/nhacviec on</code> hoặc <code>/nhacviec off</code>\n`
            : `<i>(Chỉ Admin được phép chỉnh lịch nhắc việc)</i>\n`) +
          `• Xem ngay thử nghiệm: <code>/nhacviec test</code>`,
        { replyToMessageId: msg.message_id }
      );
      return null;
    }

    if (cleanCmd === "/mst") {
      await callTelegramApi(botToken, "sendChatAction", {
        chat_id: chatId,
        action: "typing",
      }).catch(() => undefined);
      const pairedOwner = String(
        telegramState.pairedChats.find((c) => c.chatId === chatId)?.ownerUsername || ""
      )
        .trim()
        .toLowerCase();
      const preferredOwner =
        pairedOwner && pairedOwner !== "admin" ? pairedOwner : MORNING_DIGEST_DEFAULT_OWNER;
      const html = await buildCustomerMstResponseHtml({
        preferredOwner,
        explicitOwner: explicitTargetUsername,
        queryArg: effectiveCmdArg,
      });
      await sendTelegramLongHtml(botToken, chatId, html, msg.message_id);
      return null;
    }

    if (cleanCmd === "/recent") {
      const recent = telegramState.items
        .filter((it) => {
          if (explicitTargetUsername) {
            return String(it.targetOwnerUsername || "admin").toLowerCase() === explicitTargetUsername;
          }
          return it.chatId === chatId;
        })
        .slice(0, 3);
      if (recent.length === 0) {
        await sendTelegramMessage(
          botToken,
          chatId,
          explicitTargetUsername
            ? `📭 Chưa có hợp đồng nào gửi riêng cho tài khoản <b>@${escapeTelegramHtml(
                explicitTargetUsername
              )}</b>.`
            : "📭 Chưa có hợp đồng nào được gửi từ chat này.",
          { replyToMessageId: msg.message_id }
        );
        return null;
      }
      const lines = recent.map((it, idx) => {
        const name = it.parsed.customerName || it.taxLookup?.customerName || "Chưa rõ tên KH";
        const svc = it.parsed.services.join(", ") || it.parsed.serviceName || "Chưa rõ DV";
        const targetAcc = it.targetOwnerUsername || "admin";
        const statusLabel =
          it.status === "LINKED" ? "✅ Đã tạo HĐ" : it.status === "IGNORED" ? "Ẩn" : "⏳ Chờ tạo HĐ";
        const linkLine = appBaseUrl
          ? targetAcc === "admin"
            ? `\n   🔗 ${appBaseUrl}/?tab=ai&aiTab=telegram&tgItem=${it.id}`
            : `\n   🔗 ${appBaseUrl}/?tgItem=${it.id}`
          : "";
        return `${idx + 1}. <b>${escapeTelegramHtml(name)}</b> (${escapeTelegramHtml(
          it.parsed.taxId || "Chưa rõ MST"
        )})\n   • Tài khoản nhận: <b>@${escapeTelegramHtml(targetAcc)}</b>\n   • ${escapeTelegramHtml(
          svc
        )} — ${statusLabel}${escapeTelegramHtml(linkLine)}`;
      });
      await sendTelegramMessage(
        botToken,
        chatId,
        `📋 <b>3 hợp đồng gần nhất:</b>\n\n${lines.join("\n\n")}`,
        { replyToMessageId: msg.message_id }
      );
      return null;
    }

    if (cleanCmd === "/taohd" || cleanCmd === "/taohopdong" || cleanCmd === "/hopdong") {
      if (!effectiveCmdArg) {
        await sendTelegramMessage(
          botToken,
          chatId,
          `📝 Để tạo hợp đồng mới gửi riêng cho tài khoản:\n` +
            `• <code>/taohd kiendt.stg CKS 3 năm cho Công ty ABC MST 1801234567 SĐT 0912345678</code>\n` +
            `• Hoặc nhắn tự nhiên: <code>tài khoản kiendt.stg tạo hợp đồng ...</code> (hoặc gửi ảnh GPKD/CCCD kèm chú thích <code>tài khoản kiendt.stg</code>).`,
          { replyToMessageId: msg.message_id }
        );
        return null;
      }
    }

    const hasPhoto = Array.isArray(msg.photo) && msg.photo.length > 0;
    const hasDoc = Boolean(msg.document?.file_id);
    const voiceOrAudio = msg.voice || msg.audio;
    const hasVoice = Boolean(voiceOrAudio?.file_id);
    if (!rawTextOrCaption && !hasPhoto && !hasDoc && !hasVoice) {
      return null;
    }

    await callTelegramApi(botToken, "sendChatAction", {
      chat_id: chatId,
      action: "typing",
    }).catch(() => undefined);

    const ai = getGeminiClient();

    // Feature 7: Save customer card directly to Danh ba (/luukh) via text or photo/doc
    if (cleanCmd === "/luukh" || cleanCmd === "/savekh") {
      if (!ai) {
        await sendTelegramMessage(
          botToken,
          chatId,
          "⚠️ Máy chủ chưa cấu hình <code>GEMINI_API_KEY</code> để trích xuất danh bạ khách hàng.",
          { replyToMessageId: msg.message_id }
        );
        return null;
      }
      if (!effectiveCmdArg && !hasPhoto && !hasDoc) {
        await sendTelegramMessage(
          botToken,
          chatId,
          `📇 <b>LƯU KHÁCH HÀNG VÀO DANH BẠ</b>\n` +
            `• Gửi ảnh GPKD / CCCD kèm chú thích <code>/luukh ten_user</code>\n` +
            `• Hoặc nhắn: <code>/luukh kiendt.stg Công ty TNHH ABC MST 1801234567 SĐT 0912345678</code>`,
          { replyToMessageId: msg.message_id }
        );
        return null;
      }

      try {
        let base64Data = "";
        let mimeType = "";
        let cardText = effectiveCmdArg;

        if (hasPhoto && msg.photo) {
          const sortedPhotos = [...msg.photo].sort(
            (a, b) => Number(b.file_size || 0) - Number(a.file_size || 0)
          );
          const chosen =
            sortedPhotos.find((p) => Number(p.file_size || 0) <= MAX_TELEGRAM_FILE_BYTES) ||
            sortedPhotos[sortedPhotos.length - 1];
          const dl = await downloadTelegramFile(botToken, chosen.file_id, "image/jpeg");
          base64Data = dl.buffer.toString("base64");
          mimeType = dl.mimeType;
        } else if (hasDoc && msg.document) {
          const doc = msg.document;
          const lowerName = String(doc.file_name || "").toLowerCase();
          const docMime = String(doc.mime_type || "").toLowerCase();
          if (lowerName.endsWith(".docx") || docMime.includes("wordprocessingml")) {
            const dl = await downloadTelegramFile(
              botToken,
              doc.file_id,
              "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
            );
            cardText = [cardText, extractTextFromDocxBuffer(dl.buffer)].filter(Boolean).join("\n");
          } else {
            const dl = await downloadTelegramFile(
              botToken,
              doc.file_id,
              docMime || "application/pdf"
            );
            base64Data = dl.buffer.toString("base64");
            mimeType = dl.mimeType;
          }
        }

        const profile = await parseCustomerCardWithGemini(ai, {
          text: cardText,
          ...(base64Data ? { base64Data, mimeType } : {}),
        });
        if (profile.taxId && normalizeEnterpriseTaxInputServer(profile.taxId).valid) {
          const taxRes = await lookupEnterpriseByTaxServer(profile.taxId).catch(() => null);
          if (taxRes?.ok) {
            if (!profile.customerName && taxRes.payload.customerName) {
              profile.customerName = taxRes.payload.customerName;
            }
            if (!profile.customerAddress && taxRes.payload.address) {
              profile.customerAddress = taxRes.payload.address;
            }
            if (!profile.representativeName && taxRes.payload.representativeName) {
              profile.representativeName = taxRes.payload.representativeName;
            }
          }
        }

        const projectData = await resolveProjectDataForTelegramChat(chatId, explicitTargetUsername);
        const ownerUname =
          explicitTargetUsername ||
          projectData?.ownerUsername ||
          telegramState.activeOwnerUsername ||
          "admin";
        const saved = await upsertSavedCustomerInFirestore(ownerUname, profile);
        if (!saved.ok) {
          await sendTelegramMessage(
            botToken,
            chatId,
            `⚠️ Không thể lưu khách hàng: ${escapeTelegramHtml(saved.error || "Lỗi Firestore")}`,
            { replyToMessageId: msg.message_id }
          );
          return null;
        }

        await sendTelegramMessage(
          botToken,
          chatId,
          `📇 <b>${saved.isNew ? "ĐÃ THÊM MỚI" : "ĐÃ CẬP NHẬT"} KHÁCH HÀNG VÀO DANH BẠ</b>\n` +
            `• Tên KH: <b>${escapeTelegramHtml(profile.customerName || "Chưa rõ")}</b>\n` +
            (profile.taxId ? `• MST/CCCD: <code>${escapeTelegramHtml(profile.taxId)}</code>\n` : "") +
            (profile.customerAddress
              ? `• Địa chỉ: ${escapeTelegramHtml(profile.customerAddress)}\n`
              : "") +
            (profile.representativeName
              ? `• Đại diện: ${escapeTelegramHtml(profile.representativeName)}\n`
              : "") +
            (profile.customerPhone ? `• SĐT: ${escapeTelegramHtml(profile.customerPhone)}\n` : "") +
            `• Tổng danh bạ hiện có: <b>${saved.totalCustomers}</b> khách hàng (đã đồng bộ Web App).`,
          { replyToMessageId: msg.message_id }
        );
        return null;
      } catch (err: unknown) {
        const errMsg = err instanceof Error ? err.message : "Lỗi đọc thông tin khách hàng";
        await sendTelegramMessage(
          botToken,
          chatId,
          `⚠️ Không đọc được thông tin khách hàng: ${escapeTelegramHtml(errMsg.slice(0, 160))}`,
          { replyToMessageId: msg.message_id }
        );
        return null;
      }
    }

    // Feature 4: Voice Note / Audio transcription -> strict Q&A / Quote / Explicit Contract routing
    let effectiveTextInput = effectiveTextWithoutTarget;
    let voiceTranscriptEcho = "";
    if (!hasPhoto && !hasDoc && hasVoice && voiceOrAudio) {
      if (!ai) {
        await sendTelegramMessage(
          botToken,
          chatId,
          "⚠️ Máy chủ chưa cấu hình <code>GEMINI_API_KEY</code> để nhận dạng ghi âm.",
          { replyToMessageId: msg.message_id }
        );
        return null;
      }
      if (Number(voiceOrAudio.file_size || 0) > MAX_TELEGRAM_FILE_BYTES) {
        await sendTelegramMessage(
          botToken,
          chatId,
          "⚠️ File ghi âm vượt quá giới hạn 15MB.",
          { replyToMessageId: msg.message_id }
        );
        return null;
      }
      try {
        const dlVoice = await downloadTelegramFile(
          botToken,
          voiceOrAudio.file_id,
          voiceOrAudio.mime_type || "audio/ogg"
        );
        const transcript = await transcribeTelegramVoiceWithGemini(
          ai,
          dlVoice.buffer.toString("base64"),
          dlVoice.mimeType
        );
        const joinedVoice = [effectiveTextWithoutTarget, transcript].filter(Boolean).join(" ").trim();
        if (!explicitTargetUsername) {
          const voiceUserCheck = await extractFromTextOrArg(joinedVoice, true);
          if (voiceUserCheck.notFoundUsername) {
            await sendTelegramMessage(
              botToken,
              chatId,
              `🎤 <i>Nghe được: "${escapeTelegramHtml(transcript)}"</i>\n\n⚠️ Không tìm thấy tài khoản <b>${escapeTelegramHtml(
                voiceUserCheck.notFoundUsername
              )}</b> trên hệ thống.`,
              { replyToMessageId: msg.message_id }
            );
            return null;
          }
          if (voiceUserCheck.resolvedUsername) {
            explicitTargetUsername = voiceUserCheck.resolvedUsername;
            effectiveTextInput = voiceUserCheck.cleaned;
          } else {
            effectiveTextInput = joinedVoice;
          }
        } else {
          effectiveTextInput = joinedVoice;
        }
        voiceTranscriptEcho = `🎤 <i>Nghe được: "${escapeTelegramHtml(transcript)}"</i>\n\n`;
      } catch (voiceErr: unknown) {
        const errMsg = voiceErr instanceof Error ? voiceErr.message : "Lỗi nhận dạng giọng nói";
        await sendTelegramMessage(
          botToken,
          chatId,
          `⚠️ Không nghe rõ đoạn ghi âm này: ${escapeTelegramHtml(errMsg.slice(0, 160))}`,
          { replyToMessageId: msg.message_id }
        );
        return null;
      }
    }

    const isExplicitCreateCmd =
      cleanCmd === "/taohd" ||
      cleanCmd === "/taohopdong" ||
      cleanCmd === "/hopdong" ||
      /^(?:t[aạ]o|l[aậ]p|l[aà]m)\s+(?:h[oợ]p\s*[đd][oồ]ng|h[đd])\b/i.test(effectiveTextInput);

    if (!hasPhoto && !hasDoc && effectiveTextInput && !isExplicitCreateCmd) {
      // Direct fuzzy customer name lookup -> immediately show MST if user simply types an approximate customer name
      const looksLikeProjectOrGeneralQuery =
        /^(?:hi|hello|ch[aà]o|xin\s*ch[aà]o|menu|help|h[ướu]ng\s*d[ẫa]n|doanh\s*thu|kpi|c[ôo]ng\s*n[ợo]|h[ếe]t\s*h[ạa]n|l[ươu][ơo]ng|b[áa]o\s*gi[áa]|g[óo]i\s*c[ướu]c|h[ôo]m\s*nay|th[áa]ng\s*tr[ướu]c|top\s*kh|ch[ưua]\s*xu[ấa]t)/i.test(
          effectiveTextInput.trim()
        );
      if (
        !looksLikeProjectOrGeneralQuery &&
        effectiveTextInput.trim().length >= 3 &&
        effectiveTextInput.trim().length <= 80 &&
        !effectiveTextInput.includes("\n")
      ) {
        const lookupOwner =
          explicitTargetUsername ||
          String(
            telegramState.pairedChats.find((c) => c.chatId === chatId)?.ownerUsername || ""
          )
            .trim()
            .toLowerCase() ||
          MORNING_DIGEST_DEFAULT_OWNER;
        const ownerCustomers = await loadOwnerCustomersForLookup(lookupOwner);
        const fuzzyHits = fuzzyMatchCustomersList(ownerCustomers, effectiveTextInput.trim()).filter(
          (m) => m.score >= 74
        );
        if (fuzzyHits.length > 0 && fuzzyHits.length <= 10) {
          const lines = fuzzyHits.slice(0, 8).map((m, idx) => {
            const c = m.customer;
            const mstStr = c.taxId
              ? `<code>${escapeTelegramHtml(c.taxId)}</code>`
              : `<i>(Chưa có MST)</i>`;
            return (
              `${idx + 1}. <b>${escapeTelegramHtml(c.customerName)}</b>\n` +
              `   • MST/CCCD: ${mstStr}` +
              (c.customerPhone
                ? ` • SĐT: <code>${escapeTelegramHtml(c.customerPhone)}</code>`
                : "") +
              (c.customerAddress ? `\n   • Đ/c: ${escapeTelegramHtml(c.customerAddress)}` : "")
            );
          });
          await sendTelegramMessage(
            botToken,
            chatId,
            `${voiceTranscriptEcho}🧾 <b>MÃ SỐ THUẾ KHÁCH HÀNG (@${escapeTelegramHtml(
              lookupOwner
            )})</b>\n` +
              lines.join("\n") +
              `\n\n<i>💡 Gõ <code>mst</code> để xem toàn bộ danh sách MST khách hàng đã lưu.</i>`,
            { replyToMessageId: msg.message_id }
          );
          return null;
        }
      }

      const intentRes = await classifyTelegramTextIntent(effectiveTextInput, ai);
      if (intentRes.intent === "GENERAL_HELP") {
        await sendTelegramMessage(
          botToken,
          chatId,
          `${voiceTranscriptEcho}👋 <b>Chào ${escapeTelegramHtml(senderName)}!</b>\n` +
            `• Để hỏi số liệu dự án: nhắn tự nhiên (hoặc kèm tên tài khoản: <code>tài khoản kiendt.stg doanh thu tháng này</code>).\n` +
            `• Để tra bảng giá: gõ <code>/baogia [từ khóa]</code> • Tạo QR thu tiền: <code>/qr [tên/MST]</code>.\n` +
            `• Để <b>tạo hợp đồng gửi riêng cho 1 tài khoản</b>: nhắn <code>tài khoản ten_user tạo hợp đồng ...</code> hoặc <code>/taohd ten_user ...</code> (chỉ đúng tài khoản đó mới thấy).\n` +
            `<i>(Tin nhắn chào hỏi hoặc hỏi đáp thông thường sẽ không tự tạo hợp đồng.)</i>`,
          {
            replyToMessageId: msg.message_id,
            replyMarkup: buildTelegramMenuKeyboard(appBaseUrl),
          }
        );
        return null;
      }

      if (intentRes.intent === "QUOTE_LOOKUP") {
        const projectData = await resolveProjectDataForTelegramChat(chatId, explicitTargetUsername);
        const ownerUname =
          explicitTargetUsername ||
          projectData?.ownerUsername ||
          telegramState.activeOwnerUsername ||
          "admin";
        const quoteReply = await formatTelegramQuoteReply({
          query: intentRes.searchQuery || effectiveTextInput,
          ownerUsername: ownerUname,
          memoryPackages: telegramCatalogContext.quotePackagesSummary,
          appBaseUrl,
        });
        await sendTelegramMessage(botToken, chatId, `${voiceTranscriptEcho}${quoteReply.html}`, {
          replyToMessageId: msg.message_id,
        });
        return null;
      }

      if (intentRes.intent === "PROJECT_QUERY") {
        try {
          const projectData = await resolveProjectDataForTelegramChat(chatId, explicitTargetUsername);
          if (!projectData) {
            await sendTelegramMessage(
              botToken,
              chatId,
              explicitTargetUsername
                ? `${voiceTranscriptEcho}⚠️ Chưa tìm thấy dữ liệu dự án của tài khoản <b>@${escapeTelegramHtml(
                    explicitTargetUsername
                  )}</b>.`
                : `${voiceTranscriptEcho}⚠️ Chưa tìm thấy dữ liệu dự án để trả lời. Hãy gọi kèm tài khoản (VD: <code>tài khoản kiendt.stg doanh thu tháng này</code>).`,
              { replyToMessageId: msg.message_id }
            );
            return null;
          }
          const reply =
            intentRes.presetId && intentRes.presetId !== "custom"
              ? formatPresetTelegramReply(intentRes.presetId, projectData, {
                  appBaseUrl,
                  periodHint: intentRes.periodHint,
                  searchQuery: intentRes.searchQuery,
                  registerAction: (act) =>
                    registerTelegramAction({ ...act, ownerUsername: projectData.ownerUsername }),
                })
              : await answerTelegramProjectQuestion({
                  question: effectiveTextInput,
                  projectData,
                  ai,
                  appBaseUrl,
                });
          await sendTelegramMessage(botToken, chatId, `${voiceTranscriptEcho}${reply.html}`, {
            replyToMessageId: msg.message_id,
            replyMarkup: reply.replyMarkup,
          });
        } catch (qaErr) {
          console.warn("[Telegram] Q&A reply error:", qaErr);
          await sendTelegramMessage(
            botToken,
            chatId,
            `${voiceTranscriptEcho}⚠️ Có lỗi tạm thời khi tra cứu dữ liệu dự án. Bạn hãy thử gõ <code>/menu</code> hoặc hỏi lại sau vài giây.`,
            {
              replyToMessageId: msg.message_id,
              replyMarkup: buildTelegramMenuKeyboard(appBaseUrl),
            }
          );
        }
        return null;
      }
    }

    if (!ai) {
      await sendTelegramMessage(
        botToken,
        chatId,
        "⚠️ Máy chủ chưa cấu hình <code>GEMINI_API_KEY</code> để bóc tách hợp đồng AI.",
        { replyToMessageId: msg.message_id }
      );
      return null;
    }

    let sourceKind: TelegramInboxItem["sourceKind"] = "TEXT";
    let fileName = "";
    let dataUrl = "";
    let mimeType = "";
    let rawBase64Only = "";
    let combinedMessageText =
      cleanCmd === "/taohd" || cleanCmd === "/taohopdong" || cleanCmd === "/hopdong"
        ? effectiveCmdArg
        : effectiveTextInput;

    try {
      if (hasPhoto && msg.photo) {
        sourceKind = "PHOTO";
        const sortedPhotos = [...msg.photo].sort(
          (a, b) => Number(b.file_size || 0) - Number(a.file_size || 0)
        );
        const chosen =
          sortedPhotos.find((p) => Number(p.file_size || 0) <= MAX_TELEGRAM_FILE_BYTES) ||
          sortedPhotos[sortedPhotos.length - 1];
        const dl = await downloadTelegramFile(botToken, chosen.file_id, "image/jpeg");
        rawBase64Only = dl.buffer.toString("base64");
        dataUrl = `data:${dl.mimeType};base64,${rawBase64Only}`;
        mimeType = dl.mimeType;
        fileName = path.basename(dl.filePath) || "anh_telegram.jpg";
      } else if (hasDoc && msg.document) {
        const doc = msg.document;
        fileName = path.basename(String(doc.file_name || "tai_lieu")).slice(0, 140);
        const lowerName = fileName.toLowerCase();
        const docMime = String(doc.mime_type || "").toLowerCase();

        if (Number(doc.file_size || 0) > MAX_TELEGRAM_FILE_BYTES) {
          await sendTelegramMessage(
            botToken,
            chatId,
            `⚠️ Tệp <b>${escapeTelegramHtml(fileName)}</b> vượt quá 15MB. Vui lòng gửi tệp nhỏ hơn hoặc chia nhỏ.`,
            { replyToMessageId: msg.message_id }
          );
          return null;
        }

        if (lowerName.endsWith(".docx") || docMime.includes("wordprocessingml")) {
          sourceKind = "DOCX";
          const dl = await downloadTelegramFile(
            botToken,
            doc.file_id,
            "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
          );
          const extractedDocx = extractTextFromDocxBuffer(dl.buffer);
          if (!extractedDocx && !combinedMessageText) {
            throw new Error("File Word trống hoặc không đọc được văn bản.");
          }
          combinedMessageText = [
            combinedMessageText,
            `[Nội dung trích từ file Word "${fileName}"]\n${extractedDocx}`,
          ]
            .filter(Boolean)
            .join("\n\n");
        } else if (
          lowerName.endsWith(".txt") ||
          lowerName.endsWith(".md") ||
          lowerName.endsWith(".csv") ||
          docMime.startsWith("text/")
        ) {
          sourceKind = "TEXT_FILE";
          const dl = await downloadTelegramFile(botToken, doc.file_id, "text/plain");
          const plainDoc = dl.buffer.toString("utf-8").trim();
          combinedMessageText = [
            combinedMessageText,
            `[Nội dung file "${fileName}"]\n${plainDoc}`,
          ]
            .filter(Boolean)
            .join("\n\n");
        } else if (
          lowerName.endsWith(".pdf") ||
          docMime === "application/pdf" ||
          docMime.startsWith("image/") ||
          /\.(jpe?g|png|webp|heic|heif)$/i.test(lowerName)
        ) {
          sourceKind = lowerName.endsWith(".pdf") || docMime === "application/pdf" ? "PDF" : "PHOTO";
          const fallbackMime = sourceKind === "PDF" ? "application/pdf" : "image/jpeg";
          const dl = await downloadTelegramFile(botToken, doc.file_id, docMime || fallbackMime);
          rawBase64Only = dl.buffer.toString("base64");
          dataUrl = `data:${dl.mimeType};base64,${rawBase64Only}`;
          mimeType = dl.mimeType;
        } else {
          await sendTelegramMessage(
            botToken,
            chatId,
            `⚠️ Định dạng tệp <b>${escapeTelegramHtml(fileName)}</b> chưa được hỗ trợ.\n` +
              `Bot hỗ trợ: <b>Tin nhắn chữ, Ghi âm (Voice), Ảnh (JPG/PNG/WebP), PDF, Word (.docx), TXT/CSV</b>.`,
            { replyToMessageId: msg.message_id }
          );
          return null;
        }
      }

      // Feature 3b: OCR Receipt / UNC / Electronic Invoice Reconciliation (does NOT create contract)
      const looksLikeReceiptCaption =
        (hasPhoto || hasDoc) &&
        !isExplicitCreateCmd &&
        !/t[aạ]o\s+h[oợ]p\s*[đd][oồ]ng/i.test(rawTextOrCaption) &&
        /(?:\bđối\s*soát\b|\bdoi\s*soat\b|\bunc\b|\buỷ\s*nhiệm\s*chi\b|\bủy\s*nhiệm\s*chi\b|chuyển\s*khoản|chuyen\s*khoan|\bgạch\s*nợ\b|\bgach\s*no\b|\bđã\s*thu\b|\bthu\s*tiền\b|biên\s*lai\s*thu|\bxuất\s*hóa\s*đơn\b|\bhóa\s*đơn\s*vừa\s*xuất\b|cập\s*nhật\s*hđ|đã\s*xuất\s*hđ)/i.test(
          rawTextOrCaption
        );

      if (looksLikeReceiptCaption) {
        const extracted = await parsePaymentOrInvoiceReceiptWithGemini(ai, {
          text: combinedMessageText,
          ...(rawBase64Only ? { base64Data: rawBase64Only, mimeType } : {}),
        });
        const projectData = await resolveProjectDataForTelegramChat(chatId, explicitTargetUsername);
        const ownerUname =
          explicitTargetUsername ||
          projectData?.ownerUsername ||
          telegramState.activeOwnerUsername ||
          "admin";
        const matches = projectData
          ? matchReceiptToProjectRecords(extracted, projectData.records)
          : [];
        const targetDateISO = extracted.dateISO || getVietnamNowInfo().todayISO;

        const matchButtons = matches.map((m, idx) => {
          const isInv = extracted.docKind === "INVOICE";
          const tok = registerTelegramAction({
            kind: isInv ? "rec_inv" : "rec_pay",
            record: m.record,
            ownerUsername: ownerUname,
            dateISO: targetDateISO,
            ...(extracted.invoiceNo ? { invoiceNo: extracted.invoiceNo } : {}),
          });
          const labelPrefix = isInv ? "🧾 Cập nhật xuất HĐ" : "✅ Gạch nợ Đã thu";
          return [
            {
              text: `${labelPrefix} #${idx + 1}: ${String(
                m.record.customerName || m.record.taxId
              ).slice(0, 22)}`,
              callback_data: `act:recok:${tok}`,
            },
          ];
        });
        if (matchButtons.length > 0) {
          matchButtons.push([{ text: "❌ Không phải các hồ sơ trên", callback_data: "act:cancel" }]);
        }

        const matchDesc =
          matches.length > 0
            ? matches
                .map(
                  (m, idx) =>
                    `${idx + 1}. <b>${escapeTelegramHtml(m.record.customerName || m.record.taxId)}</b>` +
                    ` — <b>${escapeTelegramHtml(formatVndServer(m.afterTax))}</b>\n   <i>(${escapeTelegramHtml(
                      m.reason
                    )})</i>`
                )
                .join("\n")
            : `<i>Chưa tìm thấy hợp đồng nào khớp tự động trong dự án. Bạn có thể dùng <code>/congno</code> hoặc <code>/chuaxuathd</code> để cập nhật thủ công.</i>`;

        const ocrHtml =
          `🧾 <b>ĐỐI SOÁT CHỨNG TỪ (${
            extracted.docKind === "INVOICE" ? "HÓA ĐƠN GTGT" : "ỦY NHIỆM CHI / CHUYỂN KHOẢN"
          })</b>\n` +
          (extracted.payerName
            ? `• Đơn vị/Người chuyển: <b>${escapeTelegramHtml(extracted.payerName)}</b>\n`
            : "") +
          (extracted.taxId ? `• MST: <code>${escapeTelegramHtml(extracted.taxId)}</code>\n` : "") +
          (extracted.amount > 0
            ? `• Số tiền đọc được: <b>${escapeTelegramHtml(formatVndServer(extracted.amount))}</b>\n`
            : "") +
          (extracted.invoiceNo
            ? `• Số hóa đơn: <code>${escapeTelegramHtml(extracted.invoiceNo)}</code>\n`
            : "") +
          (extracted.dateISO ? `• Ngày chứng từ: <b>${escapeTelegramHtml(extracted.dateISO)}</b>\n` : "") +
          (extracted.transferNote
            ? `• Nội dung CK: <i>${escapeTelegramHtml(extracted.transferNote.slice(0, 140))}</i>\n`
            : "") +
          `\n<b>Hồ sơ khớp gợi ý:</b>\n${matchDesc}`;

        await sendTelegramMessage(botToken, chatId, ocrHtml, {
          replyToMessageId: msg.message_id,
          ...(matchButtons.length > 0
            ? { replyMarkup: { inline_keyboard: matchButtons } }
            : {}),
        });
        return null;
      }

      const parsed = await parseContractIntakeWithGemini({
        ai,
        messageText: combinedMessageText,
        dataUrl,
        mimeType,
        sourceLabel: "Telegram Bot",
        availableServices: telegramCatalogContext.availableServices,
        quotePackagesSummary: telegramCatalogContext.quotePackagesSummary,
      });

      let taxLookup: ServerTaxLookupResult | null = null;
      if (parsed.taxId && normalizeEnterpriseTaxInputServer(parsed.taxId).valid) {
        const taxRes = await lookupEnterpriseByTaxServer(parsed.taxId).catch(() => null);
        if (taxRes?.ok) {
          taxLookup = taxRes.payload;
          if (!parsed.customerName && taxLookup.customerName) {
            parsed.customerName = taxLookup.customerName;
          }
          if (!parsed.customerAddress && taxLookup.address) {
            parsed.customerAddress = taxLookup.address;
          }
          if (!parsed.representativeName && taxLookup.representativeName) {
            parsed.representativeName = taxLookup.representativeName;
          }
        }
      }

      const pairedForChat = telegramState.pairedChats.find((c) => c.chatId === chatId);
      const resolvedTargetOwner =
        explicitTargetUsername ||
        String(pairedForChat?.ownerUsername || "").trim().toLowerCase() ||
        "admin";

      // Auto-enrich existing customer details from the target user's savedCustomers directory
      if (resolvedTargetOwner && (parsed.taxId || parsed.customerName)) {
        const ownerDoc = await fetchFullUserDocFromFirestore(resolvedTargetOwner).catch(() => null);
        if (ownerDoc && Array.isArray(ownerDoc.data.savedCustomers)) {
          const normalizeLoose = (s: string) =>
            String(s || "")
              .normalize("NFD")
              .replace(/[\u0300-\u036f]/g, "")
              .replace(/đ/g, "d")
              .replace(/Đ/g, "D")
              .toLowerCase()
              .replace(/[^a-z0-9]+/g, " ")
              .trim();
          const normTax = String(parsed.taxId || "").replace(/[\s-]+/g, "").toLowerCase();
          const normName = normalizeLoose(parsed.customerName || "");
          const savedList = ownerDoc.data.savedCustomers as Array<Record<string, unknown>>;
          const matchedCust = savedList.find((c) => {
            const cTax = String(c?.taxId || "").replace(/[\s-]+/g, "").toLowerCase();
            if (normTax && cTax && normTax === cTax) return true;
            if (!normName || normName.length < 3) return false;
            const cName = normalizeLoose(String(c?.customerName || ""));
            if (!cName) return false;
            return cName === normName || cName.includes(normName) || normName.includes(cName);
          });
          if (matchedCust) {
            if (!parsed.taxId && matchedCust.taxId) parsed.taxId = String(matchedCust.taxId).trim();
            if (matchedCust.customerName) {
              const savedName = String(matchedCust.customerName).trim();
              if (!parsed.customerName || savedName.length >= parsed.customerName.length) {
                parsed.customerName = savedName;
              }
            }
            if (!parsed.customerAddress && matchedCust.customerAddress) {
              parsed.customerAddress = String(matchedCust.customerAddress).trim();
            }
            if (!parsed.representativeName && matchedCust.representativeName) {
              parsed.representativeName = String(matchedCust.representativeName).trim();
            }
            if (!parsed.representativeTitle && matchedCust.representativeTitle) {
              parsed.representativeTitle = String(matchedCust.representativeTitle).trim();
            }
            if (!parsed.representativeIdCard && matchedCust.representativeIdCard) {
              parsed.representativeIdCard = String(matchedCust.representativeIdCard).trim();
            }
            if (!parsed.phone && matchedCust.customerPhone) {
              parsed.phone = String(matchedCust.customerPhone).trim();
            }
            if (!parsed.email && matchedCust.customerEmail) {
              parsed.email = String(matchedCust.customerEmail).trim();
            }
          }
        }
      }

      const itemId = `tg_${Date.now()}_${crypto.randomBytes(3).toString("hex")}`;
      const item: TelegramInboxItem = {
        id: itemId,
        updateId: update.update_id,
        messageId: msg.message_id,
        chatId,
        chatTitle,
        senderName,
        senderUsername,
        targetOwnerUsername: resolvedTargetOwner,
        receivedAt: new Date((msg.date || Math.floor(Date.now() / 1000)) * 1000).toISOString(),
        sourceKind,
        ...(fileName ? { fileName } : {}),
        rawText: rawTextOrCaption.slice(0, 4000) || (fileName ? `[Tệp: ${fileName}]` : ""),
        parsed,
        taxLookup,
        status: "NEW",
      };

      telegramState.items = [item, ...telegramState.items].slice(0, MAX_TELEGRAM_ITEMS);
      saveTelegramState();

      const deepLinkUrl = appBaseUrl
        ? resolvedTargetOwner === "admin"
          ? `${appBaseUrl}/?tab=ai&aiTab=telegram&tgItem=${encodeURIComponent(item.id)}`
          : `${appBaseUrl}/?tgItem=${encodeURIComponent(item.id)}`
        : "";

      const displayCustomer =
        parsed.customerName || taxLookup?.customerName || "(Chưa rõ tên khách hàng)";
      const displayServices =
        parsed.services.length > 0
          ? parsed.services.join(", ")
          : parsed.serviceName || "(Chưa rõ dịch vụ)";
      const regLabel = parsed.registrationType === "RENEW" ? "Gia hạn" : "Cấp mới";

      const ownerRoutingLine =
        resolvedTargetOwner === "admin"
          ? `• Tài khoản nhận: <b>@admin</b> <i>(chưa chỉ định tài khoản con — nhắn <code>tài khoản ten_user tạo hợp đồng ...</code> để gửi riêng)</i>\n`
          : `• Tài khoản nhận: <b>@${escapeTelegramHtml(
              resolvedTargetOwner
            )}</b> <i>(chỉ tài khoản này và Admin nhìn thấy trên phần mềm)</i>\n`;

      const replyHtml =
        `✅ <b>Đã nhận &amp; bóc tách thông tin hợp đồng</b>\n` +
        ownerRoutingLine +
        `• Khách hàng: <b>${escapeTelegramHtml(displayCustomer)}</b>\n` +
        `• MST/CCCD: <code>${escapeTelegramHtml(parsed.taxId || "Chưa có")}</code>` +
        (taxLookup?.found ? " <i>(Đã đối chiếu Thuế)</i>" : "") +
        `\n` +
        (parsed.customerAddress
          ? `• Địa chỉ: ${escapeTelegramHtml(parsed.customerAddress)}\n`
          : "") +
        `• Dịch vụ: <b>${escapeTelegramHtml(displayServices)}</b> (${regLabel})\n` +
        (parsed.packageName
          ? `• Gói cước: ${escapeTelegramHtml(parsed.packageName)}${
              parsed.cycleMonths > 0 ? ` (${parsed.cycleMonths} tháng)` : ""
            }\n`
          : "") +
        (parsed.feePreTax > 0
          ? `• Phí trước thuế: <b>${escapeTelegramHtml(formatVndServer(parsed.feePreTax))}</b>\n`
          : "") +
        (parsed.handoverContactName || parsed.phone
          ? `• Đầu mối / SĐT: ${escapeTelegramHtml(
              [parsed.handoverContactName || parsed.representativeName, parsed.handoverContactPhone || parsed.phone]
                .filter(Boolean)
                .join(" - ")
            )}\n`
          : "") +
        (parsed.summaryNote
          ? `\n📝 <i>${escapeTelegramHtml(parsed.summaryNote)}</i>\n`
          : "") +
        (deepLinkUrl
          ? `\n🔗 <b>Link mở hợp đồng cho @${escapeTelegramHtml(resolvedTargetOwner)}:</b>\n${escapeTelegramHtml(
              deepLinkUrl
            )}`
          : `\n💡 Tài khoản <b>@${escapeTelegramHtml(
              resolvedTargetOwner
            )}</b> đăng nhập phần mềm để nhận và tạo hợp đồng này.`);

      const intakeButtons: Array<{ text: string; url?: string; callback_data?: string }> = [];
      if (deepLinkUrl && /^https:\/\//i.test(deepLinkUrl)) {
        intakeButtons.push({ text: "📄 Mở Hợp đồng trên Phần mềm", url: deepLinkUrl });
      }
      intakeButtons.push({
        text: "📥 Tải file Word HĐ (.docx)",
        callback_data: `w:${item.id}`,
      });

      await sendTelegramMessage(botToken, chatId, `${voiceTranscriptEcho}${replyHtml}`, {
        replyToMessageId: msg.message_id,
        replyMarkup: { inline_keyboard: [intakeButtons] },
      });

      return item;
    } catch (err: unknown) {
      const errMsg = err instanceof Error ? err.message : "Lỗi xử lý tin nhắn";
      await sendTelegramMessage(
        botToken,
        chatId,
        `⚠️ Không thể bóc tách tự động tin nhắn này: ${escapeTelegramHtml(errMsg.slice(0, 180))}`,
        { replyToMessageId: msg.message_id }
      );
      return null;
    }
  }

  async function syncTelegramUpdates(appBaseUrlHint?: string): Promise<{
    synced: boolean;
    newCount: number;
    skippedBecauseWebhook?: boolean;
  }> {
    const botToken = getTelegramBotToken();
    if (!botToken) {
      return { synced: false, newCount: 0 };
    }
    if (isSyncingTelegram) {
      return { synced: false, newCount: 0 };
    }
    isSyncingTelegram = true;
    try {
      const meta = await refreshBotMeta(botToken);
      if (meta?.webhookUrl) {
        return { synced: false, newCount: 0, skippedBecauseWebhook: true };
      }

      const remoteOffset = await fetchTelegramPollOffsetFromFirestore().catch(() => 0);
      if (remoteOffset > telegramState.updateOffset) {
        telegramState.updateOffset = remoteOffset;
        saveTelegramState();
      }

      const updates = await callTelegramApi<TelegramUpdate[]>(
        botToken,
        "getUpdates",
        {
          offset: telegramState.updateOffset,
          limit: 20,
          timeout: 0,
          allowed_updates: ["message", "channel_post", "callback_query"],
        },
        10000
      );

      const list = Array.isArray(updates) ? updates : [];
      let newCount = 0;
      let maxUpdateId = 0;
      for (const upd of list) {
        if (typeof upd?.update_id === "number" && upd.update_id > maxUpdateId) {
          maxUpdateId = upd.update_id;
        }
        const created = await processTelegramUpdate(botToken, upd, appBaseUrlHint);
        if (created) newCount += 1;
      }

      if (maxUpdateId > 0) {
        // Immediately acknowledge offset back to Telegram so other pollers cannot re-fetch it
        const ackOffset = Math.max(telegramState.updateOffset, maxUpdateId + 1);
        await callTelegramApi(
          botToken,
          "getUpdates",
          {
            offset: ackOffset,
            limit: 1,
            timeout: 0,
          },
          5000
        ).catch(() => undefined);
      }

      lastTelegramSyncAt = new Date().toISOString();
      lastTelegramSyncError = "";
      return { synced: true, newCount };
    } catch (err: unknown) {
      lastTelegramSyncError = err instanceof Error ? err.message : "Không thể đồng bộ Telegram.";
      throw err;
    } finally {
      isSyncingTelegram = false;
    }
  }

  app.get("/api/telegram/status", async (req, res) => {
    if (!requireAdminSession(req, res)) return;
    try {
      const botToken = getTelegramBotToken();
      const appBaseUrl = resolveAppPublicBaseUrl(req);
      if (!botToken) {
        res.json({
          configured: false,
          botUsername: "",
          botName: "",
          canJoinGroups: false,
          mode: "unconfigured",
          webhookUrl: "",
          appBaseUrl,
          pairedChats: telegramState.pairedChats,
          allowedEnvCount: getTelegramAllowedEnvChatIds().size,
          activePairingCode: null,
          pendingCount: telegramState.items.filter((it) => it.status === "NEW").length,
          totalCount: telegramState.items.length,
          lastSyncAt: lastTelegramSyncAt,
          lastError: "",
          presetQuestions: TELEGRAM_PRESET_TEMPLATES,
          customPresets: sanitizeCustomTelegramPresets(telegramState.customPresets),
          customVariables: TELEGRAM_CUSTOM_VARIABLES,
          projectSync: null,
          morningDigest: sanitizeMorningDigestConfig(telegramState.morningDigest),
          periodicReport: sanitizePeriodicReportConfig(telegramState.periodicReport),
        });
        return;
      }

      const meta = await refreshBotMeta(botToken, req.query.refresh === "1");
      const validPairing =
        activePairingCode && activePairingCode.expiresAt > Date.now()
          ? {
              code: activePairingCode.code,
              expiresAt: new Date(activePairingCode.expiresAt).toISOString(),
            }
          : null;

      const activeOwner =
        telegramState.activeOwnerUsername ||
        String(process.env.TELEGRAM_PROJECT_USER || "").trim().toLowerCase() ||
        MORNING_DIGEST_DEFAULT_OWNER;
      await ensurePairedChatsHydratedFromFirestore();
      const cachedProject = activeOwner ? telegramState.workspaceCache?.[activeOwner] : undefined;
      const remoteDigest = await fetchMorningDigestConfigFromFirestore(
        MORNING_DIGEST_DEFAULT_OWNER
      ).catch(() => null);
      if (remoteDigest) {
        telegramState.morningDigest = sanitizeMorningDigestConfig(remoteDigest);
      }
      const syncedCustomPresets = await ensureCustomPresetsSyncedFromFirestore();
      maybeTriggerScheduledTelegramDigests(appBaseUrl);

      res.json({
        configured: true,
        botUsername: meta?.username || "",
        botName: meta?.firstName || "VNPT Bot",
        canJoinGroups: Boolean(meta?.canJoinGroups),
        mode: meta?.webhookUrl ? "webhook" : "polling",
        webhookUrl: meta?.webhookUrl || "",
        appBaseUrl,
        pairedChats: telegramState.pairedChats,
        allowedEnvCount: getTelegramAllowedEnvChatIds().size,
        activePairingCode: validPairing,
        pendingCount: telegramState.items.filter((it) => it.status === "NEW").length,
        totalCount: telegramState.items.length,
        lastSyncAt: lastTelegramSyncAt,
        lastError: lastTelegramSyncError,
        presetQuestions: TELEGRAM_PRESET_TEMPLATES,
        customPresets: syncedCustomPresets,
        customVariables: TELEGRAM_CUSTOM_VARIABLES,
        morningDigest: sanitizeMorningDigestConfig(telegramState.morningDigest),
        periodicReport: sanitizePeriodicReportConfig(telegramState.periodicReport),
        projectSync: cachedProject
          ? {
              ownerUsername: cachedProject.ownerUsername,
              displayName: cachedProject.displayName,
              recordCount: cachedProject.records.length,
              monthlyTarget: cachedProject.monthlyTarget,
              syncedAt: cachedProject.syncedAt,
            }
          : activeOwner
            ? {
                ownerUsername: activeOwner,
                displayName: activeOwner,
                recordCount: 0,
                monthlyTarget: 0,
                syncedAt: "",
              }
            : null,
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Không thể kiểm tra Bot Telegram.";
      res.status(502).json({
        configured: true,
        error: `Không kết nối được Bot Telegram (kiểm tra lại TELEGRAM_BOT_TOKEN): ${msg}`,
      });
    }
  });

  function shouldRunMorningDigestScheduleWindow(
    nowInfo: { todayISO: string; dayOfWeek: number; timeVN: string },
    digestCfg: TelegramMorningDigestConfig
  ): boolean {
    if (!digestCfg.enabled) return false;
    // Chỉ chạy Thứ 2 đến Thứ 6 (dayOfWeek: 1..5; nghỉ Thứ 7 = 6 và Chủ nhật = 0)
    if (nowInfo.dayOfWeek < 1 || nowInfo.dayOfWeek > 5) return false;
    const [hStr, mStr] = nowInfo.timeVN.split(":");
    const nowMinutes = (Number(hStr) || 0) * 60 + (Number(mStr) || 0);
    const targetMinutes = digestCfg.hourVN * 60 + digestCfg.minuteVN;
    const windowEndMinutes = Math.min(24 * 60, targetMinutes + MORNING_DIGEST_WINDOW_MINUTES);
    // Cửa sổ 4 giờ kể từ giờ hẹn (đã chống trùng 1 lần/ngày/chat trên Firestore) để không bị lỡ khi server ngủ đông
    return nowMinutes >= targetMinutes && nowMinutes < windowEndMinutes;
  }

  async function dispatchMorningDigestToChats(params: {
    botToken: string;
    appBaseUrl?: string;
    forceTestNow?: boolean;
  }): Promise<number> {
    const { botToken, appBaseUrl, forceTestNow = false } = params;
    if (!forceTestNow && isDispatchingMorningDigest) {
      return 0;
    }

    if (!forceTestNow) {
      isDispatchingMorningDigest = true;
    }

    try {
      let digestCfg = sanitizeMorningDigestConfig(telegramState.morningDigest);
      const nowInfo = getVietnamNowInfo();

      const digestTargetOwner = MORNING_DIGEST_DEFAULT_OWNER;
      if (!forceTestNow && digestTargetOwner) {
        const remoteCfg = await fetchMorningDigestConfigFromFirestore(digestTargetOwner).catch(
          () => null
        );
        if (remoteCfg) {
          digestCfg = sanitizeMorningDigestConfig({
            ...digestCfg,
            ...remoteCfg,
            lastSentByChat: {
              ...digestCfg.lastSentByChat,
              ...remoteCfg.lastSentByChat,
            },
          });
          telegramState.morningDigest = digestCfg;
        }
      }

      if (!forceTestNow && !shouldRunMorningDigestScheduleWindow(nowInfo, digestCfg)) {
        return 0;
      }

      // Auto-hydrate paired chats from Firestore so container restarts never drop recipients
      await ensurePairedChatsHydratedFromFirestore(forceTestNow);

      const chatIds = new Set<string>();
      for (const pc of telegramState.pairedChats) {
        const pairedOwner = String(pc.ownerUsername || "").trim().toLowerCase();
        if (!pairedOwner || pairedOwner === "admin" || pairedOwner === digestTargetOwner) {
          chatIds.add(pc.chatId);
        }
      }
      for (const envId of getTelegramAllowedEnvChatIds()) chatIds.add(envId);

      if (chatIds.size === 0) {
        return 0;
      }

      // Morning daily briefing reports data for MORNING_DIGEST_DEFAULT_OWNER (kiendt.stg).
      // Other accounts are queried on-demand by Admin when explicitly called.
      const digestProjectData = await resolveProjectDataForTelegramChat("", digestTargetOwner);
      if (!digestProjectData) return 0;

      let sentCount = 0;
      for (const cid of chatIds) {
        const memKey = `${cid}:${nowInfo.todayISO}`;
        if (!forceTestNow) {
          if (morningDigestSentMemory.has(memKey)) continue;
          if (digestCfg.lastSentByChat[cid] === nowInfo.todayISO) {
            morningDigestSentMemory.add(memKey);
            continue;
          }
        }

        let claimedInCloud = false;
        if (!forceTestNow) {
          const claimRes = await claimMorningDigestSlotInFirestore({
            username: digestTargetOwner,
            chatId: cid,
            todayISO: nowInfo.todayISO,
            dayOfWeek: nowInfo.dayOfWeek,
            timeVN: nowInfo.timeVN,
            fallbackConfig: digestCfg,
          });
          digestCfg = sanitizeMorningDigestConfig({
            ...digestCfg,
            ...claimRes.config,
            lastSentByChat: {
              ...digestCfg.lastSentByChat,
              ...claimRes.config.lastSentByChat,
            },
          });
          telegramState.morningDigest = digestCfg;
          if (!claimRes.claimed) {
            if (claimRes.reason === "already_sent_today" || claimRes.reason === "conflict_lost") {
              morningDigestSentMemory.add(memKey);
            }
            continue;
          }
          claimedInCloud = true;
          morningDigestSentMemory.add(memKey);
        }

        try {
          const digestReply = buildMorningDigestReply(digestProjectData, appBaseUrl);
          await sendTelegramMessage(botToken, cid, digestReply.html, {
            replyMarkup: digestReply.replyMarkup,
          });
          if (!forceTestNow) {
            digestCfg.lastSentByChat[cid] = nowInfo.todayISO;
            saveTelegramState();
          }
          sentCount += 1;
        } catch (sendErr) {
          console.warn(`[Telegram Morning Digest] Failed to send to chat ${cid}:`, sendErr);
          if (!forceTestNow) {
            morningDigestSentMemory.delete(memKey);
            delete digestCfg.lastSentByChat[cid];
            if (claimedInCloud) {
              await releaseMorningDigestSlotInFirestore({
                username: digestTargetOwner,
                chatId: cid,
                todayISO: nowInfo.todayISO,
              }).catch(() => undefined);
            }
          }
        }
      }
      if (sentCount > 0) {
        console.log(
          `[Telegram Morning Digest] Dispatched daily briefing to ${sentCount} chat(s) at ${nowInfo.timeVN} VN (${nowInfo.todayISO}).`
        );
      }
      return sentCount;
    } finally {
      if (!forceTestNow) {
        isDispatchingMorningDigest = false;
      }
    }
  }

  app.post("/api/telegram/digest-config", async (req, res) => {
    if (!requireAdminSession(req, res)) return;
    try {
      const { enabled, hourVN, minuteVN, testNow } = (req.body || {}) as {
        enabled?: boolean;
        hourVN?: number;
        minuteVN?: number;
        testNow?: boolean;
      };
      const current = sanitizeMorningDigestConfig(telegramState.morningDigest);
      const nextCfg = sanitizeMorningDigestConfig({
        ...current,
        ...(typeof enabled === "boolean" ? { enabled } : {}),
        ...(hourVN !== undefined ? { hourVN: Number(hourVN) } : {}),
        ...(minuteVN !== undefined ? { minuteVN: Number(minuteVN) } : {}),
      });
      telegramState.morningDigest = nextCfg;
      saveTelegramState();

      const ownerForCfg = MORNING_DIGEST_DEFAULT_OWNER;
      if (ownerForCfg) {
        const synced = await saveMorningDigestConfigToFirestore(ownerForCfg, {
          enabled: nextCfg.enabled,
          hourVN: nextCfg.hourVN,
          minuteVN: nextCfg.minuteVN,
        }).catch(() => null);
        if (synced) {
          telegramState.morningDigest = sanitizeMorningDigestConfig(synced);
          saveTelegramState();
        }
      }

      let sentCount = 0;
      if (testNow) {
        const botToken = getTelegramBotToken();
        if (!botToken) {
          res.status(503).json({
            error: "Chưa cấu hình TELEGRAM_BOT_TOKEN trong Settings > Secrets.",
          });
          return;
        }
        sentCount = await dispatchMorningDigestToChats({
          botToken,
          appBaseUrl: resolveAppPublicBaseUrl(req),
          forceTestNow: true,
        });
        if (sentCount === 0) {
          res.status(400).json({
            error: "Chưa có chat Telegram nào được ghép nối hoặc chưa có dữ liệu dự án.",
          });
          return;
        }
      }

      res.json({ ok: true, morningDigest: telegramState.morningDigest, sentCount });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Không thể cập nhật lịch nhắc việc.";
      res.status(500).json({ error: msg });
    }
  });

  async function buildAdminTeamSummaryHtml(
    mode: "all" | "debt" | "chatbot" | "weekly" | "monthly"
  ): Promise<string> {
    const nowInfo = getVietnamNowInfo();
    const currentYm = nowInfo.currentMonth;
    const members = await listAllActiveMemberDocsFromFirestore();

    const fmtMoney = (n: number) =>
      `${Math.round(n || 0).toLocaleString("vi-VN")} đ`;

    const chatbotByOwner = new Map<
      string,
      { pending: number; linked: number; rejected: number; latestPending: string[] }
    >();
    for (const item of telegramState.items) {
      const owner = String(item.targetOwnerUsername || "").trim().toLowerCase();
      if (!owner) continue;
      const cur = chatbotByOwner.get(owner) || {
        pending: 0,
        linked: 0,
        rejected: 0,
        latestPending: [],
      };
      if (item.status === "NEW") {
        cur.pending += 1;
        const cname = String(item.parsed?.customerName || item.rawText || "").trim().slice(0, 38);
        if (cname && cur.latestPending.length < 3) cur.latestPending.push(cname);
      } else if (item.status === "LINKED") {
        cur.linked += 1;
      } else if (item.status === "REJECTED" || item.status === "DELETED") {
        cur.rejected += 1;
      }
      chatbotByOwner.set(owner, cur);
    }

    const memberStats = members.map((m) => {
      const cleanRecs: CompactContractRecord[] = (m.records || [])
        .map((raw) => sanitizeCompactRecord(raw))
        .filter((r): r is CompactContractRecord => Boolean(r));

      const monthSum = summarizePeriodServer(cleanRecs, currentYm);
      const allSum = summarizePeriodServer(cleanRecs, "ALL");

      const monthRevPreTax = monthSum.totalFeePreTax;
      const monthContracts = monthSum.billedCount;
      const unpaidCount = allSum.unpaidBilledCount;
      const unpaidAmount = allSum.unpaidBilledAfterTax;
      const unbilledCount = allSum.unbilledCount;
      let weekRevPreTax = 0;
      let weekContracts = 0;

      // Compute 7-day rolling window ISO string in VN (billed revenue matching App rules)
      const todayDate = new Date(`${nowInfo.todayISO}T00:00:00Z`);
      const sevenDaysAgo = new Date(todayDate.getTime() - 6 * 86400_000)
        .toISOString()
        .slice(0, 10);

      for (const rec of cleanRecs) {
        const metrics = computeRecordMetricsServer(rec, "ALL");
        const invIso = normalizeDateIsoServer(rec.invoiceDate);
        if (metrics.hasInvoiceDate && invIso && invIso >= sevenDaysAgo && invIso <= nowInfo.todayISO) {
          weekRevPreTax += metrics.feePreTax;
          weekContracts += 1;
        }
      }

      const cb = chatbotByOwner.get(m.username) || {
        pending: 0,
        linked: 0,
        rejected: 0,
        latestPending: [],
      };
      const kpiPct =
        m.monthlyTarget > 0 ? Math.round((monthRevPreTax / m.monthlyTarget) * 1000) / 10 : 0;

      return {
        username: m.username,
        displayName: m.displayName,
        monthlyTarget: m.monthlyTarget,
        monthRevPreTax,
        monthContracts,
        weekRevPreTax,
        weekContracts,
        kpiPct,
        unpaidCount,
        unpaidAmount,
        unbilledCount,
        cbPending: cb.pending,
        cbLinked: cb.linked,
        cbRejected: cb.rejected,
        cbLatestPending: cb.latestPending,
      };
    });

    // Also include any routed owners that exist in chatbot items even if not in members list
    for (const [owner, cb] of chatbotByOwner.entries()) {
      if (!memberStats.some((x) => x.username === owner)) {
        memberStats.push({
          username: owner,
          displayName: owner,
          monthlyTarget: 0,
          monthRevPreTax: 0,
          monthContracts: 0,
          weekRevPreTax: 0,
          weekContracts: 0,
          kpiPct: 0,
          unpaidCount: 0,
          unpaidAmount: 0,
          unbilledCount: 0,
          cbPending: cb.pending,
          cbLinked: cb.linked,
          cbRejected: cb.rejected,
          cbLatestPending: cb.latestPending,
        });
      }
    }

    const totalMonthRev = memberStats.reduce((s, x) => s + x.monthRevPreTax, 0);
    const totalWeekRev = memberStats.reduce((s, x) => s + x.weekRevPreTax, 0);
    const totalUnpaidAmt = memberStats.reduce((s, x) => s + x.unpaidAmount, 0);
    const totalUnpaidCnt = memberStats.reduce((s, x) => s + x.unpaidCount, 0);
    const totalUnbilledCnt = memberStats.reduce((s, x) => s + x.unbilledCount, 0);
    const totalCbPending = memberStats.reduce((s, x) => s + x.cbPending, 0);

    if (mode === "debt") {
      const ranked = memberStats
        .filter((x) => x.unpaidCount > 0 || x.unbilledCount > 0)
        .sort((a, b) => b.unpaidAmount - a.unpaidAmount || b.unbilledCount - a.unbilledCount);
      const lines = [
        `💰 <b>TỔNG HỢP CÔNG NỢ TOÀN NHÓM (${escapeTelegramHtml(nowInfo.todayVN)})</b>`,
        `• Tổng công nợ chưa thu: <b>${escapeTelegramHtml(fmtMoney(totalUnpaidAmt))}</b> (${totalUnpaidCnt} HĐ)`,
        `• Tổng HĐ chưa xuất hóa đơn: <b>${totalUnbilledCnt} HĐ</b>`,
        "",
      ];
      if (ranked.length === 0) {
        lines.push("✅ Tuyệt vời! Không có tài khoản nào tồn đọng công nợ hoặc chưa xuất hóa đơn.");
      } else {
        ranked.forEach((m, idx) => {
          lines.push(
            `${idx + 1}. <b>${escapeTelegramHtml(m.displayName)}</b> (<code>@${escapeTelegramHtml(
              m.username
            )}</code>)\n   • Nợ chưa thu: <b>${escapeTelegramHtml(fmtMoney(m.unpaidAmount))}</b> (${
              m.unpaidCount
            } HĐ) • Chưa XHĐ: <b>${m.unbilledCount}</b>`
          );
        });
      }
      return lines.join("\n");
    }

    if (mode === "chatbot") {
      const ranked = memberStats
        .filter((x) => x.cbPending > 0 || x.cbLinked > 0 || x.cbRejected > 0)
        .sort((a, b) => b.cbPending - a.cbPending);
      const lines = [
        `🤖 <b>TÌNH HÌNH HỢP ĐỒNG TỪ CHATBOT (${escapeTelegramHtml(nowInfo.todayVN)})</b>`,
        `• Tổng yêu cầu chờ xử lý toàn nhóm: <b>${totalCbPending} yêu cầu</b>`,
        "",
      ];
      if (ranked.length === 0) {
        lines.push("✅ Hiện chưa có yêu cầu hợp đồng nào tồn đọng từ ChatBot.");
      } else {
        ranked.forEach((m, idx) => {
          const sample =
            m.cbLatestPending.length > 0
              ? `\n   • Đang chờ: <i>${escapeTelegramHtml(m.cbLatestPending.join("; "))}</i>`
              : "";
          lines.push(
            `${idx + 1}. <b>${escapeTelegramHtml(m.displayName)}</b> (<code>@${escapeTelegramHtml(
              m.username
            )}</code>)\n   • Chưa xử lý: <b>${m.cbPending}</b> • Đã xong: ${m.cbLinked} • Từ chối/Xóa: ${
              m.cbRejected
            }${sample}`
          );
        });
      }
      return lines.join("\n");
    }

    const titleMap: Record<"all" | "weekly" | "monthly", string> = {
      weekly: `📅 <b>BÁO CÁO TỔNG HỢP CUỐI TUẦN (${escapeTelegramHtml(nowInfo.todayVN)})</b>`,
      monthly: `🏁 <b>BÁO CÁO TỔNG KẾT CUỐI THÁNG ${escapeTelegramHtml(currentYm)}</b>`,
      all: `📊 <b>TỔNG HỢP HOẠT ĐỘNG TOÀN NHÓM (${escapeTelegramHtml(nowInfo.todayVN)})</b>`,
    };

    const lines = [
      titleMap[mode],
      ...(mode === "weekly"
        ? [
            `• Doanh thu 7 ngày qua (đã XHĐ): <b>${escapeTelegramHtml(fmtMoney(totalWeekRev))}</b>`,
            `• Lũy kế tháng ${escapeTelegramHtml(currentYm)} (đã XHĐ): <b>${escapeTelegramHtml(
              fmtMoney(totalMonthRev)
            )}</b>`,
          ]
        : [
            `• Doanh thu tháng ${escapeTelegramHtml(currentYm)} (đã XHĐ): <b>${escapeTelegramHtml(
              fmtMoney(totalMonthRev)
            )}</b>`,
          ]),
      `• Công nợ chưa thu: <b>${escapeTelegramHtml(fmtMoney(totalUnpaidAmt))}</b> (${totalUnpaidCnt} HĐ) • Chưa XHĐ: <b>${totalUnbilledCnt}</b>`,
      `• Hợp đồng từ ChatBot chờ xử lý: <b>${totalCbPending} yêu cầu</b>`,
      "",
      `<b>Chi tiết từng tài khoản (${memberStats.length}):</b>`,
    ];

    const sortedMembers = [...memberStats].sort((a, b) => b.monthRevPreTax - a.monthRevPreTax);
    sortedMembers.forEach((m, idx) => {
      const kpiText = m.monthlyTarget > 0 ? ` (${m.kpiPct}% KPI)` : "";
      lines.push(
        `${idx + 1}. <b>${escapeTelegramHtml(m.displayName)}</b> (<code>@${escapeTelegramHtml(
          m.username
        )}</code>)\n   • Tháng: <b>${escapeTelegramHtml(fmtMoney(m.monthRevPreTax))}</b>${kpiText} (${
          m.monthContracts
        } HĐ)` +
          `\n   • Công nợ: <b>${escapeTelegramHtml(fmtMoney(m.unpaidAmount))}</b> (${
            m.unpaidCount
          }) • Chưa XHĐ: ${m.unbilledCount} • ChatBot chờ: <b>${m.cbPending}</b>`
      );
    });

    lines.push(
      "",
      "💡 <i>Gõ /congno_nhom để xem xếp hạng nợ, /chatbot_ton để xem HĐ ChatBot chưa xử lý.</i>"
    );
    return lines.join("\n");
  }

  let isDispatchingPeriodicReport = false;
  async function dispatchPeriodicReportsToChats(params: {
    botToken: string;
    forceType?: "weekly" | "monthly" | "debt" | "chatbot";
  }): Promise<{ sentCount: number; previewText: string }> {
    const { botToken, forceType } = params;
    if (!forceType && isDispatchingPeriodicReport) return { sentCount: 0, previewText: "" };
    if (!forceType) isDispatchingPeriodicReport = true;

    try {
      const cfg = sanitizePeriodicReportConfig(telegramState.periodicReport);
      const nowInfo = getVietnamNowInfo();
      const [hStr, mStr] = nowInfo.timeVN.split(":");
      const nowMins = (Number(hStr) || 0) * 60 + (Number(mStr) || 0);
      const targetMins = cfg.hourVN * 60 + cfg.minuteVN;

      const isLastDayOfMonth = nowInfo.dayOfMonth >= nowInfo.daysInMonth;
      const isFriday = nowInfo.dayOfWeek === 5;

      const modesToSend: Array<"weekly" | "monthly" | "debt" | "chatbot"> = [];
      const periodicWindowEnd = Math.min(24 * 60, targetMins + 180);
      if (forceType) {
        modesToSend.push(forceType);
      } else if (nowMins >= targetMins && nowMins < periodicWindowEnd) {
        if (cfg.weeklyEnabled && isFriday && cfg.lastWeeklySentKey !== nowInfo.todayISO) {
          modesToSend.push("weekly");
        }
        if (cfg.monthlyEnabled && isLastDayOfMonth && cfg.lastMonthlySentKey !== nowInfo.currentMonth) {
          modesToSend.push("monthly");
        }
      }

      if (modesToSend.length === 0) return { sentCount: 0, previewText: "" };

      await ensurePairedChatsHydratedFromFirestore(Boolean(forceType));

      const chatIds = new Set<string>();
      for (const pc of telegramState.pairedChats) {
        const pairedOwner = String(pc.ownerUsername || "").trim().toLowerCase();
        if (!pairedOwner || pairedOwner === "admin" || pairedOwner === MORNING_DIGEST_DEFAULT_OWNER) {
          chatIds.add(pc.chatId);
        }
      }
      for (const envId of getTelegramAllowedEnvChatIds()) chatIds.add(envId);

      let sentCount = 0;
      let lastPreview = "";
      for (const mode of modesToSend) {
        if (!forceType && (mode === "weekly" || mode === "monthly")) {
          const periodKey = mode === "weekly" ? nowInfo.todayISO : nowInfo.currentMonth;
          const claim = await claimPeriodicReportSlotInFirestore({ mode, periodKey });
          if (!claim.claimed) continue;
        }
        const html = await buildAdminTeamSummaryHtml(mode);
        lastPreview = html.replace(/<[^>]+>/g, "");
        if (!forceType) {
          if (mode === "weekly") cfg.lastWeeklySentKey = nowInfo.todayISO;
          if (mode === "monthly") cfg.lastMonthlySentKey = nowInfo.currentMonth;
          telegramState.periodicReport = cfg;
          saveTelegramState();
        }
        const chunks: string[] = [];
        let buf = "";
        for (const line of html.split("\n")) {
          if ((buf + (buf ? "\n" : "") + line).length > 3700 && buf) {
            chunks.push(buf);
            buf = line;
          } else {
            buf = buf ? `${buf}\n${line}` : line;
          }
        }
        if (buf) chunks.push(buf);
        for (const cid of chatIds) {
          for (const chunk of chunks) {
            await sendTelegramMessage(botToken, cid, chunk);
          }
          sentCount += 1;
        }
      }
      return { sentCount, previewText: lastPreview };
    } finally {
      if (!forceType) isDispatchingPeriodicReport = false;
    }
  }

  function maybeTriggerScheduledTelegramDigests(appBaseUrlHint?: string) {
    const botToken = getTelegramBotToken();
    if (!botToken) return;
    const now = Date.now();
    if (now - lastScheduledDigestWakeAt < 45_000) return;
    lastScheduledDigestWakeAt = now;
    void (async () => {
      try {
        await dispatchMorningDigestToChats({
          botToken,
          appBaseUrl: appBaseUrlHint,
          forceTestNow: false,
        });
        await dispatchPeriodicReportsToChats({ botToken });
      } catch {
        // Non-fatal; retried on next tick/request
      }
    })();
  }

  app.post("/api/telegram/periodic-report-config", async (req, res) => {
    if (!requireAdminSession(req, res)) return;
    try {
      const { weeklyEnabled, monthlyEnabled, hourVN, minuteVN, testType, previewOnly } =
        (req.body || {}) as {
          weeklyEnabled?: boolean;
          monthlyEnabled?: boolean;
          hourVN?: number;
          minuteVN?: number;
          testType?: "weekly" | "monthly" | "debt" | "chatbot";
          previewOnly?: boolean;
        };

      const current = sanitizePeriodicReportConfig(telegramState.periodicReport);
      const nextCfg = sanitizePeriodicReportConfig({
        ...current,
        ...(typeof weeklyEnabled === "boolean" ? { weeklyEnabled } : {}),
        ...(typeof monthlyEnabled === "boolean" ? { monthlyEnabled } : {}),
        ...(hourVN !== undefined ? { hourVN: Number(hourVN) } : {}),
        ...(minuteVN !== undefined ? { minuteVN: Number(minuteVN) } : {}),
      });
      telegramState.periodicReport = nextCfg;
      saveTelegramState();

      let sentCount = 0;
      let previewText = "";
      if (testType) {
        if (previewOnly) {
          const html = await buildAdminTeamSummaryHtml(testType);
          previewText = html.replace(/<[^>]+>/g, "");
        } else {
          const botToken = getTelegramBotToken();
          if (!botToken) {
            res.status(503).json({
              error: "Chưa cấu hình TELEGRAM_BOT_TOKEN trong Settings > Secrets.",
            });
            return;
          }
          const result = await dispatchPeriodicReportsToChats({ botToken, forceType: testType });
          sentCount = result.sentCount;
          previewText = result.previewText;
          if (sentCount === 0) {
            res.status(400).json({
              error: "Chưa có đoạn chat Telegram nào được ghép nối để gửi báo cáo.",
            });
            return;
          }
        }
      }

      res.json({
        ok: true,
        periodicReport: telegramState.periodicReport,
        sentCount,
        previewText,
      });
    } catch (err: unknown) {
      const msg =
        err instanceof Error ? err.message : "Không thể cập nhật lịch báo cáo định kỳ.";
      res.status(500).json({ error: msg });
    }
  });

  app.post("/api/telegram/context", (req, res) => {
    const session = requireAppSession(req, res);
    if (!session) return;

    const {
      ownerUsername,
      displayName,
      monthlyTarget,
      selectedPeriod,
      availableServices,
      quotePackagesSummary,
      records,
    } = (req.body || {}) as {
      ownerUsername?: string;
      displayName?: string;
      monthlyTarget?: number;
      selectedPeriod?: string;
      availableServices?: string[];
      quotePackagesSummary?: QuotePackageSummaryItem[];
      records?: unknown[];
    };

    const cleanServices = Array.isArray(availableServices)
      ? availableServices.map((s) => String(s || "").trim()).filter(Boolean).slice(0, 80)
      : [];

    // Only Admin may update global catalog context and default activeOwnerUsername
    if (session.isAdmin) {
      if (cleanServices.length > 0) {
        telegramCatalogContext.availableServices = cleanServices;
      }
      if (Array.isArray(quotePackagesSummary)) {
        telegramCatalogContext.quotePackagesSummary = quotePackagesSummary
          .filter((q) => q && q.packageName)
          .slice(0, 80);
      }
    }

    const requestedOwner = String(ownerUsername || "").trim().toLowerCase();
    const cleanOwner = session.isAdmin
      ? /^[a-z0-9._-]{1,64}$/.test(requestedOwner)
        ? requestedOwner
        : session.username
      : session.username;

    if (/^[a-z0-9._-]{1,64}$/.test(cleanOwner)) {
      if (session.isAdmin) {
        telegramState.activeOwnerUsername = cleanOwner;
      }
      if (Array.isArray(records)) {
        const sanitizedRecords: CompactContractRecord[] = records
          .slice(0, 3000)
          .map((r) => sanitizeCompactRecord(r))
          .filter((r): r is CompactContractRecord => Boolean(r));
        const snapshot: ProjectWorkspaceData = {
          ownerUsername: cleanOwner,
          displayName: String(displayName || cleanOwner).trim().slice(0, 120),
          monthlyTarget: Math.max(0, Math.round(Number(monthlyTarget) || 0)),
          selectedPeriod: String(selectedPeriod || "ALL").trim().slice(0, 16),
          services:
            cleanServices.length > 0 ? cleanServices : telegramCatalogContext.availableServices,
          records: sanitizedRecords,
          syncedAt: new Date().toISOString(),
          source: "memory",
        };
        telegramState.workspaceCache = {
          ...(telegramState.workspaceCache || {}),
          [cleanOwner]: snapshot,
        };
        invalidateProjectCache(cleanOwner);
      }
      saveTelegramState();
    }

    res.json({
      ok: true,
      ownerUsername: cleanOwner,
      recordCount: cleanOwner
        ? telegramState.workspaceCache?.[cleanOwner]?.records.length || 0
        : 0,
    });
  });

  app.post("/api/telegram/send-preset", async (req, res) => {
    if (!requireAdminSession(req, res)) return;
    try {
      const botToken = getTelegramBotToken();
      if (!botToken) {
        res.status(503).json({
          error: "Chưa cấu hình TELEGRAM_BOT_TOKEN trong Settings > Secrets.",
        });
        return;
      }

      const { presetId, question, ownerUsername, chatId } = (req.body || {}) as {
        presetId?: string;
        question?: string;
        ownerUsername?: string;
        chatId?: string;
      };

      const targetChatIds = new Set<string>();
      const cleanRequestedChat = String(chatId || "").trim();
      if (cleanRequestedChat) {
        if (
          !/^-?\d{3,24}$/.test(cleanRequestedChat) ||
          !isTelegramChatAuthorized(cleanRequestedChat)
        ) {
          res.status(400).json({ error: "Chat ID Telegram chưa được cấp quyền." });
          return;
        }
        targetChatIds.add(cleanRequestedChat);
      } else {
        for (const pc of telegramState.pairedChats) {
          targetChatIds.add(pc.chatId);
        }
        for (const envId of getTelegramAllowedEnvChatIds()) {
          targetChatIds.add(envId);
        }
      }

      if (targetChatIds.size === 0) {
        res.status(400).json({
          error: "Chưa có đoạn chat Telegram nào được ghép nối để gửi tin.",
        });
        return;
      }

      const cleanOwner = String(ownerUsername || telegramState.activeOwnerUsername || "")
        .trim()
        .toLowerCase();
      let projectData: ProjectWorkspaceData | null = null;
      if (/^[a-z0-9._-]{1,64}$/.test(cleanOwner)) {
        projectData =
          (await fetchUserProjectFromFirestore(cleanOwner)) ||
          telegramState.workspaceCache?.[cleanOwner] ||
          null;
      }
      if (!projectData) {
        const firstChat = Array.from(targetChatIds)[0];
        projectData = await resolveProjectDataForTelegramChat(firstChat);
      }

      const appBaseUrl = resolveAppPublicBaseUrl(req);
      const cleanPreset = String(presetId || "").trim();
      const cleanQuestion = String(question || "").trim().slice(0, 1500);

      let reply;
      if (cleanPreset === "menu" || (!cleanPreset && !cleanQuestion)) {
        reply = buildMenuIntroReply(projectData, appBaseUrl);
      } else if (!projectData) {
        res.status(400).json({
          error: "Chưa có dữ liệu dự án để trả lời. Vui lòng thử đồng bộ lại.",
        });
        return;
      } else if (cleanQuestion) {
        reply = await answerTelegramProjectQuestion({
          question: cleanQuestion,
          projectData,
          ai: getGeminiClient(),
          appBaseUrl,
        });
      } else {
        reply = formatPresetTelegramReply(cleanPreset, projectData, { appBaseUrl });
      }

      let sentCount = 0;
      for (const cid of targetChatIds) {
        await sendTelegramMessage(botToken, cid, reply.html, {
          replyMarkup: reply.replyMarkup,
        });
        sentCount += 1;
      }

      res.json({
        ok: true,
        sentCount,
        previewText: reply.html.replace(/<[^>]+>/g, ""),
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Không thể gửi mẫu câu hỏi lên Telegram.";
      res.status(502).json({ error: msg });
    }
  });

  // Admin-only: Custom Telegram Default Questions & Variable Assignment CRUD + Preview/Test
  app.get("/api/telegram/custom-presets", async (req, res) => {
    if (!requireAdminSession(req, res)) return;
    const synced = await ensureCustomPresetsSyncedFromFirestore();
    res.json({
      customPresets: synced,
      customVariables: TELEGRAM_CUSTOM_VARIABLES,
    });
  });

  app.post("/api/telegram/custom-presets", async (req, res) => {
    if (!requireAdminSession(req, res)) return;
    const { id, trigger, label, description, template, defaultOwner, enabled } = (req.body ||
      {}) as Partial<TelegramCustomPreset>;

    const cleanTrigger = String(trigger || "")
      .trim()
      .replace(/^\/+/, "")
      .toLowerCase()
      .replace(/\s+/g, "_");
    if (!/^[a-z0-9._-]{1,40}$/.test(cleanTrigger)) {
      res.status(400).json({
        error:
          "Từ khóa lệnh chỉ gồm chữ không dấu, số, dấu chấm/gạch dưới (VD: mst, kh, baocao).",
      });
      return;
    }
    const cleanLabel = String(label || "").trim().slice(0, 80);
    const cleanTemplate = String(template || "").trim().slice(0, 2000);
    if (!cleanLabel || !cleanTemplate) {
      res.status(400).json({ error: "Vui lòng nhập Tên hiển thị và Nội dung trả lời / biến." });
      return;
    }
    const cleanOwner = String(defaultOwner || "").trim().toLowerCase();
    if (cleanOwner && !/^[a-z0-9._-]{1,64}$/.test(cleanOwner)) {
      res.status(400).json({ error: "Tài khoản mặc định không hợp lệ." });
      return;
    }

    const current = await ensureCustomPresetsSyncedFromFirestore();
    const cleanId = String(id || "").trim();
    const existingIdx = cleanId ? current.findIndex((p) => p.id === cleanId) : -1;
    const duplicateTrigger = current.find(
      (p, i) => p.trigger === cleanTrigger && i !== existingIdx
    );
    if (duplicateTrigger) {
      res.status(409).json({
        error: `Từ khóa "${cleanTrigger}" đã tồn tại. Vui lòng chọn từ khóa khác hoặc sửa mẫu hiện có.`,
      });
      return;
    }

    const savedPreset: TelegramCustomPreset = {
      id:
        existingIdx >= 0
          ? current[existingIdx].id
          : `preset_${cleanTrigger}_${crypto.randomBytes(2).toString("hex")}`,
      trigger: cleanTrigger,
      label: cleanLabel,
      description: String(description || "").trim().slice(0, 240),
      template: cleanTemplate,
      ...(cleanOwner ? { defaultOwner: cleanOwner } : {}),
      enabled: enabled !== false,
      updatedAt: new Date().toISOString(),
    };

    if (existingIdx >= 0) {
      current[existingIdx] = savedPreset;
    } else {
      current.unshift(savedPreset);
    }
    telegramState.customPresets = current.slice(0, 40);
    saveTelegramState();
    await saveCustomPresetsToFirestore(telegramState.customPresets).catch(() => false);
    res.json({ ok: true, preset: savedPreset, customPresets: telegramState.customPresets });
  });

  app.delete("/api/telegram/custom-presets/:id", async (req, res) => {
    if (!requireAdminSession(req, res)) return;
    const id = String(req.params.id || "").trim();
    const current = await ensureCustomPresetsSyncedFromFirestore();
    const next = current.filter((p) => p.id !== id);
    telegramState.customPresets = next;
    saveTelegramState();
    await saveCustomPresetsToFirestore(telegramState.customPresets).catch(() => false);
    res.json({ ok: true, customPresets: telegramState.customPresets });
  });

  app.post("/api/telegram/custom-presets/:id/test", async (req, res) => {
    if (!requireAdminSession(req, res)) return;
    try {
      const id = String(req.params.id || "").trim();
      const { query, ownerUsername, sendToTelegram } = (req.body || {}) as {
        query?: string;
        ownerUsername?: string;
        sendToTelegram?: boolean;
      };
      const current = await ensureCustomPresetsSyncedFromFirestore();
      const preset = current.find((p) => p.id === id);
      if (!preset) {
        res.status(404).json({ error: "Không tìm thấy mẫu câu hỏi này." });
        return;
      }

      const preferredOwner =
        String(ownerUsername || "").trim().toLowerCase() ||
        String(preset.defaultOwner || "").trim().toLowerCase() ||
        MORNING_DIGEST_DEFAULT_OWNER;

      const [{ ownerUsername: resolvedOwner, customers: fallbackCustomers }, projectData] =
        await Promise.all([
          loadCustomersWithFallback(preferredOwner, ownerUsername),
          resolveProjectDataForTelegramChat("", preferredOwner),
        ]);
      const customers = fallbackCustomers;

      const normLoose = (s: string) =>
        String(s || "")
          .normalize("NFD")
          .replace(/[\u0300-\u036f]/g, "")
          .replace(/đ/g, "d")
          .replace(/Đ/g, "D")
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, " ")
          .trim();
      const cleanQ = String(query || "").trim();
      const formatList = (detailed: boolean) => {
        if (cleanQ) {
          const normQ = normLoose(cleanQ);
          const qDigits = cleanQ.replace(/[\s-]+/g, "").toLowerCase();
          const qTokens = normQ.split(" ").filter((t) => t.length >= 2);
          const matches = customers.filter((c) => {
            const cTax = c.taxId.replace(/[\s-]+/g, "").toLowerCase();
            if (qDigits.length >= 4 && cTax && cTax.includes(qDigits)) return true;
            const cName = normLoose(c.customerName);
            if (normQ && cName.includes(normQ)) return true;
            if (qTokens.length > 0 && qTokens.every((t) => cName.includes(t))) return true;
            return false;
          });
          if (matches.length === 0) {
            return `⚠️ Không tìm thấy khách hàng khớp "${escapeTelegramHtml(cleanQ)}" (@${escapeTelegramHtml(resolvedOwner)}).`;
          }
          return (
            `🔎 <b>Tìm thấy ${matches.length} khách hàng khớp "${escapeTelegramHtml(cleanQ)}":</b>\n` +
            matches
              .slice(0, 15)
              .map((c, idx) => {
                const mst = c.taxId
                  ? `<code>${escapeTelegramHtml(c.taxId)}</code>`
                  : `<i>(Chưa có MST)</i>`;
                return detailed || matches.length <= 5
                  ? `${idx + 1}. <b>${escapeTelegramHtml(c.customerName)}</b>\n   • MST: ${mst}${
                      c.customerPhone ? ` • SĐT: ${escapeTelegramHtml(c.customerPhone)}` : ""
                    }${c.customerAddress ? `\n   • Đ/c: ${escapeTelegramHtml(c.customerAddress)}` : ""}`
                  : `${idx + 1}. ${mst} — <b>${escapeTelegramHtml(c.customerName)}</b>`;
              })
              .join("\n")
          );
        }
        if (customers.length === 0) {
          return `📭 Danh bạ @${escapeTelegramHtml(resolvedOwner)} chưa có khách hàng nào được lưu.`;
        }
        return customers
          .map(
            (c, idx) =>
              `${idx + 1}. ${
                c.taxId ? `<code>${escapeTelegramHtml(c.taxId)}</code>` : `<i>(Chưa có MST)</i>`
              } — <b>${escapeTelegramHtml(c.customerName)}</b>`
          )
          .join("\n");
      };

      const nowInfo = getVietnamNowInfo();
      const recs = projectData?.records || [];
      const monthSum = summarizePeriodServer(recs, nowInfo.currentMonth);
      const allSum = summarizePeriodServer(recs, "ALL");
      const monthPreTax = monthSum.totalFeePreTax;
      const monthCount = monthSum.billedCount;
      const unpaidCount = allSum.unpaidBilledCount;
      const unpaidTotal = allSum.unpaidBilledAfterTax;
      const unbilledCount = allSum.unbilledCount;
      const expiringCount = recs.filter((r) => {
        const ren = computeRenewalInfoServer(r, nowInfo.todayISO);
        return ren.status === "EXPIRED" || ren.status === "EXPIRING_60";
      }).length;
      const target = projectData?.monthlyTarget || 30_000_000;
      const kpiPct = target > 0 ? Math.round((monthPreTax / target) * 1000) / 10 : 0;

      const vars: Record<string, string> = {
        "{{ds_mst_kh}}": formatList(false),
        "{{tim_kh}}": formatList(true),
        "{{tong_kh}}": `<b>${customers.length}</b>`,
        "{{doanh_thu_thang}}": `<b>${escapeTelegramHtml(formatVndServer(monthPreTax))}</b>`,
        "{{kpi_thang}}": `<b>${kpiPct}%</b>`,
        "{{so_hd_thang}}": `<b>${monthCount}</b>`,
        "{{cong_no}}": `<b>${escapeTelegramHtml(formatVndServer(unpaidTotal))}</b> (${unpaidCount} HS)`,
        "{{chua_xuat_hd}}": `<b>${unbilledCount}</b> hồ sơ`,
        "{{sap_het_han}}": `<b>${expiringCount}</b> hồ sơ`,
        "{{tai_khoan}}": `<b>@${escapeTelegramHtml(resolvedOwner)}</b>`,
        "{{tu_khoa}}": escapeTelegramHtml(cleanQ || "(không có)"),
        "{{ngay_hom_nay}}": `<b>${escapeTelegramHtml(nowInfo.todayVN)}</b>`,
      };

      let previewHtml = escapeTelegramHtml(preset.template || "{{ds_mst_kh}}");
      for (const [token, val] of Object.entries(vars)) {
        previewHtml = previewHtml.split(token).join(val);
      }

      let sentCount = 0;
      if (sendToTelegram) {
        const botToken = getTelegramBotToken();
        if (!botToken) {
          res.status(503).json({
            error: "Chưa cấu hình TELEGRAM_BOT_TOKEN trong Settings > Secrets.",
          });
          return;
        }
        const targetChats = new Set<string>();
        for (const pc of telegramState.pairedChats) targetChats.add(pc.chatId);
        for (const envId of getTelegramAllowedEnvChatIds()) targetChats.add(envId);
        if (targetChats.size === 0) {
          res.status(400).json({ error: "Chưa có chat Telegram nào được ghép nối." });
          return;
        }
        const MAX_CHUNK = 3700;
        const lines = previewHtml.split("\n");
        const chunks: string[] = [];
        let buf = "";
        for (const line of lines) {
          const cand = buf ? `${buf}\n${line}` : line;
          if (cand.length > MAX_CHUNK && buf) {
            chunks.push(buf);
            buf = line;
          } else {
            buf = cand;
          }
        }
        if (buf) chunks.push(buf);
        for (const cid of targetChats) {
          for (const ch of chunks) {
            await sendTelegramMessage(botToken, cid, ch);
          }
          sentCount += 1;
        }
      }

      const previewText = previewHtml
        .replace(/<[^>]+>/g, "")
        .replace(/&amp;/g, "&")
        .replace(/&lt;/g, "<")
        .replace(/&gt;/g, ">");

      res.json({ ok: true, previewText, sentCount, ownerUsername: resolvedOwner });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Không thể chạy thử mẫu câu hỏi.";
      res.status(500).json({ error: msg });
    }
  });

  app.post("/api/telegram/pairing-code", (req, res) => {
    if (!requireAdminSession(req, res)) return;
    const botToken = getTelegramBotToken();
    if (!botToken) {
      res.status(503).json({
        error: "Chưa cấu hình TELEGRAM_BOT_TOKEN trong Settings > Secrets.",
      });
      return;
    }
    const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    const bytes = crypto.randomBytes(6);
    let code = "";
    for (let i = 0; i < 6; i++) {
      code += alphabet[bytes[i] % alphabet.length];
    }
    const expiresAt = Date.now() + 15 * 60 * 1000;
    activePairingCode = { code, expiresAt };
    res.json({
      code,
      expiresAt: new Date(expiresAt).toISOString(),
    });
  });

  app.patch("/api/telegram/paired-chats/:chatId", (req, res) => {
    if (!requireAdminSession(req, res)) return;
    const chatId = String(req.params.chatId || "").trim();
    const { ownerUsername } = (req.body || {}) as { ownerUsername?: string };
    const cleanOwner = String(ownerUsername || "").trim().toLowerCase();
    if (cleanOwner && !/^[a-z0-9._-]{1,64}$/.test(cleanOwner)) {
      res.status(400).json({ error: "Tên tài khoản gán mặc định không hợp lệ." });
      return;
    }
    const chat = telegramState.pairedChats.find((c) => c.chatId === chatId);
    if (!chat) {
      res.status(404).json({ error: "Không tìm thấy chat Telegram đã ghép nối." });
      return;
    }
    if (cleanOwner) {
      chat.ownerUsername = cleanOwner;
    } else {
      delete chat.ownerUsername;
    }
    saveTelegramState();
    res.json({ pairedChats: telegramState.pairedChats });
  });

  app.delete("/api/telegram/paired-chats/:chatId", (req, res) => {
    if (!requireAdminSession(req, res)) return;
    const chatId = String(req.params.chatId || "").trim();
    telegramState.pairedChats = telegramState.pairedChats.filter((c) => c.chatId !== chatId);
    saveTelegramState();
    void savePairedTelegramChatsToFirestore(telegramState.pairedChats, "admin").catch(
      () => undefined
    );
    res.json({ pairedChats: telegramState.pairedChats });
  });

  app.post("/api/telegram/restore-paired-chats", (req, res) => {
    if (!requireAdminSession(req, res)) return;
    const { chats, ownerUsername } = (req.body || {}) as {
      chats?: Array<{
        chatId?: string;
        title?: string;
        username?: string;
        pairedAt?: string;
        ownerUsername?: string;
      }>;
      ownerUsername?: string;
    };
    const cleanOwner = String(ownerUsername || "").trim().toLowerCase();
    const validOwner = /^[a-z0-9._-]{1,64}$/.test(cleanOwner) ? cleanOwner : "";
    if (validOwner) {
      telegramState.activeOwnerUsername = validOwner;
    }
    const incoming = Array.isArray(chats) ? chats.slice(0, 50) : [];
    let added = 0;
    let updatedOwner = false;
    for (const item of incoming) {
      const chatId = String(item?.chatId || "").trim();
      if (!/^-?\d{3,24}$/.test(chatId)) continue;
      const itemOwnerRaw = String(item?.ownerUsername || "").trim().toLowerCase();
      const itemOwner = /^[a-z0-9._-]{1,64}$/.test(itemOwnerRaw) ? itemOwnerRaw : "";
      const existing = telegramState.pairedChats.find((c) => c.chatId === chatId);
      if (!existing) {
        telegramState.pairedChats.push({
          chatId,
          title: String(item?.title || `Chat ${chatId}`).trim().slice(0, 120),
          username: String(item?.username || "").trim().slice(0, 80),
          pairedAt: String(item?.pairedAt || new Date().toISOString()).trim(),
          ...(itemOwner ? { ownerUsername: itemOwner } : {}),
        });
        added += 1;
      } else if (itemOwner && !existing.ownerUsername) {
        existing.ownerUsername = itemOwner;
        updatedOwner = true;
      }
    }
    if (added > 0 || updatedOwner || validOwner) {
      saveTelegramState();
    }
    res.json({ pairedChats: telegramState.pairedChats, added });
  });

  app.get("/api/telegram/inbox", (req, res) => {
    const session = requireAppSession(req, res);
    if (!session) return;
    if (session.isAdmin) {
      const filterOwner = String(req.query.owner || "").trim().toLowerCase();
      const items =
        filterOwner && /^[a-z0-9._-]{1,64}$/.test(filterOwner)
          ? telegramState.items.filter(
              (it) => String(it.targetOwnerUsername || "admin").toLowerCase() === filterOwner
            )
          : telegramState.items;
      res.json({ items });
      return;
    }
    // Sub-accounts ONLY see items explicitly routed to their exact username
    const scopedItems = telegramState.items.filter(
      (it) => String(it.targetOwnerUsername || "").trim().toLowerCase() === session.username
    );
    res.json({ items: scopedItems });
  });

  app.post("/api/telegram/sync", async (req, res) => {
    if (!requireAdminSession(req, res)) return;
    try {
      const botToken = getTelegramBotToken();
      if (!botToken) {
        res.status(503).json({
          error: "Chưa cấu hình TELEGRAM_BOT_TOKEN trong Settings > Secrets.",
        });
        return;
      }
      const appBaseUrl = resolveAppPublicBaseUrl(req);
      const result = await syncTelegramUpdates(appBaseUrl);
      res.json({
        ...result,
        items: telegramState.items,
        pairedChats: telegramState.pairedChats,
        lastSyncAt: lastTelegramSyncAt,
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Không thể đồng bộ Telegram.";
      res.status(502).json({ error: msg });
    }
  });

  app.patch("/api/telegram/inbox/:id", (req, res) => {
    const session = requireAppSession(req, res);
    if (!session) return;
    const id = String(req.params.id || "").trim();
    const { status, linkedContractNote } = (req.body || {}) as {
      status?: string;
      linkedContractNote?: string;
    };
    const idx = telegramState.items.findIndex((it) => it.id === id);
    if (idx < 0) {
      res.status(404).json({ error: "Không tìm thấy tin nhắn Telegram này." });
      return;
    }
    const itemOwner = String(telegramState.items[idx].targetOwnerUsername || "").trim().toLowerCase();
    if (!session.isAdmin && itemOwner !== session.username) {
      res.status(403).json({ error: "Bạn không có quyền thao tác với mục này." });
      return;
    }
    const nextStatus =
      status === "LINKED" ||
      status === "IGNORED" ||
      status === "NEW" ||
      status === "REJECTED" ||
      status === "DELETED"
        ? status
        : undefined;
    if (!nextStatus) {
      res.status(400).json({ error: "Trạng thái cập nhật không hợp lệ." });
      return;
    }
    telegramState.items[idx] = {
      ...telegramState.items[idx],
      status: nextStatus,
      ...(linkedContractNote !== undefined
        ? { linkedContractNote: String(linkedContractNote).trim().slice(0, 200) }
        : {}),
      ...(nextStatus === "LINKED" ? { linkedAt: new Date().toISOString() } : {}),
      ...(nextStatus === "NEW"
        ? { dismissedReason: undefined, dismissedAt: undefined }
        : {}),
    };
    saveTelegramState();
    res.json({ item: telegramState.items[idx] });
  });

  app.delete("/api/telegram/inbox/:id", (req, res) => {
    const session = requireAppSession(req, res);
    if (!session) return;
    const id = String(req.params.id || "").trim();
    const found = telegramState.items.find((it) => it.id === id);
    if (!found) {
      res.status(404).json({ error: "Không tìm thấy tin nhắn Telegram này." });
      return;
    }
    const itemOwner = String(found.targetOwnerUsername || "").trim().toLowerCase();
    if (!session.isAdmin && itemOwner !== session.username) {
      res.status(403).json({ error: "Bạn không có quyền xóa mục này." });
      return;
    }
    telegramState.items = telegramState.items.filter((it) => it.id !== id);
    saveTelegramState();
    res.json({ ok: true });
  });

  app.post("/api/telegram/inbox/:id/dismiss", async (req, res) => {
    const session = requireAppSession(req, res);
    if (!session) return;
    const id = String(req.params.id || "").trim();
    const { action, reason } = (req.body || {}) as {
      action?: string;
      reason?: string;
    };
    const mode: "complete" | "reject" | "delete" =
      action === "complete" ? "complete" : action === "reject" ? "reject" : "delete";
    const cleanReason = String(reason || "").trim().slice(0, 300);
    if (mode === "reject" && !cleanReason) {
      res.status(400).json({ error: "Vui lòng nhập lý do từ chối trước khi gửi." });
      return;
    }

    const foundIdx = telegramState.items.findIndex((it) => it.id === id);
    if (foundIdx < 0) {
      res.status(404).json({ error: "Không tìm thấy yêu cầu hợp đồng này." });
      return;
    }
    const found = telegramState.items[foundIdx];
    const itemOwner = String(found.targetOwnerUsername || "").trim().toLowerCase();
    if (!session.isAdmin && itemOwner !== session.username) {
      res.status(403).json({ error: "Bạn không có quyền thao tác với yêu cầu này." });
      return;
    }

    const nowIso = new Date().toISOString();
    let updatedItem: TelegramInboxItem;
    if (mode === "complete") {
      updatedItem = {
        ...found,
        status: "LINKED",
        linkedAt: nowIso,
        dismissedBy: session.username,
        linkedContractNote:
          cleanReason || `Đã xác nhận hoàn thành bởi @${session.username}`,
      };
    } else if (mode === "reject") {
      updatedItem = {
        ...found,
        status: "REJECTED",
        dismissedAt: nowIso,
        dismissedBy: session.username,
        dismissedReason: cleanReason,
        linkedContractNote: `Từ chối: ${cleanReason}`,
      };
    } else {
      updatedItem = {
        ...found,
        status: "DELETED",
        dismissedAt: nowIso,
        dismissedBy: session.username,
        dismissedReason: cleanReason || "Xóa trực tiếp trên phần mềm web",
        linkedContractNote: cleanReason || `Đã xóa bởi @${session.username}`,
      };
    }
    telegramState.items[foundIdx] = updatedItem;
    saveTelegramState();

    let telegramNotified = false;
    const botToken = getTelegramBotToken();
    if (botToken) {
      try {
        const actorInfo = await verifyAccountExistsInFirestore(session.username).catch(() => ({
          exists: false,
          displayName: "",
          isAdmin: session.isAdmin,
        }));
        const actorLabel =
          actorInfo.displayName && actorInfo.displayName.toLowerCase() !== session.username
            ? `<b>@${escapeTelegramHtml(session.username)}</b> (${escapeTelegramHtml(
                actorInfo.displayName
              )})`
            : `<b>@${escapeTelegramHtml(session.username)}</b>`;

        const custName =
          found.parsed.customerName ||
          found.taxLookup?.customerName ||
          found.parsed.taxId ||
          "(Chưa rõ tên khách hàng)";
        const taxId = found.parsed.taxId || found.taxLookup?.taxId || "";
        const svcLabel =
          (Array.isArray(found.parsed.services) && found.parsed.services.length > 0
            ? found.parsed.services.join(", ")
            : found.parsed.serviceName) || "Dịch vụ VNPT";
        const nowInfo = getVietnamNowInfo();

        const header =
          mode === "complete"
            ? `✅ <b>ĐÃ HOÀN THÀNH YÊU CẦU HỢP ĐỒNG</b>`
            : mode === "reject"
              ? `🚫 <b>ĐÃ TỪ CHỐI &amp; XÓA YÊU CẦU HỢP ĐỒNG</b>`
              : `🗑️ <b>ĐÃ XÓA YÊU CẦU HỢP ĐỒNG</b>`;

        const detailLine =
          mode === "complete"
            ? `• Trạng thái: <i>${escapeTelegramHtml(
                cleanReason || "Đã xác nhận hoàn thành xử lý hợp đồng trên phần mềm web"
              )}</i>\n`
            : mode === "reject"
              ? `• Lý do từ chối: <i>${escapeTelegramHtml(cleanReason)}</i>\n`
              : cleanReason
                ? `• Ghi chú/Lý do: <i>${escapeTelegramHtml(cleanReason)}</i>\n`
                : `• Ghi chú: <i>Tài khoản đã xóa yêu cầu trực tiếp trên phần mềm web</i>\n`;

        const notifyHtml =
          `${header}\n` +
          `• Tài khoản xử lý: ${actorLabel}\n` +
          `• Khách hàng: <b>${escapeTelegramHtml(custName)}</b>` +
          (taxId ? ` (MST: <code>${escapeTelegramHtml(taxId)}</code>)` : "") +
          `\n` +
          `• Dịch vụ: <b>${escapeTelegramHtml(svcLabel)}</b>\n` +
          detailLine +
          `• Thời gian: <code>${escapeTelegramHtml(nowInfo.timeVN)} ${escapeTelegramHtml(
            nowInfo.todayVN
          )}</code>`;

        const targetChats = new Set<string>();
        if (found.chatId) {
          targetChats.add(found.chatId);
        } else {
          for (const pc of telegramState.pairedChats) {
            if (isAdminTelegramChat(pc.chatId)) targetChats.add(pc.chatId);
          }
          for (const envId of getTelegramAllowedEnvChatIds()) {
            targetChats.add(envId);
          }
        }

        for (const cid of targetChats) {
          await sendTelegramMessage(botToken, cid, notifyHtml, {
            ...(cid === found.chatId && found.messageId
              ? { replyToMessageId: found.messageId }
              : {}),
          });
          telegramNotified = true;
        }
      } catch (notifyErr) {
        console.warn("[Telegram] Failed to notify bot on inbox dismiss:", notifyErr);
      }
    }

    res.json({ ok: true, id, action: mode, item: updatedItem, telegramNotified });
  });

  app.post("/api/telegram/webhook-config", async (req, res) => {
    if (!requireAdminSession(req, res)) return;
    try {
      const botToken = getTelegramBotToken();
      if (!botToken) {
        res.status(503).json({
          error: "Chưa cấu hình TELEGRAM_BOT_TOKEN trong Settings > Secrets.",
        });
        return;
      }
      const { enable } = (req.body || {}) as { enable?: boolean };
      if (!enable) {
        await callTelegramApi(botToken, "deleteWebhook", { drop_pending_updates: false });
        const meta = await refreshBotMeta(botToken, true);
        res.json({ mode: "polling", webhookUrl: meta?.webhookUrl || "" });
        return;
      }

      const baseUrl = resolveAppPublicBaseUrl(req);
      if (!baseUrl || !baseUrl.startsWith("https://")) {
        res.status(400).json({
          error:
            "Webhook Telegram bắt buộc chạy trên URL HTTPS công khai (APP_URL). Bạn hãy giữ chế độ Tự động đồng bộ (Polling) để nhận tin nhắn trực tiếp.",
        });
        return;
      }

      const webhookUrl = `${baseUrl}/api/telegram/webhook`;
      const secretToken = getTelegramWebhookSecret(botToken);
      await callTelegramApi(botToken, "setWebhook", {
        url: webhookUrl,
        secret_token: secretToken,
        allowed_updates: ["message", "channel_post", "callback_query"],
      });
      const meta = await refreshBotMeta(botToken, true);
      res.json({ mode: "webhook", webhookUrl: meta?.webhookUrl || webhookUrl });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Không thể cấu hình Webhook Telegram.";
      res.status(502).json({ error: msg });
    }
  });

  app.post("/api/telegram/webhook", async (req, res) => {
    const botToken = getTelegramBotToken();
    if (!botToken) {
      res.status(503).json({ ok: false });
      return;
    }
    const expectedSecret = getTelegramWebhookSecret(botToken);
    const providedSecret = String(req.headers["x-telegram-bot-api-secret-token"] || "").trim();
    const expectedBuf = Buffer.from(expectedSecret);
    const providedBuf = Buffer.from(providedSecret);
    if (
      !providedSecret ||
      expectedBuf.length !== providedBuf.length ||
      !crypto.timingSafeEqual(expectedBuf, providedBuf)
    ) {
      res.status(401).json({ ok: false });
      return;
    }

    res.status(200).json({ ok: true });
    const update = req.body as TelegramUpdate;
    const webhookAppBaseUrl = resolveAppPublicBaseUrl(req);
    maybeTriggerScheduledTelegramDigests(webhookAppBaseUrl);
    void processTelegramUpdate(botToken, update, webhookAppBaseUrl).catch((err) => {
      console.warn("[Telegram] Webhook async processing error:", err);
    });
  });

  app.post("/api/export-clean-source", (req, res) => {
    const session = requireAppSession(req, res);
    if (!session) return;
    try {
      const { keepAuthorCredit } = (req.body || {}) as { keepAuthorCredit?: boolean };
      const result = buildCleanRawSourceZip(__dirname, {
        keepAuthorCredit: Boolean(keepAuthorCredit),
      });
      res.setHeader("Content-Type", "application/zip");
      res.setHeader("Content-Disposition", `attachment; filename="${result.fileName}"`);
      res.setHeader("X-Export-File-Count", String(result.fileCount));
      res.setHeader("X-Export-Sanitized", "true");
      res.setHeader("Cache-Control", "no-store");
      res.status(200).send(result.zipBuffer);
    } catch (err: unknown) {
      const msg =
        err instanceof Error ? err.message : "Không thể đóng gói mã nguồn thô để chia sẻ.";
      res.status(500).json({ error: msg });
    }
  });

  const distDir = path.resolve(__dirname, "dist");
  const distIndexHtml = path.join(distDir, "index.html");
  const publicDir = path.resolve(__dirname, "public");

  const getMaxMtimeInTree = (targetPath: string): number => {
    try {
      const st = fs.statSync(targetPath);
      if (!st.isDirectory()) return st.mtimeMs;
      let maxMs = st.mtimeMs;
      for (const entry of fs.readdirSync(targetPath, { withFileTypes: true })) {
        if (
          entry.name === "node_modules" ||
          entry.name === ".git" ||
          entry.name === "dist" ||
          entry.name === "aistudio"
        ) {
          continue;
        }
        const childMs = getMaxMtimeInTree(path.join(targetPath, entry.name));
        if (childMs > maxMs) maxMs = childMs;
      }
      return maxMs;
    } catch {
      return 0;
    }
  };

  let cachedFreshCheckAt = 0;
  let cachedDistIsFresh = false;
  const isDistFresh = (): boolean => {
    const now = Date.now();
    if (now - cachedFreshCheckAt < 2000) return cachedDistIsFresh;
    cachedFreshCheckAt = now;
    try {
      if (!fs.existsSync(distIndexHtml)) {
        cachedDistIsFresh = false;
        return false;
      }
      const distMs = fs.statSync(distIndexHtml).mtimeMs;
      const latestSrcMs = Math.max(
        getMaxMtimeInTree(path.resolve(__dirname, "src")),
        getMaxMtimeInTree(path.resolve(__dirname, "index.html")),
        getMaxMtimeInTree(path.resolve(__dirname, "vite.config.ts")),
        getMaxMtimeInTree(publicDir)
      );
      cachedDistIsFresh = distMs >= latestSrcMs;
    } catch {
      cachedDistIsFresh = false;
    }
    return cachedDistIsFresh;
  };

  const setHtmlNoStoreHeaders = (res: express.Response) => {
    res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate");
    res.setHeader("Pragma", "no-cache");
  };

  const isCompiledAssetRequest = (reqPath: string): boolean =>
    reqPath.startsWith("/assets/") ||
    /\.(?:js|mjs|css|map|woff2?)$/i.test(reqPath);

  const distFileExists = (reqPath: string): boolean => {
    const cleanRel = reqPath.replace(/^\/+/, "");
    if (!cleanRel) return false;
    const candidate = path.resolve(distDir, cleanRel);
    if (!candidate.startsWith(distDir + path.sep)) return false;
    try {
      return fs.existsSync(candidate) && fs.statSync(candidate).isFile();
    } catch {
      return false;
    }
  };

  const publicFileExists = (reqPath: string): boolean => {
    const cleanRel = reqPath.replace(/^\/+/, "");
    if (!cleanRel) return false;
    const candidate = path.resolve(publicDir, cleanRel);
    if (!candidate.startsWith(publicDir + path.sep)) return false;
    try {
      return fs.existsSync(candidate) && fs.statSync(candidate).isFile();
    } catch {
      return false;
    }
  };

  const distStatic = express.static(distDir, {
    index: false,
    setHeaders: (res, filePath) => {
      if (
        filePath.endsWith(".html") ||
        filePath.endsWith(`${path.sep}sw.js`) ||
        filePath.endsWith(`${path.sep}registerSW.js`) ||
        filePath.endsWith(".webmanifest")
      ) {
        setHtmlNoStoreHeaders(res);
      } else if (
        filePath.includes(`${path.sep}assets${path.sep}`) ||
        filePath.includes(`${path.sep}fonts${path.sep}`)
      ) {
        res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
      } else {
        res.setHeader("Cache-Control", "public, max-age=86400");
      }
    },
  });

  if (!isProd) {
    // Prevent Workbox SW registration / precache bursts inside dev preview
    app.get(["/registerSW.js", "/sw.js"], (_req, res) => {
      res.type("application/javascript");
      res.setHeader("Cache-Control", "no-store");
      res.send("/* service worker disabled in dev preview */");
    });

    const disableHmr = process.env.DISABLE_HMR === "true";
    let viteInstancePromise: Promise<import("vite").ViteDevServer> | null = null;
    const getViteMiddlewares = async () => {
      if (!viteInstancePromise) {
        viteInstancePromise = (async () => {
          const { createServer: createViteServer } = await import("vite");
          return await createViteServer({
            server: {
              middlewareMode: true,
              hmr: disableHmr ? false : { server: httpServer },
              ws: disableHmr ? false : { server: httpServer },
            },
            appType: "spa",
          });
        })();
      }
      return (await viteInstancePromise).middlewares;
    };

    // Always serve existing compiled /assets/* from dist/ so an already-loaded browser tab
    // never receives text/html from Vite's SPA fallback when a rebuild/edit happens mid-session.
    app.use(async (req, res, next) => {
      if (req.path.startsWith("/api/")) return next();

      if (
        (req.method === "GET" || req.method === "HEAD") &&
        req.path.startsWith("/assets/")
      ) {
        if (distFileExists(req.path)) {
          return distStatic(req, res, next);
        }
        if (publicFileExists(req.path)) {
          return express.static(publicDir, { index: false })(req, res, next);
        }
        res.setHeader("Cache-Control", "no-store");
        return res.status(404).type("text/plain").send("Asset not found");
      }

      if (isDistFresh()) {
        return distStatic(req, res, () => {
          if ((req.method === "GET" || req.method === "HEAD") && !path.extname(req.path)) {
            setHtmlNoStoreHeaders(res);
            return res.sendFile(distIndexHtml);
          }
          if (isCompiledAssetRequest(req.path)) {
            res.setHeader("Cache-Control", "no-store");
            return res.status(404).type("text/plain").send("Asset not found");
          }
          return next();
        });
      }

      const middlewares = await getViteMiddlewares();
      return middlewares(req, res, next);
    });
  } else {
    if (fs.existsSync(distDir)) {
      app.use(distStatic);
      app.get("*", (req, res) => {
        if (isCompiledAssetRequest(req.path)) {
          res.setHeader("Cache-Control", "no-store");
          res.status(404).type("text/plain").send("Asset not found");
          return;
        }
        setHtmlNoStoreHeaders(res);
        res.sendFile(distIndexHtml);
      });
    }
  }

  httpServer.on("error", (err) => {
    console.error("[Server] HTTP server error:", err);
  });

  const scheduleTelegramPoll = () => {
    setTimeout(async () => {
      try {
        if (getTelegramBotToken()) {
          await syncTelegramUpdates();
        }
      } catch {
        // Non-fatal; retry on next poll interval
      } finally {
        scheduleTelegramPoll();
      }
    }, 5000);
  };

  const runScheduledTelegramDigestOnce = async () => {
    try {
      const botToken = getTelegramBotToken();
      if (botToken) {
        await ensurePairedChatsHydratedFromFirestore();
        await dispatchMorningDigestToChats({ botToken, forceTestNow: false });
        await dispatchPeriodicReportsToChats({ botToken });
      }
    } catch {
      // Non-fatal; retry next minute
    }
  };

  const scheduleMorningDigestCheck = () => {
    setTimeout(async () => {
      try {
        await runScheduledTelegramDigestOnce();
      } finally {
        scheduleMorningDigestCheck();
      }
    }, 60_000);
  };

  httpServer.listen(PORT, "0.0.0.0", () => {
    console.log(`Server listening on http://0.0.0.0:${PORT}`);
    if (getTelegramBotToken()) {
      setTimeout(() => {
        scheduleTelegramPoll();
      }, 2500);
      setTimeout(() => {
        void runScheduledTelegramDigestOnce().finally(() => {
          scheduleMorningDigestCheck();
        });
      }, 3000);
    }
  });
}

process.on("unhandledRejection", (reason) => {
  console.warn("[Server] Unhandled promise rejection:", reason);
});

startServer().catch((err) => {
  console.error("[Server] Fatal startup error:", err);
  process.exit(1);
});
