import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeftRight,
  Calculator,
  Check,
  Copy,
  FilePlus2,
  MessageSquareShare,
  X,
} from 'lucide-react';
import { safeStorage } from '../services/storage';
import { ToastType } from '../types';
import {
  formatVND,
  numberToVietnameseCurrencyWords,
  parseVnIntegerInput,
} from '../utils/formatters';
import { copyTextValue } from '../utils/ocr';

export interface QuickVatCalcDraftPrefill {
  feePreTax: number;
  serviceQty: number;
  taxRatePct: number;
  equipmentFee: number;
  unitSalaryPct: number;
  commissionPct: number;
}

interface QuickVatCalcModalProps {
  open: boolean;
  onClose: () => void;
  onCreateContractFromCalc?: (prefill: QuickVatCalcDraftPrefill) => void;
  showToast: (msg: string, type?: ToastType) => void;
}

type CalcMode = 'REVERSE' | 'FORWARD';

const CALC_PREFS_KEY = 'vnpt_quick_vat_calc_prefs_v1';
const QUICK_AMOUNTS = [500_000, 1_000_000, 1_500_000, 2_000_000, 3_000_000, 5_000_000];

export const QuickVatCalcModal: React.FC<QuickVatCalcModalProps> = ({
  open,
  onClose,
  onCreateContractFromCalc,
  showToast,
}) => {
  const [mode, setMode] = useState<CalcMode>('REVERSE');
  const [amountRaw, setAmountRaw] = useState('1.500.000');
  const [qtyRaw, setQtyRaw] = useState('1');
  const [equipPreTaxRaw, setEquipPreTaxRaw] = useState('0');
  const [vatRate, setVatRate] = useState<number>(() => {
    try {
      const saved = JSON.parse(safeStorage.getItem(CALC_PREFS_KEY) || '{}');
      return typeof saved.vatRate === 'number' ? saved.vatRate : 8;
    } catch {
      return 8;
    }
  });
  const [unitSalaryPctRaw, setUnitSalaryPctRaw] = useState<string>(() => {
    try {
      const saved = JSON.parse(safeStorage.getItem(CALC_PREFS_KEY) || '{}');
      return typeof saved.unitSalaryPct === 'number' ? String(saved.unitSalaryPct) : '15';
    } catch {
      return '15';
    }
  });
  const [commissionPctRaw, setCommissionPctRaw] = useState<string>(() => {
    try {
      const saved = JSON.parse(safeStorage.getItem(CALC_PREFS_KEY) || '{}');
      return typeof saved.commissionPct === 'number' ? String(saved.commissionPct) : '10';
    } catch {
      return '10';
    }
  });
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onEsc);
    return () => window.removeEventListener('keydown', onEsc);
  }, [open, onClose]);

  useEffect(() => {
    if (!open) return;
    const unitPct = Math.max(0, Number(unitSalaryPctRaw) || 0);
    const commPct = Math.max(0, Number(commissionPctRaw) || 0);
    safeStorage.setItem(
      CALC_PREFS_KEY,
      JSON.stringify({ vatRate, unitSalaryPct: unitPct, commissionPct: commPct })
    );
  }, [open, vatRate, unitSalaryPctRaw, commissionPctRaw]);

  const result = useMemo(() => {
    const entered = Math.max(0, parseVnIntegerInput(amountRaw));
    const qty = Math.max(1, Math.round(Number(qtyRaw) || 1));
    const equipPreTax = Math.max(0, parseVnIntegerInput(equipPreTaxRaw));
    const equipVat = Math.round(equipPreTax * 0.1);
    const equipAfterTax = equipPreTax + equipVat;
    const rate = Math.max(0, vatRate) / 100;
    const unitSalaryPct = Math.max(0, Number(unitSalaryPctRaw) || 0);
    const commissionPct = Math.max(0, Number(commissionPctRaw) || 0);

    let servicePreTax = 0;
    let serviceVat = 0;
    let serviceAfterTax = 0;

    if (mode === 'REVERSE') {
      // Entered amount is total customer pays (after tax); strip equipment after-tax if any
      const serviceGross = Math.max(0, entered - equipAfterTax);
      servicePreTax = rate > 0 ? Math.round(serviceGross / (1 + rate)) : serviceGross;
      serviceVat = serviceGross - servicePreTax;
      serviceAfterTax = serviceGross;
    } else {
      servicePreTax = entered * qty;
      serviceVat = Math.round(servicePreTax * rate);
      serviceAfterTax = servicePreTax + serviceVat;
    }

    const unitPreTax = qty > 0 ? Math.round(servicePreTax / qty) : servicePreTax;
    const totalPreTax = servicePreTax + equipPreTax;
    const totalVat = serviceVat + equipVat;
    const totalAfterTax = serviceAfterTax + equipAfterTax;

    const unitSalaryAmount = Math.round((servicePreTax * unitSalaryPct) / 100);
    const commissionAmount = Math.round((servicePreTax * commissionPct) / 100);
    const totalIncome = unitSalaryAmount + commissionAmount;

    return {
      qty,
      unitPreTax,
      servicePreTax,
      serviceVat,
      serviceAfterTax,
      equipPreTax,
      equipVat,
      equipAfterTax,
      totalPreTax,
      totalVat,
      totalAfterTax,
      unitSalaryPct,
      commissionPct,
      unitSalaryAmount,
      commissionAmount,
      totalIncome,
    };
  }, [amountRaw, qtyRaw, equipPreTaxRaw, vatRate, unitSalaryPctRaw, commissionPctRaw, mode]);

  if (!open) return null;

  const formatInputNumber = (val: number) =>
    val > 0 ? Math.round(val).toLocaleString('vi-VN') : '';

  const copyNum = async (key: string, value: string, label: string) => {
    const ok = await copyTextValue(value);
    if (ok) {
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey(null), 1600);
      showToast(`Đã sao chép ${label}: ${value}`, 'success');
    }
  };

  const handleCopySummary = async () => {
    const lines = [
      `Báo giá nhanh dịch vụ VNPT (VAT ${vatRate}%):`,
      `- Tiền dịch vụ trước thuế: ${formatVND(result.servicePreTax)}`,
      `- Thuế VAT (${vatRate}%): ${formatVND(result.serviceVat)}`,
      result.equipPreTax > 0
        ? `- Thiết bị (gồm VAT 10%): ${formatVND(result.equipAfterTax)}`
        : '',
      `- Tổng thanh toán sau thuế: ${formatVND(result.totalAfterTax)}`,
      `(${numberToVietnameseCurrencyWords(result.totalAfterTax)})`,
    ].filter(Boolean);
    const ok = await copyTextValue(lines.join('\n'));
    if (ok) {
      setCopiedKey('zalo');
      window.setTimeout(() => setCopiedKey(null), 1800);
      showToast('Đã sao chép bảng tính nhanh để gửi Zalo cho khách!', 'success');
    }
  };

  return (
    <div
      className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs z-[92] flex items-center justify-center p-3 sm:p-4 overflow-y-auto"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="bg-white rounded-2xl shadow-2xl max-w-lg w-full border border-slate-200 overflow-hidden my-auto"
      >
        {/* Header */}
        <div className="px-4 sm:px-5 py-3.5 border-b border-slate-200 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-blue-50 text-[#005aab] border border-blue-200 flex items-center justify-center shrink-0">
              <Calculator className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm sm:text-base font-bold text-slate-900 truncate">
                Máy tính nhanh VAT &amp; Hoa hồng
              </h3>
              <p className="text-[11px] text-slate-500">
                Tách ngược VAT 8%/10% và ước tính lương đơn giá · hoa hồng
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng"
            className="w-8 h-8 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 inline-flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-4 sm:p-5 space-y-4">
          {/* Mode Switch */}
          <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-lg text-xs">
            <button
              type="button"
              onClick={() => setMode('REVERSE')}
              className={`h-8 rounded-md font-semibold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                mode === 'REVERSE'
                  ? 'bg-white text-[#005aab] shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <ArrowLeftRight className="w-3.5 h-3.5" />
              <span>Tách VAT ngược</span>
            </button>
            <button
              type="button"
              onClick={() => setMode('FORWARD')}
              className={`h-8 rounded-md font-semibold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                mode === 'FORWARD'
                  ? 'bg-white text-[#005aab] shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <span>Tính xuôi (+VAT)</span>
            </button>
          </div>

          {/* Primary Input */}
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <label className="text-xs font-semibold text-slate-700">
                {mode === 'REVERSE'
                  ? 'Tổng tiền khách trả (đã gồm VAT)'
                  : 'Đơn giá dịch vụ trước thuế (VNĐ)'}
              </label>
              <div className="inline-flex items-center gap-1">
                {[0, 8, 10].map((rate) => (
                  <button
                    key={rate}
                    type="button"
                    onClick={() => setVatRate(rate)}
                    className={`h-6 px-2 rounded-md text-[11px] font-bold cursor-pointer transition-colors ${
                      vatRate === rate
                        ? 'bg-[#005aab] text-white'
                        : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                    }`}
                  >
                    VAT {rate}%
                  </button>
                ))}
              </div>
            </div>

            <div className="relative">
              <input
                type="text"
                inputMode="numeric"
                value={amountRaw}
                onChange={(e) => {
                  const num = parseVnIntegerInput(e.target.value);
                  setAmountRaw(num > 0 ? formatInputNumber(num) : e.target.value.replace(/[^\d]/g, ''));
                }}
                placeholder="VD: 1.500.000"
                className="w-full h-11 px-3.5 pr-12 rounded-xl border border-slate-300 focus:border-[#005aab] focus:outline-none text-base font-bold text-slate-900 tabular-nums"
              />
              <span className="absolute right-3.5 top-1/2 -translate-y-1/2 text-xs font-bold text-slate-400">
                VNĐ
              </span>
            </div>

            {/* Quick Amount Buttons */}
            <div className="flex flex-wrap gap-1.5">
              {QUICK_AMOUNTS.map((amt) => (
                <button
                  key={amt}
                  type="button"
                  onClick={() => setAmountRaw(formatInputNumber(amt))}
                  className="h-6 px-2 rounded-md bg-slate-100 hover:bg-blue-50 text-slate-700 hover:text-[#005aab] text-[11px] font-semibold tabular-nums cursor-pointer"
                >
                  {amt >= 1_000_000
                    ? `${amt / 1_000_000}tr`
                    : `${amt / 1_000}k`}
                </button>
              ))}
            </div>
          </div>

          {/* Secondary Inputs: Qty / Equip / Percentages */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
            <div>
              <label className="block text-[10.5px] font-semibold text-slate-500 mb-1">
                Số lượng
              </label>
              <input
                type="number"
                min={1}
                value={qtyRaw}
                onChange={(e) => setQtyRaw(e.target.value)}
                className="w-full h-8 px-2.5 rounded-lg border border-slate-300 text-xs font-semibold tabular-nums"
              />
            </div>
            <div>
              <label className="block text-[10.5px] font-semibold text-slate-500 mb-1">
                Thiết bị (trước VAT)
              </label>
              <input
                type="text"
                inputMode="numeric"
                value={equipPreTaxRaw}
                onChange={(e) => {
                  const num = parseVnIntegerInput(e.target.value);
                  setEquipPreTaxRaw(num > 0 ? formatInputNumber(num) : '0');
                }}
                className="w-full h-8 px-2.5 rounded-lg border border-slate-300 text-xs font-semibold tabular-nums"
              />
            </div>
            <div>
              <label className="block text-[10.5px] font-semibold text-slate-500 mb-1">
                Lương ĐG (%)
              </label>
              <input
                type="number"
                min={0}
                max={100}
                step="0.5"
                value={unitSalaryPctRaw}
                onChange={(e) => setUnitSalaryPctRaw(e.target.value)}
                className="w-full h-8 px-2.5 rounded-lg border border-slate-300 text-xs font-semibold tabular-nums"
              />
            </div>
            <div>
              <label className="block text-[10.5px] font-semibold text-slate-500 mb-1">
                Hoa hồng (%)
              </label>
              <input
                type="number"
                min={0}
                max={100}
                step="0.5"
                value={commissionPctRaw}
                onChange={(e) => setCommissionPctRaw(e.target.value)}
                className="w-full h-8 px-2.5 rounded-lg border border-slate-300 text-xs font-semibold tabular-nums"
              />
            </div>
          </div>

          {/* Breakdown Result Panel */}
          <div className="rounded-xl border border-slate-200 divide-y divide-slate-200 bg-slate-50/60 tabular-nums text-xs">
            <div className="px-3.5 py-2.5 flex items-center justify-between gap-2">
              <span className="text-slate-600">
                Tiền dịch vụ trước thuế{result.qty > 1 ? ` (${result.qty} × ${formatVND(result.unitPreTax)})` : ''}
              </span>
              <div className="flex items-center gap-1.5">
                <strong className="text-sm text-slate-900">{formatVND(result.servicePreTax)}</strong>
                <button
                  type="button"
                  onClick={() => void copyNum('pre', String(result.servicePreTax), 'tiền trước thuế')}
                  title="Sao chép số tiền trước thuế"
                  className="p-1 rounded hover:bg-slate-200 text-slate-500 cursor-pointer"
                >
                  {copiedKey === 'pre' ? (
                    <Check className="w-3.5 h-3.5 text-emerald-600" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                </button>
              </div>
            </div>

            <div className="px-3.5 py-2 flex items-center justify-between gap-2">
              <span className="text-slate-600">
                Thuế VAT dịch vụ ({vatRate}%){result.equipVat > 0 ? ` + VAT thiết bị 10%` : ''}
              </span>
              <div className="flex items-center gap-1.5">
                <strong className="text-slate-800">{formatVND(result.totalVat)}</strong>
                <button
                  type="button"
                  onClick={() => void copyNum('vat', String(result.totalVat), 'tiền VAT')}
                  title="Sao chép tiền VAT"
                  className="p-1 rounded hover:bg-slate-200 text-slate-500 cursor-pointer"
                >
                  {copiedKey === 'vat' ? (
                    <Check className="w-3.5 h-3.5 text-emerald-600" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                </button>
              </div>
            </div>

            <div className="px-3.5 py-2.5 flex items-center justify-between gap-2 bg-white">
              <span className="font-bold text-slate-900">Tổng thanh toán sau thuế</span>
              <div className="flex items-center gap-1.5">
                <strong className="text-base text-[#005aab]">
                  {formatVND(result.totalAfterTax)}
                </strong>
                <button
                  type="button"
                  onClick={() => void copyNum('after', String(result.totalAfterTax), 'tổng sau thuế')}
                  title="Sao chép tổng tiền sau thuế"
                  className="p-1 rounded hover:bg-blue-50 text-[#005aab] cursor-pointer"
                >
                  {copiedKey === 'after' ? (
                    <Check className="w-3.5 h-3.5 text-emerald-600" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                </button>
              </div>
            </div>

            <div className="px-3.5 py-2 text-[11px] text-slate-600 italic bg-amber-50/50">
              Bằng chữ: {numberToVietnameseCurrencyWords(result.totalAfterTax)}
            </div>

            <div className="px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 bg-emerald-50/50">
              <div className="text-[11.5px] text-slate-700">
                Lương ĐG ({result.unitSalaryPct}%):{' '}
                <strong>{formatVND(result.unitSalaryAmount)}</strong> · Hoa hồng (
                {result.commissionPct}%): <strong>{formatVND(result.commissionAmount)}</strong>
              </div>
              <div className="text-xs font-extrabold text-emerald-700">
                Thu nhập: {formatVND(result.totalIncome)}
              </div>
            </div>
          </div>

          {/* Actions */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <button
              type="button"
              onClick={() => void handleCopySummary()}
              className="h-9 px-3 rounded-lg bg-white hover:bg-emerald-50 text-emerald-700 border border-emerald-200 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              {copiedKey === 'zalo' ? (
                <Check className="w-3.5 h-3.5" />
              ) : (
                <MessageSquareShare className="w-3.5 h-3.5" />
              )}
              <span>{copiedKey === 'zalo' ? 'Đã chép báo giá!' : 'Chép báo giá gửi Zalo'}</span>
            </button>

            {onCreateContractFromCalc && (
              <button
                type="button"
                disabled={result.servicePreTax <= 0 && result.equipPreTax <= 0}
                onClick={() => {
                  onClose();
                  onCreateContractFromCalc({
                    feePreTax: result.unitPreTax,
                    serviceQty: result.qty,
                    taxRatePct: vatRate,
                    equipmentFee: result.equipPreTax,
                    unitSalaryPct: result.unitSalaryPct,
                    commissionPct: result.commissionPct,
                  });
                }}
                className="h-9 px-3.5 rounded-lg btn-primary-vnpt text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <FilePlus2 className="w-3.5 h-3.5" />
                <span>Tạo HĐ từ số này</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
