import { ContractRecord, CustomerDirectoryItem, SavedCustomerEntry } from '../types';
import {
  buildCustomerDirectory,
  computeRecordMetrics,
  computeRenewalInfo,
  formatDateVN,
  formatPeriodLabel,
  getTodayISODate,
  getYearMonth,
  isRecordLocked,
  parseRecordServices,
} from './formatters';
import { GeneratedContractMeta } from './generatedContractStore';
import { prepareFileForOcr } from './ocr';
import {
  extractReadableTextFromLegacyDoc,
  extractTextFromDocxBuffer,
} from './quoteParser';
import type {
  PdfExtractedSpan,
  PdfOverlayField,
  PdfRenderedPageInfo,
} from './pdfOverlayTemplate';

export type AuditSeverity = 'ERROR' | 'WARNING';

export type AuditCategory =
  | 'CONTRACT_DUPLICATE'
  | 'DIRECTORY_MISMATCH'
  | 'DIRECTORY_SYNCABLE'
  | 'MISSING_LEGAL'
  | 'MISSING_CODES'
  | 'INVOICE_PAYMENT'
  | 'FINANCE';

export interface WorkspaceAuditFinding {
  id: string;
  recordId: string;
  contractDate: string;
  customerName: string;
  taxId: string;
  service: string;
  severity: AuditSeverity;
  category: AuditCategory;
  title: string;
  detail: string;
  locked: boolean;
  canSyncFromDirectory: boolean;
  directoryMatch?: CustomerDirectoryItem;
}

export interface WorkspaceAuditReport {
  checkedCount: number;
  errorCount: number;
  warningCount: number;
  syncableCount: number;
  findings: WorkspaceAuditFinding[];
}

export interface AiAuditReviewResult {
  overallReadiness: 'READY' | 'NEED_ATTENTION' | 'BLOCKED';
  executiveSummary: string;
  priorityActions: Array<{
    priority: 'HIGH' | 'MEDIUM' | 'LOW';
    title: string;
    actionStep: string;
  }>;
  closingChecklist: string[];
}

export interface AiAnalyticsQaResult {
  answer: string;
  highlightMetrics: Array<{ label: string; value: string }>;
  matchedRecordIds: string[];
  followUpQuestions: string[];
}

export interface ParsedOldContractDocument {
  documentType: string;
  contractNumber: string;
  contractDate: string;
  acceptanceDate: string;
  taxId: string;
  customerName: string;
  customerAddress: string;
  representativeName: string;
  representativeTitle: string;
  representativeIdCard: string;
  representativeIdDate: string;
  representativeIdPlace: string;
  phone: string;
  email: string;
  handoverContactName: string;
  handoverContactTitle: string;
  handoverContactIdCard: string;
  handoverContactPhone: string;
  handoverContactEmail: string;
  serviceName: string;
  services: string[];
  registrationType: 'NEW' | 'RENEW';
  packageName: string;
  cycleMonths: number;
  serviceQty: number;
  feePreTax: number;
  equipmentFee: number;
  equipmentQty: number;
  paymentCode: string;
  subscriberCode: string;
  invoiceNo: string;
  invoiceDate: string;
  note: string;
  summaryNote: string;
}

function normCompare(val?: string | null): string {
  return String(val || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
}

function daysBetweenISO(fromISO: string, toISO: string): number | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fromISO) || !/^\d{4}-\d{2}-\d{2}$/.test(toISO)) {
    return null;
  }
  const d1 = new Date(`${fromISO}T00:00:00Z`).getTime();
  const d2 = new Date(`${toISO}T00:00:00Z`).getTime();
  return Math.round((d2 - d1) / (1000 * 60 * 60 * 24));
}

export function auditWorkspaceRecords(params: {
  records: ContractRecord[];
  savedCustomers: SavedCustomerEntry[];
  generatedContracts: GeneratedContractMeta[];
  lockedPeriods: Record<string, boolean>;
  periodFilter: string;
}): WorkspaceAuditReport {
  const { records, savedCustomers, generatedContracts, lockedPeriods, periodFilter } = params;
  const directory = buildCustomerDirectory(records, savedCustomers);
  const byTax = new Map<string, CustomerDirectoryItem>();
  const byName = new Map<string, CustomerDirectoryItem>();

  directory.forEach((item) => {
    const t = String(item.taxId || '').trim();
    const n = String(item.customerName || '').trim();
    if (t) {
      byTax.set(t.toLowerCase(), item);
    }
    if (n) {
      byName.set(normCompare(n), item);
    }
  });

  const scopedRecords =
    periodFilter && periodFilter !== 'ALL'
      ? records.filter((r) => getYearMonth(r.contractDate) === periodFilter)
      : records;

  // Duplicate contract number map across ALL records + unconverted drafts
  const contractNoMap = new Map<string, Array<{ id: string; customerName: string }>>();
  records.forEach((r) => {
    const cNo = String(r.contractNumber || '').trim().toUpperCase();
    if (!cNo) return;
    const arr = contractNoMap.get(cNo) || [];
    arr.push({ id: r.id, customerName: r.customerName });
    contractNoMap.set(cNo, arr);
  });
  generatedContracts
    .filter((g) => g.isPreSignDraft && !g.convertedRecordId)
    .forEach((g) => {
      const cNo = String(g.contractNumber || '').trim().toUpperCase();
      if (!cNo) return;
      const arr = contractNoMap.get(cNo) || [];
      arr.push({ id: g.id, customerName: g.customerName });
      contractNoMap.set(cNo, arr);
    });

  const todayISO = getTodayISODate();
  const findings: WorkspaceAuditFinding[] = [];

  for (const rec of scopedRecords) {
    const locked = isRecordLocked(rec, lockedPeriods);
    const svcs = parseRecordServices(rec);
    const svcLabel = svcs.join(', ') || rec.service || 'Chưa chọn dịch vụ';
    const cleanTax = String(rec.taxId || '').trim();
    const cleanName = String(rec.customerName || '').trim();
    const dirMatch =
      (cleanTax ? byTax.get(cleanTax.toLowerCase()) : undefined) ||
      (cleanName ? byName.get(normCompare(cleanName)) : undefined);

    const pushFinding = (
      severity: AuditSeverity,
      category: AuditCategory,
      title: string,
      detail: string,
      canSyncFromDirectory = false
    ) => {
      findings.push({
        id: `${rec.id}_${category}_${findings.length}`,
        recordId: rec.id,
        contractDate: rec.contractDate || '',
        customerName: cleanName || '(Chưa có tên KH)',
        taxId: cleanTax,
        service: svcLabel,
        severity,
        category,
        title,
        detail,
        locked,
        canSyncFromDirectory: canSyncFromDirectory && !locked && Boolean(dirMatch),
        directoryMatch: dirMatch,
      });
    };

    // 1. Duplicate contract number
    const cNo = String(rec.contractNumber || '').trim();
    if (cNo) {
      const holders = contractNoMap.get(cNo.toUpperCase()) || [];
      if (holders.length > 1) {
        pushFinding(
          'ERROR',
          'CONTRACT_DUPLICATE',
          'Trùng mã số hợp đồng',
          `Số HĐ "${cNo}" đang xuất hiện ở ${holders.length} hồ sơ (${holders
            .map((h) => h.customerName)
            .slice(0, 3)
            .join(', ')}).`
        );
      }
    } else {
      pushFinding(
        'WARNING',
        'MISSING_CODES',
        'Chưa có mã số hợp đồng',
        'Công việc chưa được gán Mã HĐ. Có thể vào mục Mã HĐ trên Dashboard hoặc Xuất hợp đồng để tự sinh số.'
      );
    }

    // 2. Legal & tax info checks
    if (!cleanTax) {
      pushFinding(
        'ERROR',
        'MISSING_LEGAL',
        'Thiếu Mã số thuế / CCCD',
        'Chưa có MST doanh nghiệp hoặc số CCCD cá nhân để định danh khách hàng và xuất hóa đơn.'
      );
    } else {
      const compactTax = cleanTax.replace(/\s+/g, '');
      const validTax =
        /^\d{10}(?:-\d{3})?$/.test(compactTax) ||
        /^\d{12}$/.test(compactTax) ||
        /^\d{9}$/.test(compactTax);
      if (!validTax) {
        pushFinding(
          'WARNING',
          'MISSING_LEGAL',
          'Định dạng MST / CCCD chưa chuẩn',
          `Giá trị "${cleanTax}" không khớp 10/13 số MST hoặc 9/12 số CCCD/CMND.`
        );
      }
    }

    const repId = String(rec.representativeIdCard || '').trim();
    if (repId && !/^\d{9}$|^\d{12}$/.test(repId.replace(/\s+/g, ''))) {
      pushFinding(
        'WARNING',
        'MISSING_LEGAL',
        'Số CCCD/CMND người đại diện chưa chuẩn',
        `CCCD "${repId}" không phải 9 hoặc 12 chữ số.`
      );
    }

    const missingLegalParts: string[] = [];
    if (!String(rec.customerAddress || '').trim()) missingLegalParts.push('Địa chỉ');
    if (!String(rec.representativeName || '').trim()) missingLegalParts.push('Người đại diện');
    if (!String(rec.customerPhone || '').trim() && !String(rec.handoverContactPhone || '').trim()) {
      missingLegalParts.push('SĐT liên hệ');
    }
    if (missingLegalParts.length > 0) {
      const dirCanFill = Boolean(
        dirMatch &&
          ((!rec.customerAddress && dirMatch.customerAddress) ||
            (!rec.representativeName && dirMatch.representativeName) ||
            (!rec.customerPhone && dirMatch.customerPhone) ||
            (!rec.handoverContactPhone && dirMatch.handoverContactPhone))
      );
      pushFinding(
        'WARNING',
        dirCanFill ? 'DIRECTORY_SYNCABLE' : 'MISSING_LEGAL',
        dirCanFill
          ? 'Thiếu thông tin Bên A (có sẵn trong Danh bạ)'
          : 'Thiếu thông tin Bên A khi xuất hợp đồng',
        `Còn thiếu: ${missingLegalParts.join(', ')}.${
          dirCanFill ? ' Có thể bấm "Đồng bộ Danh bạ" để tự điền ngay.' : ''
        }`,
        dirCanFill
      );
    }

    // 3. Cross-check mismatch against Customer Directory
    if (dirMatch) {
      const diffs: string[] = [];
      if (
        cleanName &&
        dirMatch.customerName &&
        normCompare(cleanName) !== normCompare(dirMatch.customerName)
      ) {
        diffs.push(`Tên đơn vị ("${cleanName}" ≠ "${dirMatch.customerName}")`);
      }
      if (
        rec.representativeName &&
        dirMatch.representativeName &&
        normCompare(rec.representativeName) !== normCompare(dirMatch.representativeName)
      ) {
        diffs.push(
          `Người đại diện ("${rec.representativeName}" ≠ "${dirMatch.representativeName}")`
        );
      }
      if (
        rec.representativeIdCard &&
        dirMatch.representativeIdCard &&
        rec.representativeIdCard.trim() !== dirMatch.representativeIdCard.trim()
      ) {
        diffs.push(
          `CCCD đại diện ("${rec.representativeIdCard}" ≠ "${dirMatch.representativeIdCard}")`
        );
      }
      if (diffs.length > 0) {
        pushFinding(
          'ERROR',
          'DIRECTORY_MISMATCH',
          'Sai lệch dữ liệu so với Danh bạ KH',
          `Đối chiếu MST ${cleanTax || dirMatch.taxId} thấy khác nhau ở: ${diffs.join('; ')}.`,
          true
        );
      }
    }

    // 4. Invoice & payment consistency
    const hasInvoiceDate = Boolean(rec.invoiceDate && rec.invoiceDate.trim());
    const hasInvoiceNo = Boolean(rec.invoiceNo && rec.invoiceNo.trim());
    const hasPayDate = Boolean(rec.paymentDate && rec.paymentDate.trim());

    if (hasPayDate && (!hasInvoiceDate || !hasInvoiceNo)) {
      pushFinding(
        'ERROR',
        'INVOICE_PAYMENT',
        'Đã ghi nhận thanh toán nhưng thiếu Hóa đơn',
        `Đã có ngày TT (${formatDateVN(rec.paymentDate)}) nhưng chưa đủ Số hóa đơn / Ngày xuất hóa đơn.`
      );
    } else if (hasInvoiceDate && !hasInvoiceNo) {
      pushFinding(
        'WARNING',
        'INVOICE_PAYMENT',
        'Có ngày hóa đơn nhưng thiếu Số hóa đơn',
        `Ngày hóa đơn ${formatDateVN(rec.invoiceDate)} chưa điền Số hóa đơn.`
      );
    } else if (hasInvoiceNo && !hasInvoiceDate) {
      pushFinding(
        'WARNING',
        'INVOICE_PAYMENT',
        'Có số hóa đơn nhưng thiếu Ngày hóa đơn',
        `Số hóa đơn ${rec.invoiceNo} chưa có Ngày hóa đơn.`
      );
    } else if (hasInvoiceDate && !hasPayDate) {
      const age = daysBetweenISO(rec.invoiceDate, todayISO);
      if (age !== null && age >= 15) {
        pushFinding(
          'WARNING',
          'INVOICE_PAYMENT',
          `Hóa đơn đã xuất ${age} ngày chưa thu tiền`,
          `Hóa đơn ${rec.invoiceNo || '(chưa có số)'} ngày ${formatDateVN(rec.invoiceDate)} cần theo dõi nhắc thanh toán.`
        );
      }
    }

    // 5. Subscriber / payment code for billed records
    if ((hasInvoiceDate || hasPayDate) && (!rec.paymentCode?.trim() || !rec.subscriberCode?.trim())) {
      const missingCodes: string[] = [];
      if (!rec.paymentCode?.trim()) missingCodes.push('Mã thanh toán');
      if (!rec.subscriberCode?.trim()) missingCodes.push('Mã thuê bao');
      pushFinding(
        'WARNING',
        'MISSING_CODES',
        'Thiếu mã đối soát VNPT trước chốt sổ',
        `Đã xuất hóa đơn/thanh toán nhưng còn thiếu: ${missingCodes.join(', ')}.`
      );
    }

    // 6. Finance checks
    if ((Number(rec.feePreTax) || 0) <= 0) {
      pushFinding(
        'ERROR',
        'FINANCE',
        'Phí dịch vụ trước thuế bằng 0',
        'Hồ sơ chưa có giá trị doanh thu dịch vụ trước thuế.'
      );
    }
    if ((Number(rec.commissionPct) || 0) > (Number(rec.unitSalaryPct) || 0)) {
      pushFinding(
        'WARNING',
        'FINANCE',
        'Tỷ lệ hoa hồng lớn hơn tỷ lệ lương đơn vị',
        `Hoa hồng ${rec.commissionPct}% > Lương đơn vị ${rec.unitSalaryPct}%, dẫn đến thực nhận âm.`
      );
    }
  }

  findings.sort((a, b) => {
    if (a.severity !== b.severity) return a.severity === 'ERROR' ? -1 : 1;
    return b.contractDate.localeCompare(a.contractDate);
  });

  return {
    checkedCount: scopedRecords.length,
    errorCount: findings.filter((f) => f.severity === 'ERROR').length,
    warningCount: findings.filter((f) => f.severity === 'WARNING').length,
    syncableCount: findings.filter((f) => f.canSyncFromDirectory).length,
    findings,
  };
}

async function postAiJsonWithRetry<T>(
  url: string,
  payload: Record<string, unknown>,
  fallbackError: string
): Promise<T> {
  const maxAttempts = 2;
  let lastError: Error | null = null;

  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    try {
      const response = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      const contentType = response.headers.get('content-type') || '';
      const data = contentType.includes('application/json')
        ? ((await response.json().catch(() => null)) as (T & { error?: string }) | null)
        : null;

      if (
        (response.status === 502 || response.status === 503 || response.status === 504) &&
        attempt < maxAttempts - 1
      ) {
        await new Promise((r) => setTimeout(r, 800));
        continue;
      }

      if (!response.ok || !data) {
        const statusHint =
          !data && response.status
            ? ` (Mã HTTP ${response.status}${response.status === 504 ? ' — quá thời gian xử lý' : ''})`
            : '';
        throw new Error(data?.error || `${fallbackError}${statusHint}`);
      }

      return data;
    } catch (err: unknown) {
      lastError = err instanceof Error ? err : new Error(fallbackError);
      const msg = lastError.message.toLowerCase();
      const isNetworkOrTransient =
        msg.includes('failed to fetch') ||
        msg.includes('network') ||
        msg.includes('503') ||
        msg.includes('504');
      if (attempt < maxAttempts - 1 && isNetworkOrTransient) {
        await new Promise((r) => setTimeout(r, 800));
        continue;
      }
      throw lastError;
    }
  }

  throw lastError || new Error(fallbackError);
}

export async function requestAiAuditReview(params: {
  periodLabel: string;
  report: WorkspaceAuditReport;
}): Promise<AiAuditReviewResult> {
  const data = await postAiJsonWithRetry<AiAuditReviewResult>(
    '/api/ai/audit-review',
    {
      periodLabel: params.periodLabel,
      summaryStats: {
        checkedContracts: params.report.checkedCount,
        totalFindings: params.report.findings.length,
        errorCount: params.report.errorCount,
        warningCount: params.report.warningCount,
        syncableFromDirectoryCount: params.report.syncableCount,
      },
      findingsSummary: params.report.findings.slice(0, 60).map((f) => ({
        customerName: f.customerName,
        taxId: f.taxId,
        service: f.service,
        severity: f.severity,
        issueTitle: f.title,
        detail: f.detail,
      })),
    },
    'Không thể chạy AI đánh giá hồ sơ.'
  );

  return {
    overallReadiness: data?.overallReadiness || 'NEED_ATTENTION',
    executiveSummary: data?.executiveSummary || '',
    priorityActions: Array.isArray(data?.priorityActions) ? data.priorityActions : [],
    closingChecklist: Array.isArray(data?.closingChecklist) ? data.closingChecklist : [],
  };
}

export function buildAiAnalyticsContext(params: {
  records: ContractRecord[];
  selectedPeriod: string;
  monthlyTarget: number;
}) {
  const { records, selectedPeriod } = params;
  const monthlyTarget = Math.max(0, Number(params.monthlyTarget) || 0);
  const effectivePeriod =
    selectedPeriod && selectedPeriod !== 'ALL' ? selectedPeriod : getYearMonth(getTodayISODate());

  const summarize = (list: ContractRecord[], period: string) => {
    let totalFeePreTax = 0;
    let totalFeeAfterTax = 0;
    let unbilledAmount = 0;
    let unpaidAmount = 0;
    let paidAmount = 0;
    let netSalaryTotal = 0;
    let count = 0;

    list.forEach((rec) => {
      const m = computeRecordMetrics(rec, period);
      if (period !== 'ALL' && m.periodRole === 'OUTSIDE') return;
      count += 1;
      if (!m.hasInvoiceDate) {
        unbilledAmount += m.feeAfterTax;
      } else {
        if (period === 'ALL' || m.periodRole === 'CURRENT_MONTH_CONTRACT') {
          totalFeePreTax += m.feePreTax;
          totalFeeAfterTax += m.feeAfterTax;
        }
        const paidInOrBeforePeriod =
          m.isPaid && (period === 'ALL' || !m.paymentMonth || m.paymentMonth <= period);
        if (!paidInOrBeforePeriod) {
          unpaidAmount += m.feeAfterTax;
        } else if (period === 'ALL' || m.paymentMonth === period) {
          paidAmount += m.feeAfterTax;
        }
      }
      netSalaryTotal += m.netIncomeAmount;
    });

    return {
      count,
      totalFeePreTax,
      totalFeeAfterTax,
      unbilledAmount,
      unpaidAmount,
      paidAmount,
      netSalaryTotal,
    };
  };

  const currentPeriodKpi = summarize(records, effectivePeriod);
  const allTimeKpi = summarize(records, 'ALL');

  const serviceMap = new Map<string, { count: number; feePreTax: number; unpaid: number }>();
  const monthMap = new Map<string, { count: number; feePreTax: number; paid: number }>();

  const expiringRenewals: Array<{
    id: string;
    customerName: string;
    taxId: string;
    service: string;
    expiryVN: string;
    daysLeft: number | null;
    status: string;
    feePreTax: number;
  }> = [];

  records.forEach((rec) => {
    const svcs = parseRecordServices(rec);
    const primarySvc = svcs[0] || rec.service || 'Khác';
    const mAll = computeRecordMetrics(rec, 'ALL');

    const svcAgg = serviceMap.get(primarySvc) || { count: 0, feePreTax: 0, unpaid: 0 };
    svcAgg.count += 1;
    if (mAll.hasInvoiceDate) {
      svcAgg.feePreTax += mAll.feePreTax;
      if (!mAll.isPaid) svcAgg.unpaid += mAll.feeAfterTax;
    }
    serviceMap.set(primarySvc, svcAgg);

    const ym = mAll.hasInvoiceDate ? mAll.invoiceMonth : getYearMonth(rec.contractDate);
    if (ym) {
      const mAgg = monthMap.get(ym) || { count: 0, feePreTax: 0, paid: 0 };
      mAgg.count += 1;
      if (mAll.hasInvoiceDate) {
        mAgg.feePreTax += mAll.feePreTax;
        if (mAll.isPaid) mAgg.paid += mAll.feeAfterTax;
      }
      monthMap.set(ym, mAgg);
    }

    const renewal = computeRenewalInfo(rec);
    if (renewal.hasCycle && (renewal.status === 'EXPIRED' || renewal.status === 'EXPIRING_60')) {
      expiringRenewals.push({
        id: rec.id,
        customerName: rec.customerName,
        taxId: rec.taxId,
        service: primarySvc,
        expiryVN: renewal.expiryVN,
        daysLeft: renewal.daysLeft,
        status: renewal.status,
        feePreTax: mAll.feePreTax,
      });
    }
  });

  expiringRenewals.sort((a, b) => (a.daysLeft ?? 999) - (b.daysLeft ?? 999));

  const sortedRecords = [...records].sort((a, b) =>
    (b.contractDate || '').localeCompare(a.contractDate || '')
  );

  return {
    currentDateISO: getTodayISODate(),
    currentPeriod: effectivePeriod,
    currentPeriodLabel: formatPeriodLabel(effectivePeriod),
    monthlyTarget,
    targetProgressPct:
      monthlyTarget > 0 ? Math.round((currentPeriodKpi.totalFeePreTax / monthlyTarget) * 1000) / 10 : 0,
    remainingToTargetPreTax:
      monthlyTarget > 0 ? Math.max(0, monthlyTarget - currentPeriodKpi.totalFeePreTax) : 0,
    currentPeriodKpi,
    allTimeKpi,
    serviceBreakdown: Array.from(serviceMap.entries())
      .map(([service, stats]) => ({ service, ...stats }))
      .sort((a, b) => b.feePreTax - a.feePreTax),
    monthBreakdown: Array.from(monthMap.entries())
      .map(([month, stats]) => ({ month, ...stats }))
      .sort((a, b) => b.month.localeCompare(a.month))
      .slice(0, 12),
    expiringRenewals: expiringRenewals.slice(0, 50),
    recordsCompact: sortedRecords.slice(0, 220).map((r) => ({
      id: r.id,
      d: r.contractDate,
      c: r.customerName,
      t: r.taxId,
      s: parseRecordServices(r).join(', ') || r.service,
      p: r.packageName,
      cy: r.cycleMonths,
      f: Number(r.feePreTax) || 0,
      inv: r.invoiceNo,
      invD: r.invoiceDate,
      payD: r.paymentDate,
      cn: r.contractNumber || '',
    })),
  };
}

export async function askAiAnalyticsQuestion(params: {
  question: string;
  history: Array<{ role: 'user' | 'assistant'; text: string }>;
  records: ContractRecord[];
  selectedPeriod: string;
  monthlyTarget: number;
}): Promise<AiAnalyticsQaResult> {
  const contextSnapshot = buildAiAnalyticsContext({
    records: params.records,
    selectedPeriod: params.selectedPeriod,
    monthlyTarget: params.monthlyTarget,
  });

  const data = await postAiJsonWithRetry<AiAnalyticsQaResult>(
    '/api/ai/analytics-qa',
    {
      question: params.question,
      history: params.history,
      contextSnapshot,
    },
    'Không thể phân tích câu hỏi số liệu lúc này.'
  );
  return {
    answer: data?.answer || '',
    highlightMetrics: Array.isArray(data?.highlightMetrics) ? data.highlightMetrics : [],
    matchedRecordIds: Array.isArray(data?.matchedRecordIds) ? data.matchedRecordIds : [],
    followUpQuestions: Array.isArray(data?.followUpQuestions) ? data.followUpQuestions : [],
  };
}

function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Không thể đọc tệp đã chọn.'));
    reader.readAsDataURL(file);
  });
}

export async function parseOldContractDocumentWithAi(params: {
  file: File;
  availableServices: string[];
}): Promise<ParsedOldContractDocument> {
  const { file, availableServices } = params;
  const lowerName = file.name.toLowerCase();
  let extractedText = '';
  let dataUrl = '';
  let mimeType = file.type || 'application/octet-stream';

  if (lowerName.endsWith('.docx')) {
    const buf = await file.arrayBuffer();
    extractedText = await extractTextFromDocxBuffer(buf);
    if (!extractedText) {
      throw new Error('File Word (.docx) không có văn bản hoặc bảng để trích xuất.');
    }
  } else if (lowerName.endsWith('.doc')) {
    const buf = await file.arrayBuffer();
    extractedText = extractReadableTextFromLegacyDoc(buf);
    if (extractedText.length < 25) {
      throw new Error(
        'File .doc định dạng cũ không đọc được chữ rõ. Vui lòng lưu sang .docx hoặc PDF để AI trích xuất.'
      );
    }
  } else if (lowerName.endsWith('.pdf') || file.type === 'application/pdf') {
    mimeType = 'application/pdf';
    dataUrl = await fileToDataUrl(file);
  } else if (file.type.startsWith('image/')) {
    dataUrl = await prepareFileForOcr(file);
    const mimeMatch = /^data:([^;]+);/i.exec(dataUrl);
    mimeType = mimeMatch?.[1] || file.type || 'image/jpeg';
  } else {
    throw new Error('Hỗ trợ đọc Hợp đồng / Biên bản định dạng Word (.docx), PDF hoặc Ảnh chụp.');
  }

  return postAiJsonWithRetry<ParsedOldContractDocument>(
    '/api/ai/contract-document-parse',
    {
      fileName: file.name,
      mimeType,
      ...(extractedText ? { extractedText } : { dataUrl }),
      availableServices,
    },
    'Không thể phân tích hợp đồng / biên bản nghiệm thu.'
  );
}

export type OutreachGoal = 'RENEWAL' | 'PAYMENT_REMINDER' | 'UPSELL' | 'HANDOVER';
export type OutreachTone = 'POLITE' | 'FRIENDLY' | 'CONCISE';

export interface AiComposeZaloResult {
  variants: Array<{ label: string; message: string }>;
  crossSellSuggestions: Array<{
    serviceName: string;
    recommendedPackage: string;
    reason: string;
    estimatedFeePreTax: number;
  }>;
  callTip: string;
}

export async function requestAiComposeZalo(params: {
  goal: OutreachGoal;
  tone: OutreachTone;
  customer: Record<string, unknown>;
  availableServices: string[];
  quotePackagesSummary: Array<{
    serviceName: string;
    packageName: string;
    cycleMonths: number;
    feePreTax: number;
  }>;
  extraInstruction?: string;
  senderName?: string;
}): Promise<AiComposeZaloResult> {
  const data = await postAiJsonWithRetry<AiComposeZaloResult>(
    '/api/ai/compose-zalo',
    {
      goal: params.goal,
      tone: params.tone,
      customer: params.customer,
      availableServices: params.availableServices,
      quotePackagesSummary: params.quotePackagesSummary,
      extraInstruction: params.extraInstruction || '',
      senderName: params.senderName || '',
    },
    'Không thể soạn tin nhắn Zalo bằng AI.'
  );
  return {
    variants: Array.isArray(data?.variants) ? data.variants : [],
    crossSellSuggestions: Array.isArray(data?.crossSellSuggestions)
      ? data.crossSellSuggestions
      : [],
    callTip: data?.callTip || '',
  };
}

export interface AiQuotePlanOption {
  planName: string;
  badge: string;
  summary: string;
  services: string[];
  packageName: string;
  cycleMonths: number;
  serviceQty: number;
  feePreTax: number;
  equipmentFee: number;
  equipmentQty: number;
  priceSourceNote: string;
}

export interface AiQuoteAdvisorResult {
  needSummary: string;
  plans: AiQuotePlanOption[];
  zaloQuoteMessage: string;
}

export async function requestAiQuoteAdvisor(params: {
  customerNeed: string;
  customerSegment: string;
  customerName?: string;
  taxId?: string;
  availableServices: string[];
  quotePackages: Array<{
    quoteName: string;
    serviceName: string;
    packageName: string;
    cycleMonths: number;
    feePreTax: number;
    equipmentFee: number;
    equipmentQty: number;
    note: string;
  }>;
}): Promise<AiQuoteAdvisorResult> {
  const data = await postAiJsonWithRetry<AiQuoteAdvisorResult>(
    '/api/ai/quote-advisor',
    {
      customerNeed: params.customerNeed,
      customerSegment: params.customerSegment,
      customerName: params.customerName || '',
      taxId: params.taxId || '',
      availableServices: params.availableServices,
      quotePackages: params.quotePackages,
    },
    'Không thể tư vấn gói cước & lập báo giá AI.'
  );
  return {
    needSummary: data?.needSummary || '',
    plans: Array.isArray(data?.plans) ? data.plans : [],
    zaloQuoteMessage: data?.zaloQuoteMessage || '',
  };
}

export interface AiPaymentMatchItem {
  id: string;
  transferDate: string;
  amount: number;
  payerName: string;
  description: string;
  matchedRecordId: string;
  confidence: 'HIGH' | 'MEDIUM' | 'LOW';
  matchReason: string;
}

export interface AiReconcilePaymentsResult {
  summary: string;
  matches: AiPaymentMatchItem[];
}

export async function requestAiReconcilePayments(params: {
  statementText: string;
  images: Array<{ dataUrl: string; mimeType: string; name: string }>;
  records: ContractRecord[];
}): Promise<AiReconcilePaymentsResult> {
  const unpaidRecords = params.records
    .filter(
      (rec) =>
        Boolean(rec.invoiceDate && rec.invoiceDate.trim()) &&
        (!rec.paymentDate || !rec.paymentDate.trim())
    )
    .map((rec) => {
      const m = computeRecordMetrics(rec, 'ALL');
      return {
        id: rec.id,
        customerName: rec.customerName,
        taxId: rec.taxId,
        service: parseRecordServices(rec).join(', ') || rec.service,
        contractDate: rec.contractDate,
        invoiceNo: rec.invoiceNo || '',
        invoiceDate: rec.invoiceDate || '',
        paymentCode: rec.paymentCode || '',
        subscriberCode: rec.subscriberCode || '',
        feePreTax: m.feePreTax + m.equipFeePreTax,
        feeAfterTax: m.feeAfterTax,
      };
    });

  const data = await postAiJsonWithRetry<AiReconcilePaymentsResult>(
    '/api/ai/reconcile-payments',
    {
      statementText: params.statementText,
      images: params.images,
      unpaidRecords,
    },
    'Không thể đối soát chuyển khoản bằng AI.'
  );

  return {
    summary: data?.summary || '',
    matches: Array.isArray(data?.matches) ? data.matches : [],
  };
}

export interface AiKpiActionPlanResult {
  executiveSummary: string;
  zaloReportText: string;
  actionItems: Array<{
    priority: 'HIGH' | 'MEDIUM' | 'LOW';
    category: string;
    title: string;
    detail: string;
    targetValueText: string;
    recordIds: string[];
  }>;
}

export async function requestAiKpiActionPlan(params: {
  reportStyle: 'WEEKLY_ZALO' | 'MONTH_END' | 'RECOVERY_FOCUS';
  records: ContractRecord[];
  selectedPeriod: string;
  monthlyTarget: number;
  senderName?: string;
}): Promise<AiKpiActionPlanResult> {
  const contextSnapshot = buildAiAnalyticsContext({
    records: params.records,
    selectedPeriod: params.selectedPeriod,
    monthlyTarget: params.monthlyTarget,
  });
  const data = await postAiJsonWithRetry<AiKpiActionPlanResult>(
    '/api/ai/kpi-action-plan',
    {
      reportStyle: params.reportStyle,
      contextSnapshot,
      senderName: params.senderName || '',
    },
    'Không thể lập báo cáo & kế hoạch KPI AI.'
  );
  return {
    executiveSummary: data?.executiveSummary || '',
    zaloReportText: data?.zaloReportText || '',
    actionItems: Array.isArray(data?.actionItems) ? data.actionItems : [],
  };
}

export interface AiTemplateAutoTagSuggestion {
  id: string;
  slotId: string;
  actionType: 'REPLACE_TEXT' | 'FILL_EMPTY';
  anchorText: string;
  targetSnippet: string;
  suggestedTag: string;
  confidence: 'HIGH' | 'MEDIUM';
  reason: string;
}

export interface AiTemplateAutoTagResult {
  templateSummary: string;
  detectedServiceName?: string;
  detectedDocKind?: 'CONTRACT' | 'HANDOVER' | 'LIQUIDATION' | 'APPENDIX' | 'DRAFT_INVOICE';
  suggestedTemplateName?: string;
  mappings: AiTemplateAutoTagSuggestion[];
}

export async function requestAiTemplateAutoTag(params: {
  templateName: string;
  docKind: 'CONTRACT' | 'HANDOVER' | 'LIQUIDATION' | 'APPENDIX' | 'DRAFT_INVOICE' | 'AUTO';
  serviceName: string;
  availableServices?: string[];
  slots: Array<{
    slotId: string;
    text: string;
    contextHint?: string;
    isEmptyCell?: boolean;
    alreadyHasTags?: boolean;
  }>;
  tagCatalog: Array<{
    tag: string;
    label: string;
    example: string;
  }>;
}): Promise<AiTemplateAutoTagResult> {
  // Split long multi-page contracts into sequential chunks so ALL pages (including later pages & appendices) are scanned by AI
  const CHUNK_SIZE = 240;
  const allSlots = params.slots;
  const chunks: Array<typeof allSlots> = [];
  if (allSlots.length <= CHUNK_SIZE) {
    chunks.push(allSlots);
  } else {
    // Keep candidate-rich lines across EVERY section of the contract (no silent truncation after slot 300)
    const prioritized = allSlots.filter((s, idx) => {
      const t = s.text || '';
      const hasBlankOrBox =
        s.isEmptyCell ||
        /(\.{2,}|_{2,}|…+|☐|□|☑|☒|\[\s*\]|:\s*$|ngày\s+.{1,6}tháng\s+.{1,6}năm)/i.test(t);
      const isSectionHeading =
        idx < 25 ||
        idx > allSlots.length - 30 ||
        /(BÊN\s+[AB]|ĐẠI\s+DIỆN|MỤC\s+[IVX]+|ĐẦU\s+MỐI|THÔNG\s+TIN|ĐIỀU\s+\d+|GIÁ\s+TRỊ|THANH\s+TOÁN|BÀN\s+GIAO|NGHIỆM\s+THU|HỢP\s+ĐỒNG|PHỤ\s+LỤC|KÝ\s+TÊN|XÁC\s+NHẬN)/i.test(
          t
        );
      const isCompactField = t.length > 0 && t.length <= 240 && (t.includes(':') || /\d{4,}/.test(t));
      return hasBlankOrBox || isSectionHeading || isCompactField || Boolean(s.contextHint);
    });
    const scanPool = prioritized.length >= 30 ? prioritized : allSlots;
    for (let i = 0; i < scanPool.length; i += CHUNK_SIZE) {
      chunks.push(scanPool.slice(i, i + CHUNK_SIZE));
    }
  }

  let templateSummary = '';
  let detectedServiceName: string | undefined;
  let detectedDocKind: AiTemplateAutoTagResult['detectedDocKind'];
  let suggestedTemplateName: string | undefined;
  const mergedMappings: AiTemplateAutoTagSuggestion[] = [];
  const seenKey = new Set<string>();

  for (let cIdx = 0; cIdx < chunks.length; cIdx += 1) {
    const chunkSlots = chunks[cIdx];
    const data = await postAiJsonWithRetry<AiTemplateAutoTagResult>(
      '/api/ai/template-auto-tag',
      {
        templateName:
          chunks.length > 1
            ? `${params.templateName} (Phần ${cIdx + 1}/${chunks.length})`
            : params.templateName,
        docKind: params.docKind,
        serviceName: params.serviceName,
        availableServices: params.availableServices || [],
        slots: chunkSlots,
        tagCatalog: params.tagCatalog,
      },
      'Không thể quét và gợi ý biến trộn tự động bằng AI.'
    );

    if (cIdx === 0) {
      templateSummary = data?.templateSummary || '';
      detectedServiceName = data?.detectedServiceName || undefined;
      detectedDocKind = data?.detectedDocKind || undefined;
      suggestedTemplateName = data?.suggestedTemplateName || undefined;
    } else {
      if (!detectedServiceName && data?.detectedServiceName) {
        detectedServiceName = data.detectedServiceName;
      }
      if (!detectedDocKind && data?.detectedDocKind) {
        detectedDocKind = data.detectedDocKind;
      }
    }

    const chunkMappings = Array.isArray(data?.mappings) ? data.mappings : [];
    for (const m of chunkMappings) {
      const dedupeKey = `${m.slotId}::${m.targetSnippet}::${m.suggestedTag}`;
      if (seenKey.has(dedupeKey)) continue;
      seenKey.add(dedupeKey);
      mergedMappings.push({
        ...m,
        id: chunks.length > 1 ? `c${cIdx}_${m.id}` : m.id,
      });
    }
  }

  return {
    templateSummary,
    detectedServiceName,
    detectedDocKind,
    suggestedTemplateName,
    mappings: mergedMappings,
  };
}

export interface ConvertedTemplateSourcePayload {
  name: string;
  fileName: string;
  originalFileName: string;
  originalMimeType?: string;
  originalBinary?: ArrayBuffer;
  defaultFontFamily?: string;
  defaultFontSizePt?: number;
  detectedFonts?: string[];
  templateFormat?: 'DOCX' | 'PDF_OVERLAY';
  pdfOverlayFields?: PdfOverlayField[];
  pdfPages?: PdfRenderedPageInfo[];
  pdfSpans?: PdfExtractedSpan[];
  serviceName: string;
  docKind: 'CONTRACT' | 'HANDOVER' | 'LIQUIDATION' | 'APPENDIX' | 'DRAFT_INVOICE';
  binary: ArrayBuffer;
  templateSummary: string;
  precomputedMappings: AiTemplateAutoTagSuggestion[];
}

export function buildConvertedDocxFileName(originalName: string): string {
  const clean = String(originalName || 'Mau_Hop_Dong').trim();
  const base = clean.replace(/\.[^.]+$/, '').trim() || 'Mau_Hop_Dong';
  return `${base}.docx`;
}

export function isDocxTemplateFile(file: File): boolean {
  return (
    /\.docx$/i.test(file.name) ||
    file.type ===
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
  );
}

export function isImageTemplateFile(file: File): boolean {
  return (
    file.type.startsWith('image/') ||
    /\.(jpg|jpeg|png|webp|gif|heic|heif)$/i.test(file.name)
  );
}

function extractTextFromHtmlString(htmlRaw: string): string {
  try {
    const parser = new DOMParser();
    const doc = parser.parseFromString(htmlRaw, 'text/html');
    doc.querySelectorAll('script,style,noscript,svg').forEach((el) => el.remove());

    const lines: string[] = [];
    const tableRows = doc.querySelectorAll('tr');
    tableRows.forEach((tr) => {
      const cells = Array.from(tr.querySelectorAll('th,td'))
        .map((td) => (td.textContent || '').replace(/\s+/g, ' ').trim())
        .filter(Boolean);
      if (cells.length > 0) {
        tr.setAttribute('data-vnpt-row-done', '1');
      }
    });

    const walkBlocks = (root: Element | null) => {
      if (!root) return;
      const blocks = root.querySelectorAll('h1,h2,h3,h4,h5,h6,p,li,tr,div');
      if (blocks.length === 0) {
        const plain = (root.textContent || '').trim();
        if (plain) lines.push(plain);
        return;
      }
      blocks.forEach((el) => {
        const tag = el.tagName.toLowerCase();
        if (tag === 'tr') {
          const cells = Array.from(el.querySelectorAll('th,td')).map((td) =>
            (td.textContent || '').replace(/\s+/g, ' ').trim()
          );
          if (cells.some(Boolean)) {
            lines.push(cells.join(' | '));
          }
          return;
        }
        if (el.closest('tr')) return;
        if (tag === 'div' && el.querySelector('p,h1,h2,h3,h4,h5,h6,li,tr,div')) return;
        const txt = (el.textContent || '').replace(/\s+/g, ' ').trim();
        if (txt) lines.push(txt);
      });
    };

    walkBlocks(doc.body);
    return lines.join('\n').trim();
  } catch {
    return htmlRaw.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  }
}

function extractTextFromRtfString(rtfRaw: string): string {
  let s = rtfRaw
    .replace(/\{\\\*\\[^{}]*\}/g, ' ')
    .replace(/\\par\b|\\line\b/gi, '\n')
    .replace(/\\tab\b/gi, ' | ');

  // Decode RTF Unicode escapes like \u225? or \u-1234?
  s = s.replace(/\\u(-?\d+)\??/g, (_full, codeStr: string) => {
    let code = Number(codeStr);
    if (code < 0) code += 65536;
    return Number.isFinite(code) && code > 0 ? String.fromCodePoint(code) : '';
  });

  // Remove remaining RTF control words and braces
  s = s
    .replace(/\\'[0-9a-fA-F]{2}/g, '')
    .replace(/\\[a-zA-Z]+-?\d* ?/g, '')
    .replace(/[{}]/g, '');

  return s
    .split(/\r?\n/)
    .map((line) => line.replace(/[ \t]+/g, ' ').trim())
    .filter(Boolean)
    .join('\n')
    .trim();
}

export function isZipDocxBinary(buf: ArrayBuffer): boolean {
  const bytes = new Uint8Array(buf.slice(0, 4));
  return (
    bytes.length >= 4 &&
    bytes[0] === 0x50 &&
    bytes[1] === 0x4b &&
    bytes[2] === 0x03 &&
    bytes[3] === 0x04
  );
}

function sniffDocBinaryFormat(buf: ArrayBuffer): 'docx' | 'html' | 'rtf' | 'legacy_doc' {
  if (isZipDocxBinary(buf)) {
    return 'docx';
  }
  const bytes = new Uint8Array(buf.slice(0, 1024));
  const headText = new TextDecoder('utf-8', { fatal: false }).decode(bytes).trimStart().toLowerCase();
  if (
    headText.startsWith('<!doctype') ||
    headText.startsWith('<html') ||
    headText.startsWith('<w:worddocument') ||
    headText.startsWith('mime-version:') ||
    headText.includes('<html') ||
    headText.includes('<table')
  ) {
    return 'html';
  }
  if (headText.startsWith('{\\rtf')) {
    return 'rtf';
  }
  return 'legacy_doc';
}

type VerbatimConvertedBlock = {
  blockType: 'TITLE' | 'CENTER_BOLD' | 'HEADING' | 'PARAGRAPH' | 'TABLE';
  text?: string;
  fontFamily?: string;
  fontSizePt?: number;
  alignment?: 'LEFT' | 'CENTER' | 'RIGHT' | 'JUSTIFY';
  bold?: boolean;
  italic?: boolean;
  colorHex?: string;
  replacements?: Array<{
    targetSnippet: string;
    suggestedTag: string;
    confidence: 'HIGH' | 'MEDIUM';
    reason: string;
  }>;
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
      replacements?: Array<{
        targetSnippet: string;
        suggestedTag: string;
        confidence: 'HIGH' | 'MEDIUM';
        reason: string;
      }>;
    }>;
  }>;
};

function classifyVerbatimTextLine(line: string): 'TITLE' | 'CENTER_BOLD' | 'HEADING' | 'PARAGRAPH' {
  if (/^(CỘNG HÒA XÃ HỘI|ĐỘC LẬP\s*-\s*TỰ DO)/i.test(line)) {
    return 'CENTER_BOLD';
  }
  if (/^(HỢP ĐỒNG|BIÊN BẢN|PHỤ LỤC)/i.test(line) && line.length <= 140) {
    return 'TITLE';
  }
  if (/^(ĐIỀU\s+\d+|I+\.|[IVX]+\.\s|BÊN\s+[AB]\b|MỤC\s+[IVX0-9]+)/i.test(line)) {
    return 'HEADING';
  }
  return 'PARAGRAPH';
}

function buildFallbackBlocksFromPlainText(text: string): VerbatimConvertedBlock[] {
  const lines = String(text || '')
    .split(/\r?\n/)
    .map((l) => l.trimEnd())
    .filter((l) => l.trim().length > 0)
    .slice(0, 5000);

  const blocks: VerbatimConvertedBlock[] = [];

  let i = 0;
  while (i < lines.length) {
    const line = lines[i].trim();
    if (line.includes(' | ')) {
      const tableRows: Array<{
        cells: Array<{ text: string; isHeader?: boolean; replacements?: [] }>;
      }> = [];
      let rowIdx = 0;
      while (i < lines.length && lines[i].includes(' | ')) {
        const parts = lines[i].split(' | ').map((c) => c.trim());
        tableRows.push({
          cells: parts.map((p) => ({
            text: p,
            isHeader: rowIdx === 0,
            replacements: [],
          })),
        });
        rowIdx += 1;
        i += 1;
      }
      blocks.push({ blockType: 'TABLE', rows: tableRows });
      continue;
    }

    blocks.push({
      blockType: classifyVerbatimTextLine(line),
      text: line,
      replacements: [],
    });
    i += 1;
  }

  return blocks;
}

function buildVerbatimBlocksFromHtml(htmlRaw: string): VerbatimConvertedBlock[] {
  try {
    const parser = new DOMParser();
    const doc = parser.parseFromString(htmlRaw, 'text/html');
    doc.querySelectorAll('script,style,noscript,svg').forEach((el) => el.remove());

    const blocks: VerbatimConvertedBlock[] = [];
    const elements = doc.body.querySelectorAll('table,h1,h2,h3,h4,h5,h6,p,li,div');

    elements.forEach((el) => {
      const tag = el.tagName.toLowerCase();
      // Skip elements nested inside a table (handled directly when encountering the table)
      if (tag !== 'table' && el.closest('table')) return;

      if (tag === 'table') {
        // Ignore nested wrapper tables that themselves contain inner tables unless leaf rows exist
        const directRows = Array.from(el.querySelectorAll('tr')).filter(
          (tr) => tr.closest('table') === el
        );
        const tableRows: Array<{
          cells: Array<{ text: string; isHeader?: boolean; replacements?: [] }>;
        }> = [];
        directRows.forEach((tr, rowIdx) => {
          const cellEls = Array.from(tr.querySelectorAll('th,td')).filter(
            (td) => td.closest('tr') === tr
          );
          if (cellEls.length === 0) return;
          tableRows.push({
            cells: cellEls.map((td) => ({
              text: (td.textContent || '').replace(/\s+/g, ' ').trim(),
              isHeader: td.tagName.toLowerCase() === 'th' || rowIdx === 0,
              replacements: [],
            })),
          });
        });
        if (tableRows.length > 0) {
          blocks.push({ blockType: 'TABLE', rows: tableRows });
        }
        return;
      }

      if (el.closest('p,h1,h2,h3,h4,h5,h6,li')) return;
      if (tag === 'div' && el.querySelector('table,p,h1,h2,h3,h4,h5,h6,li,div')) return;

      const txt = (el.textContent || '').replace(/\s+/g, ' ').trim();
      if (!txt) return;

      const blockType =
        tag === 'h1'
          ? 'TITLE'
          : /^h[2-6]$/.test(tag)
          ? 'HEADING'
          : classifyVerbatimTextLine(txt);
      blocks.push({ blockType, text: txt, replacements: [] });
    });

    if (blocks.length > 0) return blocks;
  } catch {
    // Fallback to plain-text splitter
  }

  return buildFallbackBlocksFromPlainText(extractTextFromHtmlString(htmlRaw));
}

export async function requestPdfOverlaySuggest(params: {
  fileName: string;
  docKind: 'CONTRACT' | 'HANDOVER' | 'LIQUIDATION' | 'APPENDIX' | 'DRAFT_INVOICE' | 'AUTO';
  serviceName: string;
  availableServices: string[];
  spans: PdfExtractedSpan[];
  tagCatalog: Array<{ tag: string; label: string; example: string }>;
}): Promise<{
  templateSummary: string;
  detectedServiceName: string;
  detectedDocKind: 'CONTRACT' | 'HANDOVER' | 'LIQUIDATION' | 'APPENDIX' | 'DRAFT_INVOICE';
  suggestedTemplateName: string;
  fields: PdfOverlayField[];
}> {
  const SPAN_CHUNK_SIZE = 280;
  const spanChunks: PdfExtractedSpan[][] = [];
  if (params.spans.length <= SPAN_CHUNK_SIZE) {
    spanChunks.push(params.spans);
  } else {
    for (let i = 0; i < params.spans.length; i += SPAN_CHUNK_SIZE) {
      spanChunks.push(params.spans.slice(i, i + SPAN_CHUNK_SIZE));
    }
  }

  const spanById = new Map<string, PdfExtractedSpan>();
  params.spans.forEach((s) => spanById.set(s.id, s));

  const fields: PdfOverlayField[] = [];
  const usedSpanIds = new Set<string>();
  let templateSummary = '';
  let detectedServiceName = 'ALL';
  let detectedDocKind: 'CONTRACT' | 'HANDOVER' | 'LIQUIDATION' | 'APPENDIX' | 'DRAFT_INVOICE' =
    'CONTRACT';
  let suggestedTemplateName = params.fileName.replace(/\.[^.]+$/, '').trim();

  for (let cIdx = 0; cIdx < spanChunks.length; cIdx += 1) {
    const data = await postAiJsonWithRetry<{
      templateSummary: string;
      detectedServiceName?: string;
      detectedDocKind?: 'CONTRACT' | 'HANDOVER' | 'LIQUIDATION' | 'APPENDIX' | 'DRAFT_INVOICE';
      suggestedTemplateName?: string;
      mappings: Array<{
        spanId: string;
        tag: string;
        align?: 'left' | 'center' | 'right';
        reason?: string;
      }>;
    }>(
      '/api/ai/pdf-overlay-suggest',
      {
        fileName:
          spanChunks.length > 1
            ? `${params.fileName} (Phần ${cIdx + 1}/${spanChunks.length})`
            : params.fileName,
        docKind: params.docKind,
        serviceName: params.serviceName,
        availableServices: params.availableServices,
        spans: spanChunks[cIdx],
        tagCatalog: params.tagCatalog,
      },
      'Không thể quét gợi ý gắn biến trên PDF.'
    );

    if (cIdx === 0) {
      templateSummary = data?.templateSummary || '';
      detectedServiceName = data?.detectedServiceName || 'ALL';
      detectedDocKind = data?.detectedDocKind || 'CONTRACT';
      suggestedTemplateName =
        data?.suggestedTemplateName || params.fileName.replace(/\.[^.]+$/, '').trim();
    }

    for (const m of Array.isArray(data?.mappings) ? data.mappings : []) {
      if (!m.spanId || usedSpanIds.has(m.spanId)) continue;
      const sp = spanById.get(m.spanId);
      if (!sp || !m.tag) continue;
      usedSpanIds.add(m.spanId);
      fields.push({
        id: `pdffld_${Date.now()}_${cIdx}_${Math.random().toString(36).slice(2, 7)}`,
        pageIndex: sp.pageIndex,
        xPct: sp.xPct,
        yPct: sp.yPct,
        wPct: sp.wPct,
        hPct: sp.hPct,
        tag: m.tag,
        originalText: sp.text,
        fontFamily: sp.fontFamily,
        fontSizePt: sp.fontSizePt,
        bold: sp.bold,
        italic: sp.italic,
        colorHex: sp.colorHex,
        align: m.align || sp.align || 'left',
        maskBgColor: sp.maskBgColor || '#ffffff',
      });
    }
  }

  return {
    templateSummary,
    detectedServiceName,
    detectedDocKind,
    suggestedTemplateName,
    fields,
  };
}

export async function convertFilesToTemplateSource(params: {
  files: File[];
  docKindHint: 'CONTRACT' | 'HANDOVER' | 'LIQUIDATION' | 'APPENDIX' | 'DRAFT_INVOICE' | 'AUTO';
  serviceHint: string;
  availableServices: string[];
  tagCatalog: Array<{ tag: string; label: string; example: string }>;
  uploadMode?: 'DIRECT' | 'AI_EDIT';
  forceDocxTextConvert?: boolean;
}): Promise<ConvertedTemplateSourcePayload> {
  const {
    files,
    docKindHint,
    serviceHint,
    availableServices,
    tagCatalog,
    uploadMode = 'AI_EDIT',
    forceDocxTextConvert = false,
  } = params;
  if (!files || files.length === 0) {
    throw new Error('Chưa chọn tệp hợp đồng để nhập.');
  }

  const primary = files[0];
  const lowerName = primary.name.toLowerCase();
  const allImages = files.every(isImageTemplateFile);
  const primaryOriginalBuffer = await primary.arrayBuffer();
  const primaryOriginalMime =
    primary.type ||
    (lowerName.endsWith('.pdf')
      ? 'application/pdf'
      : lowerName.endsWith('.docx')
      ? 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
      : lowerName.endsWith('.doc')
      ? 'application/msword'
      : 'application/octet-stream');

  // Keep single uploaded PDF 100% intact (exact layout, ornate borders, logo, watermark & fonts)
  if (
    !forceDocxTextConvert &&
    files.length === 1 &&
    (lowerName.endsWith('.pdf') || primary.type === 'application/pdf')
  ) {
    try {
      const { extractPdfOverlayDocument } = await import('./pdfOverlayTemplate');
      const extractedPdf = await extractPdfOverlayDocument(primaryOriginalBuffer);
      const baseName = primary.name.replace(/\.[^.]+$/, '').trim() || 'Mẫu PDF VNPT';
      const fallbackDocKind: 'CONTRACT' | 'HANDOVER' | 'LIQUIDATION' | 'APPENDIX' | 'DRAFT_INVOICE' =
        docKindHint !== 'AUTO' ? docKindHint : 'CONTRACT';
      const fallbackService =
        serviceHint && serviceHint !== 'AUTO' ? serviceHint : 'ALL';

      if (uploadMode === 'DIRECT' || extractedPdf.spans.length === 0) {
        return {
          name: baseName,
          fileName: primary.name,
          originalFileName: primary.name,
          originalMimeType: 'application/pdf',
          originalBinary: primaryOriginalBuffer.slice(0),
          defaultFontFamily: extractedPdf.defaultFontFamily,
          defaultFontSizePt: extractedPdf.defaultFontSizePt,
          templateFormat: 'PDF_OVERLAY',
          pdfOverlayFields: [],
          pdfPages: extractedPdf.pages,
          pdfSpans: extractedPdf.spans,
          serviceName: fallbackService,
          docKind: fallbackDocKind,
          binary: primaryOriginalBuffer.slice(0),
          templateSummary: `Đã giữ nguyên 100% bản PDF gốc "${primary.name}" (${extractedPdf.pageCount} trang · Font ${extractedPdf.defaultFontFamily}). Bấm trực tiếp lên bất kỳ vùng chữ hoặc ô trống nào trên trang PDF để đặt biến {…}.`,
          precomputedMappings: [],
        };
      }

      try {
        const aiSuggest = await requestPdfOverlaySuggest({
          fileName: primary.name,
          docKind: docKindHint,
          serviceName: serviceHint === 'ALL' ? 'Tự nhận diện' : serviceHint,
          availableServices,
          spans: extractedPdf.spans,
          tagCatalog,
        });
        return {
          name: aiSuggest.suggestedTemplateName || baseName,
          fileName: primary.name,
          originalFileName: primary.name,
          originalMimeType: 'application/pdf',
          originalBinary: primaryOriginalBuffer.slice(0),
          defaultFontFamily: extractedPdf.defaultFontFamily,
          defaultFontSizePt: extractedPdf.defaultFontSizePt,
          templateFormat: 'PDF_OVERLAY',
          pdfOverlayFields: aiSuggest.fields,
          pdfPages: extractedPdf.pages,
          pdfSpans: extractedPdf.spans,
          serviceName:
            serviceHint && serviceHint !== 'AUTO'
              ? serviceHint
              : aiSuggest.detectedServiceName || 'ALL',
          docKind:
            docKindHint !== 'AUTO'
              ? docKindHint
              : aiSuggest.detectedDocKind || fallbackDocKind,
          binary: primaryOriginalBuffer.slice(0),
          templateSummary:
            aiSuggest.templateSummary ||
            `Đã giữ nguyên 100% bố cục & font gốc của "${primary.name}" (${aiSuggest.fields.length} vị trí biến nhận diện tự động).`,
          precomputedMappings: [],
        };
      } catch {
        return {
          name: baseName,
          fileName: primary.name,
          originalFileName: primary.name,
          originalMimeType: 'application/pdf',
          originalBinary: primaryOriginalBuffer.slice(0),
          defaultFontFamily: extractedPdf.defaultFontFamily,
          defaultFontSizePt: extractedPdf.defaultFontSizePt,
          templateFormat: 'PDF_OVERLAY',
          pdfOverlayFields: [],
          pdfPages: extractedPdf.pages,
          pdfSpans: extractedPdf.spans,
          serviceName: fallbackService,
          docKind: fallbackDocKind,
          binary: primaryOriginalBuffer.slice(0),
          templateSummary: `Đã giữ nguyên 100% bản PDF gốc "${primary.name}" (${extractedPdf.pageCount} trang · Font ${extractedPdf.defaultFontFamily}). Bấm trực tiếp lên vùng chữ trên trang PDF để đặt biến {…}.`,
          precomputedMappings: [],
        };
      }
    } catch {
      // Fallback to AI block conversion below if PDF parser fails
    }
  }

  let extractedText = '';
  let rawHtmlContent = '';
  const payloadFiles: Array<{ dataUrl: string; mimeType: string }> = [];

  if (allImages) {
    const selectedImages = files.slice(0, 12);
    for (const imgFile of selectedImages) {
      const dataUrl = await prepareFileForOcr(imgFile);
      const mimeMatch = /^data:([^;]+);/i.exec(dataUrl);
      payloadFiles.push({
        dataUrl,
        mimeType: mimeMatch?.[1] || imgFile.type || 'image/jpeg',
      });
    }
  } else if (lowerName.endsWith('.pdf') || primary.type === 'application/pdf') {
    const dataUrl = await fileToDataUrl(primary);
    payloadFiles.push({ dataUrl, mimeType: 'application/pdf' });
  } else if (lowerName.endsWith('.doc') || lowerName.endsWith('.docx')) {
    const buf = primaryOriginalBuffer;
    const sniffed = sniffDocBinaryFormat(buf);
    if (sniffed === 'docx') {
      try {
        const { inspectDocxTemplate } = await import('./customDocxMerge');
        const info = inspectDocxTemplate(buf);
        const resolvedKind: 'CONTRACT' | 'HANDOVER' | 'LIQUIDATION' | 'APPENDIX' | 'DRAFT_INVOICE' =
          docKindHint !== 'AUTO' ? docKindHint : 'CONTRACT';
        return {
          name: primary.name.replace(/\.[^.]+$/, '').trim() || 'Mẫu hợp đồng VNPT',
          fileName: buildConvertedDocxFileName(primary.name),
          originalFileName: primary.name,
          originalMimeType: primaryOriginalMime,
          originalBinary: buf.slice(0),
          serviceName: serviceHint && serviceHint !== 'AUTO' ? serviceHint : 'ALL',
          docKind: resolvedKind,
          binary: buf,
          templateSummary: `Đã giữ nguyên 100% file Word gốc "${primary.name}" (${info.detectedTags.length} biến trộn sẵn).`,
          precomputedMappings: [],
        };
      } catch {
        // Fallback to plain text extraction below
      }
    }
    if (sniffed === 'html') {
      rawHtmlContent = new TextDecoder('utf-8', { fatal: false }).decode(buf);
      extractedText = extractTextFromHtmlString(rawHtmlContent);
    } else if (sniffed === 'rtf') {
      const rawRtf = new TextDecoder('utf-8', { fatal: false }).decode(buf);
      extractedText = extractTextFromRtfString(rawRtf);
    } else {
      extractedText = extractReadableTextFromLegacyDoc(buf);
      if (extractedText.length < 25) {
        const utf8Text = new TextDecoder('utf-8', { fatal: false })
          .decode(buf)
          .replace(/[^\x20-\x7E\u00A0-\u1EFF\r\n\t]+/g, ' ')
          .replace(/[ \t]{2,}/g, ' ')
          .trim();
        if (utf8Text.length >= 25) {
          extractedText = utf8Text;
        }
      }
      if (extractedText.length < 25) {
        throw new Error(
          'File .doc định dạng cũ bị mã hóa/nén nên không trích xuất được chữ. Vui lòng mở bằng Word và Lưu thành (Save As) dạng .docx hoặc .pdf.'
        );
      }
    }
  } else if (lowerName.endsWith('.xlsx') || lowerName.endsWith('.xls')) {
    const { extractTextFromExcelBuffer } = await import('./quoteParser');
    extractedText = await extractTextFromExcelBuffer(primaryOriginalBuffer);
    if (!extractedText) {
      throw new Error('File Excel không có dữ liệu bảng để chuyển thành mẫu hợp đồng.');
    }
  } else if (lowerName.endsWith('.html') || lowerName.endsWith('.htm')) {
    rawHtmlContent = await primary.text();
    extractedText = extractTextFromHtmlString(rawHtmlContent);
  } else if (lowerName.endsWith('.rtf')) {
    const raw = await primary.text();
    extractedText = extractTextFromRtfString(raw);
  } else if (
    lowerName.endsWith('.txt') ||
    lowerName.endsWith('.md') ||
    lowerName.endsWith('.csv') ||
    primary.type.startsWith('text/')
  ) {
    extractedText = (await primary.text()).trim();
  } else {
    throw new Error(
      'Định dạng tệp chưa hỗ trợ. Vui lòng chọn Word (.docx, .doc), PDF, Ảnh chụp (JPG, PNG, WEBP), TXT, HTML, RTF, Markdown hoặc Excel (.xlsx).'
    );
  }

  if (!extractedText && !rawHtmlContent && payloadFiles.length === 0) {
    throw new Error('Không đọc được nội dung từ tệp đã chọn.');
  }

  const displayOriginalName =
    allImages && files.length > 1
      ? `${primary.name} (+${files.length - 1} ảnh)`
      : primary.name;

  const { buildDocxFromConvertedBlocks } = await import('./customDocxMerge');

  // For ALL text-extractable formats (.doc, .html, .rtf, .txt, .xlsx), ALWAYS construct the .docx
  // 100% verbatim locally first so AI never omits or summarizes any clauses/pages (e.g., 10-page contracts).
  if (rawHtmlContent || extractedText) {
    const verbatimBlocks = rawHtmlContent
      ? buildVerbatimBlocksFromHtml(rawHtmlContent)
      : buildFallbackBlocksFromPlainText(extractedText);

    const built = await buildDocxFromConvertedBlocks(verbatimBlocks);
    const resolvedDocKind: 'CONTRACT' | 'HANDOVER' | 'LIQUIDATION' | 'APPENDIX' | 'DRAFT_INVOICE' =
      docKindHint !== 'AUTO' ? docKindHint : 'CONTRACT';
    const resolvedService =
      serviceHint && serviceHint !== 'AUTO' ? serviceHint : 'ALL';
    const baseName =
      primary.name.replace(/\.[^.]+$/, '').trim() || 'Mẫu hợp đồng VNPT mới';

    if (uploadMode === 'DIRECT') {
      return {
        name: baseName,
        fileName: buildConvertedDocxFileName(primary.name),
        originalFileName: displayOriginalName,
        originalMimeType: primaryOriginalMime,
        originalBinary: primaryOriginalBuffer.slice(0),
        serviceName: resolvedService,
        docKind: resolvedDocKind,
        binary: built.binary,
        templateSummary: `Đã giữ nguyên 100% toàn bộ nội dung từ "${displayOriginalName}" (${built.slots.length} dòng/ô bảng).`,
        precomputedMappings: [],
      };
    }

    // uploadMode === 'AI_EDIT': preserve 100% of built.binary and run AI ONLY to suggest variable mappings
    try {
      const aiTagResult = await requestAiTemplateAutoTag({
        templateName: baseName,
        docKind: docKindHint,
        serviceName: serviceHint === 'ALL' ? 'Tự nhận diện' : serviceHint,
        availableServices,
        slots: built.slots.map((s) => ({
          slotId: s.slotId,
          text: s.text,
          contextHint: s.contextHint,
          isEmptyCell: s.isEmptyCell,
          alreadyHasTags: s.alreadyHasTags,
        })),
        tagCatalog,
      });

      return {
        name: aiTagResult.suggestedTemplateName?.trim() || baseName,
        fileName: buildConvertedDocxFileName(primary.name),
        originalFileName: displayOriginalName,
        originalMimeType: primaryOriginalMime,
        originalBinary: primaryOriginalBuffer.slice(0),
        serviceName:
          serviceHint && serviceHint !== 'AUTO'
            ? serviceHint
            : aiTagResult.detectedServiceName || 'ALL',
        docKind:
          docKindHint !== 'AUTO'
            ? docKindHint
            : aiTagResult.detectedDocKind || resolvedDocKind,
        binary: built.binary,
        templateSummary:
          aiTagResult.templateSummary ||
          `Đã giữ nguyên 100% nội dung gốc "${displayOriginalName}" (${built.slots.length} dòng/ô) và gợi ý ${aiTagResult.mappings.length} vị trí đặt biến.`,
        precomputedMappings: aiTagResult.mappings,
      };
    } catch {
      return {
        name: baseName,
        fileName: buildConvertedDocxFileName(primary.name),
        originalFileName: displayOriginalName,
        originalMimeType: primaryOriginalMime,
        originalBinary: primaryOriginalBuffer.slice(0),
        serviceName: resolvedService,
        docKind: resolvedDocKind,
        binary: built.binary,
        templateSummary: `Đã chuyển toàn bộ nội dung gốc "${displayOriginalName}" (${built.slots.length} dòng/ô) sang Word (.docx). Quét chọn hoặc bấm đúp trên trang Word để đặt biến {…}.`,
        precomputedMappings: [],
      };
    }
  }

  // Binary PDF / Images -> AI OCR across all pages (strict full-content prompt + original font detection)
  const responseData = await postAiJsonWithRetry<{
    templateSummary: string;
    detectedServiceName?: string;
    detectedDocKind?: 'CONTRACT' | 'HANDOVER' | 'LIQUIDATION' | 'APPENDIX' | 'DRAFT_INVOICE';
    suggestedTemplateName?: string;
    defaultFontFamily?: string;
    defaultFontSizePt?: number;
    detectedPdfFonts?: Array<{ name: string; count: number }>;
    blocks: VerbatimConvertedBlock[];
  }>(
    '/api/ai/template-convert-to-blocks',
    {
      fileName: displayOriginalName,
      docKind: docKindHint,
      serviceName: serviceHint === 'ALL' ? 'Tự nhận diện' : serviceHint,
      availableServices,
      tagCatalog,
      files: payloadFiles,
    },
    'Không thể chuyển đổi file PDF/ảnh sang mẫu Word (.docx) bằng AI.'
  );

  const built = await buildDocxFromConvertedBlocks(responseData.blocks || [], {
    defaultFontFamily: responseData.defaultFontFamily,
    defaultFontSizePt: responseData.defaultFontSizePt,
  });

  const resolvedDocKind: 'CONTRACT' | 'HANDOVER' | 'LIQUIDATION' | 'APPENDIX' | 'DRAFT_INVOICE' =
    docKindHint !== 'AUTO'
      ? docKindHint
      : responseData.detectedDocKind || 'CONTRACT';

  const resolvedService =
    serviceHint && serviceHint !== 'AUTO'
      ? serviceHint
      : responseData.detectedServiceName || 'ALL';

  const resolvedName =
    responseData.suggestedTemplateName?.trim() ||
    primary.name.replace(/\.[^.]+$/, '').trim() ||
    'Mẫu hợp đồng VNPT mới';

  return {
    name: resolvedName,
    fileName: buildConvertedDocxFileName(primary.name),
    originalFileName: displayOriginalName,
    originalMimeType: primaryOriginalMime,
    originalBinary: primaryOriginalBuffer.slice(0),
    defaultFontFamily: responseData.defaultFontFamily,
    defaultFontSizePt: responseData.defaultFontSizePt,
    detectedFonts: Array.isArray(responseData.detectedPdfFonts)
      ? responseData.detectedPdfFonts.map((f) => f.name)
      : undefined,
    serviceName: resolvedService,
    docKind: resolvedDocKind,
    binary: built.binary,
    templateSummary: responseData.templateSummary || '',
    precomputedMappings: uploadMode === 'DIRECT' ? [] : built.precomputedMappings,
  };
}

export interface AiIndustryProposalServiceItem {
  serviceName: string;
  packageName: string;
  cycleMonths: number;
  estimatedFeePreTax: number;
  equipmentFee: number;
  whyThisIndustryNeedsIt: string;
  priceSourceNote: string;
}

export interface AiIndustryProposalResult {
  solutionTitle: string;
  industryOverview: string;
  painPoints: string[];
  recommendedServices: AiIndustryProposalServiceItem[];
  totalEstimatedPreTax: number;
  comboBenefits: string[];
  implementationTimeline: string;
  zaloProposalMessage: string;
}

export async function requestAiIndustryProposal(params: {
  industryName: string;
  companyScale: string;
  customerName?: string;
  taxId?: string;
  extraNeed?: string;
  senderName?: string;
  availableServices: string[];
  quotePackages: Array<{
    quoteName: string;
    serviceName: string;
    packageName: string;
    cycleMonths: number;
    feePreTax: number;
    equipmentFee: number;
    note: string;
  }>;
}): Promise<AiIndustryProposalResult> {
  const data = await postAiJsonWithRetry<AiIndustryProposalResult>(
    '/api/ai/industry-proposal',
    params,
    'Không thể tạo đề xuất giải pháp theo ngành bằng AI.'
  );
  return {
    solutionTitle: data?.solutionTitle || '',
    industryOverview: data?.industryOverview || '',
    painPoints: Array.isArray(data?.painPoints) ? data.painPoints : [],
    recommendedServices: Array.isArray(data?.recommendedServices)
      ? data.recommendedServices
      : [],
    totalEstimatedPreTax: Number(data?.totalEstimatedPreTax) || 0,
    comboBenefits: Array.isArray(data?.comboBenefits) ? data.comboBenefits : [],
    implementationTimeline: data?.implementationTimeline || '',
    zaloProposalMessage: data?.zaloProposalMessage || '',
  };
}

export type RfqChecklistCategory =
  | 'Hồ sơ pháp lý'
  | 'Kỹ thuật & Dịch vụ'
  | 'Tài chính & Báo giá'
  | 'Nghiệm thu & Bàn giao';

export interface AiRfqChecklistItem {
  id: string;
  category: RfqChecklistCategory;
  priority: 'CRITICAL' | 'HIGH' | 'NORMAL';
  title: string;
  detail: string;
  dueHint: string;
  preparationTip: string;
}

export interface AiRfqChecklistResult {
  documentTitle: string;
  documentNumber: string;
  issuingOrganization: string;
  submissionDeadline: string;
  estimatedBudgetText: string;
  estimatedFeePreTax: number;
  matchedServices: string[];
  executiveSummary: string;
  checklistItems: AiRfqChecklistItem[];
  riskWarnings: string[];
  draftConfirmMessage: string;
}

export async function requestAiRfqChecklist(params: {
  files?: File[];
  pastedText?: string;
  extraNote?: string;
  availableServices: string[];
}): Promise<AiRfqChecklistResult> {
  const { files = [], pastedText = '', extraNote = '', availableServices } = params;

  let extractedText = pastedText.trim();
  let fileName = 'NoiDungCongVan.txt';
  const payloadFiles: Array<{ dataUrl: string; mimeType: string }> = [];

  if (files.length > 0) {
    const primary = files[0];
    const lower = primary.name.toLowerCase();
    fileName =
      files.length > 1 ? `${primary.name} (+${files.length - 1} tệp)` : primary.name;

    if (files.every(isImageTemplateFile)) {
      for (const img of files.slice(0, 6)) {
        const dataUrl = await prepareFileForOcr(img);
        const m = /^data:([^;]+);/i.exec(dataUrl);
        payloadFiles.push({
          dataUrl,
          mimeType: m?.[1] || img.type || 'image/jpeg',
        });
      }
    } else if (lower.endsWith('.pdf') || primary.type === 'application/pdf') {
      const dataUrl = await fileToDataUrl(primary);
      payloadFiles.push({ dataUrl, mimeType: 'application/pdf' });
    } else if (isDocxTemplateFile(primary)) {
      const buf = await primary.arrayBuffer();
      extractedText = [await extractTextFromDocxBuffer(buf), extractedText]
        .filter(Boolean)
        .join('\n\n');
    } else if (lower.endsWith('.doc')) {
      const buf = await primary.arrayBuffer();
      const docText = extractReadableTextFromLegacyDoc(buf);
      if (docText.length < 25) {
        throw new Error(
          'File .doc định dạng cũ không đọc được rõ. Vui lòng chuyển sang .docx hoặc PDF.'
        );
      }
      extractedText = [docText, extractedText].filter(Boolean).join('\n\n');
    } else if (lower.endsWith('.xlsx') || lower.endsWith('.xls')) {
      const { extractTextFromExcelBuffer } = await import('./quoteParser');
      const buf = await primary.arrayBuffer();
      extractedText = [await extractTextFromExcelBuffer(buf), extractedText]
        .filter(Boolean)
        .join('\n\n');
    } else if (lower.endsWith('.html') || lower.endsWith('.htm')) {
      const raw = await primary.text();
      extractedText = [extractTextFromHtmlString(raw), extractedText]
        .filter(Boolean)
        .join('\n\n');
    } else if (lower.endsWith('.rtf')) {
      const raw = await primary.text();
      extractedText = [extractTextFromRtfString(raw), extractedText]
        .filter(Boolean)
        .join('\n\n');
    } else if (
      lower.endsWith('.txt') ||
      lower.endsWith('.md') ||
      lower.endsWith('.csv') ||
      primary.type.startsWith('text/')
    ) {
      const txt = (await primary.text()).trim();
      extractedText = [txt, extractedText].filter(Boolean).join('\n\n');
    } else {
      throw new Error(
        'Hỗ trợ tải lên Công văn dạng PDF, Ảnh chụp (JPG/PNG/WEBP), Word (.docx/.doc), TXT, HTML, RTF hoặc Excel (.xlsx).'
      );
    }
  }

  if (!extractedText && payloadFiles.length === 0) {
    throw new Error('Vui lòng tải file công văn hoặc dán nội dung thư mời chào giá.');
  }

  const data = await postAiJsonWithRetry<AiRfqChecklistResult>(
    '/api/ai/rfq-checklist',
    {
      fileName,
      extraNote: extraNote.trim(),
      availableServices,
      ...(extractedText ? { extractedText } : {}),
      ...(payloadFiles.length > 0 ? { files: payloadFiles } : {}),
    },
    'Không thể đọc công văn / tách checklist hồ sơ lúc này.'
  );

  return {
    documentTitle: data?.documentTitle || '',
    documentNumber: data?.documentNumber || '',
    issuingOrganization: data?.issuingOrganization || '',
    submissionDeadline: data?.submissionDeadline || '',
    estimatedBudgetText: data?.estimatedBudgetText || '',
    estimatedFeePreTax: Number(data?.estimatedFeePreTax) || 0,
    matchedServices: Array.isArray(data?.matchedServices) ? data.matchedServices : [],
    executiveSummary: data?.executiveSummary || '',
    checklistItems: Array.isArray(data?.checklistItems) ? data.checklistItems : [],
    riskWarnings: Array.isArray(data?.riskWarnings) ? data.riskWarnings : [],
    draftConfirmMessage: data?.draftConfirmMessage || '',
  };
}




