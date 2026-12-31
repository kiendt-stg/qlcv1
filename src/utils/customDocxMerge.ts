import PizZip from 'pizzip';
import Docxtemplater from 'docxtemplater';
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
} from 'docx';
import { ContractRecord, UserProfile } from '../types';
import {
  computeRecordMetrics,
  computeRenewalInfo,
  formatDateVN,
  formatQtyVN,
  formatVND,
  getDefaultTaxRatePct,
  normalizeUnitHeader,
  numberToVietnameseCurrencyWords,
  parseRecordServices,
  parseVnIntegerInput,
} from './formatters';
import { sanitizeVietQrText, SHB_BANK_QR_CONFIG } from './vietqr';
import type { WordExportFormValues, WordTemplateKind } from './docxExport';
import { buildGeneratedDocxFileName } from './generatedContractStore';

import { buildWordMergeData } from './wordMergeData';
export { buildWordMergeData };
export { WORD_MERGE_TAG_GROUPS, ALL_KNOWN_MERGE_TAGS } from './wordTemplateStore';
export type { WordMergeTagItem, WordMergeTagGroup } from './wordTemplateStore';

function formatNumberNoUnit(n: number): string {
  return new Intl.NumberFormat('vi-VN').format(Math.round(n || 0));
}

function extractTagsFromXmlParts(zip: PizZip): {
  singleTags: string[];
  doubleTags: string[];
} {
  const xmlFiles = Object.keys(zip.files).filter(
    (name) =>
      !zip.files[name].dir &&
      /^word\/(document|header\d+|footer\d+)\.xml$/i.test(name)
  );
  const singleSet = new Set<string>();
  const doubleSet = new Set<string>();

  for (const fileName of xmlFiles) {
    const xml = zip.file(fileName)?.asText() || '';
    const paragraphs = xml.split(/<\/w:p>/i);
    for (const para of paragraphs) {
      const plain = para.replace(/<[^>]+>/g, '');
      const dblMatches = plain.match(/\{\{([#/]?[a-zA-Z0-9_.-]+)\}\}/g) || [];
      for (const m of dblMatches) {
        const cleanTag = m.slice(2, -2).trim().replace(/^[#/]/, '');
        if (cleanTag) doubleSet.add(cleanTag);
      }
      const withoutDouble = plain.replace(/\{\{[^}]+\}\}/g, '');
      const sglMatches = withoutDouble.match(/\{([#/]?[a-zA-Z0-9_.-]+)\}/g) || [];
      for (const m of sglMatches) {
        const cleanTag = m.slice(1, -1).trim().replace(/^[#/]/, '');
        if (cleanTag) singleSet.add(cleanTag);
      }
    }
  }

  return {
    singleTags: Array.from(singleSet),
    doubleTags: Array.from(doubleSet),
  };
}

function formatDocxTemplateError(err: unknown): string {
  const e = err as {
    message?: string;
    properties?: { errors?: Array<{ properties?: { explanation?: string; xtag?: string } }> };
  };
  const nested = e?.properties?.errors?.[0]?.properties;
  if (nested?.explanation) {
    return `Lỗi cú pháp biến trong file Word${nested.xtag ? ` gần "${nested.xtag}"` : ''}: ${nested.explanation}`;
  }
  return e?.message || 'File Word (.docx) bị lỗi cấu trúc XML hoặc ngoặc { } chưa đóng đúng.';
}

export function inspectDocxTemplate(arrayBuffer: ArrayBuffer): {
  detectedTags: string[];
  delimiterMode: 'single' | 'double' | 'none';
} {
  let zip: PizZip;
  try {
    zip = new PizZip(arrayBuffer);
  } catch {
    throw new Error('Không thể đọc file. Vui lòng chọn đúng file Word đuôi .docx.');
  }

  if (!zip.file('word/document.xml')) {
    throw new Error('File tải lên không đúng chuẩn Microsoft Word (.docx).');
  }

  const { singleTags, doubleTags } = extractTagsFromXmlParts(zip);
  const delimiterMode: 'single' | 'double' | 'none' =
    doubleTags.length > 0 ? 'double' : singleTags.length > 0 ? 'single' : 'none';
  const detectedTags = delimiterMode === 'double' ? doubleTags : singleTags;

  if (delimiterMode !== 'none') {
    try {
      new Docxtemplater(zip, {
        paragraphLoop: true,
        linebreaks: true,
        delimiters:
          delimiterMode === 'double'
            ? { start: '{{', end: '}}' }
            : { start: '{', end: '}' },
        nullGetter: () => '',
      });
    } catch (err) {
      throw new Error(formatDocxTemplateError(err));
    }
  }

  return { detectedTags, delimiterMode };
}


export async function mergeCustomDocxTemplate(
  arrayBuffer: ArrayBuffer,
  record: ContractRecord,
  profile: UserProfile,
  username: string,
  form: WordExportFormValues,
  _templateName?: string,
  extraVars?: Record<string, string>
): Promise<{ blob: Blob; fileName: string }> {
  const { delimiterMode } = inspectDocxTemplate(arrayBuffer);
  const zip = new PizZip(arrayBuffer);
  const data = buildWordMergeData(record, profile, username, form, extraVars);

  let blob: Blob;
  if (delimiterMode === 'none') {
    blob = zip.generate({
      type: 'blob',
      mimeType:
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    });
  } else {
    try {
      const doc = new Docxtemplater(zip, {
        paragraphLoop: true,
        linebreaks: true,
        delimiters:
          delimiterMode === 'double'
            ? { start: '{{', end: '}}' }
            : { start: '{', end: '}' },
        nullGetter: () => '',
      });
      doc.render(data);
      blob = doc.getZip().generate({
        type: 'blob',
        mimeType:
          'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      });
    } catch (err) {
      throw new Error(formatDocxTemplateError(err));
    }
  }

  return {
    blob,
    fileName: buildGeneratedDocxFileName(
      form.documentDateISO || record.contractDate,
      form.customerName || record.customerName,
      form.templateKind
    ),
  };
}

export async function generateStarterPlaceholderDocx(
  serviceLabel = 'Dịch vụ VNPT',
  docKind: WordTemplateKind = 'CONTRACT'
): Promise<{ blob: Blob; fileName: string }> {
  const mk = (
    text: string,
    opts?: { bold?: boolean; italic?: boolean; center?: boolean; right?: boolean; size?: number; after?: number; color?: string }
  ) =>
    new Paragraph({
      alignment: opts?.center
        ? AlignmentType.CENTER
        : opts?.right
        ? AlignmentType.RIGHT
        : AlignmentType.LEFT,
      spacing: { after: opts?.after ?? 90, line: 276 },
      children: [
        new TextRun({
          text,
          font: 'Times New Roman',
          size: opts?.size ?? 24,
          bold: Boolean(opts?.bold),
          italics: Boolean(opts?.italic),
          color: opts?.color || '0F172A',
        }),
      ],
    });

  const noBorders = {
    top: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
    bottom: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
    left: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
    right: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
  };
  const gridBorders = {
    top: { style: BorderStyle.SINGLE, size: 4, color: '94A3B8' },
    bottom: { style: BorderStyle.SINGLE, size: 4, color: '94A3B8' },
    left: { style: BorderStyle.SINGLE, size: 4, color: '94A3B8' },
    right: { style: BorderStyle.SINGLE, size: 4, color: '94A3B8' },
  };

  const makeHeaderTable = () =>
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      layout: TableLayoutType.FIXED,
      rows: [
        new TableRow({
          children: [
            new TableCell({
              width: { size: 46, type: WidthType.PERCENTAGE },
              borders: noBorders,
              children: [
                mk('{don_vi}', { bold: true, center: true, size: 22, after: 40 }),
                mk('{noi_lam_viec}', { center: true, size: 20, after: 40 }),
                mk('Số: {so_van_ban}', { center: true, italic: true, size: 22, after: 40 }),
              ],
            }),
            new TableCell({
              width: { size: 54, type: WidthType.PERCENTAGE },
              borders: noBorders,
              children: [
                mk('CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM', { bold: true, center: true, size: 22, after: 40 }),
                mk('Độc lập - Tự do - Hạnh phúc', { bold: true, center: true, size: 22, after: 40 }),
                mk('————— oOo —————', { center: true, size: 20, after: 40 }),
                mk('{ngay_thang_nam}', { center: true, italic: true, size: 22, after: 40 }),
              ],
            }),
          ],
        }),
      ],
    });

  const makeSignatureTable = (leftRole: string, rightRole: string, leftVar = '{nguoi_dai_dien}', rightVar = '{nguoi_ky_b}') =>
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      layout: TableLayoutType.FIXED,
      rows: [
        new TableRow({
          children: [
            new TableCell({
              width: { size: 50, type: WidthType.PERCENTAGE },
              borders: noBorders,
              children: [
                mk(leftRole, { bold: true, center: true, size: 24, after: 40 }),
                mk('(Ký, ghi rõ họ tên và đóng dấu)', { italic: true, center: true, size: 20, after: 650 }),
                mk(leftVar, { bold: true, center: true, size: 24, after: 40 }),
              ],
            }),
            new TableCell({
              width: { size: 50, type: WidthType.PERCENTAGE },
              borders: noBorders,
              children: [
                mk(rightRole, { bold: true, center: true, size: 24, after: 40 }),
                mk('(Ký, ghi rõ họ tên và đóng dấu)', { italic: true, center: true, size: 20, after: 650 }),
                mk(rightVar, { bold: true, center: true, size: 24, after: 40 }),
              ],
            }),
          ],
        }),
      ],
    });

  const makeCell = (text: string, opts?: { header?: boolean; center?: boolean; right?: boolean; width?: number }) =>
    new TableCell({
      width: opts?.width ? { size: opts.width, type: WidthType.PERCENTAGE } : undefined,
      borders: gridBorders,
      shading: opts?.header ? { fill: 'EFF6FF', type: ShadingType.CLEAR, color: 'auto' } : undefined,
      margins: { top: 80, bottom: 80, left: 100, right: 100 },
      children: [mk(text, { bold: Boolean(opts?.header), center: opts?.center, right: opts?.right, size: 22, after: 0 })],
    });

  const svcUpper = (serviceLabel || 'DỊCH VỤ VNPT').toUpperCase();
  const bodyChildren: Array<Paragraph | Table> = [makeHeaderTable(), mk('', { after: 120 })];

  if (docKind === 'HANDOVER') {
    bodyChildren.push(
      mk(`BIÊN BẢN BÀN GIAO & NGHIỆM THU DỊCH VỤ ${svcUpper}`, { bold: true, center: true, size: 28, after: 60 }),
      mk('Số: {so_van_ban} — Ngày bàn giao: {ngay_ban_giao}', { center: true, italic: true, size: 22, after: 140 }),
      mk('- Căn cứ Hợp đồng cung cấp dịch vụ số: {so_hop_dong} ký ngày {ngay_lap};', { italic: true }),
      mk('- Hôm nay, {ngay_thang_nam}, tại {noi_ban_giao}, hai bên gồm:', { italic: true, after: 100 }),
      mk('BÊN GIAO (BÊN B - VNPT): {don_vi}', { bold: true }),
      mk('Địa chỉ giao dịch: {noi_lam_viec}'),
      mk('Đại diện giao hàng/kỹ thuật: {nguoi_ban_giao} — Chức vụ: {chuc_danh_nv} — SĐT: {sdt_nv}'),
      mk('Người đại diện ký: {nguoi_ky_b} — Chức vụ: {chuc_vu_ky_b}', { after: 100 }),
      mk('BÊN NHẬN (BÊN A - KHÁCH HÀNG): {ten_khach_hang_hoa}', { bold: true }),
      mk('Mã số thuế / CCCD: {mst} — Địa chỉ: {dia_chi}'),
      mk('Người đại diện theo pháp luật: {nguoi_dai_dien} — Chức vụ: {chuc_vu}'),
      mk('Người trực tiếp nhận bàn giao: {nguoi_nhan} — CCCD: {cccd_nguoi_nhan} — SĐT: {sdt_nguoi_nhan} — Email: {email_nguoi_nhan}', { after: 120 }),
      mk('NỘI DUNG BÀN GIAO CHI TIẾT:', { bold: true, after: 80 }),
      new Table({
        width: { size: 100, type: WidthType.PERCENTAGE },
        layout: TableLayoutType.FIXED,
        rows: [
          new TableRow({
            children: [
              makeCell('STT', { header: true, center: true, width: 8 }),
              makeCell('Dịch vụ / Hạng mục bàn giao', { header: true, width: 34 }),
              makeCell('Gói cước / Thiết bị', { header: true, width: 26 }),
              makeCell('Serial / Mã thuê bao', { header: true, width: 20 }),
              makeCell('SL', { header: true, center: true, width: 12 }),
            ],
          }),
          new TableRow({
            children: [
              makeCell('1', { center: true }),
              makeCell('{dich_vu} ({hinh_thuc_ban_giao})'),
              makeCell('{goi_cuoc} — {loai_thiet_bi}'),
              makeCell('{serial_token} / {ma_thue_bao}'),
              makeCell('{so_luong_token}', { center: true }),
            ],
          }),
        ],
      }),
      mk('', { after: 80 }),
      mk('- Tên chứng thư / Tài khoản kích hoạt: {ten_chung_thu} — Mã yêu cầu: {ma_yeu_cau}'),
      mk('- Thời hạn sử dụng: {chu_ky} (Từ ngày {ngay_hieu_luc} đến ngày {ngay_het_han})'),
      mk('- Ghi chú bàn giao: {ghi_chu_ban_giao}'),
      mk('- Giá trị nghiệm thu sau thuế: {tong_sau_thue} (Bằng chữ: {tien_bang_chu})', { after: 140 }),
      mk('Hai bên đã kiểm tra đầy đủ số lượng, cấu hình, kích hoạt dịch vụ hoạt động ổn định và thống nhất ký biên bản bàn giao.', { italic: true, after: 160 }),
      makeSignatureTable('ĐẠI DIỆN BÊN NHẬN (BÊN A)', 'ĐẠI DIỆN BÊN GIAO (BÊN B)', '{nguoi_nhan}', '{nguoi_ban_giao}')
    );
  } else if (docKind === 'LIQUIDATION') {
    bodyChildren.push(
      mk(`BIÊN BẢN THANH LÝ HỢP ĐỒNG DỊCH VỤ ${svcUpper}`, { bold: true, center: true, size: 28, after: 60 }),
      mk('Số: {so_van_ban} — Ngày thanh lý: {ngay_thanh_ly}', { center: true, italic: true, size: 22, after: 140 }),
      mk('- Căn cứ Bộ luật Dân sự nước Cộng hòa Xã hội Chủ nghĩa Việt Nam;', { italic: true }),
      mk('- Căn cứ Hợp đồng cung cấp dịch vụ số: {so_hop_dong_goc} ký ngày {ngay_ky_hd_goc};', { italic: true }),
      mk('Hôm nay, {ngay_thang_nam}, tại {dia_danh}, chúng tôi gồm:', { after: 100 }),
      mk('BÊN A (KHÁCH HÀNG): {ten_khach_hang_hoa}', { bold: true }),
      mk('Mã số thuế / CCCD: {mst}'),
      mk('Địa chỉ: {dia_chi}'),
      mk('Người đại diện: {nguoi_dai_dien} — Chức vụ: {chuc_vu}'),
      mk('Điện thoại: {sdt_kh} — Email: {email_kh}', { after: 100 }),
      mk('BÊN B (ĐƠN VỊ CUNG CẤP - VNPT): {don_vi}', { bold: true }),
      mk('Địa chỉ giao dịch: {noi_lam_viec}'),
      mk('Người đại diện: {nguoi_ky_b} — Chức vụ: {chuc_vu_ky_b}'),
      mk('Chuyên viên phụ trách: {nguoi_lap} — SĐT: {sdt_nv}', { after: 120 }),
      mk('NỘI DUNG THANH LÝ & QUYẾT TOÁN HỢP ĐỒNG:', { bold: true, after: 80 }),
      mk('1. Dịch vụ & Gói cước thực hiện: {dich_vu} — Gói {goi_cuoc} (Mã thuê bao: {ma_thue_bao}, Chu kỳ: {chu_ky}).'),
      mk('2. Lý do thanh lý: {ly_do_thanh_ly}', { after: 80 }),
      new Table({
        width: { size: 100, type: WidthType.PERCENTAGE },
        layout: TableLayoutType.FIXED,
        rows: [
          new TableRow({
            children: [
              makeCell('STT', { header: true, center: true, width: 8 }),
              makeCell('Nội dung đối soát quyết toán', { header: true, width: 58 }),
              makeCell('Giá trị / Chứng từ', { header: true, right: true, width: 34 }),
            ],
          }),
          new TableRow({
            children: [
              makeCell('1', { center: true }),
              makeCell('Tổng giá trị hợp đồng đã thực hiện (đã gồm VAT)'),
              makeCell('{tong_sau_thue}', { right: true }),
            ],
          }),
          new TableRow({
            children: [
              makeCell('2', { center: true }),
              makeCell('Số tiền Bên A đã thanh toán (Số HĐ: {so_hoa_don}, ngày {ngay_thanh_toan})'),
              makeCell('{gia_tri_da_thanh_toan}', { right: true }),
            ],
          }),
          new TableRow({
            children: [
              makeCell('3', { center: true }),
              makeCell('Giá trị còn lại phải thanh toán / hoàn trả'),
              makeCell('{gia_tri_con_lai}', { right: true }),
            ],
          }),
        ],
      }),
      mk('', { after: 80 }),
      mk('3. Hai bên xác nhận không còn bất kỳ khiếu nại hoặc tranh chấp nào phát sinh từ Hợp đồng số {so_hop_dong_goc}. Biên bản thanh lý được lập thành 02 (hai) bản có giá trị pháp lý như nhau, mỗi bên giữ 01 bản.', { after: 160 }),
      makeSignatureTable('ĐẠI DIỆN BÊN A', 'ĐẠI DIỆN BÊN B')
    );
  } else if (docKind === 'APPENDIX') {
    bodyChildren.push(
      mk(`PHỤ LỤC HỢP ĐỒNG GIA HẠN / BỔ SUNG DỊCH VỤ ${svcUpper}`, { bold: true, center: true, size: 28, after: 60 }),
      mk('Số phụ lục: {so_van_ban} — Kèm theo Hợp đồng số: {so_hop_dong_goc}', { center: true, italic: true, size: 22, after: 140 }),
      mk('Hôm nay, {ngay_thang_nam}, tại {dia_danh}, hai bên thống nhất ký Phụ lục bổ sung / gia hạn dịch vụ gồm:', { after: 100 }),
      mk('BÊN A (KHÁCH HÀNG): {ten_khach_hang_hoa}', { bold: true }),
      mk('Mã số thuế / CCCD: {mst} — Địa chỉ: {dia_chi}'),
      mk('Người đại diện: {nguoi_dai_dien} — Chức vụ: {chuc_vu} — SĐT: {sdt_kh} — Email: {email_kh}', { after: 100 }),
      mk('BÊN B (VNPT): {don_vi}', { bold: true }),
      mk('Địa chỉ giao dịch: {noi_lam_viec}'),
      mk('Người đại diện: {nguoi_ky_b} — Chức vụ: {chuc_vu_ky_b}', { after: 120 }),
      mk('ĐIỀU 1. NỘI DUNG GIA HẠN / ĐIỀU CHỈNH DỊCH VỤ:', { bold: true }),
      mk('- Dịch vụ: {dich_vu} | Gói cước: {goi_cuoc} | Mã thuê bao: {ma_thue_bao}'),
      mk('- Thời gian gia hạn / bổ sung: {chu_ky} (Hiệu lực đến hết ngày {ngay_het_han})'),
      mk('- Tiền dịch vụ trước thuế: {tien_truoc_thue} | Thuế VAT: {tien_vat} | Tổng thanh toán: {tong_sau_thue}'),
      mk('- Bằng chữ: {tien_bang_chu}'),
      mk('- Thông tin chuyển khoản: STK {stk_vnpt} tại {ngan_hang_vnpt} — Nội dung: {noi_dung_ck}', { after: 140 }),
      mk('ĐIỀU 2. Các điều khoản khác của Hợp đồng gốc giữ nguyên hiệu lực.', { after: 160 }),
      makeSignatureTable('ĐẠI DIỆN BÊN A', 'ĐẠI DIỆN BÊN B')
    );
  } else if (docKind === 'DRAFT_INVOICE') {
    bodyChildren.pop();
    bodyChildren.pop();
    bodyChildren.push(
      new Table({
        width: { size: 100, type: WidthType.PERCENTAGE },
        layout: TableLayoutType.FIXED,
        rows: [
          new TableRow({
            children: [
              new TableCell({
                width: { size: 62, type: WidthType.PERCENTAGE },
                borders: noBorders,
                children: [
                  mk('{ten_don_vi_ban}', { bold: true, size: 24, color: '005AAB', after: 30 }),
                  mk('Mã số thuế: {mst_don_vi_ban}', { bold: true, size: 20, after: 30 }),
                  mk('Địa chỉ: {dia_chi_don_vi_ban}', { size: 20, after: 30 }),
                  mk('Điện thoại: {sdt_don_vi_ban}', { size: 20, after: 30 }),
                  mk('Số tài khoản: {stk_don_vi_ban}', { size: 20, after: 30 }),
                ],
              }),
              new TableCell({
                width: { size: 38, type: WidthType.PERCENTAGE },
                borders: noBorders,
                children: [
                  mk('Mẫu số: {mau_so_hoa_don}', { right: true, size: 20, after: 30 }),
                  mk('Ký hiệu: {ky_hieu_hoa_don}', { right: true, bold: true, size: 20, after: 30 }),
                  mk('Số: {so_hoa_don_nhap}', { right: true, bold: true, size: 22, color: 'DC2626', after: 40 }),
                  mk('Ngày {ngay_hd} tháng {thang_hd} năm {nam_hd}', { right: true, italic: true, size: 20, after: 30 }),
                ],
              }),
            ],
          }),
        ],
      }),
      mk('', { after: 60 }),
      mk('HÓA ĐƠN GIÁ TRỊ GIA TĂNG', { bold: true, center: true, size: 30, color: '005AAB', after: 30 }),
      mk('({trang_thai_hd_nhap})', { bold: true, center: true, italic: true, size: 20, color: 'DC2626', after: 120 }),
      mk('Họ tên người mua hàng: {ten_nguoi_mua_hang}', { after: 50 }),
      mk('Tên đơn vị mua hàng: {ten_don_vi_mua}', { bold: true, after: 50 }),
      mk('Mã số thuế: {mst_nguoi_mua}          Email nhận HĐ: {email_nhan_hd}', { after: 50 }),
      mk('Địa chỉ: {dia_chi_nguoi_mua}', { after: 50 }),
      mk('Hình thức thanh toán: {hinh_thuc_thanh_toan}          Số tài khoản: {stk_nguoi_mua}', { after: 100 }),
      new Table({
        width: { size: 100, type: WidthType.PERCENTAGE },
        layout: TableLayoutType.FIXED,
        rows: [
          new TableRow({
            children: [
              makeCell('STT', { header: true, center: true, width: 7 }),
              makeCell('Tên hàng hóa, dịch vụ', { header: true, width: 39 }),
              makeCell('ĐVT', { header: true, center: true, width: 12 }),
              makeCell('SL', { header: true, center: true, width: 8 }),
              makeCell('Đơn giá', { header: true, right: true, width: 16 }),
              makeCell('Thành tiền', { header: true, right: true, width: 18 }),
            ],
          }),
          new TableRow({
            children: [
              makeCell('{#ds_hang_hoa}{stt}', { center: true }),
              makeCell('{ten_hh_dv}'),
              makeCell('{dvt}', { center: true }),
              makeCell('{so_luong}', { center: true }),
              makeCell('{don_gia}', { right: true }),
              makeCell('{thanh_tien}{/ds_hang_hoa}', { right: true }),
            ],
          }),
          new TableRow({
            children: [
              makeCell('', { center: true }),
              makeCell('Cộng tiền hàng chưa thuế GTGT:', { header: true }),
              makeCell('', { center: true }),
              makeCell('', { center: true }),
              makeCell('', { right: true }),
              makeCell('{tong_tien_hang_so}', { header: true, right: true }),
            ],
          }),
          new TableRow({
            children: [
              makeCell('', { center: true }),
              makeCell('Thuế suất GTGT: {thue_suat_gtgt}          Tiền thuế GTGT:', { header: true }),
              makeCell('', { center: true }),
              makeCell('', { center: true }),
              makeCell('', { right: true }),
              makeCell('{tien_thue_gtgt_so}', { header: true, right: true }),
            ],
          }),
          new TableRow({
            children: [
              makeCell('', { center: true }),
              makeCell('Tổng cộng tiền thanh toán ({don_vi_tien_te}):', { header: true }),
              makeCell('', { center: true }),
              makeCell('', { center: true }),
              makeCell('', { right: true }),
              makeCell('{tong_tien_thanh_toan_so}', { header: true, right: true }),
            ],
          }),
        ],
      }),
      mk('', { after: 80 }),
      mk('Số tiền viết bằng chữ: {tien_bang_chu}', { bold: true, italic: true, after: 80 }),
      mk('Mã tra cứu / Nội dung đối chiếu: {ma_tra_cuu} — {ghi_chu}', { size: 20, after: 140 }),
      makeSignatureTable('NGƯỜI MUA HÀNG', 'NGƯỜI BÁN HÀNG', '{ten_nguoi_mua_hang}', '{nguoi_lap}')
    );
  } else {
    bodyChildren.push(
      mk(`HỢP ĐỒNG CUNG CẤP DỊCH VỤ ${svcUpper}`, { bold: true, center: true, size: 28, after: 60 }),
      mk('Số: {so_hop_dong} — {ngay_thang_nam}', { center: true, italic: true, size: 22, after: 140 }),
      mk('BÊN A (KHÁCH HÀNG): {ten_khach_hang_hoa}', { bold: true }),
      mk('Mã số thuế / CCCD: {mst} — Số ĐKDN/GPKD: {so_dkdn}'),
      mk('Địa chỉ: {dia_chi}'),
      mk('Người đại diện: {nguoi_dai_dien} — Chức vụ: {chuc_vu}'),
      mk('CCCD người đại diện: {cccd_dai_dien} — Ngày cấp: {ngay_cap_cccd} — Nơi cấp: {noi_cap_cccd}'),
      mk('Điện thoại: {sdt_kh} — Email: {email_kh}', { after: 100 }),
      mk('BÊN B (VNPT): {don_vi}', { bold: true }),
      mk('Địa chỉ giao dịch: {noi_lam_viec}'),
      mk('Người đại diện: {nguoi_ky_b} — Chức vụ: {chuc_vu_ky_b}'),
      mk('Chuyên viên phụ trách: {nguoi_lap} (Mã NV: {ma_nv}, ĐT: {sdt_nv})', { after: 120 }),
      mk('ĐIỀU 1. NỘI DUNG DỊCH VỤ VÀ GIÁ CƯỚC:', { bold: true, after: 80 }),
      new Table({
        width: { size: 100, type: WidthType.PERCENTAGE },
        layout: TableLayoutType.FIXED,
        rows: [
          new TableRow({
            children: [
              makeCell('STT', { header: true, center: true, width: 8 }),
              makeCell('Dịch vụ / Gói cước', { header: true, width: 34 }),
              makeCell('Chu kỳ / Hạn', { header: true, center: true, width: 18 }),
              makeCell('Trước thuế', { header: true, right: true, width: 20 }),
              makeCell('Sau thuế VAT', { header: true, right: true, width: 20 }),
            ],
          }),
          new TableRow({
            children: [
              makeCell('1', { center: true }),
              makeCell('{dich_vu} — {goi_cuoc} (Mã TB: {ma_thue_bao})'),
              makeCell('{chu_ky} ({ngay_het_han})', { center: true }),
              makeCell('{tien_truoc_thue}', { right: true }),
              makeCell('{tong_dv_sau_thue}', { right: true }),
            ],
          }),
          new TableRow({
            children: [
              makeCell('2', { center: true }),
              makeCell('Thiết bị đi kèm (SL: {so_luong_thiet_bi})'),
              makeCell('Một lần', { center: true }),
              makeCell('{phi_thiet_bi}', { right: true }),
              makeCell('{tong_tb_sau_thue}', { right: true }),
            ],
          }),
        ],
      }),
      mk('', { after: 80 }),
      mk('- Tổng tiền trước thuế: {tong_truoc_thue} | Thuế VAT: {tien_vat} | Tổng thanh toán: {tong_sau_thue}', { bold: true }),
      mk('- Số tiền bằng chữ: {tien_bang_chu}'),
      mk('- Phương thức thanh toán: Chuyển khoản STK {stk_vnpt} tại {ngan_hang_vnpt} — Chủ TK: {chu_tk_vnpt}'),
      mk('- Mã thanh toán: {ma_thanh_toan} — Nội dung chuyển khoản: {noi_dung_ck}', { after: 100 }),
      mk('ĐIỀU 2. ĐẦU MỐI PHỐI HỢP BÀN GIAO & SỬ DỤNG DỊCH VỤ:', { bold: true }),
      mk('- Họ tên đầu mối: {ten_dau_moi} — Chức vụ: {chuc_vu_dau_moi} — SĐT: {sdt_dau_moi} — Email: {email_dau_moi}'),
      mk('- Ghi chú bổ sung: {ghi_chu}', { after: 160 }),
      makeSignatureTable('ĐẠI DIỆN BÊN A', 'ĐẠI DIỆN BÊN B')
    );
  }

  const doc = new Document({
    sections: [
      {
        properties: {
          page: {
            size: { width: 11906, height: 16838 },
            margin: { top: 1134, bottom: 1134, left: 1417, right: 1134 },
          },
        },
        children: bodyChildren,
      },
    ],
  });

  const blob = await Packer.toBlob(doc);
  const safeSvc = serviceLabel
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9_-]+/g, '_');
  const kindPrefix =
    docKind === 'HANDOVER'
      ? 'Bien_Ban_Ban_Giao'
      : docKind === 'LIQUIDATION'
      ? 'Bien_Ban_Thanh_Ly'
      : docKind === 'APPENDIX'
      ? 'Phu_Luc_Hop_Dong'
      : docKind === 'DRAFT_INVOICE'
      ? 'Hoa_Don_Nhap'
      : 'Hop_Dong_Dich_Vu';
  return {
    blob,
    fileName: `Mau_Chuan_${kindPrefix}_${safeSvc || 'VNPT'}.docx`,
  };
}

export interface DocxExtractedSlot {
  slotId: string;
  partName: string;
  paragraphIndex: number;
  text: string;
  contextHint: string;
  isEmptyCell: boolean;
  alreadyHasTags: boolean;
}

export interface DocxApprovedAutoTag {
  id?: string;
  slot: DocxExtractedSlot;
  actionType: 'REPLACE_TEXT' | 'FILL_EMPTY' | 'REPLACE_PARAGRAPH' | 'DELETE_PARAGRAPH';
  anchorText: string;
  targetSnippet: string;
  tag: string;
  newText?: string;
}

export function getSampleWordMergePreviewMap(): Record<string, string> {
  return {
    ten_khach_hang: 'Công ty TNHH Công nghệ Số Việt Nam',
    ten_khach_hang_hoa: 'CÔNG TY TNHH CÔNG NGHỆ SỐ VIỆT NAM',
    khach_hang: 'Công ty TNHH Công nghệ Số Việt Nam',
    mst: '0312345678',
    ma_so_thue: '0312345678',
    cccd: '079090001234',
    mst_cccd: '0312345678',
    dia_chi: 'Số 125 Đường Nguyễn Trãi, Phường Bến Thành, TP.HCM',
    dia_chi_kh: 'Số 125 Đường Nguyễn Trãi, Phường Bến Thành, TP.HCM',
    nguoi_dai_dien: 'Nguyễn Văn An',
    dai_dien_a: 'Nguyễn Văn An',
    chuc_vu: 'Giám đốc',
    chuc_vu_a: 'Giám đốc',
    cccd_dai_dien: '079090001234',
    so_cccd_dai_dien: '079090001234',
    ngay_cap_cccd: '15/08/2021',
    ngay_cap: '15/08/2021',
    noi_cap_cccd: 'Cục CS QLHC về TTXH',
    noi_cap: 'Cục CS QLHC về TTXH',
    sdt_kh: '0912345678',
    dien_thoai_kh: '0912345678',
    sdt_a: '0912345678',
    email_kh: 'ketoan@congngheso.vn',
    email_a: 'ketoan@congngheso.vn',
    website_kh: 'https://congngheso.vn',
    stk_kh: '102004567890',
    ngan_hang_kh: 'Vietcombank',
    so_dkdn: '0312345678',
    giay_uy_quyen: 'GUQ số 01/2026',
    ten_dau_moi: 'Trần Thị Bình',
    chuc_vu_dau_moi: 'Kế toán trưởng',
    cccd_dau_moi: '079192005678',
    so_cccd_dau_moi: '079192005678',
    ngay_cap_cccd_dau_moi: '10/05/2022',
    sdt_dau_moi: '0987654321',
    email_dau_moi: 'binh.tt@congngheso.vn',
    so_hop_dong: 'HĐ-2026/VNPT-001',
    so_van_ban: 'HĐ-2026/VNPT-001',
    ngay_lap: '12/12/2026',
    ngay: '12',
    thang: '12',
    nam: '2026',
    dia_danh: 'TP. Hồ Chí Minh',
    ngay_thang_nam: 'TP. Hồ Chí Minh, ngày 12 tháng 12 năm 2026',
    dich_vu: 'VNPT-CA (Chữ ký số)',
    goi_cuoc: 'CA Doanh nghiệp 3 năm + Token',
    ma_thue_bao: 'HCM_CA_889900',
    ma_thanh_toan: 'TT_889900',
    chu_ky: '36 tháng',
    so_thang: '36',
    so_luong_dv: '1',
    so_luong: '1',
    don_gia_dv: '1.800.000đ',
    don_gia_dv_so: '1.800.000',
    don_gia: '1.800.000',
    ngay_het_han: '12/12/2029',
    han_su_dung: '12/12/2029',
    ghi_chu: 'Bàn giao thiết bị tận nơi',
    tien_truoc_thue: '1.800.000đ',
    tien_truoc_thue_so: '1.800.000',
    phi_dv: '1.800.000đ',
    phi_dich_vu: '1.800.000đ',
    phi_thiet_bi: '500.000đ',
    phi_thiet_bi_so: '500.000',
    don_gia_tb_so: '500.000',
    so_luong_thiet_bi: '1',
    tien_vat_dv: '144.000đ',
    tien_vat_dv_so: '144.000',
    tong_dv_sau_thue: '1.944.000đ',
    tong_dv_sau_thue_so: '1.944.000',
    tong_truoc_thue: '2.300.000đ',
    tong_truoc_thue_so: '2.300.000',
    tien_vat: '184.000đ',
    tien_vat_so: '184.000',
    vat: '184.000đ',
    thue_vat: '184.000đ',
    tong_sau_thue: '2.484.000đ',
    tong_sau_thue_so: '2.484.000',
    tong_tien: '2.484.000đ',
    thanh_tien: '2.484.000đ',
    tien_bang_chu: 'Hai triệu bốn trăm tám mươi bốn nghìn đồng',
    bang_chu: 'Hai triệu bốn trăm tám mươi bốn nghìn đồng',
    so_hoa_don: '0001234',
    ngay_hoa_don: '12/12/2026',
    ngay_thanh_toan: '12/12/2026',
    noi_dung_ck: 'TT_889900 HD 0001234',
    stk_vnpt: SHB_BANK_QR_CONFIG.accountNo,
    ngan_hang_vnpt: SHB_BANK_QR_CONFIG.bankName,
    chu_tk_vnpt: SHB_BANK_QR_CONFIG.accountName,
    don_vi: 'TTKD VNPT - CHI NHÁNH',
    noi_lam_viec: 'VNPT Khu vực',
    nguoi_lap: 'Chuyên viên Kinh doanh VNPT',
    ten_nv: 'Chuyên viên Kinh doanh VNPT',
    ma_nv: 'NV00123',
    chuc_danh_nv: 'Chuyên viên Kinh doanh',
    sdt_nv: '0911222333',
    nguoi_ky_b: 'Lãnh đạo Đơn vị VNPT',
    dai_dien_b: 'Lãnh đạo Đơn vị VNPT',
    chuc_vu_ky_b: 'Phó Giám đốc',
    chuc_vu_b: 'Phó Giám đốc',
    tick_to_chuc: '☑',
    tick_ca_nhan_tc: '☐',
    tick_ca_nhan: '☐',
    tick_cap_moi: '☑',
    tick_gia_han: '☐',
    tick_1_nam: '☐',
    tick_2_nam: '☐',
    tick_3_nam: '☑',
    tick_vnpt_ca: '☑',
    tick_smartca: '☐',
    serial_token: 'VNPT2600123456',
    ma_yeu_cau: 'YC-CA-2026-0091',
    ten_chung_thu: 'CÔNG TY TNHH CÔNG NGHỆ SỐ VIỆT NAM',
    loai_thiet_bi: 'USB Token PKI',
    so_luong_token: '1',
    ngay_ban_giao: '15/12/2026',
    ngay_hieu_luc: '15/12/2026',
    hinh_thuc_ban_giao: 'Cấp mới',
    nguoi_nhan: 'Trần Thị Bình',
    cccd_nguoi_nhan: '079192005678',
    sdt_nguoi_nhan: '0987654321',
    email_nguoi_nhan: 'binh.tt@congngheso.vn',
    noi_ban_giao: 'Số 125 Đường Nguyễn Trãi, TP.HCM',
    nguoi_ban_giao: 'Chuyên viên Kinh doanh VNPT',
    so_hop_dong_goc: 'HĐ-2026/VNPT-001',
    ngay_ky_hd_goc: '12/12/2026',
    ngay_thanh_ly: '20/12/2026',
    ly_do_thanh_ly: 'Hai bên đã hoàn thành đầy đủ nghĩa vụ cung cấp dịch vụ, bàn giao và thanh toán theo hợp đồng.',
    gia_tri_da_thanh_toan: '2.484.000đ',
    gia_tri_con_lai: '0 đồng',
    mau_so_hoa_don: '1',
    ky_hieu_hoa_don: '1C26TVN',
    so_hoa_don_nhap: '0000000 (BẢN NHÁP)',
    ngay_hd: '12',
    thang_hd: '12',
    nam_hd: '2026',
    hinh_thuc_thanh_toan: 'TM/CK',
    don_vi_tien_te: 'VND',
    ty_gia: '1',
    ten_don_vi_ban: 'TTKD VNPT - CHI NHÁNH',
    mst_don_vi_ban: '0106869738-001',
    dia_chi_don_vi_ban: 'Số 02 Nguyễn Trãi, Cần Thơ',
    sdt_don_vi_ban: '0292 3812345',
    stk_don_vi_ban: `${SHB_BANK_QR_CONFIG.accountNo} - ${SHB_BANK_QR_CONFIG.bankName}`,
    ten_nguoi_mua_hang: 'Nguyễn Văn An',
    ten_don_vi_mua: 'CÔNG TY TNHH CÔNG NGHỆ SỐ VIỆT NAM',
    mst_nguoi_mua: '0312345678',
    dia_chi_nguoi_mua: 'Số 125 Đường Nguyễn Trãi, TP.HCM',
    stk_nguoi_mua: '102004567890 - Vietcombank',
    email_nhan_hd: 'ketoan@congngheso.vn',
    tong_tien_hang: '2.300.000đ',
    tong_tien_hang_so: '2.300.000',
    thue_suat_gtgt: '8%',
    tien_thue_gtgt: '184.000đ',
    tien_thue_gtgt_so: '184.000',
    tong_tien_thanh_toan: '2.484.000đ',
    tong_tien_thanh_toan_so: '2.484.000',
    ma_tra_cuu: 'TT_889900',
    trang_thai_hd_nhap: 'BẢN NHÁP ĐỐI CHIẾU - CHƯA CÓ GIÁ TRỊ PHÁP LÝ',
    stt: '1',
    ten: 'Cước dịch vụ Chữ ký số VNPT-SmartCA (Gói PsEdu 12 tháng)',
    ten_hh_dv: 'Cước dịch vụ Chữ ký số VNPT-SmartCA (Gói PsEdu 12 tháng)',
    dvt: 'Gói',
    thue_suat: '8%',
    tien_thue: '184.000',
    cong: '2.484.000',
    tong_cong: '2.484.000',
  };
}

export interface DocxAutoTagApplyResult {
  patchedBuffer: ArrayBuffer;
  appliedCount: number;
  skippedReasons: Array<{ id?: string; slotId: string; reason: string }>;
  detectedTags: string[];
  delimiterMode: 'single' | 'double' | 'none';
}

const W_NS = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
const XML_NS = 'http://www.w3.org/XML/1998/namespace';

const WINGDINGS_CHECKBOX_CODES = new Set([
  'F06F',
  '006F',
  '00A8',
  'F0A8',
  'F071',
  '0071',
  'F0FE',
  '2610',
  '25A1',
  '2611',
  'F052',
  'F0FB',
]);

interface ParagraphTextToken {
  kind: 't' | 'sym' | 'space';
  node: Element;
  text: string;
  start: number;
  end: number;
}

function getLocalTagName(node: Node): string {
  const el = node as Element;
  return (el.localName || el.nodeName.split(':').pop() || '').toLowerCase();
}

function collectParagraphTokens(pEl: Element): {
  flatText: string;
  tokens: ParagraphTextToken[];
} {
  const tokens: ParagraphTextToken[] = [];
  let offset = 0;

  const pushToken = (kind: ParagraphTextToken['kind'], node: Element, text: string) => {
    if (!text) return;
    tokens.push({
      kind,
      node,
      text,
      start: offset,
      end: offset + text.length,
    });
    offset += text.length;
  };

  const walk = (node: Node) => {
    for (let child = node.firstChild; child; child = child.nextSibling) {
      if (child.nodeType !== 1) continue;
      const el = child as Element;
      const tag = getLocalTagName(el);
      // Do not descend into nested <w:p> inside textboxes; those paragraphs are indexed on their own
      if (tag === 'p') continue;

      if (tag === 't') {
        const raw = el.textContent || '';
        const normalized = raw.replace(/[\uF06F\uF071\uF0A8\u25A1]/g, '☐');
        pushToken('t', el, normalized);
        continue;
      }

      if (tag === 'sym') {
        const charAttr = (
          el.getAttribute('w:char') ||
          el.getAttributeNS(W_NS, 'char') ||
          ''
        )
          .trim()
          .toUpperCase();
        const fontAttr = (
          el.getAttribute('w:font') ||
          el.getAttributeNS(W_NS, 'font') ||
          ''
        )
          .trim()
          .toLowerCase();
        if (
          WINGDINGS_CHECKBOX_CODES.has(charAttr) ||
          fontAttr.includes('wingdings') ||
          fontAttr.includes('symbol')
        ) {
          pushToken('sym', el, '☐');
        }
        continue;
      }

      if (tag === 'tab' || tag === 'br' || tag === 'cr') {
        pushToken('space', el, ' ');
        continue;
      }

      walk(el);
    }
  };

  walk(pEl);

  const flatText = tokens.map((t) => t.text).join('');
  return { flatText, tokens };
}

function getParagraphTableContext(pEl: Element): {
  isTableCell: boolean;
  contextHint: string;
} {
  let tc: Element | null = null;
  let tr: Element | null = null;
  let tbl: Element | null = null;
  let cur: Node | null = pEl.parentNode;

  while (cur) {
    if (cur.nodeType === 1) {
      const tag = getLocalTagName(cur);
      if (!tc && tag === 'tc') tc = cur as Element;
      else if (!tr && tag === 'tr') tr = cur as Element;
      else if (!tbl && tag === 'tbl') {
        tbl = cur as Element;
        break;
      }
    }
    cur = cur.parentNode;
  }

  if (!tc || !tr) {
    return { isTableCell: false, contextHint: '' };
  }

  const cells = Array.from(tr.childNodes).filter(
    (n) => n.nodeType === 1 && getLocalTagName(n) === 'tc'
  ) as Element[];
  const colIdx = cells.indexOf(tc);
  const hints: string[] = [];

  if (colIdx > 0) {
    const prevText = collectCellPlainText(cells[colIdx - 1]).slice(0, 80);
    if (prevText) hints.push(`Cột trước: "${prevText}"`);
  }

  if (tbl) {
    const rows = Array.from(tbl.childNodes).filter(
      (n) => n.nodeType === 1 && getLocalTagName(n) === 'tr'
    ) as Element[];
    if (rows.length > 1 && rows[0] !== tr) {
      const headerCells = Array.from(rows[0].childNodes).filter(
        (n) => n.nodeType === 1 && getLocalTagName(n) === 'tc'
      ) as Element[];
      if (colIdx >= 0 && colIdx < headerCells.length) {
        const hdrText = collectCellPlainText(headerCells[colIdx]).slice(0, 60);
        if (hdrText) hints.push(`Tiêu đề cột: "${hdrText}"`);
      }
    }
  }

  return {
    isTableCell: true,
    contextHint: hints.join(' | '),
  };
}

function collectCellPlainText(tcEl: Element): string {
  const ps = Array.from(tcEl.getElementsByTagNameNS('*', 'p'));
  return ps
    .map((p) => collectParagraphTokens(p).flatText.trim())
    .filter(Boolean)
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function extractDocxTaggableSlots(arrayBuffer: ArrayBuffer): DocxExtractedSlot[] {
  const zip = new PizZip(arrayBuffer);
  if (!zip.file('word/document.xml')) {
    throw new Error('File tải lên không đúng chuẩn Microsoft Word (.docx).');
  }

  const xmlFiles = Object.keys(zip.files)
    .filter(
      (name) =>
        !zip.files[name].dir &&
        /^word\/(document|header\d+|footer\d+|footnotes|endnotes)\.xml$/i.test(name)
    )
    .sort((a, b) => {
      if (a === 'word/document.xml') return -1;
      if (b === 'word/document.xml') return 1;
      return a.localeCompare(b);
    });

  const parser = new DOMParser();
  const slots: DocxExtractedSlot[] = [];
  let slotSeq = 1;

  for (const partName of xmlFiles) {
    const xmlStr = zip.file(partName)?.asText();
    if (!xmlStr) continue;
    const doc = parser.parseFromString(xmlStr, 'application/xml');
    const paragraphs = Array.from(doc.getElementsByTagNameNS('*', 'p'));

    for (let pIdx = 0; pIdx < paragraphs.length; pIdx += 1) {
      const pEl = paragraphs[pIdx];
      const { flatText } = collectParagraphTokens(pEl);
      const trimmed = flatText.replace(/\s+/g, ' ').trim();
      const { isTableCell, contextHint } = getParagraphTableContext(pEl);

      // Keep empty table cells ONLY if they have a meaningful column/label hint
      if (!trimmed) {
        if (isTableCell && contextHint) {
          slots.push({
            slotId: `S${String(slotSeq).padStart(3, '0')}`,
            partName,
            paragraphIndex: pIdx,
            text: '',
            contextHint,
            isEmptyCell: true,
            alreadyHasTags: false,
          });
          slotSeq += 1;
        }
        continue;
      }

      // Skip pure decorative separator lines (e.g. "___________" only with no words)
      if (/^[-=_*.\s]+$/.test(trimmed) && trimmed.length < 4) continue;

      const hasTags = /\{[#/]?[a-zA-Z0-9_.-]+\}/.test(trimmed);

      slots.push({
        slotId: `S${String(slotSeq).padStart(3, '0')}`,
        partName,
        paragraphIndex: pIdx,
        text: flatText.replace(/\s+$/g, ''),
        contextHint,
        isEmptyCell: false,
        alreadyHasTags: hasTags,
      });
      slotSeq += 1;
    }
  }

  return slots;
}

function normalizeForLooseFind(input: string): {
  norm: string;
  rawIndices: number[];
} {
  let norm = '';
  const rawIndices: number[] = [];
  let prevWasSpace = false;

  for (let i = 0; i < input.length; i += 1) {
    const ch = input[i];
    if (ch === '…') {
      norm += '...';
      rawIndices.push(i, i, i);
      prevWasSpace = false;
      continue;
    }
    if (/\s/.test(ch)) {
      if (!prevWasSpace) {
        norm += ' ';
        rawIndices.push(i);
        prevWasSpace = true;
      }
      continue;
    }
    norm += ch;
    rawIndices.push(i);
    prevWasSpace = false;
  }

  return { norm, rawIndices };
}

function findLooseRange(
  haystack: string,
  needle: string,
  windowStart = 0,
  windowEnd = haystack.length
): [number, number] | null {
  if (!needle) return null;
  const scoped = haystack.slice(windowStart, windowEnd);

  const exactIdx = scoped.indexOf(needle);
  if (exactIdx !== -1) {
    return [windowStart + exactIdx, windowStart + exactIdx + needle.length];
  }

  const hayLoose = normalizeForLooseFind(scoped);
  const needleLoose = normalizeForLooseFind(needle).norm.trim();
  if (!needleLoose) return null;

  let foundNormIdx = hayLoose.norm.indexOf(needleLoose);
  if (foundNormIdx === -1) {
    foundNormIdx = hayLoose.norm.toLowerCase().indexOf(needleLoose.toLowerCase());
  }
  if (foundNormIdx === -1) return null;

  const normEnd = foundNormIdx + needleLoose.length - 1;
  const rawStart = hayLoose.rawIndices[foundNormIdx];
  const rawEnd = (hayLoose.rawIndices[normEnd] ?? rawStart) + 1;
  return [windowStart + rawStart, windowStart + rawEnd];
}

function sanitizeRunFontForPlainText(runEl: Element | null) {
  if (!runEl) return;
  const rPr = Array.from(runEl.childNodes).find(
    (n) => n.nodeType === 1 && getLocalTagName(n) === 'rPr'
  ) as Element | undefined;
  if (!rPr) return;
  const rFonts = Array.from(rPr.childNodes).find(
    (n) => n.nodeType === 1 && getLocalTagName(n) === 'rFonts'
  ) as Element | undefined;
  if (!rFonts) return;

  const fontValues = ['w:ascii', 'w:hAnsi', 'w:cs', 'w:eastAsia']
    .map((attr) => (rFonts.getAttribute(attr) || '').toLowerCase())
    .join(' ');
  if (
    fontValues.includes('wingdings') ||
    fontValues.includes('symbol') ||
    fontValues.includes('webdings')
  ) {
    rFonts.setAttribute('w:ascii', 'Times New Roman');
    rFonts.setAttribute('w:hAnsi', 'Times New Roman');
    rFonts.setAttribute('w:cs', 'Times New Roman');
  }
}

function replaceSymNodeWithText(
  doc: globalThis.Document,
  symEl: Element,
  text: string
): Element | null {
  const parentRun = symEl.parentNode as Element | null;
  if (!parentRun) return null;
  sanitizeRunFontForPlainText(parentRun);
  const tEl = doc.createElementNS(W_NS, 'w:t');
  tEl.setAttributeNS(XML_NS, 'xml:space', 'preserve');
  tEl.textContent = text;
  parentRun.replaceChild(tEl, symEl);
  return tEl;
}

function cloneDefaultRunPropertiesForParagraph(pEl: Element): Element | null {
  const pPr = Array.from(pEl.childNodes).find(
    (n) => n.nodeType === 1 && getLocalTagName(n) === 'pPr'
  ) as Element | undefined;
  if (pPr) {
    const pRPr = Array.from(pPr.childNodes).find(
      (n) => n.nodeType === 1 && getLocalTagName(n) === 'rPr'
    ) as Element | undefined;
    if (pRPr) return pRPr.cloneNode(true) as Element;
  }

  let cur: Node | null = pEl.parentNode;
  while (cur && cur.nodeType === 1 && getLocalTagName(cur) !== 'tr') {
    cur = cur.parentNode;
  }
  if (cur && cur.nodeType === 1) {
    const rowRuns = Array.from((cur as Element).getElementsByTagNameNS('*', 'rPr'));
    if (rowRuns.length > 0) {
      return rowRuns[0].cloneNode(true) as Element;
    }
  }
  return null;
}

export function applyDocxAutoTags(
  arrayBuffer: ArrayBuffer,
  approvedMappings: DocxApprovedAutoTag[],
  options?: { preserveDeletedForPreview?: boolean }
): DocxAutoTagApplyResult {
  const preserveDeletedForPreview = Boolean(options?.preserveDeletedForPreview);
  const zip = new PizZip(arrayBuffer);
  if (!zip.file('word/document.xml')) {
    throw new Error('File tải lên không đúng chuẩn Microsoft Word (.docx).');
  }

  const parser = new DOMParser();
  const serializer = new XMLSerializer();

  const partDocs = new Map<string, { doc: globalThis.Document; paragraphs: Element[] }>();
  const getPartContext = (partName: string) => {
    const existing = partDocs.get(partName);
    if (existing) return existing;
    const xmlStr = zip.file(partName)?.asText();
    if (!xmlStr) return null;
    const doc = parser.parseFromString(xmlStr, 'application/xml');
    const paragraphs = Array.from(doc.getElementsByTagNameNS('*', 'p'));
    const ctx = { doc, paragraphs };
    partDocs.set(partName, ctx);
    return ctx;
  };

  let appliedCount = 0;
  const skippedReasons: Array<{ id?: string; slotId: string; reason: string }> = [];

  for (const mapping of approvedMappings) {
    const cleanTag = String(mapping.tag || '').trim();
    if (!cleanTag && mapping.actionType !== 'DELETE_PARAGRAPH') continue;

    const partCtx = getPartContext(mapping.slot.partName);
    if (!partCtx || mapping.slot.paragraphIndex >= partCtx.paragraphs.length) {
      skippedReasons.push({
        id: mapping.id,
        slotId: mapping.slot.slotId,
        reason: 'Không tìm thấy đoạn văn bản tương ứng trong file Word.',
      });
      continue;
    }

    const pEl = partCtx.paragraphs[mapping.slot.paragraphIndex];

    if (mapping.actionType === 'DELETE_PARAGRAPH') {
      const parentEl = pEl.parentNode as Element | null;
      const parentTag = parentEl && parentEl.nodeType === 1 ? getLocalTagName(parentEl) : '';
      const hasSectPr = Array.from(pEl.childNodes).some(
        (n) =>
          n.nodeType === 1 &&
          getLocalTagName(n) === 'pPr' &&
          Array.from(n.childNodes).some(
            (sub) => sub.nodeType === 1 && getLocalTagName(sub) === 'sectpr'
          )
      );
      const siblingParagraphCount = parentEl
        ? Array.from(parentEl.childNodes).filter(
            (n) => n.nodeType === 1 && getLocalTagName(n) === 'p'
          ).length
        : 0;
      const mustKeepEmptyShell =
        preserveDeletedForPreview ||
        hasSectPr ||
        !parentEl ||
        ((parentTag === 'tc' || parentTag === 'body' || parentTag === 'txbxcontent') &&
          siblingParagraphCount <= 1);

      if (mustKeepEmptyShell) {
        const keepers: Node[] = [];
        for (let child = pEl.firstChild; child; child = child.nextSibling) {
          if (child.nodeType === 1 && getLocalTagName(child) === 'pPr') {
            keepers.push(child);
          }
        }
        while (pEl.firstChild) {
          pEl.removeChild(pEl.firstChild);
        }
        for (const k of keepers) {
          pEl.appendChild(k);
        }
      } else {
        parentEl.removeChild(pEl);
      }
      appliedCount += 1;
      continue;
    }

    if (mapping.actionType === 'REPLACE_PARAGRAPH') {
      const nextParagraphText = String(mapping.newText ?? '').replace(/\r?\n/g, ' ');
      // Preserve paragraph properties <w:pPr> and first run properties <w:rPr>
      let preservedRPr: Element | null = null;
      const existingRuns = Array.from(pEl.childNodes).filter(
        (n) => n.nodeType === 1 && getLocalTagName(n) === 'r'
      ) as Element[];
      for (const r of existingRuns) {
        const rPr = Array.from(r.childNodes).find(
          (n) => n.nodeType === 1 && getLocalTagName(n) === 'rPr'
        ) as Element | undefined;
        if (rPr) {
          preservedRPr = rPr.cloneNode(true) as Element;
          break;
        }
      }
      if (!preservedRPr) {
        preservedRPr = cloneDefaultRunPropertiesForParagraph(pEl);
      }

      // Remove existing non-pPr children (runs, hyperlinks, bookmarks inside paragraph) cleanly
      const childrenToKeep: Node[] = [];
      for (let child = pEl.firstChild; child; child = child.nextSibling) {
        if (child.nodeType === 1 && getLocalTagName(child) === 'pPr') {
          childrenToKeep.push(child);
        }
      }
      while (pEl.firstChild) {
        pEl.removeChild(pEl.firstChild);
      }
      for (const keeper of childrenToKeep) {
        pEl.appendChild(keeper);
      }

      const runEl = partCtx.doc.createElementNS(W_NS, 'w:r');
      if (preservedRPr) {
        runEl.appendChild(preservedRPr);
        sanitizeRunFontForPlainText(runEl);
      }
      const tEl = partCtx.doc.createElementNS(W_NS, 'w:t');
      tEl.setAttributeNS(XML_NS, 'xml:space', 'preserve');
      tEl.textContent = nextParagraphText;
      runEl.appendChild(tEl);
      pEl.appendChild(runEl);
      appliedCount += 1;
      continue;
    }

    if (mapping.actionType === 'FILL_EMPTY') {
      const { flatText } = collectParagraphTokens(pEl);
      if (flatText.trim()) {
        // Cell already populated — append cleanly if tag not already there
        if (flatText.includes(cleanTag)) continue;
      }
      const runEl = partCtx.doc.createElementNS(W_NS, 'w:r');
      const clonedRPr = cloneDefaultRunPropertiesForParagraph(pEl);
      if (clonedRPr) {
        runEl.appendChild(clonedRPr);
        sanitizeRunFontForPlainText(runEl);
      }
      const tEl = partCtx.doc.createElementNS(W_NS, 'w:t');
      tEl.setAttributeNS(XML_NS, 'xml:space', 'preserve');
      tEl.textContent = cleanTag;
      runEl.appendChild(tEl);
      pEl.appendChild(runEl);
      appliedCount += 1;
      continue;
    }

    const { flatText, tokens } = collectParagraphTokens(pEl);
    if (!flatText) {
      skippedReasons.push({
        id: mapping.id,
        slotId: mapping.slot.slotId,
        reason: 'Đoạn văn bản trống, không thể thay thế trực tiếp.',
      });
      continue;
    }

    let matchRange: [number, number] | null = null;
    const anchor = String(mapping.anchorText || '').trim();
    const snippet = String(mapping.targetSnippet || '');

    if (anchor) {
      const anchorRange = findLooseRange(flatText, anchor);
      if (anchorRange) {
        matchRange = findLooseRange(flatText, snippet, anchorRange[0], anchorRange[1]);
      }
    }
    if (!matchRange) {
      matchRange = findLooseRange(flatText, snippet);
    }

    if (!matchRange) {
      skippedReasons.push({
        id: mapping.id,
        slotId: mapping.slot.slotId,
        reason: `Không khớp đoạn "${snippet.slice(0, 40)}" trong dòng gốc.`,
      });
      continue;
    }

    const [matchStart, matchEnd] = matchRange;
    const overlapping = tokens.filter(
      (tk) => tk.kind !== 'space' && tk.end > matchStart && tk.start < matchEnd
    );

    if (overlapping.length === 0) {
      skippedReasons.push({
        id: mapping.id,
        slotId: mapping.slot.slotId,
        reason: 'Không tìm thấy phần tử chữ có thể sửa tại vị trí này.',
      });
      continue;
    }

    // Apply edits carefully across overlapping tokens
    if (overlapping.length === 1) {
      const tk = overlapping[0];
      const localStart = Math.max(0, matchStart - tk.start);
      const localEnd = Math.min(tk.text.length, matchEnd - tk.start);
      const nextText = tk.text.slice(0, localStart) + cleanTag + tk.text.slice(localEnd);

      if (tk.kind === 'sym') {
        replaceSymNodeWithText(partCtx.doc, tk.node, nextText);
      } else {
        tk.node.setAttributeNS(XML_NS, 'xml:space', 'preserve');
        tk.node.textContent = nextText;
      }
    } else {
      const first = overlapping[0];
      const last = overlapping[overlapping.length - 1];
      const firstLocalStart = Math.max(0, matchStart - first.start);
      const lastLocalEnd = Math.min(last.text.length, matchEnd - last.start);

      const firstText = first.text.slice(0, firstLocalStart) + cleanTag;
      if (first.kind === 'sym') {
        replaceSymNodeWithText(partCtx.doc, first.node, firstText);
      } else {
        first.node.setAttributeNS(XML_NS, 'xml:space', 'preserve');
        first.node.textContent = firstText;
      }

      for (let idx = 1; idx < overlapping.length - 1; idx += 1) {
        const mid = overlapping[idx];
        if (mid.kind === 'sym') {
          mid.node.parentNode?.removeChild(mid.node);
        } else {
          mid.node.textContent = '';
        }
      }

      const lastTail = last.text.slice(lastLocalEnd);
      if (last.kind === 'sym') {
        if (lastTail) {
          replaceSymNodeWithText(partCtx.doc, last.node, lastTail);
        } else {
          last.node.parentNode?.removeChild(last.node);
        }
      } else {
        last.node.setAttributeNS(XML_NS, 'xml:space', 'preserve');
        last.node.textContent = lastTail;
      }
    }

    appliedCount += 1;
  }

  for (const [partName, { doc }] of partDocs.entries()) {
    const serialized = serializer.serializeToString(doc);
    zip.file(partName, serialized);
  }

  const outUint8 = zip.generate({ type: 'uint8array' });
  const patchedBuffer = new Uint8Array(outUint8).buffer;

  const inspection = inspectDocxTemplate(patchedBuffer);

  return {
    patchedBuffer,
    appliedCount,
    skippedReasons,
    detectedTags: inspection.detectedTags,
    delimiterMode: inspection.delimiterMode,
  };
}

export function prepareDocxForInteractivePreview(
  arrayBuffer: ArrayBuffer,
  existingSlots: DocxExtractedSlot[] = [],
  sampleMap?: Record<string, string>,
  showSamplePreview = false
): {
  previewBuffer: ArrayBuffer;
  syntheticSlots: DocxExtractedSlot[];
} {
  const zip = new PizZip(arrayBuffer);
  if (!zip.file('word/document.xml')) {
    throw new Error('File tải lên không đúng chuẩn Microsoft Word (.docx).');
  }

  const existingSlotMap = new Map<string, DocxExtractedSlot>();
  existingSlots.forEach((s) => {
    existingSlotMap.set(`${s.partName}::${s.paragraphIndex}`, s);
  });

  const syntheticSlots: DocxExtractedSlot[] = [];
  let syntheticSeq = 0;
  let bookmarkId = 910000;

  const xmlFiles = Object.keys(zip.files)
    .filter(
      (name) =>
        !zip.files[name].dir &&
        /^word\/(document|header\d+|footer\d+|footnotes|endnotes)\.xml$/i.test(name)
    )
    .sort((a, b) => {
      if (a === 'word/document.xml') return -1;
      if (b === 'word/document.xml') return 1;
      return a.localeCompare(b);
    });

  const parser = new DOMParser();
  const serializer = new XMLSerializer();

  const createBookmarkPair = (doc: globalThis.Document, bmName: string) => {
    bookmarkId += 1;
    const bmStart = doc.createElementNS(W_NS, 'w:bookmarkStart');
    bmStart.setAttributeNS(W_NS, 'w:id', String(bookmarkId));
    bmStart.setAttributeNS(W_NS, 'w:name', bmName);

    const bmEnd = doc.createElementNS(W_NS, 'w:bookmarkEnd');
    bmEnd.setAttributeNS(W_NS, 'w:id', String(bookmarkId));
    return { bmStart, bmEnd };
  };

  for (const partName of xmlFiles) {
    const xmlStr = zip.file(partName)?.asText();
    if (!xmlStr) continue;
    const doc = parser.parseFromString(xmlStr, 'application/xml');
    const paragraphs = Array.from(doc.getElementsByTagNameNS('*', 'p'));

    for (let pIdx = 0; pIdx < paragraphs.length; pIdx += 1) {
      const pEl = paragraphs[pIdx];
      const slotKey = `${partName}::${pIdx}`;
      let slot = existingSlotMap.get(slotKey);

      if (!slot) {
        syntheticSeq += 1;
        const { flatText } = collectParagraphTokens(pEl);
        const rawText = flatText.replace(/\s+$/g, '');
        const { isTableCell, contextHint } = getParagraphTableContext(pEl);
        slot = {
          slotId: `P${String(syntheticSeq).padStart(3, '0')}`,
          partName,
          paragraphIndex: pIdx,
          text: rawText,
          contextHint: contextHint || (isTableCell ? 'Ô bảng' : ''),
          isEmptyCell: !rawText.trim() && isTableCell,
          alreadyHasTags: /\{[#/]?[a-zA-Z0-9_.-]+\}/.test(rawText),
        };
        syntheticSlots.push(slot);
        existingSlotMap.set(slotKey, slot);
      }

      if (showSamplePreview && sampleMap) {
        const tNodes = Array.from(pEl.getElementsByTagNameNS('*', 't'));
        for (const tEl of tNodes) {
          const txt = tEl.textContent || '';
          if (txt.includes('{')) {
            tEl.textContent = txt.replace(/\{([a-zA-Z0-9_.-]+)\}/g, (full, key: string) =>
              Object.prototype.hasOwnProperty.call(sampleMap, key) ? sampleMap[key] : full
            );
          }
        }
      }

      // Check if this paragraph contains any explicit or rendered page break (which docx-preview splits onto the next page)
      const directChildren = Array.from(pEl.childNodes);
      const hasPageBreakInside = directChildren.some((child) => {
        if (child.nodeType !== 1) return false;
        const el = child as Element;
        if (getLocalTagName(el) !== 'r') return false;
        const brs = Array.from(el.getElementsByTagNameNS('*', 'br'));
        const hasExplicitBreak = brs.some(
          (br) =>
            (br.getAttribute('w:type') || br.getAttributeNS(W_NS, 'type') || '').toLowerCase() ===
            'page'
        );
        const hasRenderedBreak = el.getElementsByTagNameNS('*', 'lastRenderedPageBreak').length > 0;
        return hasExplicitBreak || hasRenderedBreak;
      });

      const { bmStart, bmEnd } = createBookmarkPair(doc, `vnpt_slot_${slot.slotId}`);

      let insertBeforeNode: Node | null = pEl.firstChild;
      while (
        insertBeforeNode &&
        insertBeforeNode.nodeType === 1 &&
        getLocalTagName(insertBeforeNode) === 'pPr'
      ) {
        insertBeforeNode = insertBeforeNode.nextSibling;
      }

      pEl.insertBefore(bmStart, insertBeforeNode);
      pEl.insertBefore(bmEnd, insertBeforeNode);

      // Also place a trailing continuation bookmark when a paragraph spans a page break,
      // so the cloned second half on the next page retains the exact slotId.
      if (hasPageBreakInside) {
        const tailPair = createBookmarkPair(doc, `vnpt_slot_${slot.slotId}__cont`);
        pEl.appendChild(tailPair.bmStart);
        pEl.appendChild(tailPair.bmEnd);
      }
    }

    zip.file(partName, serializer.serializeToString(doc));
  }

  const outUint8 = zip.generate({ type: 'uint8array' });
  return {
    previewBuffer: new Uint8Array(outUint8).buffer,
    syntheticSlots,
  };
}

export interface ConvertedTemplateReplacement {
  targetSnippet: string;
  suggestedTag: string;
  confidence: 'HIGH' | 'MEDIUM';
  reason: string;
}

export interface ConvertedTemplateBlock {
  blockType: 'TITLE' | 'CENTER_BOLD' | 'HEADING' | 'PARAGRAPH' | 'TABLE';
  text?: string;
  fontFamily?: string;
  fontSizePt?: number;
  alignment?: 'LEFT' | 'CENTER' | 'RIGHT' | 'JUSTIFY';
  bold?: boolean;
  italic?: boolean;
  colorHex?: string;
  replacements?: ConvertedTemplateReplacement[];
  rows?: Array<{
    cells: Array<{
      text: string;
      isHeader?: boolean;
      fontFamily?: string;
      fontSizePt?: number;
      alignment?: 'LEFT' | 'CENTER' | 'RIGHT' | 'JUSTIFY';
      bold?: boolean;
      italic?: boolean;
      colorHex?: string;
      replacements?: ConvertedTemplateReplacement[];
    }>;
  }>;
}

export interface BuiltDocxFromBlocksResult {
  binary: ArrayBuffer;
  slots: DocxExtractedSlot[];
  precomputedMappings: Array<{
    id: string;
    slotId: string;
    actionType: 'REPLACE_TEXT' | 'FILL_EMPTY';
    anchorText: string;
    targetSnippet: string;
    suggestedTag: string;
    confidence: 'HIGH' | 'MEDIUM';
    reason: string;
  }>;
}

export async function buildDocxFromConvertedBlocks(
  blocks: ConvertedTemplateBlock[],
  options?: {
    defaultFontFamily?: string;
    defaultFontSizePt?: number;
  }
): Promise<BuiltDocxFromBlocksResult> {
  const docChildren: Array<Paragraph | Table> = [];
  const expectedParagraphs: Array<{
    rawText: string;
    replacements: ConvertedTemplateReplacement[];
  }> = [];

  const docDefaultFont =
    String(options?.defaultFontFamily || '').trim() || 'Times New Roman';
  const docDefaultSizePt =
    options?.defaultFontSizePt &&
    Number.isFinite(options.defaultFontSizePt) &&
    options.defaultFontSizePt >= 7 &&
    options.defaultFontSizePt <= 36
      ? options.defaultFontSizePt
      : 12;
  const docDefaultHalfPts = Math.round(docDefaultSizePt * 2);

  const toAlignmentType = (
    raw?: string,
    fallback: (typeof AlignmentType)[keyof typeof AlignmentType] = AlignmentType.LEFT
  ) => {
    switch (String(raw || '').trim().toUpperCase()) {
      case 'CENTER':
        return AlignmentType.CENTER;
      case 'RIGHT':
        return AlignmentType.RIGHT;
      case 'JUSTIFY':
        return AlignmentType.JUSTIFIED;
      case 'LEFT':
        return AlignmentType.LEFT;
      default:
        return fallback;
    }
  };

  const toColorHex = (raw?: string, fallback = '0F172A'): string => {
    const clean = String(raw || '')
      .trim()
      .replace(/^#/, '')
      .toUpperCase();
    return /^[0-9A-F]{6}$/.test(clean) ? clean : fallback;
  };

  const toHalfPts = (pt?: number, fallbackHalfPts: number = docDefaultHalfPts): number => {
    const num = Number(pt);
    if (!Number.isFinite(num) || num < 7 || num > 40) return fallbackHalfPts;
    return Math.round(num * 2);
  };

  const tableBorder = {
    style: BorderStyle.SINGLE,
    size: 4,
    color: 'CBD5E1',
  };

  for (const block of blocks) {
    if (block.blockType === 'TABLE' && Array.isArray(block.rows) && block.rows.length > 0) {
      const maxCols = Math.max(
        1,
        ...block.rows.map((r) => (Array.isArray(r.cells) ? r.cells.length : 0))
      );
      const colWidth = Math.max(800, Math.floor(9355 / maxCols));

      const tableRows = block.rows.map((row) => {
        const paddedCells = [...(row.cells || [])];
        while (paddedCells.length < maxCols) {
          paddedCells.push({ text: '', isHeader: false, replacements: [] });
        }

        return new TableRow({
          children: paddedCells.map((cell) => {
            const cellReps = Array.isArray(cell.replacements) ? cell.replacements : [];
            let cellText = String(cell.text ?? '').replace(/\r?\n/g, ' ').trim();
            const normalizedReps = cellReps.map((r) => ({ ...r }));

            if (!cellText && normalizedReps.length > 0) {
              cellText = '........';
              normalizedReps[0] = {
                ...normalizedReps[0],
                targetSnippet: '........',
              };
            }

            if (cellText) {
              expectedParagraphs.push({
                rawText: cellText,
                replacements: normalizedReps,
              });
            }

            const cellFont = String(cell.fontFamily || '').trim() || docDefaultFont;
            const cellHalfPts = toHalfPts(
              cell.fontSizePt,
              Math.max(18, docDefaultHalfPts - 2)
            );
            const cellBold =
              typeof cell.bold === 'boolean' ? cell.bold : Boolean(cell.isHeader);
            const cellItalic = Boolean(cell.italic);
            const cellColor = toColorHex(cell.colorHex, '0F172A');
            const cellAlign = toAlignmentType(
              cell.alignment,
              cell.isHeader ? AlignmentType.CENTER : AlignmentType.LEFT
            );

            return new TableCell({
              width: { size: colWidth, type: WidthType.DXA },
              borders: {
                top: tableBorder,
                bottom: tableBorder,
                left: tableBorder,
                right: tableBorder,
              },
              margins: { top: 80, bottom: 80, left: 100, right: 100 },
              ...(cell.isHeader
                ? {
                    shading: {
                      type: ShadingType.CLEAR,
                      fill: 'F1F5F9',
                    },
                  }
                : {}),
              children: [
                new Paragraph({
                  alignment: cellAlign,
                  spacing: { before: 20, after: 20, line: 260 },
                  children: [
                    new TextRun({
                      text: cellText,
                      font: cellFont,
                      size: cellHalfPts,
                      bold: cellBold,
                      italics: cellItalic,
                      color: cellColor,
                    }),
                  ],
                }),
              ],
            });
          }),
        });
      });

      docChildren.push(
        new Table({
          layout: TableLayoutType.FIXED,
          width: { size: 9355, type: WidthType.DXA },
          rows: tableRows,
        })
      );
      continue;
    }

    const rawBlockText = String(block.text || '');
    const lines = rawBlockText
      .split(/\r?\n/)
      .map((l) => l.trimEnd())
      .filter((l) => l.trim().length > 0);
    const blockReps = Array.isArray(block.replacements) ? block.replacements : [];

    for (const line of lines) {
      const lineReps = blockReps.filter(
        (r) =>
          r.targetSnippet &&
          (line.includes(r.targetSnippet) ||
            line.toLowerCase().includes(r.targetSnippet.toLowerCase()))
      );
      expectedParagraphs.push({
        rawText: line,
        replacements: lineReps,
      });

      const isTitle = block.blockType === 'TITLE';
      const isCenterBold = block.blockType === 'CENTER_BOLD';
      const isHeading = block.blockType === 'HEADING';

      const blockFont = String(block.fontFamily || '').trim() || docDefaultFont;
      const fallbackHalfPts = isTitle
        ? Math.max(26, docDefaultHalfPts + 4)
        : isCenterBold
        ? Math.max(22, docDefaultHalfPts + 1)
        : docDefaultHalfPts;
      const blockHalfPts = toHalfPts(block.fontSizePt, fallbackHalfPts);
      const blockBold =
        typeof block.bold === 'boolean'
          ? block.bold
          : isTitle || isCenterBold || isHeading;
      const blockItalic = Boolean(block.italic);
      const blockColor = toColorHex(block.colorHex, '0F172A');
      const blockAlign = toAlignmentType(
        block.alignment,
        isTitle || isCenterBold ? AlignmentType.CENTER : AlignmentType.LEFT
      );

      docChildren.push(
        new Paragraph({
          alignment: blockAlign,
          spacing: {
            before: isTitle ? 120 : isHeading ? 100 : 0,
            after: isTitle ? 120 : isHeading ? 60 : 75,
            line: 276,
          },
          children: [
            new TextRun({
              text: line,
              font: blockFont,
              size: blockHalfPts,
              bold: blockBold,
              italics: blockItalic,
              color: blockColor,
            }),
          ],
        })
      );
    }
  }

  const doc = new Document({
    styles: {
      default: {
        document: {
          run: {
            font: docDefaultFont,
            size: docDefaultHalfPts,
            color: '0F172A',
          },
        },
      },
    },
    sections: [
      {
        properties: {
          page: {
            size: { width: 11906, height: 16838 },
            margin: { top: 1134, bottom: 1134, left: 1417, right: 1134 },
          },
        },
        children:
          docChildren.length > 0
            ? docChildren
            : [
                new Paragraph({
                  children: [
                    new TextRun({
                      text: 'HỢP ĐỒNG CUNG CẤP DỊCH VỤ',
                      font: docDefaultFont,
                      size: Math.max(26, docDefaultHalfPts + 4),
                      bold: true,
                    }),
                  ],
                }),
              ],
      },
    ],
  });

  const blob = await Packer.toBlob(doc);
  const binary = await blob.arrayBuffer();
  const slots = extractDocxTaggableSlots(binary);

  const normCmp = (s: string) => s.replace(/\s+/g, ' ').trim().toLowerCase();
  const precomputedMappings: BuiltDocxFromBlocksResult['precomputedMappings'] = [];
  let slotCursor = 0;

  expectedParagraphs.forEach((exp, expIdx) => {
    const expNorm = normCmp(exp.rawText);
    let matchedSlot: DocxExtractedSlot | undefined;

    for (let i = slotCursor; i < slots.length; i += 1) {
      const candidate = slots[i];
      const candNorm = normCmp(candidate.text || '');
      if (candNorm && candNorm === expNorm) {
        matchedSlot = candidate;
        slotCursor = i + 1;
        break;
      }
    }

    if (!matchedSlot && exp.replacements.length > 0) {
      const firstNeedle = normCmp(exp.replacements[0]?.targetSnippet || '');
      for (let i = slotCursor; i < slots.length; i += 1) {
        const candidate = slots[i];
        const candNorm = normCmp(candidate.text || '');
        if (firstNeedle && candNorm.includes(firstNeedle)) {
          matchedSlot = candidate;
          slotCursor = i + 1;
          break;
        }
      }
    }

    if (!matchedSlot || exp.replacements.length === 0) return;

    exp.replacements.forEach((rep, repIdx) => {
      precomputedMappings.push({
        id: `convtag_${Date.now()}_${expIdx}_${repIdx}`,
        slotId: matchedSlot!.slotId,
        actionType: matchedSlot!.isEmptyCell ? 'FILL_EMPTY' : 'REPLACE_TEXT',
        anchorText: matchedSlot!.isEmptyCell ? '' : matchedSlot!.text,
        targetSnippet: matchedSlot!.isEmptyCell ? '' : rep.targetSnippet,
        suggestedTag: rep.suggestedTag,
        confidence: rep.confidence,
        reason: rep.reason || 'AI tự bốc tách khi chuyển đổi sang mẫu Word',
      });
    });
  });

  return {
    binary,
    slots,
    precomputedMappings,
  };
}

export async function generateQuoteProposalDocx(params: {
  customerSegment: string;
  customerName?: string;
  taxId?: string;
  customerNeed: string;
  senderName?: string;
  result: {
    needSummary: string;
    plans: Array<{
      planName: string;
      badge: string;
      services: string[];
      packageName: string;
      cycleMonths: number;
      feePreTax: number;
      equipmentFee: number;
      equipmentQty: number;
      summary: string;
      priceSourceNote: string;
    }>;
    zaloQuoteMessage: string;
  };
}): Promise<{ blob: Blob; fileName: string }> {
  const { customerSegment, customerName, taxId, customerNeed, senderName, result } = params;
  const blocks: ConvertedTemplateBlock[] = [
    {
      blockType: 'CENTER_BOLD',
      text: 'VNPT — ĐỀ XUẤT BÁO GIÁ & PHƯƠNG ÁN DỊCH VỤ SỐ',
    },
    {
      blockType: 'TITLE',
      text: 'BẢNG ĐỀ XUẤT GÓI CƯỚC DỊCH VỤ VNPT',
    },
    {
      blockType: 'PARAGRAPH',
      text: [
        customerName ? `Kính gửi: ${customerName}` : `Phân khúc khách hàng: ${customerSegment}`,
        taxId ? `Mã số thuế / CCCD: ${taxId}` : '',
        senderName ? `Chuyên viên tư vấn VNPT: ${senderName}` : '',
        `Nhu cầu khách hàng: ${customerNeed}`,
      ]
        .filter(Boolean)
        .join('\n'),
    },
    {
      blockType: 'HEADING',
      text: 'I. TÓM TẮT NHU CẦU & TƯ VẤN',
    },
    {
      blockType: 'PARAGRAPH',
      text: result.needSummary || customerNeed,
    },
    {
      blockType: 'HEADING',
      text: 'II. CÁC PHƯƠNG ÁN BÁO GIÁ ĐỀ XUẤT',
    },
    {
      blockType: 'TABLE',
      rows: [
        {
          cells: [
            { text: 'STT', isHeader: true },
            { text: 'Phương án & Gói cước', isHeader: true },
            { text: 'Dịch vụ & Chu kỳ', isHeader: true },
            { text: 'Trước VAT', isHeader: true },
            { text: `Sau VAT (${getDefaultTaxRatePct()}%)`, isHeader: true },
            { text: 'Ghi chú', isHeader: true },
          ],
        },
        ...result.plans.map((plan, idx) => {
          const preTax = plan.feePreTax + plan.equipmentFee;
          const afterVat = Math.round(preTax * (1 + getDefaultTaxRatePct() / 100));
          return {
            cells: [
              { text: String(idx + 1), isHeader: false },
              {
                text: `${plan.planName}${plan.badge ? ` (${plan.badge})` : ''} — ${plan.packageName}`,
                isHeader: false,
              },
              {
                text: `${plan.services.join(', ')} · ${plan.cycleMonths > 0 ? `${plan.cycleMonths} tháng` : 'Theo gói'}${
                  plan.equipmentFee > 0 ? ` (+TB SL ${plan.equipmentQty || 1})` : ''
                }`,
                isHeader: false,
              },
              { text: formatVND(preTax), isHeader: false },
              { text: formatVND(afterVat), isHeader: false },
              {
                text: [plan.summary, plan.priceSourceNote].filter(Boolean).join(' · '),
                isHeader: false,
              },
            ],
          };
        }),
      ],
    },
    ...(result.zaloQuoteMessage
      ? [
          { blockType: 'HEADING' as const, text: 'III. NỘI DUNG BÁO GIÁ TÓM TẮT' },
          { blockType: 'PARAGRAPH' as const, text: result.zaloQuoteMessage },
        ]
      : []),
  ];

  const built = await buildDocxFromConvertedBlocks(blocks);
  const blob = new Blob([built.binary], {
    type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  });
  const slug = (customerName || customerSegment || 'VNPT')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .slice(0, 40);
  return {
    blob,
    fileName: `BaoGia_DeXuat_${slug}.docx`,
  };
}


export function applyDocxFontOverride(
  arrayBuffer: ArrayBuffer,
  fontFamily: string,
  fontSizePt: number
): ArrayBuffer {
  if (fontFamily === 'ORIGINAL' && (!fontSizePt || fontSizePt <= 0)) {
    return arrayBuffer;
  }

  const zip = new PizZip(arrayBuffer);
  const parser = new DOMParser();
  const serializer = new XMLSerializer();
  const halfPts = fontSizePt > 0 ? String(Math.round(fontSizePt * 2)) : '';

  const targetParts = Object.keys(zip.files).filter(
    (name) =>
      !zip.files[name].dir &&
      /^word\/(document|styles|header\d+|footer\d+)\.xml$/i.test(name)
  );

  const ensureChild = (parent: Element, doc: globalThis.Document, localName: string): Element => {
    const existing = Array.from(parent.childNodes).find(
      (n) => n.nodeType === 1 && getLocalTagName(n) === localName
    ) as Element | undefined;
    if (existing) return existing;
    const el = doc.createElementNS(W_NS, `w:${localName}`);
    parent.insertBefore(el, parent.firstChild);
    return el;
  };

  for (const partName of targetParts) {
    const xmlStr = zip.file(partName)?.asText();
    if (!xmlStr) continue;
    const doc = parser.parseFromString(xmlStr, 'application/xml');

    const rPrList = Array.from(doc.getElementsByTagNameNS('*', 'rPr'));
    for (const rPr of rPrList) {
      if (fontFamily !== 'ORIGINAL') {
        const rFonts = ensureChild(rPr, doc, 'rFonts');
        rFonts.setAttributeNS(W_NS, 'w:ascii', fontFamily);
        rFonts.setAttributeNS(W_NS, 'w:hAnsi', fontFamily);
        rFonts.setAttributeNS(W_NS, 'w:cs', fontFamily);
        rFonts.setAttributeNS(W_NS, 'w:eastAsia', fontFamily);
      }
      if (halfPts) {
        const sz = ensureChild(rPr, doc, 'sz');
        sz.setAttributeNS(W_NS, 'w:val', halfPts);
        const szCs = ensureChild(rPr, doc, 'szCs');
        szCs.setAttributeNS(W_NS, 'w:val', halfPts);
      }
    }

    if (partName === 'word/document.xml') {
      const runs = Array.from(doc.getElementsByTagNameNS('*', 'r'));
      for (const runEl of runs) {
        const rPr = ensureChild(runEl, doc, 'rPr');
        if (fontFamily !== 'ORIGINAL') {
          const rFonts = ensureChild(rPr, doc, 'rFonts');
          rFonts.setAttributeNS(W_NS, 'w:ascii', fontFamily);
          rFonts.setAttributeNS(W_NS, 'w:hAnsi', fontFamily);
          rFonts.setAttributeNS(W_NS, 'w:cs', fontFamily);
        }
        if (halfPts) {
          const hasExplicitSz = Array.from(rPr.childNodes).some(
            (n) => n.nodeType === 1 && getLocalTagName(n) === 'sz'
          );
          if (!hasExplicitSz) {
            const sz = doc.createElementNS(W_NS, 'w:sz');
            sz.setAttributeNS(W_NS, 'w:val', halfPts);
            const szCs = doc.createElementNS(W_NS, 'w:szCs');
            szCs.setAttributeNS(W_NS, 'w:val', halfPts);
            rPr.appendChild(sz);
            rPr.appendChild(szCs);
          }
        }
      }
    }

    zip.file(partName, serializer.serializeToString(doc));
  }

  const out = zip.generate({ type: 'uint8array' });
  return new Uint8Array(out).buffer;
}

export type DocxPaperSizeMode = 'A4_PORTRAIT' | 'A4_COMPACT' | 'ORIGINAL';

const A4_WIDTH_TWIPS = 11906; // 210mm
const A4_HEIGHT_TWIPS = 16838; // 297mm

/**
 * Normalizes every section (<w:sectPr>) in a .docx file to ISO A4 Portrait (210mm x 297mm),
 * applies clean Vietnamese administrative margins when needed, and scales down oversized
 * tables so they never overflow outside the A4 printable area during editing or printing.
 */
export function applyDocxA4PageSetup(
  arrayBuffer: ArrayBuffer,
  mode: DocxPaperSizeMode
): ArrayBuffer {
  if (mode === 'ORIGINAL') return arrayBuffer;

  const zip = new PizZip(arrayBuffer);
  const docXmlStr = zip.file('word/document.xml')?.asText();
  if (!docXmlStr) return arrayBuffer;

  const parser = new DOMParser();
  const serializer = new XMLSerializer();
  const doc = parser.parseFromString(docXmlStr, 'application/xml');
  if (doc.getElementsByTagName('parsererror').length > 0) return arrayBuffer;

  const bodyEl = doc.getElementsByTagNameNS('*', 'body')[0];
  if (!bodyEl) return arrayBuffer;

  const getChildByLocal = (parent: Element, local: string): Element | undefined =>
    Array.from(parent.childNodes).find(
      (n) => n.nodeType === 1 && getLocalTagName(n) === local
    ) as Element | undefined;

  const getAttrInt = (el: Element | undefined, localAttr: string): number => {
    if (!el) return 0;
    const raw =
      el.getAttributeNS(W_NS, localAttr) ||
      el.getAttribute(`w:${localAttr}`) ||
      el.getAttribute(localAttr) ||
      '';
    const parsed = parseInt(raw, 10);
    return Number.isFinite(parsed) ? parsed : 0;
  };

  // Ensure body has a trailing <w:sectPr>
  let sectPrList = Array.from(doc.getElementsByTagNameNS('*', 'sectPr'));
  const bodyDirectSectPr = getChildByLocal(bodyEl, 'sectPr');
  if (!bodyDirectSectPr) {
    const newSectPr = doc.createElementNS(W_NS, 'w:sectPr');
    bodyEl.appendChild(newSectPr);
    sectPrList = [...sectPrList, newSectPr];
  }

  // Standard VNPT / ND30 A4 margins vs Compact A4 margins (in twips: 1mm ≈ 56.7 twips)
  const targetMargins =
    mode === 'A4_COMPACT'
      ? { top: 850, bottom: 850, left: 964, right: 850, header: 567, footer: 567 }
      : { top: 1134, bottom: 1134, left: 1418, right: 1134, header: 720, footer: 720 };

  let minPrintableWidthTwips = A4_WIDTH_TWIPS - targetMargins.left - targetMargins.right;

  for (const sectPr of sectPrList) {
    let pgSz = getChildByLocal(sectPr, 'pgSz');
    let pgMar = getChildByLocal(sectPr, 'pgMar');

    if (!pgSz) {
      pgSz = doc.createElementNS(W_NS, 'w:pgSz');
      if (pgMar) {
        sectPr.insertBefore(pgSz, pgMar);
      } else {
        sectPr.appendChild(pgSz);
      }
    }
    pgSz.setAttributeNS(W_NS, 'w:w', String(A4_WIDTH_TWIPS));
    pgSz.setAttributeNS(W_NS, 'w:h', String(A4_HEIGHT_TWIPS));
    pgSz.removeAttributeNS(W_NS, 'orient');
    pgSz.removeAttribute('w:orient');
    pgSz.removeAttribute('orient');

    if (!pgMar) {
      pgMar = doc.createElementNS(W_NS, 'w:pgMar');
      if (pgSz.nextSibling) {
        sectPr.insertBefore(pgMar, pgSz.nextSibling);
      } else {
        sectPr.appendChild(pgMar);
      }
    }

    const curTop = getAttrInt(pgMar, 'top');
    const curBottom = getAttrInt(pgMar, 'bottom');
    const curLeft = getAttrInt(pgMar, 'left');
    const curRight = getAttrInt(pgMar, 'right');

    // Faithfully preserve the uploaded file's original margins whenever they are valid for A4
    const hasValidOriginalMargins =
      curTop >= 200 &&
      curTop <= 3400 &&
      curBottom >= 200 &&
      curBottom <= 3400 &&
      curLeft >= 200 &&
      curLeft <= 3400 &&
      curRight >= 200 &&
      curRight <= 3400 &&
      curLeft + curRight <= 5500;

    const finalMar =
      mode === 'A4_PORTRAIT' && hasValidOriginalMargins
        ? {
            top: curTop,
            bottom: curBottom,
            left: curLeft,
            right: curRight,
            header: getAttrInt(pgMar, 'header') || targetMargins.header,
            footer: getAttrInt(pgMar, 'footer') || targetMargins.footer,
          }
        : targetMargins;

    pgMar.setAttributeNS(W_NS, 'w:top', String(finalMar.top));
    pgMar.setAttributeNS(W_NS, 'w:right', String(finalMar.right));
    pgMar.setAttributeNS(W_NS, 'w:bottom', String(finalMar.bottom));
    pgMar.setAttributeNS(W_NS, 'w:left', String(finalMar.left));
    pgMar.setAttributeNS(W_NS, 'w:header', String(finalMar.header));
    pgMar.setAttributeNS(W_NS, 'w:footer', String(finalMar.footer));
    pgMar.setAttributeNS(W_NS, 'w:gutter', '0');

    const printableW = A4_WIDTH_TWIPS - finalMar.left - finalMar.right;
    if (printableW > 4000 && printableW < minPrintableWidthTwips) {
      minPrintableWidthTwips = printableW;
    }
  }

  // Prevent negative right indents (<w:ind w:right="-...">) from pulling text past the A4 right edge
  const indElements = Array.from(doc.getElementsByTagNameNS('*', 'ind'));
  for (const indEl of indElements) {
    const rightVal = getAttrInt(indEl, 'right');
    if (rightVal < -120) {
      indEl.setAttributeNS(W_NS, 'w:right', '0');
    }
    const endVal = getAttrInt(indEl, 'end');
    if (endVal < -120) {
      indEl.setAttributeNS(W_NS, 'w:end', '0');
    }
  }

  // Clamp any oversized tables (including inside SDT content controls) so they fit cleanly within A4 printable width
  const allTables = Array.from(doc.getElementsByTagNameNS('*', 'tbl'));

  for (const tbl of allTables) {
    const tblPr = getChildByLocal(tbl, 'tblPr');
    const tblW = tblPr ? getChildByLocal(tblPr, 'tblW') : undefined;
    const tblWType =
      tblW?.getAttributeNS(W_NS, 'type') ||
      tblW?.getAttribute('w:type') ||
      tblW?.getAttribute('type') ||
      '';
    const tblWVal = tblWType === 'dxa' || !tblWType ? getAttrInt(tblW, 'w') : 0;

    const tblGrid = getChildByLocal(tbl, 'tblGrid');
    const gridCols = tblGrid
      ? (Array.from(tblGrid.childNodes).filter(
          (n) => n.nodeType === 1 && getLocalTagName(n) === 'gridCol'
        ) as Element[])
      : [];
    const gridSum = gridCols.reduce((sum, col) => sum + getAttrInt(col, 'w'), 0);

    const maxTblWidth = Math.max(tblWVal, gridSum);
    if (maxTblWidth > minPrintableWidthTwips + 60) {
      const ratio = minPrintableWidthTwips / maxTblWidth;
      if (tblW && (tblWType === 'dxa' || !tblWType) && tblWVal > 0) {
        tblW.setAttributeNS(W_NS, 'w:w', String(Math.floor(tblWVal * ratio)));
      }
      for (const col of gridCols) {
        const w = getAttrInt(col, 'w');
        if (w > 0) {
          col.setAttributeNS(W_NS, 'w:w', String(Math.max(180, Math.floor(w * ratio))));
        }
      }
      // Scale direct row cells (not nested tables)
      const rows = Array.from(tbl.childNodes).filter(
        (n) => n.nodeType === 1 && getLocalTagName(n) === 'tr'
      ) as Element[];
      for (const tr of rows) {
        const cells = Array.from(tr.childNodes).filter(
          (n) => n.nodeType === 1 && getLocalTagName(n) === 'tc'
        ) as Element[];
        for (const tc of cells) {
          const tcPr = getChildByLocal(tc, 'tcPr');
          const tcW = tcPr ? getChildByLocal(tcPr, 'tcW') : undefined;
          const tcType =
            tcW?.getAttributeNS(W_NS, 'type') ||
            tcW?.getAttribute('w:type') ||
            tcW?.getAttribute('type') ||
            '';
          if (tcW && (tcType === 'dxa' || !tcType)) {
            const w = getAttrInt(tcW, 'w');
            if (w > 0) {
              tcW.setAttributeNS(W_NS, 'w:w', String(Math.max(180, Math.floor(w * ratio))));
            }
          }
        }
      }
    }
  }

  zip.file('word/document.xml', serializer.serializeToString(doc));
  const out = zip.generate({ type: 'uint8array' });
  return new Uint8Array(out).buffer;
}

/**
 * Post-processes docx-preview's rendered DOM so flexbox children (<article>, <header>, <footer>),
 * negative right paragraph margins, unbreakable white-space:pre dot runs, or oversized tables
 * can NEVER stretch wider than the A4 page and get clipped on the right edge.
 */
export function sanitizeRenderedDocxLayout(hostEl: HTMLElement | null): void {
  if (!hostEl) return;
  const sections = Array.from(hostEl.querySelectorAll('section.docx')) as HTMLElement[];

  for (const secEl of sections) {
    // 1. Lock direct structural flex children inside section.docx to 100% width
    const structuralChildren = Array.from(secEl.children) as HTMLElement[];
    for (const child of structuralChildren) {
      const tag = child.tagName.toLowerCase();
      if (tag === 'article' || tag === 'header' || tag === 'footer') {
        child.style.width = '100%';
        child.style.maxWidth = '100%';
        child.style.minWidth = '0';
        child.style.boxSizing = 'border-box';
      }
    }

    const secStyle = window.getComputedStyle(secEl);
    const padLeft = parseFloat(secStyle.paddingLeft) || 0;
    const padRight = parseFloat(secStyle.paddingRight) || 0;
    const contentMaxWidth = Math.max(320, secEl.clientWidth - padLeft - padRight);

    // 2. Clamp negative right indents & runaway widths on paragraphs
    const paragraphs = Array.from(secEl.querySelectorAll('p')) as HTMLElement[];
    for (const pEl of paragraphs) {
      const pcs = window.getComputedStyle(pEl);
      const mRight = parseFloat(pcs.marginRight) || 0;
      if (mRight < -2) {
        pEl.style.marginRight = '0px';
        pEl.style.marginInlineEnd = '0px';
      }
      const mLeft = parseFloat(pcs.marginLeft) || 0;
      if (mLeft < -24) {
        pEl.style.marginLeft = '0px';
        pEl.style.marginInlineStart = '0px';
      } else if (mLeft > contentMaxWidth * 0.72) {
        pEl.style.marginLeft = `${Math.round(contentMaxWidth * 0.45)}px`;
        pEl.style.marginInlineStart = `${Math.round(contentMaxWidth * 0.45)}px`;
      }
    }

    // 3. Convert white-space: pre spans (e.g. long dotted lines) to pre-wrap so they wrap inside margins
    const spans = Array.from(secEl.querySelectorAll('span')) as HTMLElement[];
    for (const spEl of spans) {
      if (spEl.style.whiteSpace === 'pre') {
        spEl.style.whiteSpace = 'pre-wrap';
      }
    }

    // 4. Only touch tables that actually overflow past the page printable width
    const tables = Array.from(secEl.querySelectorAll('table')) as HTMLTableElement[];
    for (const tbl of tables) {
      if (tbl.offsetWidth > contentMaxWidth + 4) {
        tbl.style.width = '100%';
        tbl.style.maxWidth = '100%';
        tbl.style.marginLeft = '0px';
        tbl.style.marginRight = '0px';
        const cols = Array.from(tbl.querySelectorAll(':scope > colgroup > col')) as HTMLElement[];
        if (cols.length > 0) {
          const widths = cols.map((c) => parseFloat(window.getComputedStyle(c).width) || 0);
          const total = widths.reduce((a, b) => a + b, 0);
          if (total > 0) {
            cols.forEach((c, idx) => {
              const pct = ((widths[idx] / total) * 100).toFixed(2);
              c.style.width = `${pct}%`;
            });
            tbl.style.tableLayout = 'fixed';
          }
        }
      }
    }
  }
}



