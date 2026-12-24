import React, { useMemo, useState } from 'react';
import * as XLSX from 'xlsx';
import {
  Check,
  CheckCircle2,
  Copy,
  FileSpreadsheet,
  KeyRound,
  Package,
  Plus,
  QrCode,
  RotateCcw,
  Search,
  Send,
  ShieldAlert,
  Trash2,
  X,
} from 'lucide-react';
import {
  ContractRecord,
  ToastType,
  TokenDeviceType,
  TokenInventoryItem,
  TokenInventoryStatus,
} from '../types';
import { formatDateVN, getTodayISODate } from '../utils/formatters';
import { copyTextValue } from '../utils/ocr';
import { QrMultiScanModal } from './QrMultiScanModal';

interface TokenInventoryModalProps {
  open: boolean;
  items: TokenInventoryItem[];
  records: ContractRecord[];
  readOnly?: boolean;
  onClose: () => void;
  onChangeItems: (next: TokenInventoryItem[]) => Promise<void> | void;
  onAssignSerialToRecord?: (recordId: string, serial: string) => Promise<void> | void;
  showToast: (msg: string, type?: ToastType) => void;
}

const DEVICE_TYPE_OPTIONS: Array<{ value: TokenDeviceType; label: string }> = [
  { value: 'USB_TOKEN', label: 'USB Token' },
  { value: 'SIM_CA', label: 'SIM CA' },
  { value: 'SMART_CA_CARD', label: 'Thẻ SmartCA' },
  { value: 'OTHER', label: 'Thiết bị khác' },
];

const DEVICE_TYPE_LABELS: Record<TokenDeviceType, string> = {
  USB_TOKEN: 'USB Token',
  SIM_CA: 'SIM CA',
  SMART_CA_CARD: 'Thẻ SmartCA',
  OTHER: 'Thiết bị khác',
};

const STATUS_META: Record<
  TokenInventoryStatus,
  { label: string; badgeClass: string; dotClass: string }
> = {
  IN_STOCK: {
    label: 'Còn tồn mang theo',
    badgeClass: 'bg-emerald-50 text-emerald-800 border-emerald-200',
    dotClass: 'bg-emerald-500',
  },
  ISSUED: {
    label: 'Đã giao khách',
    badgeClass: 'bg-blue-50 text-blue-800 border-blue-200',
    dotClass: 'bg-blue-500',
  },
  WARRANTY: {
    label: 'Bảo hành / Lỗi',
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
    dotClass: 'bg-amber-500',
  },
  RETURNED: {
    label: 'Đã hoàn kho',
    badgeClass: 'bg-slate-100 text-slate-700 border-slate-200',
    dotClass: 'bg-slate-400',
  },
};

export const TokenInventoryModal: React.FC<TokenInventoryModalProps> = ({
  open,
  items,
  records,
  readOnly = false,
  onClose,
  onChangeItems,
  onAssignSerialToRecord,
  showToast,
}) => {
  const [statusFilter, setStatusFilter] = useState<'ALL' | TokenInventoryStatus>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [addMode, setAddMode] = useState<'single' | 'batch'>('single');
  const [deviceType, setDeviceType] = useState<TokenDeviceType>('USB_TOKEN');
  const [serialInput, setSerialInput] = useState('');
  const [batchSerialsInput, setBatchSerialsInput] = useState('');
  const [receivedDate, setReceivedDate] = useState(getTodayISODate());
  const [noteInput, setNoteInput] = useState('');
  const [saving, setSaving] = useState(false);

  // QR Scanner for serial input
  const [qrScanOpen, setQrScanOpen] = useState(false);

  // Inline Issue-to-Customer workflow
  const [issuingItemId, setIssuingItemId] = useState<string | null>(null);
  const [issueRecordId, setIssueRecordId] = useState('');
  const [issueCustomerName, setIssueCustomerName] = useState('');
  const [issueTaxId, setIssueTaxId] = useState('');
  const [issueNote, setIssueNote] = useState('');
  const [syncSerialToContract, setSyncSerialToContract] = useState(true);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const stats = useMemo(() => {
    let inStock = 0;
    let issued = 0;
    let warranty = 0;
    let returned = 0;
    items.forEach((it) => {
      if (it.status === 'IN_STOCK') inStock += 1;
      else if (it.status === 'ISSUED') issued += 1;
      else if (it.status === 'WARRANTY') warranty += 1;
      else if (it.status === 'RETURNED') returned += 1;
    });
    return { total: items.length, inStock, issued, warranty, returned };
  }, [items]);

  const sortedRecords = useMemo(() => {
    return [...records]
      .sort((a, b) => (b.contractDate || '').localeCompare(a.contractDate || ''))
      .slice(0, 80);
  }, [records]);

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return [...items]
      .filter((item) => {
        if (statusFilter !== 'ALL' && item.status !== statusFilter) return false;
        if (!q) return true;
        const hay = [
          item.serial,
          DEVICE_TYPE_LABELS[item.deviceType] || item.deviceType,
          item.customerName,
          item.customerTaxId,
          item.note,
          item.receivedDate,
          item.issuedDate,
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        return hay.includes(q);
      })
      .sort((a, b) => {
        // Put IN_STOCK first, then newest updated
        if (a.status === 'IN_STOCK' && b.status !== 'IN_STOCK') return -1;
        if (a.status !== 'IN_STOCK' && b.status === 'IN_STOCK') return 1;
        return (b.updatedAt || '').localeCompare(a.updatedAt || '');
      });
  }, [items, statusFilter, searchQuery]);

  if (!open) return null;

  const commitItems = async (next: TokenInventoryItem[], successMsg?: string) => {
    setSaving(true);
    try {
      await onChangeItems(next);
      if (successMsg) showToast(successMsg, 'success');
    } finally {
      setSaving(false);
    }
  };

  const handleAddTokens = async (e: React.FormEvent) => {
    e.preventDefault();
    if (readOnly || saving) return;

    const rawSerials =
      addMode === 'batch'
        ? batchSerialsInput
            .split(/[\n,;]+/)
            .map((s) => s.trim())
            .filter(Boolean)
        : [serialInput.trim()].filter(Boolean);

    if (rawSerials.length === 0) {
      showToast('Vui lòng nhập hoặc quét mã Serial thiết bị.', 'warning');
      return;
    }

    const existingSerials = new Set(items.map((it) => it.serial.trim().toLowerCase()));
    const nowIso = new Date().toISOString();
    const added: TokenInventoryItem[] = [];
    const skipped: string[] = [];

    for (const s of rawSerials) {
      const key = s.toLowerCase();
      if (existingSerials.has(key)) {
        skipped.push(s);
        continue;
      }
      existingSerials.add(key);
      added.push({
        id: `tok_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        serial: s,
        deviceType,
        status: 'IN_STOCK',
        receivedDate: receivedDate || getTodayISODate(),
        note: noteInput.trim() || undefined,
        updatedAt: nowIso,
      });
    }

    if (added.length === 0) {
      showToast(
        `Serial đã có trong sổ tồn kho (${skipped.join(', ')}).`,
        'warning'
      );
      return;
    }

    await commitItems(
      [...added, ...items],
      `Đã nhập kho ứng ${added.length} thiết bị ${DEVICE_TYPE_LABELS[deviceType]}${
        skipped.length > 0 ? ` (bỏ qua ${skipped.length} mã trùng)` : ''
      }.`
    );
    setSerialInput('');
    setBatchSerialsInput('');
    setNoteInput('');
  };

  const openIssuePanel = (item: TokenInventoryItem) => {
    setIssuingItemId(item.id);
    setIssueRecordId(item.contractId || '');
    setIssueCustomerName(item.customerName || '');
    setIssueTaxId(item.customerTaxId || '');
    setIssueNote(item.note || '');
    setSyncSerialToContract(true);
  };

  const handleConfirmIssue = async (item: TokenInventoryItem) => {
    if (readOnly || saving) return;
    const selectedRec = records.find((r) => r.id === issueRecordId);
    const finalCustomerName = issueCustomerName.trim() || selectedRec?.customerName || '';
    const finalTaxId = issueTaxId.trim() || selectedRec?.taxId || '';

    if (!finalCustomerName && !finalTaxId) {
      showToast('Vui lòng chọn hợp đồng hoặc nhập tên khách hàng nhận thiết bị.', 'warning');
      return;
    }

    const nowIso = new Date().toISOString();
    const next = items.map((it) =>
      it.id === item.id
        ? {
            ...it,
            status: 'ISSUED' as TokenInventoryStatus,
            issuedDate: getTodayISODate(),
            contractId: selectedRec?.id || undefined,
            customerName: finalCustomerName || undefined,
            customerTaxId: finalTaxId || undefined,
            note: issueNote.trim() || it.note,
            updatedAt: nowIso,
          }
        : it
    );

    await commitItems(
      next,
      `Đã ghi nhận giao ${DEVICE_TYPE_LABELS[item.deviceType]} (${item.serial}) cho ${finalCustomerName || finalTaxId}.`
    );

    if (selectedRec && syncSerialToContract && onAssignSerialToRecord) {
      try {
        await onAssignSerialToRecord(selectedRec.id, item.serial);
      } catch {
        // Non-blocking
      }
    }

    setIssuingItemId(null);
  };

  const handleQuickStatusChange = async (
    item: TokenInventoryItem,
    nextStatus: TokenInventoryStatus
  ) => {
    if (readOnly || saving) return;
    const nowIso = new Date().toISOString();
    const next = items.map((it) =>
      it.id === item.id
        ? {
            ...it,
            status: nextStatus,
            ...(nextStatus === 'RETURNED' ? { returnedDate: getTodayISODate() } : {}),
            ...(nextStatus === 'IN_STOCK'
              ? { issuedDate: undefined, returnedDate: undefined }
              : {}),
            updatedAt: nowIso,
          }
        : it
    );
    await commitItems(
      next,
      `Đã chuyển ${item.serial} sang trạng thái "${STATUS_META[nextStatus].label}".`
    );
  };

  const handleDeleteItem = async (item: TokenInventoryItem) => {
    if (readOnly || saving) return;
    const next = items.filter((it) => it.id !== item.id);
    await commitItems(next, `Đã xóa thiết bị ${item.serial} khỏi sổ theo dõi.`);
  };

  const handleExportExcel = () => {
    if (items.length === 0) {
      showToast('Chưa có thiết bị nào để xuất bảng đối soát kho.', 'warning');
      return;
    }
    const rows = items.map((it, idx) => ({
      STT: idx + 1,
      'Loại thiết bị': DEVICE_TYPE_LABELS[it.deviceType] || it.deviceType,
      'Số Serial': it.serial,
      'Trạng thái': STATUS_META[it.status].label,
      'Ngày ứng kho': it.receivedDate ? formatDateVN(it.receivedDate) : '',
      'Ngày giao khách': it.issuedDate ? formatDateVN(it.issuedDate) : '',
      'Ngày hoàn kho': it.returnedDate ? formatDateVN(it.returnedDate) : '',
      'Khách hàng nhận': it.customerName || '',
      'MST / CCCD': it.customerTaxId || '',
      'Ghi chú': it.note || '',
    }));

    const ws = XLSX.utils.json_to_sheet(rows);
    ws['!cols'] = [
      { wch: 5 },
      { wch: 15 },
      { wch: 24 },
      { wch: 18 },
      { wch: 14 },
      { wch: 14 },
      { wch: 14 },
      { wch: 30 },
      { wch: 16 },
      { wch: 28 },
    ];
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'DoiSoatToken');
    const dateStamp = getTodayISODate().replace(/-/g, '');
    XLSX.writeFile(wb, `DoiSoat_TonKho_Token_${dateStamp}.xlsx`);
    showToast(`Đã xuất file Excel đối soát ${items.length} thiết bị.`, 'success');
  };

  const handleCopySerial = async (item: TokenInventoryItem) => {
    if (await copyTextValue(item.serial)) {
      setCopiedId(item.id);
      showToast(`Đã copy Serial: ${item.serial}`, 'success');
      window.setTimeout(() => setCopiedId((cur) => (cur === item.id ? null : cur)), 1500);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[115] bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4"
      onClick={onClose}
    >
      <div
        className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-4xl max-h-[92vh] flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-4 sm:px-5 py-3.5 border-b border-slate-200 flex items-center justify-between gap-3 bg-gradient-to-r from-blue-50/80 via-white to-slate-50">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-[#005aab] text-white flex items-center justify-center shrink-0 shadow-xs">
              <KeyRound className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm sm:text-base font-extrabold text-slate-900 truncate">
                Sổ Tồn Kho USB Token &amp; Thiết Bị Ứng Thị Trường
              </h3>
              <p className="text-[11px] text-slate-500 truncate">
                Theo dõi Serial thiết bị mang theo, gán nhanh vào hợp đồng &amp; xuất bảng đối soát cuối tháng
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={handleExportExcel}
              className="h-8 px-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition"
              title="Xuất Excel đối soát kho USB Token cuối tháng"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Xuất đối soát (.xlsx)</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Đóng"
              className="w-8 h-8 rounded-lg text-slate-500 hover:text-slate-800 hover:bg-slate-100 inline-flex items-center justify-center cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="p-4 sm:p-5 overflow-y-auto space-y-4 flex-1">
          {/* KPI Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            <button
              type="button"
              onClick={() => setStatusFilter('IN_STOCK')}
              className={`p-3 rounded-xl border text-left transition cursor-pointer ${
                statusFilter === 'IN_STOCK'
                  ? 'bg-emerald-50 border-emerald-400 ring-2 ring-emerald-200'
                  : 'bg-white border-slate-200 hover:border-emerald-300'
              }`}
            >
              <div className="text-[11px] font-semibold text-emerald-700">Còn tồn mang theo</div>
              <div className="text-2xl font-extrabold text-emerald-900 tabular-nums mt-0.5">
                {stats.inStock}
              </div>
            </button>

            <button
              type="button"
              onClick={() => setStatusFilter('ISSUED')}
              className={`p-3 rounded-xl border text-left transition cursor-pointer ${
                statusFilter === 'ISSUED'
                  ? 'bg-blue-50 border-blue-400 ring-2 ring-blue-200'
                  : 'bg-white border-slate-200 hover:border-blue-300'
              }`}
            >
              <div className="text-[11px] font-semibold text-blue-700">Đã giao khách</div>
              <div className="text-2xl font-extrabold text-blue-900 tabular-nums mt-0.5">
                {stats.issued}
              </div>
            </button>

            <button
              type="button"
              onClick={() => setStatusFilter('WARRANTY')}
              className={`p-3 rounded-xl border text-left transition cursor-pointer ${
                statusFilter === 'WARRANTY'
                  ? 'bg-amber-50 border-amber-400 ring-2 ring-amber-200'
                  : 'bg-white border-slate-200 hover:border-amber-300'
              }`}
            >
              <div className="text-[11px] font-semibold text-amber-700">Bảo hành / Lỗi</div>
              <div className="text-2xl font-extrabold text-amber-900 tabular-nums mt-0.5">
                {stats.warranty}
              </div>
            </button>

            <button
              type="button"
              onClick={() => setStatusFilter('RETURNED')}
              className={`p-3 rounded-xl border text-left transition cursor-pointer ${
                statusFilter === 'RETURNED'
                  ? 'bg-slate-100 border-slate-400 ring-2 ring-slate-200'
                  : 'bg-white border-slate-200 hover:border-slate-300'
              }`}
            >
              <div className="text-[11px] font-semibold text-slate-600">Đã hoàn kho</div>
              <div className="text-2xl font-extrabold text-slate-900 tabular-nums mt-0.5">
                {stats.returned}
              </div>
            </button>
          </div>

          {/* Quick Add Form */}
          {!readOnly && (
            <form
              onSubmit={(e) => void handleAddTokens(e)}
              className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-xs font-extrabold text-slate-800">
                  <Package className="w-4 h-4 text-[#005aab]" />
                  <span>Nhập thiết bị ứng từ kho</span>
                </div>
                <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5 text-[11px]">
                  <button
                    type="button"
                    onClick={() => setAddMode('single')}
                    className={`px-2.5 py-1 rounded-md font-semibold cursor-pointer transition ${
                      addMode === 'single'
                        ? 'bg-[#005aab] text-white'
                        : 'text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    Nhập lẻ / Quét QR
                  </button>
                  <button
                    type="button"
                    onClick={() => setAddMode('batch')}
                    className={`px-2.5 py-1 rounded-md font-semibold cursor-pointer transition ${
                      addMode === 'batch'
                        ? 'bg-[#005aab] text-white'
                        : 'text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    Ứng lô nhiều Serial
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                <select
                  value={deviceType}
                  onChange={(e) => setDeviceType(e.target.value as TokenDeviceType)}
                  className="sm:col-span-3 h-9 px-2.5 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-800"
                >
                  {DEVICE_TYPE_OPTIONS.map((t) => (
                    <option key={t.value} value={t.value}>
                      {t.label}
                    </option>
                  ))}
                </select>

                {addMode === 'single' ? (
                  <div className="sm:col-span-5 flex items-center gap-1.5">
                    <input
                      type="text"
                      value={serialInput}
                      onChange={(e) => setSerialInput(e.target.value)}
                      placeholder="Nhập hoặc quét Serial USB Token..."
                      className="flex-1 h-9 px-2.5 rounded-lg border border-slate-300 bg-white text-xs font-mono"
                    />
                    <button
                      type="button"
                      onClick={() => setQrScanOpen(true)}
                      className="h-9 px-2.5 rounded-lg bg-blue-50 hover:bg-blue-100 text-[#005aab] border border-blue-200 text-xs font-bold inline-flex items-center gap-1 cursor-pointer shrink-0"
                      title="Quét QR / Mã vạch trên vỏ hộp USB Token"
                    >
                      <QrCode className="w-3.5 h-3.5" />
                      <span>Quét</span>
                    </button>
                  </div>
                ) : (
                  <textarea
                    value={batchSerialsInput}
                    onChange={(e) => setBatchSerialsInput(e.target.value)}
                    rows={2}
                    placeholder="Dán danh sách nhiều Serial (mỗi dòng 1 mã hoặc cách nhau bằng dấu phẩy)..."
                    className="sm:col-span-5 px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-mono"
                  />
                )}

                <input
                  type="date"
                  value={receivedDate}
                  onChange={(e) => setReceivedDate(e.target.value)}
                  className="sm:col-span-2 h-9 px-2 rounded-lg border border-slate-300 bg-white text-xs"
                  title="Ngày ứng thiết bị từ kho"
                />

                <button
                  type="submit"
                  disabled={saving}
                  className="sm:col-span-2 h-9 px-3 rounded-lg bg-[#005aab] hover:bg-[#004687] text-white text-xs font-bold inline-flex items-center justify-center gap-1 cursor-pointer disabled:opacity-60"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Nhập kho</span>
                </button>
              </div>

              <input
                type="text"
                value={noteInput}
                onChange={(e) => setNoteInput(e.target.value)}
                placeholder="Ghi chú tùy chọn (VD: Ứng kho Phòng Bán hàng ngày 15/12, lô Token PKI v5...)"
                className="w-full h-8 px-2.5 rounded-lg border border-slate-200 bg-white text-xs"
              />
            </form>
          )}

          {/* Filter & Search Bar */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1">
              {(
                [
                  { id: 'ALL', label: `Tất cả (${stats.total})` },
                  { id: 'IN_STOCK', label: `Tồn (${stats.inStock})` },
                  { id: 'ISSUED', label: `Đã giao (${stats.issued})` },
                  { id: 'WARRANTY', label: `Bảo hành (${stats.warranty})` },
                  { id: 'RETURNED', label: `Hoàn kho (${stats.returned})` },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setStatusFilter(tab.id)}
                  className={`h-7 px-2.5 rounded-lg text-[11px] font-bold transition cursor-pointer ${
                    statusFilter === tab.id
                      ? 'bg-[#005aab] text-white'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="relative w-full sm:w-64">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Tìm Serial, tên KH, MST..."
                className="w-full h-8 pl-8 pr-2.5 rounded-lg border border-slate-300 bg-white text-xs"
              />
            </div>
          </div>

          {/* Inventory List */}
          {filteredItems.length === 0 ? (
            <div className="p-8 rounded-xl border border-dashed border-slate-300 text-center space-y-1.5 bg-slate-50/50">
              <KeyRound className="w-8 h-8 text-slate-300 mx-auto" />
              <div className="text-xs font-bold text-slate-600">
                {items.length === 0
                  ? 'Chưa có USB Token / thiết bị nào trong sổ theo dõi'
                  : 'Không có thiết bị khớp bộ lọc hiện tại'}
              </div>
              <div className="text-[11px] text-slate-500">
                Nhập Serial hoặc bấm &quot;Quét&quot; mã vạch trên hộp USB Token để theo dõi tồn kho mang đi thị trường.
              </div>
            </div>
          ) : (
            <div className="space-y-2">
              {filteredItems.map((item) => {
                const stMeta = STATUS_META[item.status];
                const isIssuing = issuingItemId === item.id;
                return (
                  <div
                    key={item.id}
                    className="p-3 rounded-xl bg-white border border-slate-200 hover:border-blue-200 transition space-y-2.5 shadow-2xs"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-800 text-[10.5px] font-bold">
                            {DEVICE_TYPE_LABELS[item.deviceType] || item.deviceType}
                          </span>
                          <span className="font-mono text-xs sm:text-sm font-extrabold text-slate-900 select-all">
                            {item.serial}
                          </span>
                          <button
                            type="button"
                            onClick={() => void handleCopySerial(item)}
                            className="p-1 rounded text-slate-400 hover:text-[#005aab] hover:bg-blue-50 cursor-pointer"
                            title="Copy Serial"
                          >
                            {copiedId === item.id ? (
                              <Check className="w-3.5 h-3.5 text-emerald-600" />
                            ) : (
                              <Copy className="w-3.5 h-3.5" />
                            )}
                          </button>
                          <span
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[10.5px] font-bold ${stMeta.badgeClass}`}
                          >
                            <span className={`w-1.5 h-1.5 rounded-full ${stMeta.dotClass}`} />
                            {stMeta.label}
                          </span>
                        </div>

                        <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-slate-500">
                          <span>Ứng kho: {formatDateVN(item.receivedDate)}</span>
                          {item.issuedDate && (
                            <span className="text-blue-700 font-semibold">
                              Giao ngày: {formatDateVN(item.issuedDate)}
                            </span>
                          )}
                          {item.customerName && (
                            <span className="text-slate-800 font-bold">
                              KH: {item.customerName}
                              {item.customerTaxId ? ` (${item.customerTaxId})` : ''}
                            </span>
                          )}
                          {item.returnedDate && (
                            <span>Hoàn kho: {formatDateVN(item.returnedDate)}</span>
                          )}
                        </div>
                        {item.note && (
                          <div className="text-[11px] text-slate-500 italic">
                            Ghi chú: {item.note}
                          </div>
                        )}
                      </div>

                      {!readOnly && (
                        <div className="flex flex-wrap items-center gap-1 shrink-0">
                          {item.status === 'IN_STOCK' && (
                            <button
                              type="button"
                              onClick={() => openIssuePanel(item)}
                              className="h-7 px-2.5 rounded-lg bg-[#005aab] hover:bg-[#004687] text-white text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                            >
                              <Send className="w-3 h-3" />
                              <span>Giao khách</span>
                            </button>
                          )}
                          {item.status !== 'WARRANTY' && (
                            <button
                              type="button"
                              onClick={() => void handleQuickStatusChange(item, 'WARRANTY')}
                              className="h-7 px-2 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                              title="Đánh dấu bảo hành / lỗi"
                            >
                              <ShieldAlert className="w-3 h-3" />
                              <span>Bảo hành</span>
                            </button>
                          )}
                          {item.status !== 'RETURNED' && (
                            <button
                              type="button"
                              onClick={() => void handleQuickStatusChange(item, 'RETURNED')}
                              className="h-7 px-2 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                              title="Hoàn trả thiết bị về kho"
                            >
                              <RotateCcw className="w-3 h-3" />
                              <span>Trả kho</span>
                            </button>
                          )}
                          {item.status !== 'IN_STOCK' && (
                            <button
                              type="button"
                              onClick={() => void handleQuickStatusChange(item, 'IN_STOCK')}
                              className="h-7 px-2 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                              title="Đưa lại về tồn mang theo"
                            >
                              <CheckCircle2 className="w-3 h-3" />
                              <span>Về tồn</span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => void handleDeleteItem(item)}
                            className="w-7 h-7 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 inline-flex items-center justify-center cursor-pointer"
                            title="Xóa khỏi sổ"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      )}
                    </div>

                    {/* Inline Issue-to-Customer Drawer */}
                    {isIssuing && (
                      <div className="p-3 rounded-xl bg-blue-50/75 border border-blue-200 space-y-2">
                        <div className="text-[11px] font-bold text-blue-900">
                          Gán Serial <span className="font-mono">{item.serial}</span> cho khách hàng / hợp đồng:
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                          <select
                            value={issueRecordId}
                            onChange={(e) => {
                              const recId = e.target.value;
                              setIssueRecordId(recId);
                              const rec = records.find((r) => r.id === recId);
                              if (rec) {
                                setIssueCustomerName(rec.customerName || '');
                                setIssueTaxId(rec.taxId || '');
                              }
                            }}
                            className="sm:col-span-5 h-8 px-2 rounded-lg border border-blue-200 bg-white text-xs"
                          >
                            <option value="">-- Chọn nhanh hợp đồng gần đây --</option>
                            {sortedRecords.map((r) => (
                              <option key={r.id} value={r.id}>
                                {r.customerName} {r.taxId ? `(${r.taxId})` : ''} · {r.service}
                              </option>
                            ))}
                          </select>
                          <input
                            type="text"
                            value={issueCustomerName}
                            onChange={(e) => setIssueCustomerName(e.target.value)}
                            placeholder="Tên khách hàng nhận..."
                            className="sm:col-span-4 h-8 px-2.5 rounded-lg border border-blue-200 bg-white text-xs"
                          />
                          <input
                            type="text"
                            value={issueTaxId}
                            onChange={(e) => setIssueTaxId(e.target.value)}
                            placeholder="MST / CCCD..."
                            className="sm:col-span-3 h-8 px-2.5 rounded-lg border border-blue-200 bg-white text-xs font-mono"
                          />
                        </div>
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <label className="inline-flex items-center gap-1.5 text-[11px] text-blue-900 font-medium cursor-pointer select-none">
                            <input
                              type="checkbox"
                              checked={syncSerialToContract}
                              onChange={(e) => setSyncSerialToContract(e.target.checked)}
                              disabled={!issueRecordId}
                              className="rounded border-blue-300"
                            />
                            <span>Tự ghi Serial này vào hợp đồng đã chọn</span>
                          </label>
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => void handleConfirmIssue(item)}
                              disabled={saving}
                              className="h-7 px-3 rounded-lg bg-[#005aab] hover:bg-[#004687] text-white text-[11px] font-bold cursor-pointer disabled:opacity-60"
                            >
                              Xác nhận giao khách
                            </button>
                            <button
                              type="button"
                              onClick={() => setIssuingItemId(null)}
                              className="h-7 px-2.5 rounded-lg bg-white border border-slate-300 text-slate-600 text-[11px] font-semibold cursor-pointer"
                            >
                              Hủy
                            </button>
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* QR / Barcode Scanner for Token Serial */}
      <QrMultiScanModal
        open={qrScanOpen}
        title="Quét QR / Mã vạch USB Token"
        subtitle="Đưa camera vào mã vạch / QR trên hộp hoặc thân USB Token để lấy nhanh số Serial"
        onClose={() => setQrScanOpen(false)}
        onDecoded={(res) => {
          const picked = (res.serialCandidate || res.raw || '').trim();
          if (picked) {
            if (addMode === 'batch') {
              setBatchSerialsInput((prev) => (prev.trim() ? `${prev.trim()}\n${picked}` : picked));
            } else {
              setSerialInput(picked);
            }
            showToast(`Đã quét Serial: ${picked}`, 'success');
          }
          setQrScanOpen(false);
        }}
      />
    </div>
  );
};
