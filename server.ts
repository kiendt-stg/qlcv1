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

async function startServer() {
  const app = express();
  const httpServer = http.createServer(app);
  app.use(express.json({ limit: "10mb" }));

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

      const { dataUrl, mimeType } = (req.body || {}) as {
        dataUrl?: string;
        mimeType?: string;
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

      const response = await ai.models.generateContent({
        model: "gemini-4-hydrogen",
        contents: {
          parts: [
            {
              inlineData: {
                mimeType: normalizedMime,
                data: parsed.base64Data,
              },
            },
            {
              text: "Hãy trích xuất Tên khách hàng và Mã số thuế (hoặc CCCD/CMND) trong ảnh. Lưu ý: tên khách hàng trên chứng từ có thể ghi dưới nhãn 'Khách hàng', 'Tên khách hàng', 'Đơn vị mua hàng', 'Đơn vị bán hàng', 'Tên doanh nghiệp', 'Hộ kinh doanh', 'Người nộp tiền', 'Đơn vị trả tiền', 'Đơn vị thụ hưởng', 'Bên A', 'Bên B', 'Họ và tên'...",
            },
          ],
        },
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          systemInstruction:
            "Bạn là trợ lý trích xuất dữ liệu chứng từ kế toán, hóa đơn và viễn thông VNPT tại Việt Nam.\n" +
            "Nhiệm vụ: Đọc ảnh (Hóa đơn GTGT/bán hàng, Giấy chứng nhận ĐKKD, CCCD/CMND, Ủy nhiệm chi/Giấy chuyển tiền, Hợp đồng, Phiếu thu/chi) và trích xuất Tên + Mã số thuế/CCCD.\n" +
            "Quy tắc nhận diện nhãn khách hàng:\n" +
            "- Tên tổ chức/cá nhân và MST có thể xuất hiện dưới BẤT KỲ nhãn nào sau đây: 'Khách hàng', 'Tên khách hàng', 'Đơn vị mua hàng', 'Người mua hàng', 'Đơn vị bán hàng', 'Người bán hàng', 'Tên doanh nghiệp', 'Tên công ty', 'Tên cơ sở', 'Hộ kinh doanh', 'Người nộp tiền', 'Đơn vị trả tiền', 'Đơn vị thụ hưởng', 'Người nhận', 'Chủ tài khoản', 'Bên A', 'Bên B', 'Họ và tên'.\n" +
            "- Với taxId: Lấy Mã số thuế (10 chữ số hoặc 13 chữ số dạng XXXXXXXXXX-XXX, bỏ tiền tố 'MST:'), hoặc số CCCD (12 số) / CMND (9 số) nếu là cá nhân.\n" +
            "- Nếu chứng từ chỉ có 1 tổ chức/cá nhân (hoặc 1 bên là VNPT / Viễn thông Cần Thơ / Tập đoàn Bưu chính Viễn thông Việt Nam và bên kia là đối tác/khách hàng), hãy đặt thông tin đối tác/khách hàng đó vào customerName và taxId chính.\n" +
            "- Nếu chứng từ có nhiều bên (ví dụ có cả 'Đơn vị bán hàng' và 'Đơn vị mua hàng', hoặc 'Người chuyển' và 'Người nhận'), hãy liệt kê các bên tìm thấy (không phải chuỗi rỗng) vào mảng candidates kèm label rõ ràng (ví dụ: 'Đơn vị mua hàng', 'Đơn vị bán hàng', 'Khách hàng'...), và chọn bên phù hợp nhất làm customerName / taxId chính.\n" +
            "- Tuyệt đối chỉ lấy thông tin đọc được rõ ràng trong ảnh, giữ đúng dấu tiếng Việt, không tự suy đoán. Nếu không thấy trường nào trả về chuỗi rỗng \"\".",
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              customerName: {
                type: Type.STRING,
                description:
                  "Tên khách hàng / đơn vị mua hàng / đơn vị bán hàng / doanh nghiệp / cá nhân chính trích xuất từ ảnh.",
              },
              taxId: {
                type: Type.STRING,
                description:
                  "Mã số thuế (10 hoặc 13 ký tự) hoặc số CCCD/CMND đi kèm với customerName chính.",
              },
              candidates: {
                type: Type.ARRAY,
                description:
                  "Danh sách các bên/đơn vị đọc được trên chứng từ (nếu ảnh có 1 hoặc nhiều bên như Đơn vị mua hàng, Đơn vị bán hàng, Khách hàng...).",
                items: {
                  type: Type.OBJECT,
                  properties: {
                    label: {
                      type: Type.STRING,
                      description:
                        "Nhãn vai trò trên ảnh, ví dụ: Khách hàng, Đơn vị mua hàng, Đơn vị bán hàng, Doanh nghiệp, Cá nhân.",
                    },
                    customerName: {
                      type: Type.STRING,
                      description: "Tên đơn vị / cá nhân tương ứng.",
                    },
                    taxId: {
                      type: Type.STRING,
                      description: "Mã số thuế hoặc CCCD tương ứng (nếu có).",
                    },
                  },
                  required: ["label", "customerName", "taxId"],
                },
              },
            },
            required: ["customerName", "taxId"],
          },
        },
      });

      const rawText = (response.text || "{}").trim();
      let extracted: {
        customerName?: string;
        taxId?: string;
        candidates?: Array<{
          label?: string;
          customerName?: string;
          taxId?: string;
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
          taxId: String(c?.taxId || "").trim(),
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
        String(extracted.taxId || "").trim() || candidates[0]?.taxId || "";

      res.json({
        customerName: primaryName,
        taxId: primaryTax,
        candidates,
      });
    } catch (err: unknown) {
      const message =
        err instanceof Error ? err.message : "Lỗi máy chủ khi đọc ảnh.";
      const lower = message.toLowerCase();
      if (lower.includes("api_key_invalid") || lower.includes("permission_denied")) {
        res.status(403).json({
          error:
            "Khóa Gemini API chưa hợp lệ hoặc chưa được cấp quyền. Vui lòng kiểm tra trong Settings > Secrets.",
        });
        return;
      }
      if (lower.includes("resource_exhausted") || lower.includes("429")) {
        res.status(429).json({
          error:
            "Hệ thống đọc ảnh đang quá tải tạm thời. Vui lòng thử lại sau vài giây.",
        });
        return;
      }
      res.status(500).json({
        error: `Không thể đọc thông tin từ ảnh: ${message}`,
      });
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
