import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Building2,
  Download,
  FileText,
  Loader2,
  Plus,
  Search,
  Trash2,
  UserCheck,
  X,
} from 'lucide-react';
import { ContractRecord, SavedCustomerEntry, ToastType, UserProfile } from '../types';
import {
  DEFAULT_TAX_RATE_PCT,
  formatDateVN,
  formatVND,
  getTodayISODate,
  getDefaultTaxRatePct,
  normalizeUnitHeader,
  numberToVietnameseCurrencyWords,
} from '../utils/formatters';
import { QuotePackageItem, QuoteTemplateMeta, getQuotePackages } from '../utils/quoteStore';
import { VnptLogo } from './VnptLogo';

export interface QuotePdfLineItem {
  id: string;
  serviceName: string;
  packageName: string;
  cycleLabel: string;
  qty: number;
  unitPrice: number;
  equipmentFee: number;
  note: string;
}

interface QuotePdfBuilderModalProps {
  open: boolean;
  onClose: () => void;
  quotes: QuoteTemplateMeta[];
  initialQuote?: QuoteTemplateMeta | null;
  initialPackage?: QuotePackageItem | null;
  targetUsername: string;
  targetProfile?: UserProfile;
  records?: ContractRecord[];
  savedCustomers?: SavedCustomerEntry[];
  showToast: (msg: string, type?: ToastType) => void;
}

interface QuickCustomerOption {
  key: string;
  customerName: string;
  taxId: string;
  address: string;
  phone: string;
  representative: string;
}

function makeQuoteNo(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  const seq = String(now.getHours() * 60 + now.getMinutes()).padStart(3, '0').slice(-3);
  return `BG-${y}${m}${d}-${seq}`;
}

function sanitizeFileSegment(val: string): string {
  return String(val || 'KhachHang')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .replace(/[^a-zA-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 36) || 'KhachHang';
}

export const QuotePdfBuilderModal: React.FC<QuotePdfBuilderModalProps> = ({
  open,
  onClose,
  quotes,
  initialQuote,
  initialPackage,
  targetUsername,
  targetProfile,
  records = [],
  savedCustomers = [],
  showToast,
}) => {
  const [quoteNo, setQuoteNo] = useState(makeQuoteNo);
  const [quoteDate, setQuoteDate] = useState(getTodayISODate);
  const [validDays, setValidDays] = useState(15);
  const [priceIncludesVat, setPriceIncludesVat] = useState<boolean>(true);
  const [vatRate, setVatRate] = useState<number>(() => getDefaultTaxRatePct());

  // Customer fields
  const [customerSearch, setCustomerSearch] = useState('');
  const [customerDropdownOpen, setCustomerDropdownOpen] = useState(false);
  const [customerName, setCustomerName] = useState('');
  const [customerTaxId, setCustomerTaxId] = useState('');
  const [customerAddress, setCustomerAddress] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [customerContact, setCustomerContact] = useState('');

  // Consultant fields
  const [unitHeader, setUnitHeader] = useState(() =>
    normalizeUnitHeader(targetProfile?.unitHeader)
  );
  const [consultantName, setConsultantName] = useState(
    () => targetProfile?.displayName || targetUsername || ''
  );
  const [consultantTitle, setConsultantTitle] = useState(
    () => targetProfile?.jobTitle || 'Nhân viên kinh doanh VNPT'
  );
  const [consultantPhone, setConsultantPhone] = useState(() => targetProfile?.phoneNumber || '');

  // Notes
  const [termsNote, setTermsNote] = useState(
    '• Giá trên đã bao gồm hướng dẫn cài đặt, bàn giao và hỗ trợ kỹ thuật trong suốt thời gian sử dụng.\n• Hóa đơn điện tử VNPT được xuất ngay sau khi ký hợp đồng và kích hoạt dịch vụ.\n• Thời gian triển khai: trong vòng 24 giờ kể từ khi xác nhận đăng ký.'
  );

  // Catalog picker & line items
  const [catalogQuery, setCatalogQuery] = useState('');
  const [items, setItems] = useState<QuotePdfLineItem[]>([]);
  const [exporting, setExporting] = useState(false);
  const previewRef = useRef<HTMLDivElement | null>(null);

  const catalogEntries = useMemo(() => {
    const out: Array<{
      id: string;
      quoteName: string;
      serviceName: string;
      pkg: QuotePackageItem;
    }> = [];
    quotes.forEach((q) => {
      const pkgs = getQuotePackages(q);
      if (pkgs.length > 0) {
        pkgs.forEach((pkg) => {
          out.push({
            id: `${q.id}__${pkg.id}`,
            quoteName: q.name,
            serviceName: q.serviceName || 'Dịch vụ VNPT',
            pkg,
          });
        });
      } else {
        out.push({
          id: `${q.id}__base`,
          quoteName: q.name,
          serviceName: q.serviceName || 'Dịch vụ VNPT',
          pkg: {
            id: 'base',
            packageName: q.packageName || q.name,
            cycleMonths: q.cycleMonths,
            feePreTax: q.feePreTax || 0,
            equipmentFee: q.equipmentFee || 0,
            note: q.note || '',
          },
        });
      }
    });
    return out;
  }, [quotes]);

  const filteredCatalog = useMemo(() => {
    const kw = catalogQuery.trim().toLowerCase();
    if (!kw) return catalogEntries.slice(0, 30);
    return catalogEntries
      .filter((e) =>
        `${e.serviceName} ${e.quoteName} ${e.pkg.packageName} ${e.pkg.note || ''}`
          .toLowerCase()
          .includes(kw)
      )
      .slice(0, 30);
  }, [catalogEntries, catalogQuery]);

  const customerOptions = useMemo(() => {
    const map = new Map<string, QuickCustomerOption>();
    const push = (
      name?: string,
      taxId?: string,
      address?: string,
      phone?: string,
      rep?: string
    ) => {
      const cleanName = String(name || '').trim();
      const cleanTax = String(taxId || '').trim();
      if (!cleanName && !cleanTax) return;
      const key = cleanTax
        ? `t:${cleanTax.replace(/[\s-]+/g, '').toLowerCase()}`
        : `n:${cleanName.toLowerCase()}`;
      const existing = map.get(key);
      if (!existing) {
        map.set(key, {
          key,
          customerName: cleanName || cleanTax,
          taxId: cleanTax,
          address: String(address || '').trim(),
          phone: String(phone || '').trim(),
          representative: String(rep || '').trim(),
        });
      } else {
        if (!existing.taxId && cleanTax) existing.taxId = cleanTax;
        if (!existing.address && address) existing.address = String(address).trim();
        if (!existing.phone && phone) existing.phone = String(phone).trim();
        if (!existing.representative && rep) existing.representative = String(rep).trim();
      }
    };
    savedCustomers.forEach((c) =>
      push(c.customerName, c.taxId, c.customerAddress, c.customerPhone, c.representativeName)
    );
    records.forEach((r) =>
      push(r.customerName, r.taxId, r.customerAddress, r.customerPhone, r.representativeName)
    );
    return Array.from(map.values()).sort((a, b) =>
      a.customerName.localeCompare(b.customerName, 'vi')
    );
  }, [savedCustomers, records]);

  const filteredCustomers = useMemo(() => {
    const kw = customerSearch.trim().toLowerCase();
    if (!kw) return customerOptions.slice(0, 12);
    return customerOptions
      .filter((c) =>
        `${c.customerName} ${c.taxId} ${c.phone} ${c.representative}`
          .toLowerCase()
          .includes(kw)
      )
      .slice(0, 12);
  }, [customerOptions, customerSearch]);

  // Reset / seed when opened
  useEffect(() => {
    if (!open) return;
    setQuoteNo(makeQuoteNo());
    setQuoteDate(getTodayISODate());
    setUnitHeader(normalizeUnitHeader(targetProfile?.unitHeader));
    setConsultantName(targetProfile?.displayName || targetUsername || '');
    setConsultantTitle(targetProfile?.jobTitle || 'Nhân viên kinh doanh VNPT');
    setConsultantPhone(targetProfile?.phoneNumber || '');

    if (initialQuote) {
      const pkgs = getQuotePackages(initialQuote);
      const chosen = initialPackage || pkgs[0];
      if (chosen) {
        setItems([
          {
            id: `line_${Date.now()}`,
            serviceName: initialQuote.serviceName || 'Dịch vụ VNPT',
            packageName: chosen.packageName || initialQuote.name,
            cycleLabel: chosen.cycleMonths ? `${chosen.cycleMonths} tháng` : '12 tháng',
            qty: 1,
            unitPrice: Number(chosen.feePreTax) || 0,
            equipmentFee: Number(chosen.equipmentFee) || 0,
            note: chosen.note || '',
          },
        ]);
        return;
      }
    }

    setItems((prev) => {
      if (prev.length > 0) return prev;
      const first = catalogEntries[0];
      if (first) {
        return [
          {
            id: `line_${Date.now()}`,
            serviceName: first.serviceName,
            packageName: first.pkg.packageName,
            cycleLabel: first.pkg.cycleMonths ? `${first.pkg.cycleMonths} tháng` : '12 tháng',
            qty: 1,
            unitPrice: Number(first.pkg.feePreTax) || 0,
            equipmentFee: Number(first.pkg.equipmentFee) || 0,
            note: first.pkg.note || '',
          },
        ];
      }
      return [
        {
          id: `line_${Date.now()}`,
          serviceName: 'VNPT-CA',
          packageName: 'Chữ ký số VNPT-CA (12 tháng)',
          cycleLabel: '12 tháng',
          qty: 1,
          unitPrice: 1500000,
          equipmentFee: 0,
          note: '',
        },
      ];
    });
  }, [open, initialQuote, initialPackage, targetProfile, targetUsername, catalogEntries]);

  const totals = useMemo(() => {
    let subTotalServices = 0;
    let totalEquip = 0;
    items.forEach((it) => {
      const qty = Math.max(0, Number(it.qty) || 0);
      const unit = Math.max(0, Number(it.unitPrice) || 0);
      const equip = Math.max(0, Number(it.equipmentFee) || 0);
      subTotalServices += qty * unit;
      totalEquip += qty * equip;
    });
    const rawLineSum = Math.round(subTotalServices + totalEquip);

    if (priceIncludesVat) {
      const grandTotal = rawLineSum;
      const baseAmount =
        vatRate > 0 ? Math.round(grandTotal / (1 + vatRate / 100)) : grandTotal;
      const vatAmount = Math.max(0, grandTotal - baseAmount);
      return { subTotalServices, totalEquip, rawLineSum, baseAmount, vatAmount, grandTotal };
    }

    const baseAmount = rawLineSum;
    const vatAmount = vatRate > 0 ? Math.round((baseAmount * vatRate) / 100) : 0;
    const grandTotal = baseAmount + vatAmount;
    return { subTotalServices, totalEquip, rawLineSum, baseAmount, vatAmount, grandTotal };
  }, [items, vatRate, priceIncludesVat]);

  if (!open) return null;

  const handleAddFromCatalog = (entry: (typeof catalogEntries)[number]) => {
    setItems((prev) => [
      ...prev,
      {
        id: `line_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        serviceName: entry.serviceName,
        packageName: entry.pkg.packageName,
        cycleLabel: entry.pkg.cycleMonths ? `${entry.pkg.cycleMonths} tháng` : '12 tháng',
        qty: 1,
        unitPrice: Number(entry.pkg.feePreTax) || 0,
        equipmentFee: Number(entry.pkg.equipmentFee) || 0,
        note: entry.pkg.note || '',
      },
    ]);
  };

  const handleAddBlankLine = () => {
    setItems((prev) => [
      ...prev,
      {
        id: `line_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        serviceName: 'Dịch vụ VNPT',
        packageName: '',
        cycleLabel: '12 tháng',
        qty: 1,
        unitPrice: 0,
        equipmentFee: 0,
        note: '',
      },
    ]);
  };

  const updateLine = (id: string, patch: Partial<QuotePdfLineItem>) => {
    setItems((prev) => prev.map((it) => (it.id === id ? { ...it, ...patch } : it)));
  };

  const removeLine = (id: string) => {
    setItems((prev) => prev.filter((it) => it.id !== id));
  };

  const handleExportPdf = async () => {
    const el = previewRef.current;
    if (!el || exporting) return;
    if (items.length === 0) {
      showToast('Vui lòng thêm ít nhất 1 dòng dịch vụ/gói cước trước khi xuất PDF.', 'warning');
      return;
    }

    setExporting(true);
    let stagingHost: HTMLDivElement | null = null;
    try {
      if (document.fonts?.ready) {
        await document.fonts.ready.catch(() => undefined);
      }

      const STAGE_W = 840;
      stagingHost = document.createElement('div');
      stagingHost.setAttribute('aria-hidden', 'true');
      stagingHost.style.position = 'fixed';
      stagingHost.style.left = '-100000px';
      stagingHost.style.top = '0';
      stagingHost.style.width = `${STAGE_W}px`;
      stagingHost.style.background = '#ffffff';
      stagingHost.style.overflow = 'visible';
      stagingHost.style.pointerEvents = 'none';

      const cloned = el.cloneNode(true) as HTMLElement;
      cloned.style.width = `${STAGE_W}px`;
      cloned.style.maxWidth = 'none';
      cloned.style.border = 'none';
      cloned.style.borderRadius = '0';
      cloned.style.boxShadow = 'none';
      cloned.style.padding = '26px 32px';
      cloned.style.background = '#ffffff';
      cloned.style.color = '#0f172a';
      cloned.style.overflow = 'visible';

      stagingHost.appendChild(cloned);
      document.body.appendChild(stagingHost);

      const [{ default: html2canvas }, { jsPDF }] = await Promise.all([
        import('html2canvas-pro'),
        import('jspdf'),
      ]);

      const totalHeight = Math.max(Math.ceil(cloned.scrollHeight), 400);
      const canvas = await html2canvas(cloned, {
        scale: 2,
        width: STAGE_W,
        height: totalHeight,
        windowWidth: 1200,
        windowHeight: totalHeight + 100,
        scrollX: 0,
        scrollY: 0,
        backgroundColor: '#ffffff',
        useCORS: true,
        logging: false,
        onclone: (clonedDoc) => {
          clonedDoc.documentElement.classList.remove('dark-theme');
          clonedDoc.body.classList.remove('dark-theme');
        },
      });

      const pdf = new jsPDF({
        orientation: 'portrait',
        unit: 'mm',
        format: 'a4',
      });

      const pageW = pdf.internal.pageSize.getWidth(); // 210mm
      const pageH = pdf.internal.pageSize.getHeight(); // 297mm
      const marginX = 8;
      const marginY = 8;
      const contentW = pageW - marginX * 2;
      const contentH = pageH - marginY * 2;
      const pxPerMm = canvas.width / contentW;
      const maxSlicePx = Math.floor(contentH * pxPerMm);

      let offsetY = 0;
      let pageIndex = 0;
      while (offsetY < canvas.height) {
        const sliceH = Math.min(maxSlicePx, canvas.height - offsetY);
        const sliceCanvas = document.createElement('canvas');
        sliceCanvas.width = canvas.width;
        sliceCanvas.height = sliceH;
        const ctx = sliceCanvas.getContext('2d');
        if (ctx) {
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, sliceCanvas.width, sliceCanvas.height);
          ctx.drawImage(canvas, 0, offsetY, canvas.width, sliceH, 0, 0, canvas.width, sliceH);
        }
        const imgData = sliceCanvas.toDataURL('image/png');
        const sliceMm = sliceH / pxPerMm;
        if (pageIndex > 0) pdf.addPage('a4', 'portrait');
        pdf.addImage(imgData, 'PNG', marginX, marginY, contentW, sliceMm);
        offsetY += sliceH;
        pageIndex += 1;
      }

      const safeCustomer = sanitizeFileSegment(customerName || 'KhachHang');
      const fileName = `BaoGia_VNPT_${safeCustomer}_${quoteDate.replace(/-/g, '')}.pdf`;
      pdf.save(fileName);
      showToast(`Đã xuất file Báo giá PDF chuyên nghiệp: ${fileName}`, 'success');
    } catch (err) {
      console.error('Quote PDF export error:', err);
      showToast('Không thể xuất file Báo giá PDF. Vui lòng thử lại.', 'error');
    } finally {
      if (stagingHost && stagingHost.parentNode) {
        stagingHost.parentNode.removeChild(stagingHost);
      }
      setExporting(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-slate-900/70 backdrop-blur-xs z-[95] flex items-center justify-center p-2 sm:p-4 overflow-y-auto">
      <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 max-w-[1440px] w-full max-h-[94vh] flex flex-col overflow-hidden">
        {/* Modal Header */}
        <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-[#005aab] text-white flex items-center justify-center shrink-0 shadow-xs">
              <FileText className="w-4.5 h-4.5" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm sm:text-base font-extrabold text-slate-900">
                Tạo &amp; Xuất Báo Giá PDF VNPT
              </h3>
              <p className="text-[11px] text-slate-500">
                Chọn nhanh nhiều gói cước từ Kho báo giá, hỗ trợ đơn giá đã gồm VAT hoặc cộng thêm VAT &amp; xuất PDF chuẩn VNPT
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={exporting || items.length === 0}
              onClick={() => void handleExportPdf()}
              className="h-9 px-4 rounded-xl bg-[#005aab] hover:bg-[#00488a] disabled:opacity-60 text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-xs cursor-pointer"
            >
              {exporting ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Download className="w-4 h-4" />
              )}
              <span>{exporting ? 'Đang xuất PDF...' : 'Xuất Báo Giá PDF'}</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200/70 cursor-pointer"
              title="Đóng"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* 2-Column Body: Left Form + Right Live A4 Preview */}
        <div className="flex-1 min-h-0 grid grid-cols-1 xl:grid-cols-12 overflow-hidden">
          {/* LEFT: Builder Controls */}
          <div className="xl:col-span-5 border-b xl:border-b-0 xl:border-r border-slate-200 overflow-y-auto p-3.5 space-y-3.5 bg-slate-50/40">
            {/* 1. Customer Selection */}
            <div className="rounded-xl border border-slate-200 bg-white p-3 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-slate-900 inline-flex items-center gap-1.5">
                  <Building2 className="w-3.5 h-3.5 text-[#005aab]" />
                  <span>1. Thông tin Khách hàng</span>
                </span>
                <div className="relative w-52">
                  <Search className="w-3 h-3 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={customerSearch}
                    onFocus={() => setCustomerDropdownOpen(true)}
                    onBlur={() => window.setTimeout(() => setCustomerDropdownOpen(false), 180)}
                    onChange={(e) => {
                      setCustomerSearch(e.target.value);
                      setCustomerDropdownOpen(true);
                    }}
                    placeholder="Chọn nhanh KH / MST..."
                    className="w-full h-7 pl-7 pr-2 rounded-md border border-slate-300 bg-white text-[11px] text-slate-800"
                  />
                  {customerDropdownOpen && filteredCustomers.length > 0 && (
                    <div className="absolute right-0 mt-1 w-72 max-h-52 overflow-y-auto rounded-lg border border-slate-200 bg-white shadow-xl z-20 divide-y divide-slate-100">
                      {filteredCustomers.map((c) => (
                        <button
                          key={c.key}
                          type="button"
                          onMouseDown={(e) => {
                            e.preventDefault();
                            setCustomerName(c.customerName);
                            setCustomerTaxId(c.taxId);
                            setCustomerAddress(c.address);
                            setCustomerPhone(c.phone);
                            setCustomerContact(c.representative);
                            setCustomerSearch('');
                            setCustomerDropdownOpen(false);
                          }}
                          className="w-full px-2.5 py-1.5 text-left hover:bg-sky-50 cursor-pointer"
                        >
                          <div className="text-[11px] font-bold text-slate-900 truncate">
                            {c.customerName}
                          </div>
                          <div className="text-[10px] text-slate-500">
                            {c.taxId ? `MST: ${c.taxId}` : 'Chưa có MST'}
                            {c.phone ? ` · ${c.phone}` : ''}
                          </div>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <input
                  type="text"
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                  placeholder="Tên công ty / Khách hàng..."
                  className="sm:col-span-2 h-8 px-2.5 rounded-lg border border-slate-300 bg-white text-xs text-slate-900"
                />
                <input
                  type="text"
                  value={customerTaxId}
                  onChange={(e) => setCustomerTaxId(e.target.value)}
                  placeholder="Mã số thuế"
                  className="h-8 px-2.5 rounded-lg border border-slate-300 bg-white text-xs font-mono text-slate-900"
                />
                <input
                  type="text"
                  value={customerPhone}
                  onChange={(e) => setCustomerPhone(e.target.value)}
                  placeholder="Số điện thoại"
                  className="h-8 px-2.5 rounded-lg border border-slate-300 bg-white text-xs text-slate-900"
                />
                <input
                  type="text"
                  value={customerContact}
                  onChange={(e) => setCustomerContact(e.target.value)}
                  placeholder="Người liên hệ / Đại diện"
                  className="h-8 px-2.5 rounded-lg border border-slate-300 bg-white text-xs text-slate-900"
                />
                <input
                  type="text"
                  value={customerAddress}
                  onChange={(e) => setCustomerAddress(e.target.value)}
                  placeholder="Địa chỉ khách hàng"
                  className="h-8 px-2.5 rounded-lg border border-slate-300 bg-white text-xs text-slate-900"
                />
              </div>
            </div>

            {/* 2. Pick Packages from Quote Repository */}
            <div className="rounded-xl border border-slate-200 bg-white p-3 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-slate-900">
                  2. Chọn gói cước từ Kho báo giá ({catalogEntries.length})
                </span>
                <button
                  type="button"
                  onClick={handleAddBlankLine}
                  className="h-7 px-2 rounded-md bg-slate-100 hover:bg-slate-200 text-slate-800 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                >
                  <Plus className="w-3 h-3" />
                  <span>Dòng tự nhập</span>
                </button>
              </div>
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={catalogQuery}
                  onChange={(e) => setCatalogQuery(e.target.value)}
                  placeholder="Tìm tên gói cước / dịch vụ trong kho..."
                  className="w-full h-8 pl-8 pr-2.5 rounded-lg border border-slate-300 bg-white text-xs text-slate-800"
                />
              </div>
              <div className="max-h-36 overflow-y-auto divide-y divide-slate-100 border border-slate-200 rounded-lg">
                {filteredCatalog.length === 0 ? (
                  <div className="p-3 text-center text-[11px] text-slate-400">
                    Chưa có gói cước khớp. Bấm <strong>Dòng tự nhập</strong> ở trên để thêm nhanh.
                  </div>
                ) : (
                  filteredCatalog.map((entry) => (
                    <div
                      key={entry.id}
                      className="px-2.5 py-1.5 flex items-center justify-between gap-2 hover:bg-slate-50"
                    >
                      <div className="min-w-0">
                        <div className="text-[11px] font-bold text-slate-900 truncate">
                          {entry.pkg.packageName}
                        </div>
                        <div className="text-[10px] text-slate-500 truncate">
                          {entry.serviceName}
                          {entry.pkg.cycleMonths ? ` · ${entry.pkg.cycleMonths} tháng` : ''} ·{' '}
                          <strong className="text-[#005aab]">
                            {formatVND(entry.pkg.feePreTax || 0)}
                          </strong>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleAddFromCatalog(entry)}
                        className="h-6 px-2 rounded bg-sky-50 hover:bg-sky-100 border border-sky-200 text-[#005aab] text-[10.5px] font-bold inline-flex items-center gap-0.5 cursor-pointer shrink-0"
                      >
                        <Plus className="w-3 h-3" />
                        <span>Thêm</span>
                      </button>
                    </div>
                  ))
                )}
              </div>
            </div>

            {/* 3. Selected Line Items Editor */}
            <div className="rounded-xl border border-slate-200 bg-white p-3 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-bold text-slate-900">
                  3. Chi tiết hạng mục báo giá ({items.length})
                </span>
                <div className="flex items-center gap-1.5 text-[11px]">
                  <span className="font-semibold text-slate-600">VAT:</span>
                  {[0, 8, 10].map((r) => (
                    <button
                      key={r}
                      type="button"
                      onClick={() => setVatRate(r)}
                      className={`h-6 px-2 rounded font-bold cursor-pointer ${
                        vatRate === r
                          ? 'bg-[#005aab] text-white'
                          : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                      }`}
                    >
                      {r}%
                    </button>
                  ))}
                </div>
              </div>

              {/* Tax Mode Switch */}
              <div className="flex items-center justify-between gap-2 p-1.5 rounded-lg bg-slate-100 border border-slate-200">
                <span className="text-[11px] font-semibold text-slate-700 pl-1">
                  Đơn giá nhập vào:
                </span>
                <div className="inline-flex rounded-md bg-white p-0.5 border border-slate-200">
                  <button
                    type="button"
                    onClick={() => setPriceIncludesVat(true)}
                    className={`px-2.5 py-1 rounded text-[11px] font-bold cursor-pointer transition ${
                      priceIncludesVat
                        ? 'bg-emerald-600 text-white shadow-2xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Đã gồm VAT
                  </button>
                  <button
                    type="button"
                    onClick={() => setPriceIncludesVat(false)}
                    className={`px-2.5 py-1 rounded text-[11px] font-bold cursor-pointer transition ${
                      !priceIncludesVat
                        ? 'bg-[#005aab] text-white shadow-2xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Chưa VAT (+thuế)
                  </button>
                </div>
              </div>

              <div className="space-y-2 max-h-56 overflow-y-auto pr-0.5">
                {items.map((it, idx) => (
                  <div
                    key={it.id}
                    className="rounded-lg border border-slate-200 bg-slate-50/70 p-2 space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[10.5px] font-bold text-[#005aab]">
                        Dòng #{idx + 1}
                      </span>
                      <button
                        type="button"
                        onClick={() => removeLine(it.id)}
                        className="text-slate-400 hover:text-rose-600 cursor-pointer"
                        title="Xóa dòng"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <div className="grid grid-cols-2 gap-1.5">
                      <input
                        type="text"
                        value={it.serviceName}
                        onChange={(e) => updateLine(it.id, { serviceName: e.target.value })}
                        placeholder="Tên dịch vụ"
                        className="h-7 px-2 rounded border border-slate-300 bg-white text-[11px] font-semibold text-slate-900"
                      />
                      <input
                        type="text"
                        value={it.packageName}
                        onChange={(e) => updateLine(it.id, { packageName: e.target.value })}
                        placeholder="Tên gói cước"
                        className="h-7 px-2 rounded border border-slate-300 bg-white text-[11px] text-slate-900"
                      />
                    </div>
                    <div className="grid grid-cols-4 gap-1.5">
                      <div>
                        <label className="block text-[9.5px] text-slate-500">Chu kỳ</label>
                        <input
                          type="text"
                          value={it.cycleLabel}
                          onChange={(e) => updateLine(it.id, { cycleLabel: e.target.value })}
                          className="w-full h-7 px-1.5 rounded border border-slate-300 bg-white text-[11px]"
                        />
                      </div>
                      <div>
                        <label className="block text-[9.5px] text-slate-500">SL</label>
                        <input
                          type="number"
                          min={1}
                          value={it.qty}
                          onChange={(e) =>
                            updateLine(it.id, { qty: Math.max(1, Number(e.target.value) || 1) })
                          }
                          className="w-full h-7 px-1.5 rounded border border-slate-300 bg-white text-[11px] text-center"
                        />
                      </div>
                      <div>
                        <label className="block text-[9.5px] text-slate-500">
                          {priceIncludesVat ? 'Đơn giá (đã VAT)' : 'Đơn giá (trước VAT)'}
                        </label>
                        <input
                          type="number"
                          min={0}
                          step={10000}
                          value={it.unitPrice}
                          onChange={(e) =>
                            updateLine(it.id, {
                              unitPrice: Math.max(0, Number(e.target.value) || 0),
                            })
                          }
                          className="w-full h-7 px-1.5 rounded border border-slate-300 bg-white text-[11px] text-right font-mono"
                        />
                      </div>
                      <div>
                        <label className="block text-[9.5px] text-slate-500">
                          {priceIncludesVat ? 'Thiết bị (đã VAT)' : 'Thiết bị/Khác'}
                        </label>
                        <input
                          type="number"
                          min={0}
                          step={10000}
                          value={it.equipmentFee}
                          onChange={(e) =>
                            updateLine(it.id, {
                              equipmentFee: Math.max(0, Number(e.target.value) || 0),
                            })
                          }
                          className="w-full h-7 px-1.5 rounded border border-slate-300 bg-white text-[11px] text-right font-mono"
                        />
                      </div>
                    </div>
                  </div>
                ))}
              </div>

              <div className="px-2.5 py-2 rounded-lg bg-sky-50 border border-sky-200 flex items-center justify-between text-[11px] tabular-nums">
                <span className="font-semibold text-slate-700">
                  {priceIncludesVat
                    ? `Tổng thanh toán (đã gồm VAT ${vatRate}%):`
                    : `Tổng thanh toán (+VAT ${vatRate}%):`}
                </span>
                <strong className="text-sm font-extrabold text-[#005aab]">
                  {formatVND(totals.grandTotal)}
                </strong>
              </div>
            </div>

            {/* 4. Consultant & Terms */}
            <div className="rounded-xl border border-slate-200 bg-white p-3 space-y-2">
              <span className="text-xs font-bold text-slate-900 inline-flex items-center gap-1.5">
                <UserCheck className="w-3.5 h-3.5 text-emerald-600" />
                <span>4. Nhân viên tư vấn &amp; Hiệu lực báo giá</span>
              </span>
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="text"
                  value={quoteNo}
                  onChange={(e) => setQuoteNo(e.target.value)}
                  placeholder="Số báo giá"
                  className="h-8 px-2.5 rounded-lg border border-slate-300 bg-white text-xs font-mono"
                />
                <div className="flex items-center gap-1.5">
                  <span className="text-[11px] text-slate-600 shrink-0">Hiệu lực:</span>
                  <input
                    type="number"
                    min={1}
                    max={90}
                    value={validDays}
                    onChange={(e) => setValidDays(Math.max(1, Number(e.target.value) || 15))}
                    className="w-16 h-8 px-2 rounded-lg border border-slate-300 bg-white text-xs text-center"
                  />
                  <span className="text-[11px] text-slate-600">ngày</span>
                </div>
                <input
                  type="text"
                  value={unitHeader}
                  onChange={(e) => setUnitHeader(e.target.value)}
                  placeholder="Tên đơn vị VNPT"
                  className="col-span-2 h-8 px-2.5 rounded-lg border border-slate-300 bg-white text-xs font-semibold"
                />
                <input
                  type="text"
                  value={consultantName}
                  onChange={(e) => setConsultantName(e.target.value)}
                  placeholder="Họ tên nhân viên tư vấn"
                  className="h-8 px-2.5 rounded-lg border border-slate-300 bg-white text-xs"
                />
                <input
                  type="text"
                  value={consultantPhone}
                  onChange={(e) => setConsultantPhone(e.target.value)}
                  placeholder="SĐT / Zalo tư vấn"
                  className="h-8 px-2.5 rounded-lg border border-slate-300 bg-white text-xs"
                />
              </div>
              <textarea
                rows={3}
                value={termsNote}
                onChange={(e) => setTermsNote(e.target.value)}
                className="w-full p-2 rounded-lg border border-slate-300 bg-white text-[11px] text-slate-700 leading-relaxed"
              />
            </div>
          </div>

          {/* RIGHT: Live A4 Portrait VNPT Document Preview */}
          <div className="xl:col-span-7 bg-slate-200/70 overflow-y-auto p-3 sm:p-5 flex justify-center">
            <div
              ref={previewRef}
              className="w-full max-w-[794px] bg-white text-slate-900 rounded-lg shadow-lg border border-slate-300 p-6 sm:p-8 space-y-5 font-sans tabular-nums self-start"
            >
              {/* Brand Header */}
              <div className="flex items-start justify-between gap-4 pb-4 border-b-2 border-[#005aab]">
                <div className="flex items-start gap-3">
                  <div className="w-12 h-12 rounded-xl bg-white border border-blue-200 p-1.5 flex items-center justify-center shrink-0">
                    <VnptLogo />
                  </div>
                  <div>
                    <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                      TẬP ĐOÀN BƯU CHÍNH VIỄN THÔNG VIỆT NAM
                    </div>
                    <div className="text-sm font-extrabold uppercase text-[#005aab] leading-snug">
                      {unitHeader || 'VIỄN THÔNG CẦN THƠ - VNPT NGÃ NĂM'}
                    </div>
                    {consultantPhone && (
                      <div className="text-[11px] text-slate-600 mt-0.5">
                        Hotline tư vấn / Zalo: <strong>{consultantPhone}</strong>
                      </div>
                    )}
                  </div>
                </div>
                <div className="text-right text-[11px] text-slate-600 shrink-0">
                  <div>
                    Số: <strong className="text-slate-900 font-mono">{quoteNo}</strong>
                  </div>
                  <div>
                    Ngày: <strong className="text-slate-900">{formatDateVN(quoteDate)}</strong>
                  </div>
                  <div>
                    Hiệu lực: <strong className="text-[#005aab]">{validDays} ngày</strong>
                  </div>
                </div>
              </div>

              {/* Title */}
              <div className="text-center space-y-1">
                <h2 className="text-xl font-extrabold uppercase tracking-tight text-slate-950">
                  BẢNG BÁO GIÁ DỊCH VỤ VNPT
                </h2>
                <p className="text-xs text-slate-600">
                  Giải pháp Chuyển đổi số, Viễn thông &amp; Công nghệ Thông tin dành cho Doanh nghiệp
                </p>
              </div>

              {/* Customer Info Box */}
              <div className="rounded-xl bg-sky-50/60 border border-sky-200 px-4 py-3 text-xs space-y-1">
                <div className="flex flex-wrap gap-x-6 gap-y-1">
                  <div>
                    <span className="text-slate-600">Kính gửi: </span>
                    <strong className="text-slate-950 uppercase">
                      {customerName || 'QUÝ KHÁCH HÀNG'}
                    </strong>
                  </div>
                  {customerTaxId && (
                    <div>
                      <span className="text-slate-600">MST: </span>
                      <strong className="font-mono text-slate-900">{customerTaxId}</strong>
                    </div>
                  )}
                </div>
                <div className="flex flex-wrap gap-x-6 gap-y-1 text-[11.5px]">
                  {customerContact && (
                    <div>
                      <span className="text-slate-600">Người liên hệ: </span>
                      <strong className="text-slate-800">{customerContact}</strong>
                    </div>
                  )}
                  {customerPhone && (
                    <div>
                      <span className="text-slate-600">Điện thoại: </span>
                      <strong className="text-slate-800">{customerPhone}</strong>
                    </div>
                  )}
                </div>
                {customerAddress && (
                  <div className="text-[11.5px]">
                    <span className="text-slate-600">Địa chỉ: </span>
                    <span className="text-slate-800">{customerAddress}</span>
                  </div>
                )}
              </div>

              {/* Pricing Table */}
              <table className="w-full border-collapse text-xs border border-slate-300">
                <thead>
                  <tr className="bg-[#005aab] text-white">
                    <th className="py-2 px-2 text-center border-r border-blue-400/50 w-9">STT</th>
                    <th className="py-2 px-2.5 text-left border-r border-blue-400/50">
                      Dịch vụ / Gói cước
                    </th>
                    <th className="py-2 px-2 text-center border-r border-blue-400/50 w-20">
                      Chu kỳ
                    </th>
                    <th className="py-2 px-1.5 text-center border-r border-blue-400/50 w-10">
                      SL
                    </th>
                    <th className="py-2 px-2 text-right border-r border-blue-400/50 w-28">
                      <div>Đơn giá</div>
                      <div className="text-[9.5px] font-normal text-blue-100">
                        {priceIncludesVat ? '(Đã gồm VAT)' : '(Chưa VAT)'}
                      </div>
                    </th>
                    <th className="py-2 px-2 text-right border-r border-blue-400/50 w-24">
                      Thiết bị
                    </th>
                    <th className="py-2 px-2 text-right w-28">
                      <div>Thành tiền</div>
                      <div className="text-[9.5px] font-normal text-blue-100">
                        {priceIncludesVat ? '(Đã gồm VAT)' : '(Chưa VAT)'}
                      </div>
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {items.map((it, idx) => {
                    const lineTotal =
                      Math.max(0, Number(it.qty) || 0) *
                      (Math.max(0, Number(it.unitPrice) || 0) +
                        Math.max(0, Number(it.equipmentFee) || 0));
                    return (
                      <tr key={it.id} className={idx % 2 === 1 ? 'bg-slate-50/70' : 'bg-white'}>
                        <td className="py-2 px-2 text-center border-r border-slate-200 font-semibold">
                          {idx + 1}
                        </td>
                        <td className="py-2 px-2.5 border-r border-slate-200">
                          <div className="font-bold text-slate-900">
                            {it.packageName || it.serviceName || 'Dịch vụ VNPT'}
                          </div>
                          {it.serviceName && it.packageName && (
                            <div className="text-[10.5px] text-slate-500">{it.serviceName}</div>
                          )}
                          {it.note && (
                            <div className="text-[10px] text-slate-500 italic mt-0.5">{it.note}</div>
                          )}
                        </td>
                        <td className="py-2 px-2 text-center border-r border-slate-200 whitespace-nowrap">
                          {it.cycleLabel || '—'}
                        </td>
                        <td className="py-2 px-1.5 text-center border-r border-slate-200 font-semibold">
                          {it.qty}
                        </td>
                        <td className="py-2 px-2 text-right border-r border-slate-200 whitespace-nowrap">
                          {formatVND(it.unitPrice)}
                        </td>
                        <td className="py-2 px-2 text-right border-r border-slate-200 whitespace-nowrap text-slate-600">
                          {it.equipmentFee > 0 ? formatVND(it.equipmentFee) : '—'}
                        </td>
                        <td className="py-2 px-2 text-right font-bold text-slate-900 whitespace-nowrap">
                          {formatVND(lineTotal)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>

              {/* Totals Box */}
              <div className="flex flex-col sm:flex-row items-stretch justify-between gap-4">
                <div className="flex-1 rounded-xl bg-amber-50/70 border border-amber-200 p-3 text-[11.5px] space-y-1">
                  <div className="font-bold text-slate-800">Số tiền bằng chữ:</div>
                  <div className="italic font-semibold text-slate-950">
                    {numberToVietnameseCurrencyWords(totals.grandTotal)}
                  </div>
                </div>

                <div className="w-full sm:w-80 rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs space-y-1.5">
                  {priceIncludesVat ? (
                    vatRate > 0 ? (
                      <>
                        <div className="flex items-center justify-between text-slate-600">
                          <span>Giá trị trước thuế (tham khảo):</span>
                          <strong className="text-slate-900">{formatVND(totals.baseAmount)}</strong>
                        </div>
                        <div className="flex items-center justify-between text-slate-600">
                          <span>Thuế GTGT ({vatRate}% đã bao gồm):</span>
                          <strong className="text-slate-900">{formatVND(totals.vatAmount)}</strong>
                        </div>
                      </>
                    ) : (
                      <div className="flex items-center justify-between text-slate-600">
                        <span>Thuế GTGT:</span>
                        <strong className="text-slate-900">Đã bao gồm / Không tách</strong>
                      </div>
                    )
                  ) : (
                    <>
                      <div className="flex items-center justify-between text-slate-600">
                        <span>Cộng tiền trước thuế:</span>
                        <strong className="text-slate-900">{formatVND(totals.baseAmount)}</strong>
                      </div>
                      <div className="flex items-center justify-between text-slate-600">
                        <span>Thuế GTGT ({vatRate}%):</span>
                        <strong className="text-slate-900">{formatVND(totals.vatAmount)}</strong>
                      </div>
                    </>
                  )}
                  <div className="pt-1.5 border-t border-slate-300 flex items-center justify-between text-sm">
                    <span className="font-extrabold text-slate-900">TỔNG THANH TOÁN:</span>
                    <strong className="font-extrabold text-[#005aab]">
                      {formatVND(totals.grandTotal)}
                    </strong>
                  </div>
                  {priceIncludesVat && (
                    <div className="text-[10.5px] text-emerald-700 font-semibold text-right">
                      {vatRate > 0
                        ? `(Đơn giá đã bao gồm thuế GTGT ${vatRate}%)`
                        : '(Đơn giá trọn gói đã bao gồm thuế GTGT)'}
                    </div>
                  )}
                </div>
              </div>

              {/* Terms & Conditions */}
              {termsNote.trim() && (
                <div className="rounded-xl border border-slate-200 p-3 text-[11px] text-slate-700 space-y-1">
                  <div className="font-bold text-slate-900 uppercase text-[10.5px]">
                    Điều khoản &amp; Ghi chú triển khai:
                  </div>
                  <div className="whitespace-pre-line leading-relaxed">{termsNote}</div>
                </div>
              )}

              {/* Footer & Signature */}
              <div className="grid grid-cols-2 gap-6 pt-2 text-xs">
                <div className="text-left space-y-1 text-[11px] text-slate-600">
                  <div className="font-bold text-slate-900 uppercase text-[11px]">
                    Thông tin hỗ trợ trực tiếp
                  </div>
                  <div>
                    Phụ trách: <strong className="text-slate-900">{consultantName || '—'}</strong>
                  </div>
                  {consultantTitle && <div>Chức danh: {consultantTitle}</div>}
                  {consultantPhone && (
                    <div>
                      Điện thoại / Zalo:{' '}
                      <strong className="text-[#005aab]">{consultantPhone}</strong>
                    </div>
                  )}
                </div>
                <div className="text-center space-y-1">
                  <div className="font-bold uppercase text-slate-900">ĐẠI DIỆN VNPT</div>
                  <div className="text-[11px] italic text-slate-500">
                    {consultantTitle || 'Nhân viên kinh doanh'}
                  </div>
                  <div className="h-12" />
                  <div className="font-bold text-slate-950">{consultantName || '—'}</div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
