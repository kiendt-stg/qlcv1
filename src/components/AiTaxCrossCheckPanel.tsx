import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Building2,
  Check,
  CheckCircle2,
  Loader2,
  Play,
  RefreshCw,
  Search,
  ShieldAlert,
  Sparkles,
  Wrench,
  XCircle,
} from 'lucide-react';
import { ContractRecord, SavedCustomerEntry, ToastType } from '../types';
import {
  TaxMatchCheckResult,
  isEnterpriseTaxIdFormat,
  normalizeEnterpriseTaxInput,
  verifySingleTaxMatch,
  verifyTaxBatchWithAi,
} from '../utils/taxLookup';

export interface ApplyTaxFixPayload {
  taxId: string;
  oldName: string;
  officialName: string;
  officialAddress: string;
  updateAddress: boolean;
}

export interface ApplyTaxFixOutcome {
  updatedRecords: number;
  updatedDirectory: boolean;
  skippedLocked: number;
}

interface CandidateTaxCustomer {
  key: string;
  taxId: string;
  currentName: string;
  currentAddress: string;
  recordCount: number;
  inDirectory: boolean;
  customerTypeLabel: string;
}

interface AiTaxCrossCheckPanelProps {
  records: ContractRecord[];
  savedCustomers: SavedCustomerEntry[];
  onApplyTaxFix: (payload: ApplyTaxFixPayload) => Promise<ApplyTaxFixOutcome>;
  showToast: (msg: string, type?: ToastType) => void;
}

export const AiTaxCrossCheckPanel: React.FC<AiTaxCrossCheckPanelProps> = ({
  records,
  savedCustomers,
  onApplyTaxFix,
  showToast,
}) => {
  // Quick manual single-check state (for new or any ad-hoc customer)
  const [quickTaxId, setQuickTaxId] = useState('');
  const [quickName, setQuickName] = useState('');
  const [quickChecking, setQuickChecking] = useState(false);
  const [quickResult, setQuickResult] = useState<TaxMatchCheckResult | null>(null);

  // Batch cross-check state
  const [batchResults, setBatchResults] = useState<Map<string, TaxMatchCheckResult>>(
    () => new Map()
  );
  const [runningBatch, setRunningBatch] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number }>({
    done: 0,
    total: 0,
  });
  const [filterTab, setFilterTab] = useState<
    'ALL' | 'CRITICAL' | 'WARNING' | 'MATCH'
  >('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [updateAddressOnFix, setUpdateAddressOnFix] = useState(true);
  const [applyingKey, setApplyingKey] = useState<string | null>(null);
  const [bulkApplying, setBulkApplying] = useState(false);
  const [fixedKeys, setFixedKeys] = useState<Set<string>>(() => new Set());

  const candidateCustomers = useMemo<CandidateTaxCustomer[]>(() => {
    const map = new Map<string, CandidateTaxCustomer>();

    for (const c of savedCustomers) {
      const normTax = normalizeEnterpriseTaxInput(c.taxId || '');
      if (!isEnterpriseTaxIdFormat(normTax)) continue;
      const cleanName = String(c.customerName || '').trim();
      const key = `${normTax}::${cleanName.toLowerCase()}`;
      if (!map.has(key)) {
        map.set(key, {
          key,
          taxId: normTax,
          currentName: cleanName,
          currentAddress: String(c.customerAddress || '').trim(),
          recordCount: 0,
          inDirectory: true,
          customerTypeLabel: 'Danh bạ (Khách chưa phát sinh HĐ)',
        });
      }
    }

    for (const rec of records) {
      const normTax = normalizeEnterpriseTaxInput(rec.taxId || '');
      if (!isEnterpriseTaxIdFormat(normTax)) continue;
      const cleanName = String(rec.customerName || '').trim();
      const key = `${normTax}::${cleanName.toLowerCase()}`;
      const existing = map.get(key);
      if (existing) {
        existing.recordCount += 1;
        existing.customerTypeLabel = `Khách cũ (${existing.recordCount} HĐ)`;
        if (!existing.currentAddress && rec.customerAddress) {
          existing.currentAddress = String(rec.customerAddress).trim();
        }
      } else {
        // Also see if there's an entry for same tax without directory name mismatch
        map.set(key, {
          key,
          taxId: normTax,
          currentName: cleanName,
          currentAddress: String(rec.customerAddress || '').trim(),
          recordCount: 1,
          inDirectory: savedCustomers.some(
            (sc) => normalizeEnterpriseTaxInput(sc.taxId || '') === normTax
          ),
          customerTypeLabel: 'Khách cũ (1 HĐ)',
        });
      }
    }

    return Array.from(map.values()).sort((a, b) => {
      if (b.recordCount !== a.recordCount) return b.recordCount - a.recordCount;
      return a.taxId.localeCompare(b.taxId);
    });
  }, [records, savedCustomers]);

  const handleRunQuickCheck = async () => {
    const normTax = normalizeEnterpriseTaxInput(quickTaxId);
    if (!isEnterpriseTaxIdFormat(normTax)) {
      showToast(
        'Vui lòng nhập đúng Mã số thuế doanh nghiệp (10 số hoặc 13 số dạng xxxxxxxxxx-xxx).',
        'warning'
      );
      return;
    }
    setQuickChecking(true);
    try {
      const res = await verifySingleTaxMatch(normTax, quickName.trim());
      setQuickResult(res);
    } catch (err: unknown) {
      showToast(
        err instanceof Error ? err.message : 'Không thể tra cứu đối soát MST lúc này.',
        'error'
      );
    } finally {
      setQuickChecking(false);
    }
  };

  const handleRunBatchCheck = async () => {
    if (candidateCustomers.length === 0) {
      showToast(
        'Không tìm thấy khách hàng nào có Mã số thuế doanh nghiệp (10/13 số) để đối soát.',
        'info'
      );
      return;
    }
    setRunningBatch(true);
    setFixedKeys(new Set());
    const uniqueTaxes = new Set(candidateCustomers.map((c) => c.taxId)).size;
    setProgress({ done: 0, total: uniqueTaxes });

    try {
      const resultMap = await verifyTaxBatchWithAi(
        candidateCustomers.map((c) => ({
          key: c.key,
          taxId: c.taxId,
          currentName: c.currentName,
        })),
        (done, total) => setProgress({ done, total })
      );
      setBatchResults(resultMap);

      let mismatchCount = 0;
      let warnCount = 0;
      resultMap.forEach((r) => {
        if (r.verdict === 'MISMATCH' || r.verdict === 'NOT_FOUND') mismatchCount += 1;
        else if (r.verdict === 'NAME_DIFFERENT' || r.verdict === 'TAX_INACTIVE') warnCount += 1;
      });

      if (mismatchCount > 0 || warnCount > 0) {
        showToast(
          `Đã đối soát ${candidateCustomers.length} hồ sơ: phát hiện ${mismatchCount} sai lệch nặng và ${warnCount} cảnh báo cần kiểm tra.`,
          'warning'
        );
      } else {
        showToast(
          `Tuyệt vời! Toàn bộ ${candidateCustomers.length} khách hàng đều khớp chuẩn với trang thuế.`,
          'success'
        );
      }
    } catch (err: unknown) {
      showToast(
        err instanceof Error ? err.message : 'Không thể hoàn tất đối soát hàng loạt.',
        'error'
      );
    } finally {
      setRunningBatch(false);
    }
  };

  const summaryCounts = useMemo(() => {
    let critical = 0;
    let warning = 0;
    let matched = 0;
    candidateCustomers.forEach((c) => {
      const r = batchResults.get(c.key);
      if (!r) return;
      if (r.verdict === 'MISMATCH' || r.verdict === 'NOT_FOUND') critical += 1;
      else if (r.verdict === 'NAME_DIFFERENT' || r.verdict === 'TAX_INACTIVE') warning += 1;
      else if (r.verdict === 'MATCH') matched += 1;
    });
    return { critical, warning, matched, checked: batchResults.size };
  }, [candidateCustomers, batchResults]);

  const fixableRows = useMemo(() => {
    return candidateCustomers.filter((c) => {
      if (fixedKeys.has(c.key)) return false;
      const r = batchResults.get(c.key);
      if (!r || !r.officialName) return false;
      return r.verdict === 'MISMATCH' || r.verdict === 'NAME_DIFFERENT';
    });
  }, [candidateCustomers, batchResults, fixedKeys]);

  const visibleRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return candidateCustomers.filter((c) => {
      const r = batchResults.get(c.key);
      if (filterTab === 'CRITICAL') {
        if (!r || (r.verdict !== 'MISMATCH' && r.verdict !== 'NOT_FOUND')) return false;
      } else if (filterTab === 'WARNING') {
        if (!r || (r.verdict !== 'NAME_DIFFERENT' && r.verdict !== 'TAX_INACTIVE')) return false;
      } else if (filterTab === 'MATCH') {
        if (!r || r.verdict !== 'MATCH') return false;
      }
      if (!q) return true;
      return `${c.taxId} ${c.currentName} ${r?.officialName || ''} ${r?.reason || ''}`
        .toLowerCase()
        .includes(q);
    });
  }, [candidateCustomers, batchResults, filterTab, searchQuery]);

  const handleApplySingleFix = async (
    candidate: CandidateTaxCustomer,
    check: TaxMatchCheckResult
  ) => {
    if (!check.officialName) return;
    setApplyingKey(candidate.key);
    try {
      const out = await onApplyTaxFix({
        taxId: candidate.taxId,
        oldName: candidate.currentName,
        officialName: check.officialName,
        officialAddress: check.officialAddress || '',
        updateAddress: updateAddressOnFix,
      });
      setFixedKeys((prev) => new Set(prev).add(candidate.key));
      setBatchResults((prev) => {
        const next = new Map(prev);
        next.set(candidate.key, {
          ...check,
          currentName: check.officialName,
          verdict: check.verdict === 'TAX_INACTIVE' ? 'TAX_INACTIVE' : 'MATCH',
          reason: 'Đã cập nhật theo tên chính thức trên trang thuế.',
        });
        return next;
      });
      showToast(
        `Đã chuẩn hóa "${check.officialName}" (${out.updatedRecords} HĐ${
          out.updatedDirectory ? ' + Danh bạ KH' : ''
        }${out.skippedLocked > 0 ? `, bỏ qua ${out.skippedLocked} HĐ kỳ đã khóa` : ''}).`,
        'success'
      );
    } catch (err: unknown) {
      showToast(
        err instanceof Error ? err.message : 'Không thể cập nhật tên doanh nghiệp.',
        'error'
      );
    } finally {
      setApplyingKey(null);
    }
  };

  const handleBulkApplyFixes = async () => {
    if (fixableRows.length === 0) return;
    setBulkApplying(true);
    let totalRecs = 0;
    let dirUpdates = 0;
    let totalLocked = 0;
    const newlyFixed = new Set<string>(fixedKeys);
    const nextResults = new Map(batchResults);

    try {
      for (const candidate of fixableRows) {
        const check = batchResults.get(candidate.key);
        if (!check || !check.officialName) continue;
        const out = await onApplyTaxFix({
          taxId: candidate.taxId,
          oldName: candidate.currentName,
          officialName: check.officialName,
          officialAddress: check.officialAddress || '',
          updateAddress: updateAddressOnFix,
        });
        totalRecs += out.updatedRecords;
        if (out.updatedDirectory) dirUpdates += 1;
        totalLocked += out.skippedLocked;
        newlyFixed.add(candidate.key);
        nextResults.set(candidate.key, {
          ...check,
          currentName: check.officialName,
          verdict: 'MATCH',
          reason: 'Đã cập nhật theo tên chính thức trên trang thuế.',
        });
      }
      setFixedKeys(newlyFixed);
      setBatchResults(nextResults);
      showToast(
        `Đã đồng bộ tên đúng từ trang thuế cho ${fixableRows.length} doanh nghiệp (${totalRecs} HĐ, ${dirUpdates} danh bạ${
          totalLocked > 0 ? `, bỏ qua ${totalLocked} HĐ kỳ đã khóa` : ''
        }).`,
        'success'
      );
    } catch (err: unknown) {
      showToast(
        err instanceof Error ? err.message : 'Lỗi khi cập nhật hàng loạt tên doanh nghiệp.',
        'error'
      );
    } finally {
      setBulkApplying(false);
    }
  };

  const renderVerdictBadge = (verdict: TaxMatchCheckResult['verdict']) => {
    if (verdict === 'MATCH') {
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700">
          <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
          Khớp chuẩn
        </span>
      );
    }
    if (verdict === 'NAME_DIFFERENT') {
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-700">
          <span className="w-1.5 h-1.5 rounded-full bg-amber-500" />
          Tên hơi khác
        </span>
      );
    }
    if (verdict === 'TAX_INACTIVE') {
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-800">
          <span className="w-1.5 h-1.5 rounded-full bg-amber-600" />
          MST ngừng/tạm ngưng
        </span>
      );
    }
    if (verdict === 'NOT_FOUND') {
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-rose-700">
          <span className="w-1.5 h-1.5 rounded-full bg-rose-600" />
          Không tìm thấy MST
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-rose-700">
        <span className="w-1.5 h-1.5 rounded-full bg-rose-600" />
        Không khớp tên
      </span>
    );
  };

  return (
    <div className="space-y-4">
      {/* Section 1: Quick Single Check (Khách hàng mới hoặc kiểm tra nhanh) */}
      <div className="bg-white rounded-lg border border-slate-200 p-4 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
              <Building2 className="w-4 h-4 text-[#005aab]" />
              <span>Kiểm tra nhanh 1 khách hàng (Khách mới hoặc kiểm tra lẻ)</span>
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Nhập Mã số thuế và Tên công ty khách cung cấp để AI đối chiếu trực tiếp với trang Tổng cục Thuế / ĐKDN.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5 items-end text-xs">
          <div className="md:col-span-3">
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">
              Mã số thuế (10 hoặc 13 số)
            </label>
            <input
              type="text"
              value={quickTaxId}
              onChange={(e) => setQuickTaxId(e.target.value)}
              placeholder="VD: 0312345678"
              className="w-full h-9 px-2.5 rounded-md border border-slate-300 bg-white font-mono text-xs focus:outline-none focus:border-[#005aab]"
            />
          </div>

          <div className="md:col-span-6">
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">
              Tên doanh nghiệp khách hàng ghi (để đối chiếu)
            </label>
            <input
              type="text"
              value={quickName}
              onChange={(e) => setQuickName(e.target.value)}
              placeholder="VD: Công ty TNHH Xây dựng Hòa Bình (bỏ trống nếu chỉ muốn lấy tên từ Thuế)"
              className="w-full h-9 px-2.5 rounded-md border border-slate-300 bg-white text-xs focus:outline-none focus:border-[#005aab]"
            />
          </div>

          <div className="md:col-span-3">
            <button
              type="button"
              disabled={quickChecking}
              onClick={() => void handleRunQuickCheck()}
              className="w-full h-9 px-3 rounded-md btn-primary-vnpt text-xs font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer disabled:opacity-60"
            >
              {quickChecking ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Sparkles className="w-3.5 h-3.5" />
              )}
              <span>Kiểm tra &amp; Đối soát</span>
            </button>
          </div>
        </div>

        {quickResult && (
          <div
            className={`p-3 rounded-md border text-xs flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3 ${
              quickResult.verdict === 'MATCH'
                ? 'bg-emerald-50/70 border-emerald-200 text-emerald-950'
                : quickResult.verdict === 'NAME_DIFFERENT' ||
                  quickResult.verdict === 'TAX_INACTIVE'
                ? 'bg-amber-50/70 border-amber-200 text-amber-950'
                : 'bg-rose-50/70 border-rose-200 text-rose-950'
            }`}
          >
            <div className="space-y-1 min-w-0">
              <div className="flex items-center gap-2 font-bold">
                {quickResult.verdict === 'MATCH' ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                ) : quickResult.verdict === 'MISMATCH' ||
                  quickResult.verdict === 'NOT_FOUND' ? (
                  <XCircle className="w-4 h-4 text-rose-600 shrink-0" />
                ) : (
                  <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                )}
                <span>{quickResult.reason}</span>
              </div>
              {quickResult.officialName && (
                <div className="text-xs space-y-0.5 pl-6">
                  <div>
                    <span className="text-slate-600">Tên chuẩn trang Thuế: </span>
                    <strong className="text-slate-900">{quickResult.officialName}</strong>
                  </div>
                  {quickResult.officialAddress && (
                    <div className="text-slate-600">
                      Địa chỉ: {quickResult.officialAddress}
                    </div>
                  )}
                  {quickResult.officialStatus && (
                    <div className="text-slate-600">
                      Trạng thái thuế: {quickResult.officialStatus}
                    </div>
                  )}
                </div>
              )}
            </div>

            {quickResult.officialName &&
              quickResult.officialName !== quickName && (
                <button
                  type="button"
                  onClick={() => setQuickName(quickResult.officialName)}
                  className="h-8 px-3 rounded-md bg-white hover:bg-slate-50 border border-slate-300 text-slate-800 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Check className="w-3.5 h-3.5 text-emerald-600" />
                  <span>Điền tên đúng vào ô</span>
                </button>
              )}
          </div>
        )}
      </div>

      {/* Section 2: Batch Audit of All Existing & Directory Customers */}
      <div className="bg-white rounded-lg border border-slate-200 overflow-hidden">
        <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
              <ShieldAlert className="w-4 h-4 text-[#005aab]" />
              <span>
                Đối soát toàn bộ khách hàng cũ &amp; danh bạ ({candidateCustomers.length} doanh nghiệp)
              </span>
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Tự động tra cổng Thuế / ĐKDN cho từng MST, dùng AI phát hiện sai tên/nhầm MST và đề xuất cập nhật hàng loạt.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <label className="inline-flex items-center gap-1.5 text-xs text-slate-700 cursor-pointer select-none mr-1">
              <input
                type="checkbox"
                checked={updateAddressOnFix}
                onChange={(e) => setUpdateAddressOnFix(e.target.checked)}
                className="w-3.5 h-3.5 rounded text-[#005aab]"
              />
              <span>Đồng bộ cả địa chỉ thuế</span>
            </label>

            {fixableRows.length > 0 && (
              <button
                type="button"
                disabled={runningBatch || bulkApplying}
                onClick={() => void handleBulkApplyFixes()}
                className="h-8 px-3 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer disabled:opacity-60"
              >
                {bulkApplying ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Wrench className="w-3.5 h-3.5" />
                )}
                <span>Áp dụng tất cả tên đúng ({fixableRows.length})</span>
              </button>
            )}

            <button
              type="button"
              disabled={runningBatch || candidateCustomers.length === 0}
              onClick={() => void handleRunBatchCheck()}
              className="h-8 px-3.5 rounded-md btn-primary-vnpt text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer disabled:opacity-60"
            >
              {runningBatch ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : batchResults.size > 0 ? (
                <RefreshCw className="w-3.5 h-3.5" />
              ) : (
                <Play className="w-3.5 h-3.5" />
              )}
              <span>
                {runningBatch
                  ? `Đang đối soát (${progress.done}/${progress.total})...`
                  : batchResults.size > 0
                  ? 'Đối soát lại toàn bộ'
                  : 'Chạy AI Đối soát toàn bộ MST'}
              </span>
            </button>
          </div>
        </div>

        {/* Summary & Filter Toolbar */}
        <div className="px-4 py-2.5 bg-white border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5 text-xs">
            <button
              type="button"
              onClick={() => setFilterTab('ALL')}
              className={`h-7 px-2.5 rounded-md font-semibold tabular-nums cursor-pointer ${
                filterTab === 'ALL'
                  ? 'bg-[#005aab] text-white'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              Tất cả ({candidateCustomers.length})
            </button>
            <button
              type="button"
              onClick={() => setFilterTab('CRITICAL')}
              className={`h-7 px-2.5 rounded-md font-semibold tabular-nums cursor-pointer ${
                filterTab === 'CRITICAL'
                  ? 'bg-rose-600 text-white'
                  : 'bg-rose-50 text-rose-700 hover:bg-rose-100'
              }`}
            >
              Sai lệch nặng ({summaryCounts.critical})
            </button>
            <button
              type="button"
              onClick={() => setFilterTab('WARNING')}
              className={`h-7 px-2.5 rounded-md font-semibold tabular-nums cursor-pointer ${
                filterTab === 'WARNING'
                  ? 'bg-amber-600 text-white'
                  : 'bg-amber-50 text-amber-800 hover:bg-amber-100'
              }`}
            >
              Cảnh báo / Tên khác ({summaryCounts.warning})
            </button>
            <button
              type="button"
              onClick={() => setFilterTab('MATCH')}
              className={`h-7 px-2.5 rounded-md font-semibold tabular-nums cursor-pointer ${
                filterTab === 'MATCH'
                  ? 'bg-emerald-600 text-white'
                  : 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
              }`}
            >
              Khớp chuẩn ({summaryCounts.matched})
            </button>
          </div>

          <div className="relative w-56">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Tìm MST, tên công ty..."
              className="w-full h-8 pl-8 pr-2.5 rounded-md border border-slate-300 bg-slate-50 text-xs focus:bg-white focus:outline-none focus:border-[#005aab]"
            />
          </div>
        </div>

        {/* Table */}
        <div className="max-h-[480px] overflow-y-auto">
          {visibleRows.length === 0 ? (
            <div className="py-12 px-4 text-center text-xs text-slate-500">
              {candidateCustomers.length === 0
                ? 'Chưa có khách hàng nào mang Mã số thuế doanh nghiệp (10/13 số) trong dữ liệu.'
                : 'Không có dòng nào phù hợp bộ lọc hiện tại.'}
            </div>
          ) : (
            <table className="w-full text-left border-collapse">
              <thead className="sticky top-0 z-10 bg-slate-50 border-b border-slate-200 text-[11px] font-bold text-slate-600 uppercase tracking-wide">
                <tr>
                  <th className="py-2.5 px-4 w-44">MST &amp; Phân loại</th>
                  <th className="py-2.5 px-3">Tên đang lưu trong phần mềm</th>
                  <th className="py-2.5 px-3">Kết quả trang Thuế &amp; AI gợi ý</th>
                  <th className="py-2.5 px-4 w-48 text-right">Hành động</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-xs">
                {visibleRows.map((c) => {
                  const res = batchResults.get(c.key);
                  const canApplyFix = Boolean(
                    res &&
                      res.officialName &&
                      (res.verdict === 'MISMATCH' || res.verdict === 'NAME_DIFFERENT') &&
                      !fixedKeys.has(c.key)
                  );
                  const isBusy = applyingKey === c.key;

                  return (
                    <tr key={c.key} className="hover:bg-slate-50/70">
                      <td className="py-3 px-4 align-top tabular-nums">
                        <div className="font-mono font-bold text-slate-900">{c.taxId}</div>
                        <div className="text-[11px] text-slate-500 mt-0.5">
                          {c.customerTypeLabel}
                        </div>
                      </td>

                      <td className="py-3 px-3 align-top">
                        <div className="font-semibold text-slate-800 break-words">
                          {c.currentName || <span className="italic text-slate-400">(Trống tên)</span>}
                        </div>
                        {c.currentAddress && (
                          <div className="text-[11px] text-slate-500 mt-0.5 break-words">
                            {c.currentAddress}
                          </div>
                        )}
                      </td>

                      <td className="py-3 px-3 align-top space-y-1">
                        {!res ? (
                          <span className="text-slate-400 italic">
                            Bấm &ldquo;Chạy AI Đối soát toàn bộ MST&rdquo; để kiểm tra
                          </span>
                        ) : (
                          <>
                            <div>{renderVerdictBadge(res.verdict)}</div>
                            {res.officialName && (
                              <div className="font-bold text-slate-900 break-words">
                                {res.officialName}
                              </div>
                            )}
                            <div className="text-[11px] text-slate-600">{res.reason}</div>
                            {res.officialAddress && (
                              <div className="text-[11px] text-slate-500 break-words">
                                ĐC Thuế: {res.officialAddress}
                              </div>
                            )}
                          </>
                        )}
                      </td>

                      <td className="py-3 px-4 align-top text-right">
                        {canApplyFix && res ? (
                          <button
                            type="button"
                            disabled={isBusy || bulkApplying}
                            onClick={() => void handleApplySingleFix(c, res)}
                            className="h-8 px-2.5 rounded-md btn-primary-vnpt text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer disabled:opacity-60"
                          >
                            {isBusy ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <Check className="w-3.5 h-3.5" />
                            )}
                            <span>Đổi sang tên đúng</span>
                          </button>
                        ) : fixedKeys.has(c.key) ? (
                          <span className="text-xs font-semibold text-emerald-700 inline-flex items-center gap-1">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            Đã chuẩn hóa
                          </span>
                        ) : res?.verdict === 'MATCH' ? (
                          <span className="text-[11px] text-slate-400">Không cần sửa</span>
                        ) : null}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </div>
  );
};
