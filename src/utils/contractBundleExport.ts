import PizZip from 'pizzip';
import { ContractRecord, UserProfile } from '../types';
import {
  getTodayISODate,
  parseRecordServices,
} from './formatters';
import {
  generateVnptWordBlob,
  type WordExportFormValues,
  type WordTemplateKind,
} from './docxExport';
import {
  CustomWordTemplateMeta,
  findMatchingCustomTemplate,
  getWordTemplateBinary,
  listWordTemplates,
} from './wordTemplateStore';
import {
  buildPaymentNoticePdfBlob,
  mergeImagesToA4Pdf,
  sanitizeFileSlug,
} from './pdfTools';
import {
  exportDocxFromPdfOverlay,
  extractPdfOverlayDocument,
  isPdfBinary,
} from './pdfOverlayTemplate';
import { buildWordMergeData } from './wordMergeData';

export interface ExportContractZipBundleOptions {
  record: ContractRecord;
  profile: UserProfile;
  targetUsername: string;
  wordTemplates?: CustomWordTemplateMeta[];
  formOverrides?: Partial<WordExportFormValues>;
  customMergeVars?: Record<string, string>;
  includeAttachments?: boolean;
  onProgress?: (msg: string) => void;
}

export interface ExportContractZipBundleResult {
  blob: Blob;
  fileName: string;
  includedFiles: string[];
  sizeBytes: number;
}

function buildDefaultFormValues(
  record: ContractRecord,
  profile: UserProfile,
  templateKind: WordTemplateKind,
  overrides?: Partial<WordExportFormValues>
): WordExportFormValues {
  const docDate =
    overrides?.documentDateISO ||
    record.contractDate ||
    getTodayISODate();
  const baseContractNo =
    overrides?.documentNumber ||
    record.contractNumber ||
    `HD-${docDate.slice(0, 4)}/${record.taxId || record.subscriberCode || 'VNPT'}`;

  return {
    templateKind,
    documentNumber:
      templateKind === 'HANDOVER'
        ? `BBBG-${baseContractNo}`
        : baseContractNo,
    documentDateISO: docDate,
    locationName: overrides?.locationName || profile.workplace || 'Việt Nam',
    customerName: overrides?.customerName || record.customerName || '',
    taxId: overrides?.taxId || record.taxId || '',
    customerAddress: overrides?.customerAddress || record.customerAddress || '',
    representativeName: overrides?.representativeName || record.representativeName || '',
    representativeTitle: overrides?.representativeTitle || record.representativeTitle || 'Giám đốc',
    representativeIdCard: overrides?.representativeIdCard || record.representativeIdCard || '',
    representativeIdDate: overrides?.representativeIdDate || record.representativeIdDate || '',
    representativeIdPlace: overrides?.representativeIdPlace || record.representativeIdPlace || '',
    customerPhone: overrides?.customerPhone || record.customerPhone || '',
    customerEmail: overrides?.customerEmail || record.customerEmail || '',
    customerWebsite: overrides?.customerWebsite || record.customerWebsite || '',
    customerBankAccount: overrides?.customerBankAccount || record.customerBankAccount || '',
    customerBankName: overrides?.customerBankName || record.customerBankName || '',
    businessLicenseNo: overrides?.businessLicenseNo || record.businessLicenseNo || '',
    authorizationDoc: overrides?.authorizationDoc || record.authorizationDoc || '',
    customerCategory: overrides?.customerCategory || record.customerCategory || 'ORG',
    registrationType: overrides?.registrationType || record.registrationType || 'NEW',
    handoverContactName: overrides?.handoverContactName || record.handoverContactName || '',
    handoverContactTitle: overrides?.handoverContactTitle || record.handoverContactTitle || '',
    handoverContactIdCard: overrides?.handoverContactIdCard || record.handoverContactIdCard || '',
    handoverContactIdDate: overrides?.handoverContactIdDate || record.handoverContactIdDate || '',
    handoverContactPhone: overrides?.handoverContactPhone || record.handoverContactPhone || '',
    handoverContactEmail: overrides?.handoverContactEmail || record.handoverContactEmail || '',
    serviceQty: overrides?.serviceQty ?? record.serviceQty ?? 1,
    handoverNote:
      overrides?.handoverNote ||
      (record.serviceSerial
        ? `Bàn giao thiết bị/USB Token Serial: ${record.serviceSerial}`
        : 'Bàn giao đầy đủ dịch vụ, cấu hình và hướng dẫn sử dụng.'),
    customMergeVars: overrides?.customMergeVars,
    customLineItems: overrides?.customLineItems,
  };
}

async function generateDocxForKind(
  docKind: WordTemplateKind,
  record: ContractRecord,
  profile: UserProfile,
  targetUsername: string,
  templates: CustomWordTemplateMeta[],
  formOverrides?: Partial<WordExportFormValues>,
  customMergeVars?: Record<string, string>
): Promise<{ blob: Blob; fileName: string }> {
  const form = buildDefaultFormValues(record, profile, docKind, formOverrides);
  const services = parseRecordServices(record);
  const matched = findMatchingCustomTemplate(templates, services, docKind);

  if (matched) {
    try {
      const stored = await getWordTemplateBinary(matched.id, targetUsername);
      if (stored) {
        if (matched.templateFormat === 'PDF_OVERLAY' || isPdfBinary(stored.binary)) {
          const extracted = await extractPdfOverlayDocument(stored.binary.slice(0));
          const mergeData = buildWordMergeData(
            record,
            profile,
            targetUsername,
            form,
            customMergeVars
          );
          const { blob } = await exportDocxFromPdfOverlay(
            extracted.pages,
            matched.pdfOverlayFields || [],
            mergeData
          );
          return {
            blob,
            fileName: `${docKind === 'HANDOVER' ? 'BienBanBanGiao' : 'HopDong'}_${sanitizeFileSlug(
              form.customerName || record.customerName || 'VNPT'
            )}.docx`,
          };
        }
        const { mergeCustomDocxTemplate } = await import('./customDocxMerge');
        return await mergeCustomDocxTemplate(
          stored.binary,
          record,
          profile,
          targetUsername,
          form,
          matched.name,
          customMergeVars
        );
      }
    } catch {
      // Fallback to built-in VNPT template if custom template fails to merge
    }
  }

  return await generateVnptWordBlob(record, profile, targetUsername, form);
}

function dataUrlToUint8Array(dataUrl: string): Uint8Array {
  const commaIdx = dataUrl.indexOf(',');
  const base64 = commaIdx >= 0 ? dataUrl.slice(commaIdx + 1) : dataUrl;
  const bin = atob(base64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    bytes[i] = bin.charCodeAt(i);
  }
  return bytes;
}

/**
 * #86 — 1-click Full Contract ZIP Bundle Exporter
 * Packages:
 * 01_HopDong_*.docx (matching custom template or built-in VNPT Contract)
 * 02_BienBanBanGiao_*.docx (matching custom template or built-in VNPT Handover)
 * 03_GiayBaoPhi_*.pdf (crisp A4 Payment Notice with VietQR)
 * 04_HoSoChungTu_*.pdf + any attached files (if includeAttachments !== false)
 */
export async function exportFullContractZipBundle(
  options: ExportContractZipBundleOptions
): Promise<ExportContractZipBundleResult> {
  const {
    record,
    profile,
    targetUsername,
    formOverrides,
    customMergeVars,
    includeAttachments = true,
    onProgress,
  } = options;

  const templates =
    options.wordTemplates ?? (await listWordTemplates(targetUsername).catch(() => []));

  const mergedRecord: ContractRecord = {
    ...record,
    customerName: formOverrides?.customerName || record.customerName,
    taxId: formOverrides?.taxId || record.taxId,
    customerAddress: formOverrides?.customerAddress || record.customerAddress,
    representativeName: formOverrides?.representativeName || record.representativeName,
    representativeTitle: formOverrides?.representativeTitle || record.representativeTitle,
    customerPhone: formOverrides?.customerPhone || record.customerPhone,
    customerEmail: formOverrides?.customerEmail || record.customerEmail,
    contractNumber: formOverrides?.documentNumber || record.contractNumber,
  };

  const taxSlug = sanitizeFileSlug(mergedRecord.taxId || '', '');
  const custSlug = sanitizeFileSlug(mergedRecord.customerName || 'KhachHang');
  const baseSlug = taxSlug ? `${taxSlug}_${custSlug}` : custSlug;

  const zip = new PizZip();
  const includedFiles: string[] = [];

  // 1. Contract DOCX
  onProgress?.('Đang tạo 01_HopDong (.docx)...');
  const contractDoc = await generateDocxForKind(
    'CONTRACT',
    mergedRecord,
    profile,
    targetUsername,
    templates,
    formOverrides,
    customMergeVars
  );
  const contractZipName = `01_HopDong_${baseSlug}.docx`;
  zip.file(contractZipName, await contractDoc.blob.arrayBuffer());
  includedFiles.push(contractZipName);

  // 2. Handover DOCX
  onProgress?.('Đang tạo 02_BienBanBanGiao (.docx)...');
  const handoverDoc = await generateDocxForKind(
    'HANDOVER',
    mergedRecord,
    profile,
    targetUsername,
    templates,
    formOverrides,
    customMergeVars
  );
  const handoverZipName = `02_BienBanBanGiao_${baseSlug}.docx`;
  zip.file(handoverZipName, await handoverDoc.blob.arrayBuffer());
  includedFiles.push(handoverZipName);

  // 3. Payment Notice PDF with VietQR
  onProgress?.('Đang tạo 03_GiayBaoPhi (.pdf + VietQR)...');
  const noticePdf = await buildPaymentNoticePdfBlob(mergedRecord, profile);
  const noticeZipName = `03_GiayBaoPhi_${baseSlug}.pdf`;
  zip.file(noticeZipName, await noticePdf.blob.arrayBuffer());
  includedFiles.push(noticeZipName);

  // 4. Optional Attachments (merge attached images into clean A4 PDF + pack PDF/other files)
  if (includeAttachments && Array.isArray(mergedRecord.attachments) && mergedRecord.attachments.length > 0) {
    const imgAtts = mergedRecord.attachments.filter((a) => a.kind === 'image' && a.url);
    if (imgAtts.length > 0) {
      try {
        onProgress?.(`Đang ghép ${imgAtts.length} ảnh chứng từ thành PDF A4...`);
        const mergedAttPdf = await mergeImagesToA4Pdf(
          imgAtts.map((a) => ({ src: a.url, name: a.name })),
          {
            layout: imgAtts.length === 2 ? 'two_per_page' : 'one_per_page',
            fileName: `04_HoSoChungTu_${baseSlug}.pdf`,
          }
        );
        const attPdfName = `04_HoSoChungTu_${baseSlug}.pdf`;
        zip.file(attPdfName, await mergedAttPdf.blob.arrayBuffer());
        includedFiles.push(attPdfName);
      } catch {
        // Ignore image merge failure if one attachment is unreadable
      }
    }

    const fileAtts = mergedRecord.attachments.filter((a) => a.kind === 'file' && a.url);
    for (let i = 0; i < fileAtts.length; i++) {
      const att = fileAtts[i];
      try {
        if (att.url.startsWith('data:')) {
          const bytes = dataUrlToUint8Array(att.url);
          const safeAttName = `05_ChungTu_${i + 1}_${sanitizeFileSlug(
            att.name.replace(/\.[^.]+$/, ''),
            'File'
          )}${att.name.includes('.') ? `.${att.name.split('.').pop()}` : '.pdf'}`;
          zip.file(safeAttName, bytes);
          includedFiles.push(safeAttName);
        }
      } catch {
        // Skip unreadable attachment
      }
    }
  }

  onProgress?.('Đang nén trọn bộ hồ sơ (.zip)...');
  const zipBlob = zip.generate({
    type: 'blob',
    mimeType: 'application/zip',
    compression: 'DEFLATE',
    compressionOptions: { level: 6 },
  });

  const zipFileName = `BoHoSo_${baseSlug}.zip`;
  return {
    blob: zipBlob,
    fileName: zipFileName,
    includedFiles,
    sizeBytes: zipBlob.size,
  };
}
