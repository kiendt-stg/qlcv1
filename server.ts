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
  app.use(express.json({ limit: "15mb" }));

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
              text: "Hãy trích xuất chính xác thông tin từ Hóa đơn điện tử Việt Nam (VNPT-Invoice / Thông tư 78): Số hóa đơn, Ký hiệu, Ngày xuất hóa đơn (YYYY-MM-DD), Tên khách hàng / Đơn vị mua hàng, Mã số thuế người mua, Tiền trước thuế (Cộng tiền hàng / Tổng tiền chưa có thuế GTGT), Tổng tiền sau thuế, Mã khách hàng / Mã thanh toán (nếu có) và Tên hàng hóa / dịch vụ chính.",
            },
          ],
        },
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          systemInstruction:
            "Bạn là chuyên gia trích xuất dữ liệu Hóa đơn điện tử (VNPT-Invoice / Nghị định 123 / Thông tư 78) tại Việt Nam.\n" +
            "Quy tắc bắt buộc:\n" +
            "1. invoiceNo: Chỉ lấy phần Số hóa đơn (ví dụ '0001245' hoặc '1245'), bỏ chữ 'Số:' hoặc 'No:'.\n" +
            "2. invoiceDate: Chuyển ngày lập/xuất hóa đơn sang đúng định dạng 'YYYY-MM-DD' (ví dụ 'Ngày 05 tháng 12 năm 2026' -> '2026-12-05').\n" +
            "3. customerName & taxId: PHẢI lấy thông tin của BÊN MUA ('Đơn vị mua hàng', 'Tên đơn vị', 'Họ tên người mua hàng' và 'Mã số thuế' bên mua). TUYỆT ĐỐI KHÔNG lấy tên hoặc MST của Đơn vị bán hàng (như Tập đoàn Bưu chính Viễn thông Việt Nam, VNPT, Viễn thông Cần Thơ, Viễn thông Sóc Trăng...).\n" +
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
        },
      });

      const rawText = (response.text || "{}").trim();
      let extracted: {
        invoiceNo?: string;
        invoiceDate?: string;
        serialNo?: string;
        customerName?: string;
        taxId?: string;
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
        feePreTax: Math.max(0, Math.round(Number(extracted.feePreTax) || 0)),
        totalAfterTax: Math.max(0, Math.round(Number(extracted.totalAfterTax) || 0)),
        serviceDescription: String(extracted.serviceDescription || "").trim(),
        customerCode: String(extracted.customerCode || "").trim(),
      });
    } catch (err: unknown) {
      const message =
        err instanceof Error ? err.message : "Lỗi máy chủ khi đọc hóa đơn PDF.";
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
            "Hệ thống đọc hóa đơn PDF đang quá tải tạm thời. Vui lòng thử lại sau vài giây.",
        });
        return;
      }
      res.status(500).json({
        error: `Không thể đọc hóa đơn PDF: ${message}`,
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
