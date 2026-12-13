import "dotenv/config";
import express from "express";
import fs from "fs";
import http from "http";
import path from "path";
import { fileURLToPath } from "url";
import { GoogleGenAI, ThinkingLevel, Type } from "@google/genai";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const isProd = process.env.NODE_ENV === "production";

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
  }
) {
  const attempts: Array<{ model: string; useThinking: boolean; delayBeforeMs: number; timeoutMs: number }> = [
    { model: "gemini-4-hydrogen", useThinking: true, delayBeforeMs: 0, timeoutMs: 11000 },
    { model: "gemini-3.5-flash-lite", useThinking: false, delayBeforeMs: 250, timeoutMs: 14000 },
    { model: "gemini-4-hydrogen", useThinking: true, delayBeforeMs: 700, timeoutMs: 12000 },
    { model: "gemini-3.5-flash-lite", useThinking: false, delayBeforeMs: 1200, timeoutMs: 15000 },
  ];

  let lastErr: unknown = null;
  for (const attempt of attempts) {
    if (attempt.delayBeforeMs > 0) {
      await waitMs(attempt.delayBeforeMs);
    }
    try {
      return await runWithTimeout(
        ai.models.generateContent({
          model: attempt.model,
          contents,
          config: attempt.useThinking
            ? {
                ...baseConfig,
                thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
              }
            : baseConfig,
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

  const taxLookupServerCache = new Map<
    string,
    { expiresAt: number; payload: Record<string, unknown> }
  >();

  app.post("/api/tax-lookup", async (req, res) => {
    try {
      const rawTax = String((req.body as { taxId?: string } | undefined)?.taxId || "").trim();
      const stripped = rawTax
        .replace(/^mst[:\s]*/i, "")
        .replace(/\s+/g, "");

      let normalizedTax = stripped;
      if (/^\d{13}$/.test(stripped)) {
        normalizedTax = `${stripped.slice(0, 10)}-${stripped.slice(10)}`;
      }

      if (!/^\d{10}(?:-\d{3})?$/.test(normalizedTax)) {
        if (/^\d{12}$/.test(stripped)) {
          res.status(400).json({
            error:
              "Số có 12 chữ số là CCCD cá nhân. Tra cứu online chỉ hỗ trợ Mã số thuế doanh nghiệp (10 số hoặc 13 số dạng xxxxxxxxxx-xxx).",
          });
          return;
        }
        res.status(400).json({
          error:
            "Mã số thuế không hợp lệ. Vui lòng nhập đúng 10 chữ số (hoặc 13 số cho chi nhánh).",
        });
        return;
      }

      const cleanCompanyName = (name: string) =>
        name
          .replace(/\s*\(Loại hình:[^)]*\)\s*$/i, "")
          .replace(/\s+/g, " ")
          .trim();

      const cachedHit = taxLookupServerCache.get(normalizedTax);
      if (cachedHit && cachedHit.expiresAt > Date.now()) {
        res.json(cachedHit.payload);
        return;
      }

      // 1. Primary: Official VietQR / GDT Business Registry API (fast, no API key required)
      try {
        const vietQrResp = await fetch(
          `https://api.vietqr.io/v2/business/${encodeURIComponent(normalizedTax)}`,
          {
            method: "GET",
            headers: { Accept: "application/json" },
            signal: AbortSignal.timeout(6500),
          }
        );

        if (vietQrResp.ok) {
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
              updatedAt?: string;
            };
          } | null;

          if (body?.code === "00" && body.data?.name) {
            const okPayload = {
              found: true,
              taxId: String(body.data.id || normalizedTax).trim(),
              customerName: cleanCompanyName(String(body.data.name || "")),
              shortName: String(body.data.shortName || "").trim(),
              internationalName: String(body.data.internationalName || "").trim(),
              address: String(body.data.address || "").trim(),
              representativeName: "",
              businessLicenseNo: String(body.data.id || normalizedTax).trim(),
              status: String(body.data.status || "").trim(),
              source: "Cổng thông tin ĐKDN / Tổng cục Thuế",
              sourceUrl: body.metadata?.source || "https://www.gdt.gov.vn",
            };
            taxLookupServerCache.set(normalizedTax, {
              expiresAt: Date.now() + 6 * 60 * 60 * 1000,
              payload: okPayload,
            });
            res.json(okPayload);
            return;
          }
        }
      } catch (err) {
        console.warn("[TaxLookup] VietQR primary lookup failed:", err);
      }

      // 2. Fallback: Gemini + Google Search Grounding (masothue / tracuuthue / dichvucong)
      const ai = getGeminiClient();
      if (ai) {
        const searchPrompt =
          `Tra cứu thông tin doanh nghiệp / hộ kinh doanh tại Việt Nam có Mã số thuế "${normalizedTax}" trên các trang công khai (tracuunnt.gdt.gov.vn, masothue.com, thuvienphapluat.vn, hosocongty.vn).\n` +
          `Chỉ trả về đúng 1 JSON object hợp lệ (không thêm giải thích ngoài JSON) với các trường:\n` +
          `{\n` +
          `  "found": true/false,\n` +
          `  "customerName": "Tên công ty viết bằng tiếng Việt đầy đủ",\n` +
          `  "address": "Địa chỉ trụ sở chính đầy đủ",\n` +
          `  "representativeName": "Tên người đại diện theo pháp luật nếu tìm thấy hoặc chuỗi rỗng",\n` +
          `  "status": "Tình trạng hoạt động nếu có hoặc chuỗi rỗng"\n` +
          `}\n` +
          `Nếu không tìm thấy thông tin chính xác cho đúng MST ${normalizedTax}, đặt "found": false.`;

        for (const model of ["gemini-4-hydrogen", "gemini-3.5-flash-lite"]) {
          try {
            const aiResp = await ai.models.generateContent({
              model,
              contents: searchPrompt,
              config: {
                tools: [{ googleSearch: {} }],
              },
            });

            const text = String(aiResp.text || "").trim();
            const jsonMatch = /\{[\s\S]*\}/.exec(text);
            if (jsonMatch) {
              const parsed = JSON.parse(jsonMatch[0]) as {
                found?: boolean;
                customerName?: string;
                address?: string;
                representativeName?: string;
                status?: string;
              };
              const foundName = cleanCompanyName(String(parsed.customerName || ""));
              if (parsed.found !== false && foundName) {
                const chunks = aiResp.candidates?.[0]?.groundingMetadata?.groundingChunks as
                  | Array<{ web?: { uri?: string; title?: string } }>
                  | undefined;
                const firstWeb = chunks?.find((c) => c.web?.uri)?.web;
                const okPayload = {
                  found: true,
                  taxId: normalizedTax,
                  customerName: foundName,
                  shortName: "",
                  internationalName: "",
                  address: String(parsed.address || "").trim(),
                  representativeName: String(parsed.representativeName || "").trim(),
                  businessLicenseNo: normalizedTax,
                  status: String(parsed.status || "").trim(),
                  source: firstWeb?.title || "Tra cứu trực tuyến (Google Search)",
                  sourceUrl: firstWeb?.uri || "",
                };
                taxLookupServerCache.set(normalizedTax, {
                  expiresAt: Date.now() + 6 * 60 * 60 * 1000,
                  payload: okPayload,
                });
                res.json(okPayload);
                return;
              }
            }
            break;
          } catch (err) {
            if (!isRetryableGeminiError(err)) {
              break;
            }
          }
        }
      }

      res.status(404).json({
        found: false,
        error: `Không tìm thấy doanh nghiệp mang MST ${normalizedTax} trên hệ thống thuế công khai.`,
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Lỗi máy chủ khi tra cứu MST.";
      res.status(500).json({ error: `Không thể tra cứu MST: ${msg}` });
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
          quotePackagesSummary?: Array<{
            quoteName?: string;
            serviceName?: string;
            packageName?: string;
            cycleMonths?: number;
            feePreTax?: number;
            equipmentFee?: number;
            equipmentQty?: number;
          }>;
        };

      const cleanMsg = String(messageText || "").trim().slice(0, 15000);
      const parsedImg = dataUrl ? parseDataUrl(dataUrl, mimeType || "image/jpeg") : null;

      if (!cleanMsg && (!parsedImg || !parsedImg.base64Data)) {
        res.status(400).json({
          error: "Vui lòng dán nội dung tin nhắn Zalo hoặc chọn ảnh chụp tin nhắn để AI phân tích.",
        });
        return;
      }

      const cleanServices = Array.isArray(availableServices)
        ? availableServices.map((s) => String(s || "").trim()).filter(Boolean).slice(0, 80)
        : [];
      const cleanQuotes = Array.isArray(quotePackagesSummary)
        ? quotePackagesSummary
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

      parts.push({
        text:
          `Hãy đọc kỹ tin nhắn Zalo của khách hàng dưới đây và bóc tách chính xác các thông tin để lập công việc & hợp đồng VNPT.\n` +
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
          (cleanMsg ? `\nNội dung tin nhắn Zalo:\n---\n${cleanMsg}\n---` : "\nHãy đọc nội dung từ ảnh chụp tin nhắn Zalo đính kèm."),
      });

      const response = await generateOcrWithFallback(
        ai,
        { parts },
        {
          systemInstruction:
            "Bạn là trợ lý kinh doanh AI chuyên nghiệp cho nhân viên VNPT tại Việt Nam.\n" +
            "Nhiệm vụ: Bóc tách tin nhắn Zalo khách hàng gửi (văn bản hoặc ảnh chụp màn hình Zalo) thành dữ liệu chuẩn để tìm khách hàng/tra MST và tạo công việc + hợp đồng VNPT.\n" +
            "Quy tắc bắt buộc:\n" +
            "1. taxId: Trích xuất Mã số thuế doanh nghiệp (10 số hoặc 13 số dạng xxxxxxxxxx-xxx) hoặc số CCCD (12 số). Bỏ chữ 'MST:', 'CCCD:' và dấu cách thừa.\n" +
            "2. services & serviceName: Khớp đúng nhất với danh sách dịch vụ hệ thống cung cấp (VD: 'VNPT-CA (Chữ ký số)', 'VNPT-Invoice (Hóa đơn điện tử)', 'VNPT-BHXH (Bảo hiểm xã hội)', 'VNPT-SmartCA (Ký số từ xa)', 'Biên lai điện tử', 'Học bạ điện tử'...). Viết hoa/chuẩn theo danh sách nếu có.\n" +
            "3. registrationType: Chọn 'RENEW' nếu tin nhắn nói gia hạn / nối hạn / đóng tiếp / sắp hết hạn / nâng cấp tiếp; chọn 'NEW' nếu cấp mới / đăng ký mới / làm mới / lần đầu / chưa rõ.\n" +
            "4. packageName & matchedQuotePackageName: Ghi tên gói cước khách chọn (VD: 'CA 3 năm + Token', 'HĐĐT 1.000 số', 'SmartCA cá nhân 12 tháng'). Nếu khớp với 1 gói trong Danh sách gói cước từ Báo giá, điền đúng tên gói đó vào matchedQuotePackageName và lấy chu kỳ/đơn giá tương ứng.\n" +
            "5. cycleMonths: Số tháng chu kỳ (1 năm = 12, 2 năm = 24, 3 năm = 36, 4 năm = 48, 6 tháng = 6; gói bán theo số lượng hóa đơn/biên lai không theo tháng để 0).\n" +
            "6. serviceQty: Số lượng dịch vụ (mặc định 1).\n" +
            "7. feePreTax, equipmentFee, equipmentQty: Nếu tin nhắn ghi rõ số tiền trước thuế hoặc khớp từ Báo giá thì điền số nguyên VNĐ, nếu không rõ để 0.\n" +
            "8. Thông tin khách hàng có trong tin nhắn (không tự bịa nếu tin nhắn không có): customerName, customerAddress, representativeName, representativeTitle, representativeIdCard, phone, email, handoverContactName, handoverContactPhone, note.\n" +
            "9. summaryNote: Tóm tắt ngắn gọn 1 câu những gì đã nhận diện được từ tin nhắn.",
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
        }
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
      });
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
            "3. zaloQuoteMessage: Tin nhắn báo giá chuyên nghiệp, trình bày đẹp bằng text thuần sẵn sàng copy gửi Zalo cho khách (gồm bảng kê phương án, đơn giá trước thuế, VAT 8%, tổng thanh toán, hồ sơ cần chuẩn bị).",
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

      const rawSlots = Array.isArray(slots) ? slots.slice(0, 320) : [];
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
        docKind === "HANDOVER"
          ? "Biên bản bàn giao / nghiệm thu"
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
            "   - `detectedDocKind`: Trả đúng 1 trong 3 mã `'CONTRACT'`, `'HANDOVER'`, `'APPENDIX'`.\n" +
            "   - `suggestedTemplateName`: Đặt tên mẫu hợp đồng gọn đẹp bằng tiếng Việt (VD: `Mẫu Hợp đồng VNPT-CA (Chuẩn biến trộn)` hoặc `Biên bản bàn giao Hóa đơn điện tử`).\n" +
            "   - `templateSummary`: 1-2 câu tiếng Việt tóm tắt dạng tài liệu (mẫu trống hay hợp đồng đã điền), dịch vụ nhận diện và số biến đã tách.",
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
        }
      );

      const rawText = (response.text || "{}").trim();
      let parsed: {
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
      } = {};
      try {
        parsed = JSON.parse(rawText) as typeof parsed;
      } catch {
        parsed = {};
      }

      const rawKind = String(parsed.detectedDocKind || docKind || "CONTRACT")
        .trim()
        .toUpperCase();
      const detectedDocKind: "CONTRACT" | "HANDOVER" | "APPENDIX" =
        rawKind === "HANDOVER"
          ? "HANDOVER"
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

  if (!isProd) {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        ws: { server: httpServer },
      },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, "dist");
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get("*", (_req, res) => {
        res.sendFile(path.join(distDir, "index.html"));
      });
    }
  }

  httpServer.listen(PORT, "0.0.0.0", () => {
    console.log(`Server listening on http://0.0.0.0:${PORT}`);
  });
}

void startServer();
