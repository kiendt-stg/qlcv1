import PizZip from 'pizzip';
import Docxtemplater from 'docxtemplater';
import {
  AlignmentType,
  Document,
  Packer,
  Paragraph,
  TextRun,
} from 'docx';
import { ContractRecord, UserProfile } from '../types';
import {
  computeRecordMetrics,
  computeRenewalInfo,
  formatDateVN,
  formatVND,
  normalizeUnitHeader,
  numberToVietnameseCurrencyWords,
  parseRecordServices,
} from './formatters';
import { sanitizeVietQrText, SHB_BANK_QR_CONFIG } from './vietqr';
import type { WordExportFormValues, WordTemplateKind } from './docxExport';
import { buildGeneratedDocxFileName } from './generatedContractStore';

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

export function buildWordMergeData(
  record: ContractRecord,
  profile: UserProfile,
  username: string,
  form: WordExportFormValues
): Record<string, unknown> {
  const m = computeRecordMetrics(record, 'ALL');
  const rInfo = computeRenewalInfo(record);
  const services = parseRecordServices(record);
  const serviceText = services.join(', ') || 'Dịch vụ VNPT';
  const unitHeader = normalizeUnitHeader(profile.unitHeader);
  const creatorName = profile.displayName || username || 'Chuyên viên Kinh doanh VNPT';
  const sideBRep = profile.approverName?.trim() || creatorName;
  const sideBTitle =
    profile.approverJobTitle?.trim() || profile.jobTitle?.trim() || 'Đại diện được ủy quyền';

  const docDate = form.documentDateISO || record.contractDate || '2026-01-01';
  const parts = docDate.split('-');
  const day = parts[2] || '';
  const month = parts[1] || '';
  const year = parts[0] || '';
  const dateVN = formatDateVN(docDate);
  const datePhrase =
    parts.length === 3
      ? `${form.locationName ? `${form.locationName}, ` : ''}ngày ${day} tháng ${month} năm ${year}`
      : dateVN;

  const totalPreTax = m.feePreTax + m.equipFeePreTax;
  const totalVat = m.feeAfterTax - totalPreTax;
  const serviceVat = m.serviceAfterTax - m.feePreTax;
  const equipVat = m.equipAfterTax - m.equipFeePreTax;
  const svcQty = Math.max(1, Math.round(Number(form.serviceQty ?? record.serviceQty ?? 1) || 1));
  const svcUnitPreTax = Math.round(m.feePreTax / svcQty);
  const equipUnitPreTax =
    m.equipFeePreTax > 0 ? Math.round(m.equipFeePreTax / (m.equipQty || 1)) : 0;

  const dsHangMuc: Array<{
    stt: number;
    ten: string;
    dvt: string;
    so_luong: number;
    don_gia: string;
    thanh_tien: string;
    tien_vat: string;
    cong: string;
    ghi_chu: string;
  }> = [
    {
      stt: 1,
      ten: record.packageName ? `${serviceText} (${record.packageName})` : serviceText,
      dvt: Number(record.cycleMonths) > 0 ? `${record.cycleMonths} tháng` : 'Gói',
      so_luong: svcQty,
      don_gia: formatNumberNoUnit(svcUnitPreTax),
      thanh_tien: formatNumberNoUnit(m.feePreTax),
      tien_vat: formatNumberNoUnit(serviceVat),
      cong: formatNumberNoUnit(m.serviceAfterTax),
      ghi_chu: record.paymentCode || '',
    },
  ];
  if (m.equipFeePreTax > 0 || m.equipQty > 0) {
    dsHangMuc.push({
      stt: 2,
      ten: 'Thiết bị / USB Token đi kèm',
      dvt: 'Cái',
      so_luong: m.equipQty || 1,
      don_gia: formatNumberNoUnit(equipUnitPreTax),
      thanh_tien: formatNumberNoUnit(m.equipFeePreTax),
      tien_vat: formatNumberNoUnit(equipVat),
      cong: formatNumberNoUnit(m.equipAfterTax),
      ghi_chu: '',
    });
  }

  const transferRef = sanitizeVietQrText(
    `${record.paymentCode || record.subscriberCode || 'VNPT'} ${
      record.invoiceNo ? `HD ${record.invoiceNo}` : ''
    }`,
    50
  );
  const moneyWords = numberToVietnameseCurrencyWords(m.feeAfterTax);
  const customerNameRaw = (form.customerName || record.customerName || '').trim();
  const cycleText = Number(record.cycleMonths) > 0 ? `${record.cycleMonths} tháng` : 'Theo gói cước';

  const repIdCard = (form.representativeIdCard || record.representativeIdCard || '').trim();
  const repIdDateRaw = (form.representativeIdDate || record.representativeIdDate || '').trim();
  const repIdDateFormatted = /^\d{4}-\d{2}-\d{2}$/.test(repIdDateRaw)
    ? formatDateVN(repIdDateRaw)
    : repIdDateRaw;
  const repIdPlace = (form.representativeIdPlace || record.representativeIdPlace || '').trim();
  const customerCategory = form.customerCategory || record.customerCategory || 'INDIVIDUAL_IN_ORG';
  const registrationType = form.registrationType || record.registrationType || 'NEW';
  const handoverName = (
    form.handoverContactName ||
    record.handoverContactName ||
    form.representativeName ||
    ''
  ).trim();
  const handoverTitle = (
    form.handoverContactTitle ||
    record.handoverContactTitle ||
    form.representativeTitle ||
    ''
  ).trim();
  const handoverIdCard = (
    form.handoverContactIdCard ||
    record.handoverContactIdCard ||
    repIdCard ||
    ''
  ).trim();
  const handoverIdDateRaw = (
    form.handoverContactIdDate ||
    record.handoverContactIdDate ||
    repIdDateRaw ||
    ''
  ).trim();
  const handoverIdDateFormatted = /^\d{4}-\d{2}-\d{2}$/.test(handoverIdDateRaw)
    ? formatDateVN(handoverIdDateRaw)
    : handoverIdDateRaw;
  const handoverPhone = (
    form.handoverContactPhone ||
    record.handoverContactPhone ||
    form.customerPhone ||
    ''
  ).trim();
  const handoverEmail = (
    form.handoverContactEmail ||
    record.handoverContactEmail ||
    form.customerEmail ||
    ''
  ).trim();

  const cycleNum = Number(record.cycleMonths) || 0;
  const isSmartCa =
    `${serviceText} ${record.packageName || ''}`.toLowerCase().includes('smartca');
  const pkgLower = (record.packageName || '').toLowerCase();
  const box = (checked: boolean) => (checked ? '☑' : '☐');

  const bm02Row = {
    ho_ten: handoverName || customerNameRaw,
    dia_chi: form.customerAddress || '',
    chuc_vu: handoverTitle || (customerCategory === 'INDIVIDUAL' ? 'Cá nhân' : ''),
    cccd: handoverIdCard || (form.taxId || record.taxId || '').trim(),
    quoc_tich: 'Việt Nam',
    ngay_cap: handoverIdDateFormatted,
    noi_cap: repIdPlace,
    sdt: handoverPhone,
    email: handoverEmail,
  };

  return {
    // Khách hàng (Bên A)
    ten_khach_hang: customerNameRaw,
    ten_khach_hang_hoa: customerNameRaw.toUpperCase(),
    khach_hang: customerNameRaw,
    mst: (form.taxId || record.taxId || '').trim(),
    ma_so_thue: (form.taxId || record.taxId || '').trim(),
    cccd: repIdCard || (form.taxId || record.taxId || '').trim(),
    mst_cccd: (form.taxId || record.taxId || '').trim(),
    dia_chi: form.customerAddress || '',
    dia_chi_kh: form.customerAddress || '',
    nguoi_dai_dien: form.representativeName || '',
    dai_dien_a: form.representativeName || '',
    chuc_vu: form.representativeTitle || '',
    chuc_vu_a: form.representativeTitle || '',
    cccd_dai_dien: repIdCard,
    so_cccd_dai_dien: repIdCard,
    ngay_cap_cccd: repIdDateFormatted,
    ngay_cap: repIdDateFormatted,
    noi_cap_cccd: repIdPlace,
    noi_cap: repIdPlace,
    sdt_kh: form.customerPhone || '',
    dien_thoai_kh: form.customerPhone || '',
    sdt_a: form.customerPhone || '',
    email_kh: form.customerEmail || '',
    email_a: form.customerEmail || '',
    website_kh: (form.customerWebsite || record.customerWebsite || '').trim(),
    stk_kh: (form.customerBankAccount || record.customerBankAccount || '').trim(),
    ngan_hang_kh: (form.customerBankName || record.customerBankName || '').trim(),
    so_dkdn: (form.businessLicenseNo || record.businessLicenseNo || '').trim(),
    giay_uy_quyen: (form.authorizationDoc || record.authorizationDoc || '').trim(),
    ten_dau_moi: handoverName,
    chuc_vu_dau_moi: handoverTitle,
    cccd_dau_moi: handoverIdCard,
    so_cccd_dau_moi: handoverIdCard,
    ngay_cap_cccd_dau_moi: handoverIdDateFormatted,
    sdt_dau_moi: handoverPhone,
    email_dau_moi: handoverEmail,

    // Checkboxes chuẩn BM 01 & Mục III (Mẫu 86 / Mẫu 07 VNPT-CA)
    tick_to_chuc: box(customerCategory === 'ORG'),
    tick_ca_nhan_tc: box(customerCategory === 'INDIVIDUAL_IN_ORG'),
    tick_ca_nhan: box(customerCategory === 'INDIVIDUAL'),
    tick_cap_moi: box(registrationType === 'NEW'),
    tick_gia_han: box(registrationType === 'RENEW'),
    tick_1_nam: box(cycleNum === 12),
    tick_2_nam: box(cycleNum === 24),
    tick_3_nam: box(cycleNum === 36),
    tick_thang_khac: box(cycleNum > 0 && cycleNum !== 12 && cycleNum !== 24 && cycleNum !== 36),
    so_thang_khac:
      cycleNum > 0 && cycleNum !== 12 && cycleNum !== 24 && cycleNum !== 36
        ? String(cycleNum)
        : '......',
    tick_vnpt_ca: box(!isSmartCa),
    tick_smartca: box(isSmartCa),
    tick_vnpt_tao_khoa: box(!isSmartCa),
    tick_kh_tu_tao: box(false),
    tick_smartca_cb: box(isSmartCa && pkgLower.includes('cơ bản')),
    tick_smartca_nc: box(isSmartCa && pkgLower.includes('nâng cao')),
    tick_smartca_tc_cb: box(
      isSmartCa && customerCategory !== 'INDIVIDUAL' && pkgLower.includes('cơ bản')
    ),
    tick_smartca_tc_nc: box(
      isSmartCa && customerCategory !== 'INDIVIDUAL' && pkgLower.includes('nâng cao')
    ),
    tick_smartca_cn_cb: box(
      isSmartCa && customerCategory === 'INDIVIDUAL' && pkgLower.includes('cơ bản')
    ),
    tick_smartca_cn_nc: box(
      isSmartCa && customerCategory === 'INDIVIDUAL' && pkgLower.includes('nâng cao')
    ),
    tick_smartca_1lan: box(
      isSmartCa && (pkgLower.includes('1 lần') || pkgLower.includes('01 lần'))
    ),

    // BM 02: Cá nhân cấp chứng thư số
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

    // Hợp đồng & dịch vụ
    so_hop_dong: form.documentNumber,
    so_van_ban: form.documentNumber,
    ngay_lap: dateVN,
    ngay: day,
    thang: month,
    nam: year,
    dia_danh: form.locationName || '',
    ngay_thang_nam: datePhrase,
    dich_vu: serviceText,
    goi_cuoc: record.packageName || '',
    ma_thue_bao: record.subscriberCode || '',
    ma_thanh_toan: record.paymentCode || '',
    chu_ky: cycleText,
    so_thang: Number(record.cycleMonths) || 0,
    so_luong_dv: svcQty,
    so_luong: svcQty,
    don_gia_dv: formatVND(svcUnitPreTax),
    don_gia_dv_so: formatNumberNoUnit(svcUnitPreTax),
    don_gia: formatNumberNoUnit(svcUnitPreTax),
    ngay_het_han: rInfo.hasCycle ? rInfo.expiryVN : '',
    han_su_dung: rInfo.hasCycle ? rInfo.expiryVN : '',
    ghi_chu: form.handoverNote || record.note || '',
    ghi_chu_ban_giao: form.handoverNote || '',
    ghi_chu_hd: record.note || '',

    // Tài chính & hóa đơn
    tien_truoc_thue: formatVND(m.feePreTax),
    tien_truoc_thue_so: formatNumberNoUnit(m.feePreTax),
    phi_dv: formatVND(m.feePreTax),
    phi_dich_vu: formatVND(m.feePreTax),
    phi_thiet_bi: m.equipFeePreTax > 0 ? formatVND(m.equipFeePreTax) : '',
    phi_thiet_bi_so: m.equipFeePreTax > 0 ? formatNumberNoUnit(m.equipFeePreTax) : '',
    don_gia_tb_so: m.equipFeePreTax > 0 ? formatNumberNoUnit(equipUnitPreTax) : '',
    so_luong_thiet_bi: m.equipQty > 0 ? m.equipQty : '',
    tien_vat_dv: formatVND(serviceVat),
    tien_vat_dv_so: formatNumberNoUnit(serviceVat),
    tong_dv_sau_thue: formatVND(m.serviceAfterTax),
    tong_dv_sau_thue_so: formatNumberNoUnit(m.serviceAfterTax),
    tien_vat_tb: m.equipFeePreTax > 0 ? formatVND(equipVat) : '',
    tien_vat_tb_so: m.equipFeePreTax > 0 ? formatNumberNoUnit(equipVat) : '',
    tong_tb_sau_thue: m.equipFeePreTax > 0 ? formatVND(m.equipAfterTax) : '',
    tong_tb_sau_thue_so:
      m.equipFeePreTax > 0 ? formatNumberNoUnit(m.equipAfterTax) : '',
    tong_truoc_thue: formatVND(totalPreTax),
    tong_truoc_thue_so: formatNumberNoUnit(totalPreTax),
    tien_vat: formatVND(totalVat),
    tien_vat_so: formatNumberNoUnit(totalVat),
    vat: formatVND(totalVat),
    thue_vat: formatVND(totalVat),
    tong_sau_thue: formatVND(m.feeAfterTax),
    tong_sau_thue_so: formatNumberNoUnit(m.feeAfterTax),
    tong_tien: formatVND(m.feeAfterTax),
    thanh_tien: formatVND(m.feeAfterTax),
    tien_bang_chu: moneyWords,
    bang_chu: moneyWords,
    so_hoa_don: record.invoiceNo || '',
    ngay_hoa_don: record.invoiceDate ? formatDateVN(record.invoiceDate) : '',
    ngay_thanh_toan: record.paymentDate ? formatDateVN(record.paymentDate) : '',
    noi_dung_ck: transferRef,
    stk_vnpt: SHB_BANK_QR_CONFIG.accountNo,
    ngan_hang_vnpt: SHB_BANK_QR_CONFIG.bankName,
    chu_tk_vnpt: SHB_BANK_QR_CONFIG.accountName,
    ds_hang_muc: dsHangMuc,
    hang_muc: dsHangMuc,

    // Bên B (VNPT & Nhân viên)
    don_vi: unitHeader,
    noi_lam_viec: profile.workplace || '',
    nguoi_lap: creatorName,
    ten_nv: creatorName,
    ma_nv: profile.employeeCode || '',
    chuc_danh_nv: profile.jobTitle || 'Chuyên viên Kinh doanh',
    sdt_nv: profile.phoneNumber || '',
    nguoi_ky_b: sideBRep,
    dai_dien_b: sideBRep,
    chuc_vu_ky_b: sideBTitle,
    chuc_vu_b: sideBTitle,
  };
}

export async function mergeCustomDocxTemplate(
  arrayBuffer: ArrayBuffer,
  record: ContractRecord,
  profile: UserProfile,
  username: string,
  form: WordExportFormValues,
  _templateName?: string
): Promise<{ blob: Blob; fileName: string }> {
  const { delimiterMode } = inspectDocxTemplate(arrayBuffer);
  const zip = new PizZip(arrayBuffer);
  const data = buildWordMergeData(record, profile, username, form);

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
  serviceLabel = 'Dịch vụ VNPT'
): Promise<{ blob: Blob; fileName: string }> {
  const mk = (text: string, bold = false, center = false, size = 25) =>
    new Paragraph({
      alignment: center ? AlignmentType.CENTER : AlignmentType.LEFT,
      spacing: { after: 100, line: 276 },
      children: [
        new TextRun({
          text,
          font: 'Times New Roman',
          size,
          bold,
          color: '0F172A',
        }),
      ],
    });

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
          mk('{don_vi} — CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM', true, true, 24),
          mk('Độc lập - Tự do - Hạnh phúc', true, true, 24),
          mk('', false, true, 20),
          mk(`HỢP ĐỒNG CUNG CẤP DỊCH VỤ (${serviceLabel.toUpperCase()})`, true, true, 28),
          mk('Số: {so_hop_dong}    |    {ngay_thang_nam}', false, true, 23),
          mk('', false, false, 20),
          mk('BÊN A (KHÁCH HÀNG): {ten_khach_hang_hoa}', true),
          mk('Mã số thuế / CCCD: {mst}'),
          mk('Địa chỉ: {dia_chi}'),
          mk('Người đại diện: {nguoi_dai_dien} — Chức vụ: {chuc_vu}'),
          mk('CCCD người đại diện: {cccd_dai_dien} — Ngày cấp: {ngay_cap_cccd} — Nơi cấp: {noi_cap_cccd}'),
          mk('Điện thoại: {sdt_kh} — Email: {email_kh}'),
          mk('', false, false, 18),
          mk('BÊN B (VNPT): {don_vi}', true),
          mk('Địa chỉ giao dịch: {noi_lam_viec}'),
          mk('Người đại diện: {nguoi_ky_b} — Chức vụ: {chuc_vu_ky_b}'),
          mk('Chuyên viên phụ trách: {nguoi_lap} (Mã NV: {ma_nv}, ĐT: {sdt_nv})'),
          mk('', false, false, 18),
          mk('THÔNG TIN DỊCH VỤ VÀ THANH TOÁN:', true),
          mk('- Dịch vụ: {dich_vu} | Gói cước: {goi_cuoc}'),
          mk('- Mã thuê bao: {ma_thue_bao} | Mã thanh toán: {ma_thanh_toan}'),
          mk('- Chu kỳ: {chu_ky} (Hiệu lực dự kiến đến: {ngay_het_han})'),
          mk('- Tiền dịch vụ trước thuế: {tien_truoc_thue} | Thiết bị ({so_luong_thiet_bi} cái): {phi_thiet_bi}'),
          mk('- Thuế VAT (8%): {tien_vat} | Tổng thanh toán: {tong_sau_thue}'),
          mk('- Bằng chữ: {tien_bang_chu}'),
          mk('- Thanh toán chuyển khoản: STK {stk_vnpt} tại {ngan_hang_vnpt} — Nội dung: {noi_dung_ck}'),
          mk('', false, false, 24),
          mk('ĐẠI DIỆN BÊN A: {nguoi_dai_dien}                    ĐẠI DIỆN BÊN B: {nguoi_ky_b}', true, true),
        ],
      },
    ],
  });

  const blob = await Packer.toBlob(doc);
  const safeSvc = serviceLabel
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9_-]+/g, '_');
  return {
    blob,
    fileName: `Mau_Bien_Tron_Chuan_VNPT_${safeSvc || 'Chung'}.docx`,
  };
}
