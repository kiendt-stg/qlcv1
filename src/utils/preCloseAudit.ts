import { ContractRecord, SavedCustomerEntry } from '../types';
import { computeRecordMetrics, formatDateVN, formatVND } from './formatters';

export type PreCloseIssueSeverity = 'error' | 'warning';

export type PreCloseIssueCode =
  | 'DUPLICATE_INVOICE_NO'
  | 'DUPLICATE_CONTRACT_NO'
  | 'PAID_MISSING_INVOICE'
  | 'DATE_ORDER_INVALID'
  | 'ZERO_AMOUNT'
  | 'BILLED_MISSING_INVOICE_NO'
  | 'OVERDUE_UNPAID_30D'
  | 'MISSING_CONTACT_INFO';

export interface PreCloseAuditIssue {
  id: string;
  code: PreCloseIssueCode;
  severity: PreCloseIssueSeverity;
  categoryLabel: string;
  title: string;
  detail: string;
  record: ContractRecord;
  amountAfterTax: number;
}

export interface PreCloseAuditReport {
  checkedCount: number;
  errorCount: number;
  warningCount: number;
  cleanCount: number;
  issues: PreCloseAuditIssue[];
  countsByCode: Record<PreCloseIssueCode, number>;
}

function normCode(v?: string): string {
  return (v || '').replace(/\s+/g, '').trim().toUpperCase();
}

function normTax(v?: string): string {
  return (v || '').replace(/\s+/g, '').trim().toUpperCase();
}

function normName(v?: string): string {
  return (v || '').replace(/\s+/g, ' ').trim().toLowerCase();
}

function parseIsoDayMs(iso?: string): number | null {
  if (!iso || !iso.trim()) return null;
  const parts = iso.trim().split('-').map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) return null;
  return new Date(parts[0], parts[1] - 1, parts[2]).getTime();
}

export function runPreCloseAudit(
  periodRecords: ContractRecord[],
  allRecords: ContractRecord[],
  savedCustomers: SavedCustomerEntry[],
  selectedPeriod: string
): PreCloseAuditReport {
  const issues: PreCloseAuditIssue[] = [];
  const countsByCode: Record<PreCloseIssueCode, number> = {
    DUPLICATE_INVOICE_NO: 0,
    DUPLICATE_CONTRACT_NO: 0,
    PAID_MISSING_INVOICE: 0,
    DATE_ORDER_INVALID: 0,
    ZERO_AMOUNT: 0,
    BILLED_MISSING_INVOICE_NO: 0,
    OVERDUE_UNPAID_30D: 0,
    MISSING_CONTACT_INFO: 0,
  };

  // Build global duplicate maps across all records so cross-month duplicates are caught too
  const invoiceMap = new Map<string, ContractRecord[]>();
  const contractNoMap = new Map<string, ContractRecord[]>();
  const phoneLookup = new Map<string, string>();

  savedCustomers.forEach((c) => {
    const phone = (c.customerPhone || c.handoverContactPhone || '').trim();
    if (!phone) return;
    if (c.taxId?.trim()) phoneLookup.set(`tax:${normTax(c.taxId)}`, phone);
    if (c.customerName?.trim()) phoneLookup.set(`name:${normName(c.customerName)}`, phone);
  });

  allRecords.forEach((r) => {
    const inv = normCode(r.invoiceNo);
    if (inv) {
      const list = invoiceMap.get(inv) || [];
      list.push(r);
      invoiceMap.set(inv, list);
    }
    const cNo = normCode(r.contractNumber);
    if (cNo) {
      const list = contractNoMap.get(cNo) || [];
      list.push(r);
      contractNoMap.set(cNo, list);
    }
    const phone = (r.customerPhone || r.handoverContactPhone || '').trim();
    if (phone) {
      if (r.taxId?.trim() && !phoneLookup.has(`tax:${normTax(r.taxId)}`)) {
        phoneLookup.set(`tax:${normTax(r.taxId)}`, phone);
      }
      if (r.customerName?.trim() && !phoneLookup.has(`name:${normName(r.customerName)}`)) {
        phoneLookup.set(`name:${normName(r.customerName)}`, phone);
      }
    }
  });

  const now = new Date();
  const todayMs = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const flaggedRecordIds = new Set<string>();

  const pushIssue = (issue: PreCloseAuditIssue) => {
    issues.push(issue);
    countsByCode[issue.code] += 1;
    flaggedRecordIds.add(issue.record.id);
  };

  for (const rec of periodRecords) {
    const m = computeRecordMetrics(rec, selectedPeriod);
    const invKey = normCode(rec.invoiceNo);
    const cNoKey = normCode(rec.contractNumber);
    const hasInvoiceDate = Boolean(rec.invoiceDate && rec.invoiceDate.trim());
    const hasPaymentDate = Boolean(rec.paymentDate && rec.paymentDate.trim());

    // 1. Duplicate Invoice Number across all records
    if (invKey) {
      const dupes = invoiceMap.get(invKey) || [];
      if (dupes.length > 1) {
        const others = dupes
          .filter((d) => d.id !== rec.id)
          .slice(0, 2)
          .map((d) => `${d.customerName} (${formatDateVN(d.contractDate) || '-'})`)
          .join(', ');
        pushIssue({
          id: `${rec.id}_dup_inv`,
          code: 'DUPLICATE_INVOICE_NO',
          severity: 'error',
          categoryLabel: 'Trùng số hóa đơn',
          title: `Số hóa đơn ${rec.invoiceNo} bị trùng (${dupes.length} hợp đồng)`,
          detail: `Trùng với: ${others}${dupes.length > 3 ? ` và ${dupes.length - 3} HĐ khác` : ''}.`,
          record: rec,
          amountAfterTax: m.feeAfterTax,
        });
      }
    }

    // 2. Duplicate Contract Number across all records
    if (cNoKey) {
      const dupes = contractNoMap.get(cNoKey) || [];
      if (dupes.length > 1) {
        const others = dupes
          .filter((d) => d.id !== rec.id)
          .slice(0, 2)
          .map((d) => `${d.customerName} (${formatDateVN(d.contractDate) || '-'})`)
          .join(', ');
        pushIssue({
          id: `${rec.id}_dup_cno`,
          code: 'DUPLICATE_CONTRACT_NO',
          severity: 'error',
          categoryLabel: 'Trùng số hợp đồng',
          title: `Số hợp đồng ${rec.contractNumber} bị trùng (${dupes.length} dòng)`,
          detail: `Trùng với: ${others}${dupes.length > 3 ? ` và ${dupes.length - 3} HĐ khác` : ''}.`,
          record: rec,
          amountAfterTax: m.feeAfterTax,
        });
      }
    }

    // 3. Paid contract missing Invoice Number or Invoice Date
    if (hasPaymentDate && (!invKey || !hasInvoiceDate)) {
      pushIssue({
        id: `${rec.id}_paid_no_inv`,
        code: 'PAID_MISSING_INVOICE',
        severity: 'error',
        categoryLabel: 'Đã thu thiếu hóa đơn',
        title: !hasInvoiceDate
          ? 'Đã ghi nhận thanh toán nhưng thiếu Ngày xuất hóa đơn'
          : 'Đã ghi nhận thanh toán nhưng chưa nhập Số hóa đơn',
        detail: `Ngày thanh toán ${formatDateVN(rec.paymentDate)} · Tổng tiền ${formatVND(
          m.feeAfterTax
        )}. Cần bổ sung đủ thông tin hóa đơn để đối soát hoa hồng.`,
        record: rec,
        amountAfterTax: m.feeAfterTax,
      });
    }

    // 4. Payment Date earlier than Invoice Date
    if (hasPaymentDate && hasInvoiceDate) {
      const invMs = parseIsoDayMs(rec.invoiceDate);
      const payMs = parseIsoDayMs(rec.paymentDate);
      if (invMs !== null && payMs !== null && payMs < invMs) {
        pushIssue({
          id: `${rec.id}_date_order`,
          code: 'DATE_ORDER_INVALID',
          severity: 'error',
          categoryLabel: 'Ngày không hợp lệ',
          title: 'Ngày thanh toán sớm hơn Ngày xuất hóa đơn',
          detail: `Ngày xuất HĐ: ${formatDateVN(rec.invoiceDate)} · Ngày thanh toán: ${formatDateVN(
            rec.paymentDate
          )}. Hãy kiểm tra lại xem có gõ nhầm ngày không.`,
          record: rec,
          amountAfterTax: m.feeAfterTax,
        });
      }
    }

    // 5. Zero total fee
    if (m.feeAfterTax <= 0) {
      pushIssue({
        id: `${rec.id}_zero_amt`,
        code: 'ZERO_AMOUNT',
        severity: 'warning',
        categoryLabel: 'Giá trị 0 đồng',
        title: 'Hợp đồng đang có tổng tiền thanh toán bằng 0đ',
        detail: `Dịch vụ ${rec.service || 'chưa rõ'} chưa có cước dịch vụ hoặc phí thiết bị.`,
        record: rec,
        amountAfterTax: m.feeAfterTax,
      });
    }

    // 6. Billed (has invoiceDate) but missing Invoice Number (unpaid)
    if (hasInvoiceDate && !hasPaymentDate && !invKey) {
      pushIssue({
        id: `${rec.id}_billed_no_invno`,
        code: 'BILLED_MISSING_INVOICE_NO',
        severity: 'warning',
        categoryLabel: 'Thiếu số hóa đơn',
        title: 'Đã có Ngày xuất hóa đơn nhưng chưa nhập Số hóa đơn',
        detail: `Ngày xuất HĐ ${formatDateVN(rec.invoiceDate)} · Cần điền số hóa đơn để in giấy báo phí và đối chiếu sao kê.`,
        record: rec,
        amountAfterTax: m.feeAfterTax,
      });
    }

    // 7. Overdue unpaid invoice >= 30 days
    if (hasInvoiceDate && !hasPaymentDate) {
      const invMs = parseIsoDayMs(rec.invoiceDate);
      if (invMs !== null) {
        const daysElapsed = Math.floor((todayMs - invMs) / 86400000);
        if (daysElapsed >= 30) {
          pushIssue({
            id: `${rec.id}_overdue_30d`,
            code: 'OVERDUE_UNPAID_30D',
            severity: 'warning',
            categoryLabel: 'Công nợ quá 30 ngày',
            title: `Hóa đơn đã xuất ${daysElapsed} ngày nhưng chưa thanh toán`,
            detail: `Xuất HĐ ngày ${formatDateVN(rec.invoiceDate)}${
              rec.invoiceNo ? ` (Số ${rec.invoiceNo})` : ''
            } · Công nợ treo ${formatVND(m.feeAfterTax)}. Nên gửi lại Giấy báo phí kèm VietQR.`,
            record: rec,
            amountAfterTax: m.feeAfterTax,
          });
        }
      }
    }

    // 8. Missing Tax ID or Phone Number (helpful for billing & debt reminders)
    const missingTax = !rec.taxId || !rec.taxId.trim();
    const resolvedPhone =
      (rec.customerPhone || rec.handoverContactPhone || '').trim() ||
      (rec.taxId ? phoneLookup.get(`tax:${normTax(rec.taxId)}`) : '') ||
      (rec.customerName ? phoneLookup.get(`name:${normName(rec.customerName)}`) : '') ||
      '';
    const missingPhone = !resolvedPhone;

    if (missingTax || missingPhone) {
      const missingParts = [
        missingTax ? 'Mã số thuế' : '',
        missingPhone ? 'Số điện thoại liên hệ' : '',
      ]
        .filter(Boolean)
        .join(' và ');
      pushIssue({
        id: `${rec.id}_missing_contact`,
        code: 'MISSING_CONTACT_INFO',
        severity: 'warning',
        categoryLabel: 'Thiếu MST / SĐT',
        title: `Thiếu ${missingParts}`,
        detail: `Bổ sung đầy đủ MST và SĐT giúp xuất giấy báo phí, tra cứu hồ sơ 360° và gọi nhắc nợ nhanh 1 chạm.`,
        record: rec,
        amountAfterTax: m.feeAfterTax,
      });
    }
  }

  // Sort: errors first, then warnings, highest amount first inside same severity
  issues.sort((a, b) => {
    if (a.severity !== b.severity) return a.severity === 'error' ? -1 : 1;
    return b.amountAfterTax - a.amountAfterTax;
  });

  const errorCount = issues.filter((i) => i.severity === 'error').length;
  const warningCount = issues.filter((i) => i.severity === 'warning').length;
  const cleanCount = Math.max(0, periodRecords.length - flaggedRecordIds.size);

  return {
    checkedCount: periodRecords.length,
    errorCount,
    warningCount,
    cleanCount,
    issues,
    countsByCode,
  };
}
