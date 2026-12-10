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
              text:
                "Hãy phân loại giấy tờ (Giấy chứng nhận ĐKKD / Hộ kinh doanh, CCCD / CMND, Hóa đơn giấy / Hóa đơn GTGT, Ủy nhiệm chi) và trích xuất đầy đủ thông tin khách hàng: Tên đơn vị/cá nhân, Mã số thuế hoặc số CCCD/CMND, Địa chỉ trụ sở/thường trú, Người đại diện theo pháp luật & Chức danh, Số điện thoại, Email; nếu là Hóa đơn giấy thì trích xuất thêm Số hóa đơn, Ngày lập (YYYY-MM-DD), Tiền trước thuế và Tên dịch vụ.",
            },
          ],
        },
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          systemInstruction:
            "Bạn là trợ lý OCR chuyên nghiệp cho nhân viên kinh doanh viễn thông VNPT đi thị trường tại Việt Nam.\n" +
            "Nhiệm vụ: Đọc ảnh chụp trực tiếp từ điện thoại hoặc PDF (Giấy chứng nhận đăng ký doanh nghiệp/Hộ kinh doanh, Căn cước công dân/CCCD/CMND, Hóa đơn giấy/GTGT, Ủy nhiệm chi/Biên lai, Hợp đồng) và trích xuất chính xác dữ liệu chuẩn.\n" +
            "Quy tắc chi tiết:\n" +
            "1. docType:\n" +
            "   - 'DKKD': Giấy chứng nhận đăng ký doanh nghiệp, Giấy chứng nhận đăng ký hộ kinh doanh, Giấy phép kinh doanh.\n" +
            "   - 'CCCD': Thẻ Căn cước / Căn cước công dân / CMND.\n" +
            "   - 'INVOICE': Hóa đơn GTGT, hóa đơn bán hàng, biên lai thu tiền.\n" +
            "   - 'UNC': Ủy nhiệm chi, giấy chuyển tiền ngân hàng.\n" +
            "   - 'OTHER': Loại chứng từ khác.\n" +
            "2. Nếu là DKKD:\n" +
            "   - customerName: Tên doanh nghiệp viết bằng tiếng Việt (hoặc Tên hộ kinh doanh).\n" +
            "   - taxId: Mã số doanh nghiệp / Mã số thuế (10 hoặc 13 chữ số, bỏ 'MST:').\n" +
            "   - address: Địa chỉ trụ sở chính / Địa chỉ kinh doanh đầy đủ.\n" +
            "   - representativeName: Họ và tên Người đại diện theo pháp luật / Chủ hộ kinh doanh.\n" +
            "   - representativeTitle: Chức danh (ví dụ 'Giám đốc', 'Tổng Giám đốc', 'Chủ tịch HĐTV', 'Chủ hộ kinh doanh').\n" +
            "   - representativeIdCard: Số giấy tờ pháp lý cá nhân (CCCD/CMND/Hộ chiếu) của người đại diện in trên ĐKKD (nếu có).\n" +
            "   - representativeIdDate: Ngày cấp CCCD/CMND của người đại diện theo chuẩn YYYY-MM-DD (nếu có).\n" +
            "   - representativeIdPlace: Nơi cấp CCCD/CMND của người đại diện (VD: 'Cục CSQLHC về TTXH', nếu có).\n" +
            "   - phone, email: Lấy nếu có in trên giấy ĐKKD.\n" +
            "3. Nếu là CCCD/CMND hoặc Thẻ Căn cước mẫu 2024:\n" +
            "   - Nếu thấy MẶT TRƯỚC: lấy customerName (Họ và tên), taxId & representativeIdCard (Số định danh cá nhân / Số CCCD 12 số hoặc CMND 9 số), address (Nơi thường trú / Nơi cư trú), representativeName (trùng customerName), representativeTitle ('Cá nhân').\n" +
            "   - Nếu thấy MẶT SAU (hoặc ảnh chụp cả 2 mặt): đọc chính xác Ngày cấp (Date of issue) -> representativeIdDate theo chuẩn YYYY-MM-DD, và Cơ quan cấp -> representativeIdPlace (chuẩn hóa về 'Cục CSQLHC về TTXH', 'Bộ Công an', hoặc 'Cục Cảnh sát ĐKQL cư trú và DLQG về dân cư' theo đúng dòng chữ in trên thẻ). Có thể đọc địa chỉ nơi cư trú ở mặt sau Thẻ Căn cước 2024 nếu in rõ.\n" +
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
        },
      });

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
              text: "Hãy trích xuất chính xác thông tin từ Hóa đơn điện tử Việt Nam (VNPT-Invoice / Thông tư 78): Số hóa đơn, Ký hiệu, Ngày xuất hóa đơn (YYYY-MM-DD), Tên khách hàng / Đơn vị mua hàng, Mã số thuế người mua, Địa chỉ người mua, Số điện thoại / Email người mua (nếu có), Tiền trước thuế (Cộng tiền hàng / Tổng tiền chưa có thuế GTGT), Tổng tiền sau thuế, Mã khách hàng / Mã thanh toán (nếu có) và Tên hàng hóa / dịch vụ chính.",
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
        },
      });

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
