import { ContractRecord, UserProfile } from '../types';
import {
  computeRecordMetrics,
  computeRenewalInfo,
  formatDateVN,
  formatQtyVN,
  formatVND,
  normalizeUnitHeader,
  numberToVietnameseCurrencyWords,
  parseRecordServices,
  parseVnIntegerInput,
} from './formatters';
import { sanitizeVietQrText, SHB_BANK_QR_CONFIG } from './vietqr';
import type { WordExportFormValues } from './docxExport';

function formatNumberNoUnit(n: number): string {
  return new Intl.NumberFormat('vi-VN').format(Math.round(n || 0));
}

export function buildWordMergeData(
  record: ContractRecord,
  profile: UserProfile,
  username: string,
  form: WordExportFormValues,
  extraVars?: Record<string, string>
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

  const svcQty = parseVnIntegerInput(form.serviceQty ?? m.serviceQty ?? record.serviceQty, 1, 1);
  const svcUnitPreTax = m.unitFeePreTax;
  const svcFeePreTaxTotal = Math.round(svcUnitPreTax * svcQty);
  const serviceAfterTaxTotal =
    svcQty === m.serviceQty
      ? m.serviceAfterTax
      : Math.round(svcFeePreTaxTotal * (1 + m.taxRatePct / 100));
  const serviceVat = serviceAfterTaxTotal - svcFeePreTaxTotal;
  const equipVat = m.equipAfterTax - m.equipFeePreTax;
  const totalPreTax = svcFeePreTaxTotal + m.equipFeePreTax;
  const feeAfterTaxTotal = serviceAfterTaxTotal + m.equipAfterTax;
  const totalVat = feeAfterTaxTotal - totalPreTax;
  const equipUnitPreTax =
    m.equipFeePreTax > 0 ? Math.round(m.equipFeePreTax / (m.equipQty || 1)) : 0;

  const hasCustomItems = Array.isArray(form.customLineItems) && form.customLineItems.length > 0;
  const dsHangMuc: Array<{
    stt: number;
    ten: string;
    ten_hh_dv: string;
    dvt: string;
    so_luong: number;
    don_gia: string;
    thanh_tien: string;
    thue_suat: string;
    tien_vat: string;
    tien_thue: string;
    cong: string;
    tong_cong: string;
    ghi_chu: string;
  }> = hasCustomItems
    ? form.customLineItems!.map((item, idx) => {
        const qty = Math.max(0, Number(item.qty) || 1);
        const unitPre = Math.max(0, Math.round(Number(item.unitPricePreTax) || 0));
        const linePre = Math.round(unitPre * qty);
        const rate = item.taxRatePct !== undefined ? Math.max(0, Number(item.taxRatePct)) : m.taxRatePct;
        const lineVat = Math.round((linePre * rate) / 100);
        const lineAfter = linePre + lineVat;
        const taxLabel = `${rate}%`;
        return {
          stt: idx + 1,
          ten: item.name || 'Dịch vụ VNPT',
          ten_hh_dv: item.name || 'Dịch vụ VNPT',
          dvt: item.unit || 'Gói',
          so_luong: qty,
          don_gia: formatNumberNoUnit(unitPre),
          thanh_tien: formatNumberNoUnit(linePre),
          thue_suat: taxLabel,
          tien_vat: formatNumberNoUnit(lineVat),
          tien_thue: formatNumberNoUnit(lineVat),
          cong: formatNumberNoUnit(lineAfter),
          tong_cong: formatNumberNoUnit(lineAfter),
          ghi_chu: item.note || '',
        };
      })
    : [
        {
          stt: 1,
          ten: record.packageName ? `${serviceText} (${record.packageName})` : serviceText,
          ten_hh_dv: record.packageName ? `${serviceText} (${record.packageName})` : serviceText,
          dvt: Number(record.cycleMonths) > 0 ? `${record.cycleMonths} tháng` : 'Gói',
          so_luong: svcQty,
          don_gia: formatNumberNoUnit(svcUnitPreTax),
          thanh_tien: formatNumberNoUnit(svcFeePreTaxTotal),
          thue_suat: `${m.taxRatePct}%`,
          tien_vat: formatNumberNoUnit(serviceVat),
          tien_thue: formatNumberNoUnit(serviceVat),
          cong: formatNumberNoUnit(serviceAfterTaxTotal),
          tong_cong: formatNumberNoUnit(serviceAfterTaxTotal),
          ghi_chu: record.paymentCode || '',
        },
        ...(m.equipFeePreTax > 0 || m.equipQty > 0
          ? [
              {
                stt: 2,
                ten: 'Thiết bị / USB Token đi kèm',
                ten_hh_dv: 'Thiết bị / USB Token đi kèm',
                dvt: 'Cái',
                so_luong: m.equipQty || 1,
                don_gia: formatNumberNoUnit(equipUnitPreTax),
                thanh_tien: formatNumberNoUnit(m.equipFeePreTax),
                thue_suat: `${m.taxRatePct}%`,
                tien_vat: formatNumberNoUnit(equipVat),
                tien_thue: formatNumberNoUnit(equipVat),
                cong: formatNumberNoUnit(m.equipAfterTax),
                tong_cong: formatNumberNoUnit(m.equipAfterTax),
                ghi_chu: '',
              },
            ]
          : []),
      ];

  const effectiveTotalPreTax = hasCustomItems
    ? form.customLineItems!.reduce(
        (sum, item) => sum + Math.round((Number(item.unitPricePreTax) || 0) * Math.max(0, Number(item.qty) || 1)),
        0
      )
    : totalPreTax;
  const effectiveTotalVat = hasCustomItems
    ? form.customLineItems!.reduce((sum, item) => {
        const linePre = Math.round((Number(item.unitPricePreTax) || 0) * Math.max(0, Number(item.qty) || 1));
        const rate = item.taxRatePct !== undefined ? Math.max(0, Number(item.taxRatePct)) : m.taxRatePct;
        return sum + Math.round((linePre * rate) / 100);
      }, 0)
    : totalVat;
  const effectiveFeeAfterTaxTotal = effectiveTotalPreTax + effectiveTotalVat;

  const transferRef = sanitizeVietQrText(
    `${record.paymentCode || record.subscriberCode || 'VNPT'} ${
      record.invoiceNo ? `HD ${record.invoiceNo}` : ''
    }`,
    50
  );
  const moneyWords = numberToVietnameseCurrencyWords(effectiveFeeAfterTaxTotal);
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
    so_luong_dv: formatQtyVN(svcQty),
    so_luong: formatQtyVN(svcQty),
    don_gia_dv: formatVND(svcUnitPreTax),
    don_gia_dv_so: formatNumberNoUnit(svcUnitPreTax),
    don_gia: formatNumberNoUnit(svcUnitPreTax),
    ngay_het_han: rInfo.hasCycle ? rInfo.expiryVN : '',
    han_su_dung: rInfo.hasCycle ? rInfo.expiryVN : '',
    ghi_chu: form.handoverNote || record.note || '',
    ghi_chu_ban_giao: form.handoverNote || '',
    ghi_chu_hd: record.note || '',

    tien_truoc_thue: formatVND(svcFeePreTaxTotal),
    tien_truoc_thue_so: formatNumberNoUnit(svcFeePreTaxTotal),
    phi_dv: formatVND(svcFeePreTaxTotal),
    phi_dich_vu: formatVND(svcFeePreTaxTotal),
    phi_thiet_bi: m.equipFeePreTax > 0 ? formatVND(m.equipFeePreTax) : '',
    phi_thiet_bi_so: m.equipFeePreTax > 0 ? formatNumberNoUnit(m.equipFeePreTax) : '',
    don_gia_tb_so: m.equipFeePreTax > 0 ? formatNumberNoUnit(equipUnitPreTax) : '',
    so_luong_thiet_bi: m.equipQty > 0 ? m.equipQty : '',
    tien_vat_dv: formatVND(serviceVat),
    tien_vat_dv_so: formatNumberNoUnit(serviceVat),
    tong_dv_sau_thue: formatVND(serviceAfterTaxTotal),
    tong_dv_sau_thue_so: formatNumberNoUnit(serviceAfterTaxTotal),
    tien_vat_tb: m.equipFeePreTax > 0 ? formatVND(equipVat) : '',
    tien_vat_tb_so: m.equipFeePreTax > 0 ? formatNumberNoUnit(equipVat) : '',
    tong_tb_sau_thue: m.equipFeePreTax > 0 ? formatVND(m.equipAfterTax) : '',
    tong_tb_sau_thue_so:
      m.equipFeePreTax > 0 ? formatNumberNoUnit(m.equipAfterTax) : '',
    tong_truoc_thue: formatVND(effectiveTotalPreTax),
    tong_truoc_thue_so: formatNumberNoUnit(effectiveTotalPreTax),
    tien_vat: formatVND(effectiveTotalVat),
    tien_vat_so: formatNumberNoUnit(effectiveTotalVat),
    vat: formatVND(effectiveTotalVat),
    thue_vat: formatVND(effectiveTotalVat),
    thue_suat: `${m.taxRatePct}%`,
    vat_pct: String(m.taxRatePct),
    tong_sau_thue: formatVND(effectiveFeeAfterTaxTotal),
    tong_sau_thue_so: formatNumberNoUnit(effectiveFeeAfterTaxTotal),
    tong_tien: formatVND(effectiveFeeAfterTaxTotal),
    thanh_tien: formatVND(effectiveFeeAfterTaxTotal),
    tien_bang_chu: moneyWords,
    bang_chu: moneyWords,
    so_hoa_don: record.invoiceNo || (form.templateKind === 'DRAFT_INVOICE' ? form.documentNumber || '0000000 (NHÁP)' : ''),
    ngay_hoa_don: record.invoiceDate ? formatDateVN(record.invoiceDate) : dateVN,
    ngay_thanh_toan: record.paymentDate ? formatDateVN(record.paymentDate) : '',
    noi_dung_ck: transferRef,
    stk_vnpt: SHB_BANK_QR_CONFIG.accountNo,
    ngan_hang_vnpt: SHB_BANK_QR_CONFIG.bankName,
    chu_tk_vnpt: SHB_BANK_QR_CONFIG.accountName,
    ds_hang_muc: dsHangMuc,
    ds_hang_hoa: dsHangMuc,
    hang_muc: dsHangMuc,

    mau_so_hoa_don: '1',
    ky_hieu_hoa_don: `1C${year.slice(-2) || '26'}TVN`,
    so_hoa_don_nhap: form.documentNumber || record.invoiceNo || '0000000 (BẢN NHÁP)',
    ngay_hd: day,
    thang_hd: month,
    nam_hd: year,
    hinh_thuc_thanh_toan: 'TM/CK',
    don_vi_tien_te: 'VND',
    ty_gia: '1',
    ten_don_vi_ban: unitHeader,
    mst_don_vi_ban: '0106869738-001',
    dia_chi_don_vi_ban: profile.workplace || 'Số 02 Nguyễn Trãi, TP. Cần Thơ',
    sdt_don_vi_ban: profile.phoneNumber || '',
    stk_don_vi_ban: `${SHB_BANK_QR_CONFIG.accountNo} - ${SHB_BANK_QR_CONFIG.bankName}`,
    ten_nguoi_mua_hang: form.representativeName || handoverName || customerNameRaw,
    ten_don_vi_mua: customerNameRaw,
    mst_nguoi_mua: (form.taxId || record.taxId || '').trim(),
    dia_chi_nguoi_mua: form.customerAddress || '',
    stk_nguoi_mua: [
      (form.customerBankAccount || record.customerBankAccount || '').trim(),
      (form.customerBankName || record.customerBankName || '').trim(),
    ]
      .filter(Boolean)
      .join(' - '),
    email_nhan_hd: form.customerEmail || '',
    tong_tien_hang: formatVND(effectiveTotalPreTax),
    tong_tien_hang_so: formatNumberNoUnit(effectiveTotalPreTax),
    thue_suat_gtgt: `${m.taxRatePct}%`,
    tien_thue_gtgt: formatVND(effectiveTotalVat),
    tien_thue_gtgt_so: formatNumberNoUnit(effectiveTotalVat),
    tong_tien_thanh_toan: formatVND(effectiveFeeAfterTaxTotal),
    tong_tien_thanh_toan_so: formatNumberNoUnit(effectiveFeeAfterTaxTotal),
    ma_tra_cuu: record.paymentCode || record.subscriberCode || 'BAN_NHAP',
    trang_thai_hd_nhap: 'BẢN NHÁP ĐỐI CHIẾU - CHƯA CÓ GIÁ TRỊ PHÁP LÝ',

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

    serial_token: '',
    so_serial: '',
    ma_yeu_cau: record.subscriberCode || '',
    ten_chung_thu: customerNameRaw,
    loai_thiet_bi: isSmartCa ? 'VNPT SmartCA' : 'USB Token PKI',
    so_luong_token: m.equipQty > 0 ? String(m.equipQty) : '1',
    ngay_ban_giao: dateVN,
    ngay_hieu_luc: dateVN,
    hinh_thuc_ban_giao: registrationType === 'RENEW' ? 'Gia hạn' : 'Cấp mới',
    nguoi_nhan: handoverName,
    nguoi_nhan_ban_giao: handoverName,
    cccd_nguoi_nhan: handoverIdCard,
    sdt_nguoi_nhan: handoverPhone,
    email_nguoi_nhan: handoverEmail,
    noi_ban_giao: form.customerAddress || '',
    nguoi_ban_giao: creatorName,

    so_hop_dong_goc: record.contractNumber || form.documentNumber || '',
    ngay_ky_hd_goc: record.contractDate ? formatDateVN(record.contractDate) : dateVN,
    ngay_thanh_ly: dateVN,
    ly_do_thanh_ly: 'Hai bên đã hoàn thành đầy đủ nghĩa vụ cung cấp dịch vụ, bàn giao và thanh toán theo hợp đồng.',
    gia_tri_da_thanh_toan: formatVND(m.feeAfterTax),
    gia_tri_con_lai: '0 đồng',
    ...(() => {
      const mergedExtras: Record<string, string> = {};
      const sources = [form.customMergeVars, extraVars];
      for (const src of sources) {
        if (!src || typeof src !== 'object') continue;
        for (const [k, rawVal] of Object.entries(src)) {
          const cleanKey = k.trim();
          if (!cleanKey) continue;
          const val = String(rawVal ?? '').trim();
          if (val) {
            mergedExtras[cleanKey] = val;
          }
        }
      }
      if (mergedExtras.serial_token && !mergedExtras.so_serial) {
        mergedExtras.so_serial = mergedExtras.serial_token;
      } else if (mergedExtras.so_serial && !mergedExtras.serial_token) {
        mergedExtras.serial_token = mergedExtras.so_serial;
      }
      return mergedExtras;
    })(),
  };
}
