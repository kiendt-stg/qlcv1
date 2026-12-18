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
  normalizeUnitHeader,
  numberToVietnameseCurrencyWords,
  parseRecordServices,
  parseVnIntegerInput,
} from './formatters';
import { sanitizeVietQrText, SHB_BANK_QR_CONFIG } from './vietqr';
import { buildGeneratedDocxFileName } from './generatedContractStore';

export type WordTemplateKind =
  | 'CONTRACT'
  | 'HANDOVER'
  | 'LIQUIDATION'
  | 'APPENDIX'
  | 'DRAFT_INVOICE';

export interface WordLineItemOverride {
  name: string;
  unit?: string;
  qty?: number;
  unitPricePreTax: number;
  taxRatePct?: number;
  note?: string;
}

export interface WordExportFormValues {
  templateKind: WordTemplateKind;
  documentNumber: string;
  documentDateISO: string;
  locationName: string;
  customerName: string;
  taxId: string;
  customerAddress: string;
  representativeName: string;
  representativeTitle: string;
  representativeIdCard?: string;
  representativeIdDate?: string;
  representativeIdPlace?: string;
  customerPhone: string;
  customerEmail: string;
  customerWebsite?: string;
  customerBankAccount?: string;
  customerBankName?: string;
  businessLicenseNo?: string;
  authorizationDoc?: string;
  customerCategory?: 'ORG' | 'INDIVIDUAL_IN_ORG' | 'INDIVIDUAL';
  registrationType?: 'NEW' | 'RENEW';
  handoverContactName?: string;
  handoverContactTitle?: string;
  handoverContactIdCard?: string;
  handoverContactIdDate?: string;
  handoverContactPhone?: string;
  handoverContactEmail?: string;
  serviceQty?: number;
  handoverNote: string;
  customMergeVars?: Record<string, string>;
  customLineItems?: WordLineItemOverride[];
}

const FONT_NAME = 'Times New Roman';
const TEXT_COLOR = '0F172A';
const VNPT_BLUE = '005AAB';

function r(
  text: string,
  options: {
    bold?: boolean;
    italics?: boolean;
    size?: number; // pt * 2 (26 = 13pt)
    color?: string;
    underline?: boolean;
  } = {}
): TextRun {
  return new TextRun({
    text,
    font: FONT_NAME,
    size: options.size ?? 26,
    bold: options.bold,
    italics: options.italics,
    color: options.color ?? TEXT_COLOR,
    ...(options.underline ? { underline: {} } : {}),
  });
}

function p(
  runs: TextRun | TextRun[],
  options: {
    alignment?: (typeof AlignmentType)[keyof typeof AlignmentType];
    spacingBefore?: number;
    spacingAfter?: number;
    line?: number;
    indentLeft?: number;
  } = {}
): Paragraph {
  return new Paragraph({
    alignment: options.alignment,
    spacing: {
      before: options.spacingBefore ?? 0,
      after: options.spacingAfter ?? 90,
      line: options.line ?? 276,
    },
    ...(options.indentLeft ? { indent: { left: options.indentLeft } } : {}),
    children: Array.isArray(runs) ? runs : [runs],
  });
}

function labelValueLine(label: string, value: string, boldValue = false): Paragraph {
  return p([r(label, { bold: false }), r(value || '........................................', { bold: boldValue })], {
    spacingAfter: 60,
  });
}

function noBorders() {
  return {
    top: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
    bottom: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
    left: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
    right: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
  };
}

function cellBorders() {
  const b = { style: BorderStyle.SINGLE, size: 6, color: '64748B' };
  return { top: b, bottom: b, left: b, right: b };
}

function buildNationalHeaderTable(
  unitHeader: string,
  docNumber: string,
  dateLine: string
): Table {
  return new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    layout: TableLayoutType.FIXED,
    borders: {
      top: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
      bottom: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
      left: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
      right: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
      insideHorizontal: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
      insideVertical: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
    },
    rows: [
      new TableRow({
        children: [
          new TableCell({
            width: { size: 46, type: WidthType.PERCENTAGE },
            borders: noBorders(),
            children: [
              p(r(unitHeader, { bold: true, size: 22, color: VNPT_BLUE }), {
                alignment: AlignmentType.CENTER,
                spacingAfter: 40,
              }),
              p(r('TRUNG TÂM KINH DOANH VNPT', { bold: true, size: 22 }), {
                alignment: AlignmentType.CENTER,
                spacingAfter: 40,
              }),
              p(r(`Số: ${docNumber}`, { size: 22, italics: true }), {
                alignment: AlignmentType.CENTER,
                spacingAfter: 0,
              }),
            ],
          }),
          new TableCell({
            width: { size: 54, type: WidthType.PERCENTAGE },
            borders: noBorders(),
            children: [
              p(r('CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM', { bold: true, size: 22 }), {
                alignment: AlignmentType.CENTER,
                spacingAfter: 40,
              }),
              p(r('Độc lập - Tự do - Hạnh phúc', { bold: true, size: 24, underline: true }), {
                alignment: AlignmentType.CENTER,
                spacingAfter: 60,
              }),
              p(r(dateLine, { italics: true, size: 23 }), {
                alignment: AlignmentType.CENTER,
                spacingAfter: 0,
              }),
            ],
          }),
        ],
      }),
    ],
  });
}

function buildLineItemsTable(record: ContractRecord, serviceQtyOverride?: number): Table {
  const m = computeRecordMetrics(record, 'ALL');
  const services = parseRecordServices(record);
  const serviceTitle =
    services.length > 0 ? services.join(', ') : 'Dịch vụ Viễn thông - CNTT VNPT';
  const svcQty = parseVnIntegerInput(serviceQtyOverride ?? m.serviceQty ?? record.serviceQty, 1, 1);
  const svcUnit = m.unitFeePreTax;
  const svcPreTaxTotal = Math.round(svcUnit * svcQty);
  const svcAfterTaxTotal =
    svcQty === m.serviceQty
      ? m.serviceAfterTax
      : Math.round(svcPreTaxTotal * (1 + m.taxRatePct / 100));
  const serviceVat = svcAfterTaxTotal - svcPreTaxTotal;
  const equipVat = m.equipAfterTax - m.equipFeePreTax;
  const totalPreTax = svcPreTaxTotal + m.equipFeePreTax;
  const totalVat = serviceVat + equipVat;
  const totalAfterTax = svcAfterTaxTotal + m.equipAfterTax;

  const headerCell = (label: string, widthPct: number, align: (typeof AlignmentType)[keyof typeof AlignmentType]) =>
    new TableCell({
      width: { size: widthPct, type: WidthType.PERCENTAGE },
      borders: cellBorders(),
      shading: { type: ShadingType.CLEAR, color: 'auto', fill: 'E2E8F0' },
      margins: { top: 80, bottom: 80, left: 100, right: 100 },
      children: [p(r(label, { bold: true, size: 22 }), { alignment: align, spacingAfter: 0 })],
    });

  const dataCell = (
    runs: TextRun | TextRun[],
    align: (typeof AlignmentType)[keyof typeof AlignmentType]
  ) =>
    new TableCell({
      borders: cellBorders(),
      margins: { top: 80, bottom: 80, left: 100, right: 100 },
      children: [p(runs, { alignment: align, spacingAfter: 0 })],
    });

  const rows: TableRow[] = [
    new TableRow({
      tableHeader: true,
      children: [
        headerCell('STT', 7, AlignmentType.CENTER),
        headerCell('Nội dung dịch vụ / Thiết bị', 36, AlignmentType.LEFT),
        headerCell('SL / Chu kỳ', 13, AlignmentType.CENTER),
        headerCell('Trước thuế', 15, AlignmentType.RIGHT),
        headerCell(`VAT (${m.taxRatePct}%)`, 13, AlignmentType.RIGHT),
        headerCell('Thành tiền', 16, AlignmentType.RIGHT),
      ],
    }),
    new TableRow({
      children: [
        dataCell(r('1', { size: 22 }), AlignmentType.CENTER),
        dataCell(
          [
            r(serviceTitle, { bold: true, size: 22 }),
            ...(record.packageName ? [r(`\nGói cước: ${record.packageName}`, { size: 21, italics: true })] : []),
            ...(svcQty > 1 ? [r(`\nĐơn giá: ${formatVND(svcUnit)}`, { size: 21 })] : []),
            ...(record.subscriberCode ? [r(`\nMã thuê bao: ${record.subscriberCode}`, { size: 21 })] : []),
          ],
          AlignmentType.LEFT
        ),
        dataCell(
          r(
            `${svcQty > 1 ? `${formatQtyVN(svcQty)} × ` : ''}${
              Number(record.cycleMonths) > 0 ? `${record.cycleMonths} tháng` : '1 gói'
            }`,
            { size: 22 }
          ),
          AlignmentType.CENTER
        ),
        dataCell(r(formatVND(svcPreTaxTotal), { size: 22 }), AlignmentType.RIGHT),
        dataCell(r(formatVND(serviceVat), { size: 22 }), AlignmentType.RIGHT),
        dataCell(r(formatVND(svcAfterTaxTotal), { bold: true, size: 22 }), AlignmentType.RIGHT),
      ],
    }),
  ];

  if (m.equipFeePreTax > 0 || m.equipQty > 0) {
    rows.push(
      new TableRow({
        children: [
          dataCell(r('2', { size: 22 }), AlignmentType.CENTER),
          dataCell(
            r('Thiết bị đầu cuối / USB Token / Phần cứng đi kèm', { bold: true, size: 22 }),
            AlignmentType.LEFT
          ),
          dataCell(
            r(m.equipQty > 0 ? `${m.equipQty} cái` : '1 bộ', { size: 22 }),
            AlignmentType.CENTER
          ),
          dataCell(r(formatVND(m.equipFeePreTax), { size: 22 }), AlignmentType.RIGHT),
          dataCell(r(formatVND(equipVat), { size: 22 }), AlignmentType.RIGHT),
          dataCell(r(formatVND(m.equipAfterTax), { bold: true, size: 22 }), AlignmentType.RIGHT),
        ],
      })
    );
  }

  rows.push(
    new TableRow({
      children: [
        new TableCell({
          columnSpan: 3,
          borders: cellBorders(),
          shading: { type: ShadingType.CLEAR, color: 'auto', fill: 'F8FAFC' },
          margins: { top: 90, bottom: 90, left: 100, right: 100 },
          children: [
            p(r('TỔNG CỘNG GIÁ TRỊ THANH TOÁN:', { bold: true, size: 22 }), {
              alignment: AlignmentType.RIGHT,
              spacingAfter: 0,
            }),
          ],
        }),
        dataCell(r(formatVND(totalPreTax), { bold: true, size: 22 }), AlignmentType.RIGHT),
        dataCell(r(formatVND(totalVat), { bold: true, size: 22 }), AlignmentType.RIGHT),
        dataCell(
          r(formatVND(totalAfterTax), { bold: true, size: 23, color: VNPT_BLUE }),
          AlignmentType.RIGHT
        ),
      ],
    })
  );

  return new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    layout: TableLayoutType.FIXED,
    rows,
  });
}

function buildSignatureTable(
  leftHeading: string,
  leftSub: string,
  leftSigner: string,
  rightHeading: string,
  rightSub: string,
  rightSigner: string
): Table {
  return new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    layout: TableLayoutType.FIXED,
    borders: {
      top: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
      bottom: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
      left: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
      right: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
      insideHorizontal: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
      insideVertical: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
    },
    rows: [
      new TableRow({
        children: [
          new TableCell({
            width: { size: 50, type: WidthType.PERCENTAGE },
            borders: noBorders(),
            children: [
              p(r(leftHeading, { bold: true, size: 24 }), {
                alignment: AlignmentType.CENTER,
                spacingAfter: 30,
              }),
              p(r(leftSub, { italics: true, size: 21 }), {
                alignment: AlignmentType.CENTER,
                spacingAfter: 900,
              }),
              p(r(leftSigner, { bold: true, size: 24 }), {
                alignment: AlignmentType.CENTER,
                spacingAfter: 0,
              }),
            ],
          }),
          new TableCell({
            width: { size: 50, type: WidthType.PERCENTAGE },
            borders: noBorders(),
            children: [
              p(r(rightHeading, { bold: true, size: 24 }), {
                alignment: AlignmentType.CENTER,
                spacingAfter: 30,
              }),
              p(r(rightSub, { italics: true, size: 21 }), {
                alignment: AlignmentType.CENTER,
                spacingAfter: 900,
              }),
              p(r(rightSigner, { bold: true, size: 24 }), {
                alignment: AlignmentType.CENTER,
                spacingAfter: 0,
              }),
            ],
          }),
        ],
      }),
    ],
  });
}

export async function generateVnptWordBlob(
  record: ContractRecord,
  profile: UserProfile,
  username: string,
  form: WordExportFormValues
): Promise<{ blob: Blob; fileName: string }> {
  if (form.templateKind === 'DRAFT_INVOICE') {
    const { generateStarterPlaceholderDocx, mergeCustomDocxTemplate } = await import(
      './customDocxMerge'
    );
    const starter = await generateStarterPlaceholderDocx('VNPT', 'DRAFT_INVOICE');
    const starterBuf = await starter.blob.arrayBuffer();
    return mergeCustomDocxTemplate(
      starterBuf,
      record,
      profile,
      username,
      form,
      'Phôi Hóa đơn GTGT chuẩn VNPT',
      form.customMergeVars
    );
  }

  const m = computeRecordMetrics(record, 'ALL');
  const rInfo = computeRenewalInfo(record);
  const unitHeader = normalizeUnitHeader(profile.unitHeader);
  const creatorName = profile.displayName || username || 'Chuyên viên Kinh doanh VNPT';
  const sideBRep = profile.approverName?.trim() || creatorName;
  const sideBTitle = profile.approverJobTitle?.trim() || profile.jobTitle?.trim() || 'Đại diện được ủy quyền';
  const dateParts = (form.documentDateISO || record.contractDate || '2026-01-01').split('-');
  const datePhrase =
    dateParts.length === 3
      ? `${form.locationName ? `${form.locationName}, ` : ''}ngày ${dateParts[2]} tháng ${dateParts[1]} năm ${dateParts[0]}`
      : formatDateVN(form.documentDateISO);
  const transferRef = sanitizeVietQrText(
    `${record.paymentCode || record.subscriberCode || 'VNPT'} ${
      record.invoiceNo ? `HD ${record.invoiceNo}` : ''
    }`,
    50
  );

  const children: Array<Paragraph | Table> = [
    buildNationalHeaderTable(unitHeader, form.documentNumber, datePhrase),
    p(r(''), { spacingAfter: 120 }),
  ];

  if (form.templateKind === 'CONTRACT') {
    children.push(
      p(r('HỢP ĐỒNG CUNG CẤP DỊCH VỤ VIỄN THÔNG – CÔNG NGHỆ THÔNG TIN', { bold: true, size: 28 }), {
        alignment: AlignmentType.CENTER,
        spacingAfter: 60,
      }),
      p(r(`Số: ${form.documentNumber}`, { bold: true, size: 24 }), {
        alignment: AlignmentType.CENTER,
        spacingAfter: 140,
      }),
      p(r('- Căn cứ Bộ luật Dân sự số 91/2015/QH13 ngày 24/11/2015 của Quốc hội nước CHXHCN Việt Nam;', { italics: true, size: 23 }), { spacingAfter: 40 }),
      p(r('- Căn cứ Luật Viễn thông, Luật Giao dịch điện tử và các quy định hiện hành có liên quan;', { italics: true, size: 23 }), { spacingAfter: 40 }),
      p(r('- Căn cứ nhu cầu sử dụng dịch vụ của Bên A và khả năng cung cấp của Bên B.', { italics: true, size: 23 }), { spacingAfter: 120 }),
      p(r(`Hôm nay, ${datePhrase}, chúng tôi gồm có:`, { size: 25 }), { spacingAfter: 100 }),

      p(r('BÊN A (BÊN SỬ DỤNG DỊCH VỤ):', { bold: true, size: 26, color: VNPT_BLUE }), { spacingAfter: 60 }),
      labelValueLine('Tên đơn vị / Khách hàng: ', (form.customerName || 'Quý khách hàng').toUpperCase(), true),
      labelValueLine('Địa chỉ: ', form.customerAddress),
      labelValueLine('Mã số thuế / Số CCCD: ', form.taxId, true),
      labelValueLine('Người đại diện: ', `${form.representativeName || '........................................'}${form.representativeTitle ? `   —   Chức vụ: ${form.representativeTitle}` : ''}`),
      ...(form.representativeIdCard
        ? [
            labelValueLine(
              'CCCD/Hộ chiếu người đại diện: ',
              `${form.representativeIdCard}${
                form.representativeIdDate
                  ? ` — Ngày cấp: ${
                      /^\d{4}-\d{2}-\d{2}$/.test(form.representativeIdDate)
                        ? formatDateVN(form.representativeIdDate)
                        : form.representativeIdDate
                    }`
                  : ''
              }${form.representativeIdPlace ? ` — Nơi cấp: ${form.representativeIdPlace}` : ''}`
            ),
          ]
        : []),
      labelValueLine('Điện thoại / Email: ', [form.customerPhone, form.customerEmail].filter(Boolean).join('  ·  ')),

      p(r('BÊN B (BÊN CUNG CẤP DỊCH VỤ):', { bold: true, size: 26, color: VNPT_BLUE }), { spacingBefore: 80, spacingAfter: 60 }),
      labelValueLine('Đơn vị cung cấp: ', unitHeader, true),
      labelValueLine('Địa chỉ giao dịch: ', profile.workplace || 'Trung tâm Kinh doanh VNPT'),
      labelValueLine('Đại diện phụ trách: ', `${sideBRep}${sideBTitle ? `   —   Chức vụ: ${sideBTitle}` : ''}`),
      labelValueLine('Điện thoại hỗ trợ: ', profile.phoneNumber || '1800 1260'),
      labelValueLine(
        'Tài khoản thanh toán: ',
        `${SHB_BANK_QR_CONFIG.accountNo} tại ${SHB_BANK_QR_CONFIG.bankName} (${SHB_BANK_QR_CONFIG.accountName})`,
        true
      ),

      p(r('Hai bên thống nhất ký kết Hợp đồng cung cấp dịch vụ với các điều khoản sau:', { italics: true }), {
        spacingBefore: 80,
        spacingAfter: 100,
      }),

      p(r('Điều 1. Nội dung dịch vụ, gói cước và giá trị hợp đồng', { bold: true, size: 26 }), {
        spacingAfter: 80,
      }),
      buildLineItemsTable(record, form.serviceQty),
      p(
        [
          r('Số tiền bằng chữ: ', { bold: true, size: 24 }),
          r(numberToVietnameseCurrencyWords(m.feeAfterTax), { bold: true, italics: true, size: 24 }),
        ],
        { spacingBefore: 100, spacingAfter: 120 }
      ),

      p(r('Điều 2. Thời hạn sử dụng, thanh toán và bàn giao', { bold: true, size: 26 }), {
        spacingAfter: 60,
      }),
      p(
        r(
          `1. Thời hạn gói dịch vụ: ${
            Number(record.cycleMonths) > 0
              ? `${record.cycleMonths} tháng kể từ ngày kích hoạt (dự kiến đến ngày ${rInfo.expiryVN}).`
              : 'Theo quy định gói dịch vụ đăng ký.'
          }`
        ),
        { spacingAfter: 50 }
      ),
      p(
        r(
          `2. Mã thanh toán đối soát: ${record.paymentCode || 'Theo hóa đơn GTGT'}. Hình thức thanh toán: Chuyển khoản ngân hàng hoặc tiền mặt (Nội dung CK: "${transferRef}").`
        ),
        { spacingAfter: 50 }
      ),
      p(
        r(
          '3. Bên B xuất hóa đơn giá trị gia tăng điện tử hợp lệ và bàn giao tài khoản/chứng thư số/thiết bị cho Bên A theo đúng thông số đã đăng ký.'
        ),
        { spacingAfter: 100 }
      ),

      p(r('Điều 3. Quyền, nghĩa vụ hai bên và điều khoản thi hành', { bold: true, size: 26 }), {
        spacingAfter: 60,
      }),
      p(
        r(
          '1. Bên A có trách nhiệm cung cấp hồ sơ pháp lý chính xác, bảo mật thông tin tài khoản/chữ ký số và thanh toán đầy đủ cước phí đúng thời hạn.'
        ),
        { spacingAfter: 50 }
      ),
      p(
        r(
          '2. Bên B bảo đảm chất lượng dịch vụ liên tục theo tiêu chuẩn ngành, hỗ trợ kỹ thuật và xử lý sự cố kịp thời cho Bên A trong suốt thời gian hiệu lực hợp đồng.'
        ),
        { spacingAfter: 50 }
      ),
      p(
        r(
          '3. Hợp đồng có hiệu lực kể từ ngày ký và được lập thành 02 (hai) bản tiếng Việt có giá trị pháp lý như nhau, mỗi bên giữ 01 (một) bản.'
        ),
        { spacingAfter: 200 }
      ),

      buildSignatureTable(
        'ĐẠI DIỆN BÊN A',
        '(Ký, ghi rõ họ tên và đóng dấu nếu có)',
        form.representativeName || '',
        'ĐẠI DIỆN BÊN B',
        '(Ký, ghi rõ họ tên)',
        sideBRep
      )
    );
  } else if (form.templateKind === 'HANDOVER') {
    const services = parseRecordServices(record);
    children.push(
      p(r('BIÊN BẢN BÀN GIAO VÀ NGHIỆM THU DỊCH VỤ', { bold: true, size: 30 }), {
        alignment: AlignmentType.CENTER,
        spacingAfter: 60,
      }),
      p(r(`Số: ${form.documentNumber}`, { bold: true, size: 24 }), {
        alignment: AlignmentType.CENTER,
        spacingAfter: 140,
      }),
      p(r(`Hôm nay, ${datePhrase}, tại ${form.customerAddress || 'trụ sở Khách hàng'}, chúng tôi tiến hành bàn giao và nghiệm thu dịch vụ Viễn thông - CNTT VNPT với nội dung như sau:`), {
        spacingAfter: 100,
      }),

      p(r('I. THÀNH PHẦN BÀN GIAO VÀ TIẾP NHẬN', { bold: true, size: 25, color: VNPT_BLUE }), {
        spacingAfter: 60,
      }),
      labelValueLine('1. Bên giao (VNPT): ', `${creatorName}${profile.employeeCode ? ` (Mã NV: ${profile.employeeCode})` : ''} — ${profile.jobTitle || 'Chuyên viên Kinh doanh/Kỹ thuật'}`, true),
      labelValueLine('   Đơn vị / SĐT: ', `${unitHeader}${profile.phoneNumber ? ` — ĐT: ${profile.phoneNumber}` : ''}`),
      labelValueLine('2. Bên nhận (Khách hàng): ', (form.customerName || 'Quý khách hàng').toUpperCase(), true),
      labelValueLine('   MST / CCCD: ', form.taxId),
      labelValueLine(
        '   Người tiếp nhận: ',
        `${form.handoverContactName || form.representativeName || '........................................'}${
          form.handoverContactTitle || form.representativeTitle
            ? ` (${form.handoverContactTitle || form.representativeTitle})`
            : ''
        }${
          form.handoverContactIdCard
            ? ` — CCCD: ${form.handoverContactIdCard}${
                form.handoverContactIdDate
                  ? ` (Cấp: ${
                      /^\d{4}-\d{2}-\d{2}$/.test(form.handoverContactIdDate)
                        ? formatDateVN(form.handoverContactIdDate)
                        : form.handoverContactIdDate
                    })`
                  : ''
              }`
            : ''
        }`
      ),
      labelValueLine(
        '   Địa chỉ / SĐT: ',
        [form.customerAddress, form.handoverContactPhone || form.customerPhone]
          .filter(Boolean)
          .join(' · ')
      ),

      p(r('II. NỘI DUNG DỊCH VỤ / THIẾT BỊ BÀN GIAO', { bold: true, size: 25, color: VNPT_BLUE }), {
        spacingBefore: 80,
        spacingAfter: 60,
      }),
      labelValueLine('Dịch vụ triển khai: ', services.join(', ') || 'Dịch vụ CNTT VNPT', true),
      labelValueLine('Gói cước đăng ký: ', record.packageName || 'Theo hợp đồng'),
      labelValueLine('Mã thuê bao / Tài khoản: ', record.subscriberCode || '—', true),
      labelValueLine('Mã thanh toán: ', record.paymentCode || '—', true),
      labelValueLine('Chu kỳ hiệu lực: ', rInfo.hasCycle ? `${record.cycleMonths} tháng (Hạn đến ${rInfo.expiryVN})` : 'Không thời hạn'),
      ...(Number(record.equipmentQty) > 0 || Number(record.equipmentFee) > 0
        ? [labelValueLine('Thiết bị / USB Token bàn giao: ', `${Number(record.equipmentQty) || 1} bộ/cái — Tình trạng mới 100%, nguyên seal`, true)]
        : []),

      p(r('III. GIÁ TRỊ NGHIỆM THU THANH TOÁN', { bold: true, size: 25, color: VNPT_BLUE }), {
        spacingBefore: 80,
        spacingAfter: 80,
      }),
      buildLineItemsTable(record, form.serviceQty),
      p(
        [
          r('Số tiền bằng chữ: ', { bold: true, size: 24 }),
          r(numberToVietnameseCurrencyWords(m.feeAfterTax), { bold: true, italics: true, size: 24 }),
        ],
        { spacingBefore: 90, spacingAfter: 80 }
      ),
      ...(form.handoverNote
        ? [p(r(`Ghi chú kiểm tra kỹ thuật: ${form.handoverNote}`, { italics: true, size: 23 }), { spacingAfter: 80 })]
        : []),
      p(
        r(
          'Hai bên thống nhất xác nhận dịch vụ/thiết bị đã được cài đặt, kích hoạt và vận hành ổn định. Bên nhận đã được hướng dẫn sử dụng đầy đủ và thống nhất làm căn cứ thanh toán.'
        ),
        { spacingAfter: 200 }
      ),

      buildSignatureTable(
        'ĐẠI DIỆN BÊN NHẬN (KHÁCH HÀNG)',
        '(Ký, ghi rõ họ tên)',
        form.representativeName || '',
        'ĐẠI DIỆN BÊN GIAO (VNPT)',
        '(Ký, ghi rõ họ tên)',
        creatorName
      )
    );
  } else if (form.templateKind === 'LIQUIDATION') {
    const services = parseRecordServices(record);
    const vars = form.customMergeVars || {};
    const origContractNo = vars.so_hop_dong_goc?.trim() || form.documentNumber;
    const origContractDate =
      vars.ngay_ky_hd_goc?.trim() ||
      (record.contractDate ? formatDateVN(record.contractDate) : formatDateVN(form.documentDateISO));
    const liqReason =
      vars.ly_do_thanh_ly?.trim() ||
      'Hai bên đã hoàn thành đầy đủ quyền và nghĩa vụ theo hợp đồng cung cấp dịch vụ đã ký kết.';
    const paidAmountText = vars.gia_tri_da_thanh_toan?.trim() || formatVND(m.feeAfterTax);
    const remainAmountText = vars.gia_tri_con_lai?.trim() || '0 đ';

    children.push(
      p(r('BIÊN BẢN THANH LÝ HỢP ĐỒNG', { bold: true, size: 30 }), {
        alignment: AlignmentType.CENTER,
        spacingAfter: 50,
      }),
      p(r(`(V/v: Thanh lý Hợp đồng cung cấp dịch vụ ${services.join(', ') || 'VNPT'})`, { italics: true, size: 24 }), {
        alignment: AlignmentType.CENTER,
        spacingAfter: 60,
      }),
      p(r(`Số: ${form.documentNumber}`, { bold: true, size: 24 }), {
        alignment: AlignmentType.CENTER,
        spacingAfter: 130,
      }),
      p(r(`- Căn cứ Hợp đồng cung cấp dịch vụ số ${origContractNo} ký ngày ${origContractDate};`, { italics: true, size: 23 }), { spacingAfter: 40 }),
      p(r('- Căn cứ kết quả thực tế thực hiện hợp đồng và tình hình thanh toán giữa hai bên.', { italics: true, size: 23 }), { spacingAfter: 100 }),
      p(r(`Hôm nay, ${datePhrase}, chúng tôi gồm có:`, { size: 25 }), { spacingAfter: 90 }),

      p(r('BÊN A (BÊN SỬ DỤNG DỊCH VỤ):', { bold: true, size: 25, color: VNPT_BLUE }), { spacingAfter: 50 }),
      labelValueLine('Tên đơn vị / Khách hàng: ', (form.customerName || 'Quý khách hàng').toUpperCase(), true),
      labelValueLine('Địa chỉ: ', form.customerAddress),
      labelValueLine('Mã số thuế / CCCD: ', form.taxId, true),
      labelValueLine('Người đại diện: ', `${form.representativeName || '........................................'}${form.representativeTitle ? ` — Chức vụ: ${form.representativeTitle}` : ''}`),
      labelValueLine('Điện thoại / Email: ', [form.customerPhone, form.customerEmail].filter(Boolean).join(' · ')),

      p(r('BÊN B (BÊN CUNG CẤP DỊCH VỤ):', { bold: true, size: 25, color: VNPT_BLUE }), { spacingBefore: 70, spacingAfter: 50 }),
      labelValueLine('Đơn vị cung cấp: ', unitHeader, true),
      labelValueLine('Địa chỉ giao dịch: ', profile.workplace || 'Trung tâm Kinh doanh VNPT'),
      labelValueLine('Người đại diện: ', `${sideBRep}${sideBTitle ? ` — Chức vụ: ${sideBTitle}` : ''}`),

      p(r('Hai bên cùng thống nhất lập Biên bản thanh lý hợp đồng với các nội dung sau:', { italics: true }), {
        spacingBefore: 80,
        spacingAfter: 80,
      }),
      p(r('Điều 1. Nội dung và lý do thanh lý hợp đồng', { bold: true, size: 25 }), { spacingAfter: 50 }),
      labelValueLine('Dịch vụ / Gói cước thực hiện: ', `${services.join(', ') || 'Dịch vụ VNPT'}${record.packageName ? ` (${record.packageName})` : ''}`, true),
      labelValueLine('Mã thuê bao / Mã thanh toán: ', [record.subscriberCode, record.paymentCode].filter(Boolean).join(' · ') || '—'),
      labelValueLine('Lý do thanh lý: ', liqReason),

      p(r('Điều 2. Quyết toán giá trị hợp đồng', { bold: true, size: 25 }), { spacingBefore: 80, spacingAfter: 70 }),
      buildLineItemsTable(record, form.serviceQty),
      p(
        [
          r('Tổng giá trị quyết toán bằng chữ: ', { bold: true, size: 24 }),
          r(numberToVietnameseCurrencyWords(m.feeAfterTax), { bold: true, italics: true, size: 24 }),
        ],
        { spacingBefore: 90, spacingAfter: 60 }
      ),
      labelValueLine('Tổng số tiền Bên A đã thanh toán: ', paidAmountText, true),
      labelValueLine('Số tiền còn lại phải thanh toán / hoàn trả: ', remainAmountText, true),

      p(r('Điều 3. Cam kết chấm dứt hiệu lực', { bold: true, size: 25 }), { spacingBefore: 80, spacingAfter: 50 }),
      p(r('1. Hai bên xác nhận đã hoàn tất toàn bộ quyền, nghĩa vụ tài chính và kỹ thuật theo hợp đồng nêu trên; không còn khiếu nại hay tranh chấp phát sinh.'), { spacingAfter: 50 }),
      p(r('2. Biên bản thanh lý có hiệu lực kể từ ngày ký và được lập thành 02 (hai) bản có giá trị pháp lý như nhau, mỗi bên giữ 01 (một) bản.'), { spacingAfter: 180 }),

      buildSignatureTable(
        'ĐẠI DIỆN BÊN A',
        '(Ký, ghi rõ họ tên và đóng dấu nếu có)',
        form.representativeName || '',
        'ĐẠI DIỆN BÊN B',
        '(Ký, ghi rõ họ tên)',
        sideBRep
      )
    );
  } else {
    // APPENDIX
    children.push(
      p(r('PHỤ LỤC HỢP ĐỒNG CUNG CẤP DỊCH VỤ', { bold: true, size: 30 }), {
        alignment: AlignmentType.CENTER,
        spacingAfter: 50,
      }),
      p(r('(Về việc gia hạn / điều chỉnh gói dịch vụ VNPT)', { italics: true, size: 24 }), {
        alignment: AlignmentType.CENTER,
        spacingAfter: 60,
      }),
      p(r(`Số: ${form.documentNumber}`, { bold: true, size: 24 }), {
        alignment: AlignmentType.CENTER,
        spacingAfter: 140,
      }),
      p(
        r(
          `Hôm nay, ${datePhrase}, hai bên thống nhất lập Phụ lục hợp đồng bổ sung cho thuê bao "${
            record.subscriberCode || '—'
          }" với các thông tin chi tiết sau:`
        ),
        { spacingAfter: 100 }
      ),
      labelValueLine('Bên A (Khách hàng): ', `${(form.customerName || '').toUpperCase()} — MST/CCCD: ${form.taxId || '—'}`, true),
      labelValueLine('Địa chỉ & Đại diện: ', [form.customerAddress, form.representativeName].filter(Boolean).join(' · ')),
      labelValueLine('Bên B (VNPT): ', `${unitHeader} — Phụ trách: ${sideBRep}`),
      labelValueLine('Mã thanh toán & Số HĐ tham chiếu: ', [record.paymentCode, record.invoiceNo ? `HĐ ${record.invoiceNo}` : ''].filter(Boolean).join(' · ')),

      p(r('Chi tiết gói cước gia hạn / bổ sung:', { bold: true, size: 25 }), {
        spacingBefore: 100,
        spacingAfter: 80,
      }),
      buildLineItemsTable(record, form.serviceQty),
      p(
        [
          r('Tổng giá trị phụ lục bằng chữ: ', { bold: true, size: 24 }),
          r(numberToVietnameseCurrencyWords(m.feeAfterTax), { bold: true, italics: true, size: 24 }),
        ],
        { spacingBefore: 100, spacingAfter: 90 }
      ),
      p(
        r(
          `Thời hạn sử dụng mới: ${
            rInfo.hasCycle ? `${record.cycleMonths} tháng (Hiệu lực đến ngày ${rInfo.expiryVN}).` : 'Theo thỏa thuận.'
          } Các điều khoản khác không thay đổi vẫn giữ nguyên hiệu lực theo hợp đồng gốc.`
        ),
        { spacingAfter: 200 }
      ),

      buildSignatureTable(
        'ĐẠI DIỆN BÊN A',
        '(Ký, ghi rõ họ tên)',
        form.representativeName || '',
        'ĐẠI DIỆN BÊN B',
        '(Ký, ghi rõ họ tên)',
        sideBRep
      )
    );
  }

  const doc = new Document({
    sections: [
      {
        properties: {
          page: {
            size: {
              width: 11906, // A4 width (210mm)
              height: 16838, // A4 height (297mm)
            },
            margin: {
              top: 1134, // 20mm
              bottom: 1134, // 20mm
              left: 1417, // 25mm (ND30/2020)
              right: 1134, // 20mm
            },
          },
        },
        children,
      },
    ],
  });

  const blob = await Packer.toBlob(doc);
  const fileName = buildGeneratedDocxFileName(
    form.documentDateISO || record.contractDate,
    form.customerName || record.customerName,
    form.templateKind
  );
  return { blob, fileName };
}
