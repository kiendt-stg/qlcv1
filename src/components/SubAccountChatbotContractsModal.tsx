import React, { useMemo, useState } from 'react';
import {
  Ban,
  Bot,
  CheckCircle2,
  Clock,
  FileSignature,
  Loader2,
  PlusCircle,
  RefreshCw,
  RotateCcw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { TelegramInboxItem } from '../utils/telegramBotApi';
import { formatVND } from '../utils/formatters';

type ChatbotStatusFilter = 'ALL' | 'NEW' | 'LINKED' | 'REJECTED' | 'DELETED';

interface SubAccountChatbotContractsModalProps {
  isOpen: boolean;
  onClose: () => void;
  username: string;
  items: TelegramInboxItem[];
  loading: boolean;
  busyItemId: string;
  inProgressNotes: Record<string, string>;
  onRefresh: () => Promise<void> | void;
  onActionItem: (
    item: TelegramInboxItem,
    mode: 'saveWord' | 'modal' | 'complete' | 'delete' | 'reject' | 'restore',
    reasonText?: string
  ) => Promise<void> | void;
}

const QUICK_REJECT_REASONS = [
  'Khách tạm hoãn / đổi ý',
  'Sai thông tin dịch vụ / gói cước',
  'Hợp đồng đã tạo trước đó',
];

function formatDateTimeVN(iso?: string): string {
  if (!iso) return '—';
  try {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '—';
    const hh = String(d.getHours()).padStart(2, '0');
    const mm = String(d.getMinutes()).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    const mo = String(d.getMonth() + 1).padStart(2, '0');
    const yyyy = d.getFullYear();
    return `${hh}:${mm} ${dd}/${mo}/${yyyy}`;
  } catch {
    return '—';
  }
}

function getNormalizedCategory(item: TelegramInboxItem): 'NEW' | 'LINKED' | 'REJECTED' | 'DELETED' {
  if (item.status === 'LINKED') return 'LINKED';
  if (item.status === 'REJECTED') return 'REJECTED';
  if (item.status === 'DELETED' || item.status === 'IGNORED') return 'DELETED';
  return 'NEW';
}

export const SubAccountChatbotContractsModal: React.FC<
  SubAccountChatbotContractsModalProps
> = ({
  isOpen,
  onClose,
  username,
  items,
  loading,
  busyItemId,
  inProgressNotes,
  onRefresh,
  onActionItem,
}) => {
  const [statusFilter, setStatusFilter] = useState<ChatbotStatusFilter>('ALL');
  const [searchText, setSearchText] = useState('');
  const [rejectingId, setRejectingId] = useState('');
  const [rejectReason, setRejectReason] = useState('');

  const stats = useMemo(() => {
    let pending = 0;
    let completed = 0;
    let rejected = 0;
    let deleted = 0;
    let pendingFee = 0;
    let completedFee = 0;

    for (const it of items) {
      const cat = getNormalizedCategory(it);
      const fee = Math.max(0, Number(it.parsed?.feePreTax) || 0);
      if (cat === 'NEW') {
        pending += 1;
        pendingFee += fee;
      } else if (cat === 'LINKED') {
        completed += 1;
        completedFee += fee;
      } else if (cat === 'REJECTED') {
        rejected += 1;
      } else {
        deleted += 1;
      }
    }
    return {
      total: items.length,
      pending,
      completed,
      rejected,
      deleted,
      pendingFee,
      completedFee,
    };
  }, [items]);

  const filteredItems = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    return items
      .filter((it) => {
        if (statusFilter !== 'ALL' && getNormalizedCategory(it) !== statusFilter) {
          return false;
        }
        if (!q) return true;
        const haystack = [
          it.parsed?.customerName,
          it.taxLookup?.customerName,
          it.parsed?.taxId,
          it.parsed?.serviceName,
          ...(it.parsed?.services || []),
          it.parsed?.packageName,
          it.parsed?.summaryNote,
          it.rawText,
          it.dismissedReason,
          it.linkedContractNote,
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        return haystack.includes(q);
      })
      .sort((a, b) => {
        // Pending items first, then newest receivedAt
        const aPending = getNormalizedCategory(a) === 'NEW' ? 0 : 1;
        const bPending = getNormalizedCategory(b) === 'NEW' ? 0 : 1;
        if (aPending !== bPending) return aPending - bPending;
        return String(b.receivedAt || '').localeCompare(String(a.receivedAt || ''));
      });
  }, [items, statusFilter, searchText]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-[1px] p-2 sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-4xl max-h-[92vh] rounded-2xl border border-slate-200 bg-white shadow-2xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="shrink-0 px-4 sm:px-5 py-3.5 border-b border-slate-200 bg-gradient-to-r from-[#005aab] to-[#0074cc] text-white flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-white/15 border border-white/25 flex items-center justify-center shrink-0">
              <Bot className="w-5 h-5 text-white" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm sm:text-base font-bold truncate">
                Hợp đồng từ ChatBot
              </h2>
              <p className="text-[11px] text-sky-100 truncate">
                Thống kê &amp; xử lý các yêu cầu hợp đồng gửi riêng cho tài khoản @{username}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              disabled={loading}
              onClick={() => void onRefresh()}
              title="Làm mới danh sách"
              className="h-8 px-2.5 rounded-lg bg-white/15 hover:bg-white/25 border border-white/20 text-xs font-semibold text-white inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span className="hidden sm:inline">Làm mới</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Đóng"
              className="w-8 h-8 rounded-lg bg-white/10 hover:bg-white/20 flex items-center justify-center text-white cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* KPI Stats Strip */}
        <div className="shrink-0 px-4 sm:px-5 py-3 bg-slate-50 border-b border-slate-200 space-y-2.5">
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
            <button
              type="button"
              onClick={() => setStatusFilter('ALL')}
              className={`rounded-xl border p-2.5 text-left transition cursor-pointer ${
                statusFilter === 'ALL'
                  ? 'border-[#005aab] bg-blue-50/70 ring-1 ring-[#005aab]/30'
                  : 'border-slate-200 bg-white hover:bg-slate-50'
              }`}
            >
              <div className="text-[11px] font-semibold text-slate-500">Tổng yêu cầu</div>
              <div className="text-lg font-extrabold text-slate-900 tabular-nums mt-0.5">
                {stats.total}
              </div>
              <div className="text-[10px] text-slate-500 truncate">Tất cả trạng thái</div>
            </button>

            <button
              type="button"
              onClick={() => setStatusFilter('NEW')}
              className={`rounded-xl border p-2.5 text-left transition cursor-pointer ${
                statusFilter === 'NEW'
                  ? 'border-sky-500 bg-sky-50 ring-1 ring-sky-400/40'
                  : 'border-slate-200 bg-white hover:bg-sky-50/40'
              }`}
            >
              <div className="flex items-center gap-1 text-[11px] font-semibold text-sky-700">
                <Clock className="w-3 h-3" />
                <span>Chưa hoàn tất</span>
              </div>
              <div className="text-lg font-extrabold text-sky-700 tabular-nums mt-0.5">
                {stats.pending}
              </div>
              <div className="text-[10px] text-slate-500 truncate tabular-nums">
                {stats.pendingFee > 0 ? formatVND(stats.pendingFee) : 'Đang chờ xử lý'}
              </div>
            </button>

            <button
              type="button"
              onClick={() => setStatusFilter('LINKED')}
              className={`rounded-xl border p-2.5 text-left transition cursor-pointer ${
                statusFilter === 'LINKED'
                  ? 'border-emerald-500 bg-emerald-50 ring-1 ring-emerald-400/40'
                  : 'border-slate-200 bg-white hover:bg-emerald-50/40'
              }`}
            >
              <div className="flex items-center gap-1 text-[11px] font-semibold text-emerald-700">
                <CheckCircle2 className="w-3 h-3" />
                <span>Đã hoàn thiện</span>
              </div>
              <div className="text-lg font-extrabold text-emerald-700 tabular-nums mt-0.5">
                {stats.completed}
              </div>
              <div className="text-[10px] text-slate-500 truncate tabular-nums">
                {stats.completedFee > 0 ? formatVND(stats.completedFee) : 'Đã xác nhận xong'}
              </div>
            </button>

            <button
              type="button"
              onClick={() => setStatusFilter('REJECTED')}
              className={`rounded-xl border p-2.5 text-left transition cursor-pointer ${
                statusFilter === 'REJECTED'
                  ? 'border-amber-500 bg-amber-50 ring-1 ring-amber-400/40'
                  : 'border-slate-200 bg-white hover:bg-amber-50/40'
              }`}
            >
              <div className="flex items-center gap-1 text-[11px] font-semibold text-amber-700">
                <Ban className="w-3 h-3" />
                <span>Đã từ chối</span>
              </div>
              <div className="text-lg font-extrabold text-amber-700 tabular-nums mt-0.5">
                {stats.rejected}
              </div>
              <div className="text-[10px] text-slate-500 truncate">Có lý do báo bot</div>
            </button>

            <button
              type="button"
              onClick={() => setStatusFilter('DELETED')}
              className={`col-span-2 sm:col-span-1 rounded-xl border p-2.5 text-left transition cursor-pointer ${
                statusFilter === 'DELETED'
                  ? 'border-rose-500 bg-rose-50 ring-1 ring-rose-400/40'
                  : 'border-slate-200 bg-white hover:bg-rose-50/40'
              }`}
            >
              <div className="flex items-center gap-1 text-[11px] font-semibold text-rose-700">
                <Trash2 className="w-3 h-3" />
                <span>Đã xóa</span>
              </div>
              <div className="text-lg font-extrabold text-rose-700 tabular-nums mt-0.5">
                {stats.deleted}
              </div>
              <div className="text-[10px] text-slate-500 truncate">Đã gỡ khỏi chờ xử lý</div>
            </button>
          </div>

          {/* Search Bar */}
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
            <div className="relative flex-1">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchText}
                onChange={(e) => setSearchText(e.target.value)}
                placeholder="Tìm theo tên khách hàng, MST, dịch vụ, gói cước hoặc lý do từ chối..."
                className="w-full h-9 pl-8 pr-8 rounded-lg border border-slate-200 bg-white text-xs text-slate-800 focus:outline-none focus:border-[#005aab]"
              />
              {searchText && (
                <button
                  type="button"
                  onClick={() => setSearchText('')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
            <div className="text-[11px] text-slate-500 font-medium shrink-0 self-end sm:self-center">
              Hiển thị <strong className="text-slate-800">{filteredItems.length}</strong> /{' '}
              {items.length} mục
            </div>
          </div>
        </div>

        {/* List Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-2.5 bg-slate-50/40">
          {filteredItems.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-300 bg-white py-12 px-4 text-center space-y-2">
              <div className="w-11 h-11 rounded-xl bg-slate-100 text-slate-400 flex items-center justify-center mx-auto">
                <Bot className="w-5 h-5" />
              </div>
              <p className="text-sm font-bold text-slate-700">
                {items.length === 0
                  ? 'Chưa có yêu cầu hợp đồng nào gửi từ ChatBot'
                  : 'Không có mục nào khớp bộ lọc hiện tại'}
              </p>
              <p className="text-xs text-slate-500 max-w-md mx-auto">
                Khi có tin nhắn gọi đúng tên tài khoản <strong>@{username}</strong> trên ChatBot để
                tạo hợp đồng, hệ thống sẽ tự động ghi nhận và thống kê chi tiết tại đây.
              </p>
            </div>
          ) : (
            filteredItems.map((item) => {
              const cat = getNormalizedCategory(item);
              const custName =
                item.parsed?.customerName ||
                item.taxLookup?.customerName ||
                item.parsed?.taxId ||
                'Khách hàng mới';
              const taxId = item.parsed?.taxId || item.taxLookup?.taxId || '';
              const svcLabel =
                (Array.isArray(item.parsed?.services) && item.parsed.services.length > 0
                  ? item.parsed.services.join(', ')
                  : item.parsed?.serviceName) || 'Dịch vụ VNPT';
              const regLabel = item.parsed?.registrationType === 'RENEW' ? 'Gia hạn' : 'Cấp mới';
              const busy = busyItemId === item.id;
              const isRejectOpen = rejectingId === item.id;
              const progressNote = inProgressNotes[item.id] || '';

              const statusBadge =
                cat === 'NEW'
                  ? {
                      label: 'Chưa hoàn tất',
                      cls: 'bg-sky-50 border-sky-200 text-sky-700',
                    }
                  : cat === 'LINKED'
                    ? {
                        label: 'Đã hoàn thiện',
                        cls: 'bg-emerald-50 border-emerald-200 text-emerald-700',
                      }
                    : cat === 'REJECTED'
                      ? {
                          label: 'Đã từ chối',
                          cls: 'bg-amber-50 border-amber-200 text-amber-800',
                        }
                      : {
                          label: 'Đã xóa',
                          cls: 'bg-rose-50 border-rose-200 text-rose-700',
                        };

              return (
                <div
                  key={item.id}
                  className={`rounded-xl border bg-white p-3.5 space-y-2.5 shadow-2xs ${
                    cat === 'NEW' ? 'border-blue-200' : 'border-slate-200'
                  }`}
                >
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span
                          className={`px-2 py-0.5 rounded border text-[11px] font-bold ${statusBadge.cls}`}
                        >
                          {statusBadge.label}
                        </span>
                        <span className="text-sm font-bold text-slate-900 break-words">
                          {custName}
                        </span>
                        {taxId && (
                          <span className="font-mono text-[11px] text-slate-500 bg-slate-100 px-1.5 py-0.5 rounded">
                            MST: {taxId}
                          </span>
                        )}
                        {progressNote && cat === 'NEW' && (
                          <span className="px-1.5 py-0.5 rounded bg-sky-50 border border-sky-200 text-[10px] font-semibold text-[#005aab]">
                            {progressNote}
                          </span>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-slate-600">
                        <span className="font-semibold text-[#005aab]">
                          {svcLabel} ({regLabel})
                        </span>
                        {item.parsed?.packageName && (
                          <span>• Gói: {item.parsed.packageName}</span>
                        )}
                        {item.parsed?.feePreTax > 0 && (
                          <span className="font-bold text-emerald-700 tabular-nums">
                            • {formatVND(item.parsed.feePreTax)}
                          </span>
                        )}
                        <span className="text-[11px] text-slate-400">
                          • Nhận lúc {formatDateTimeVN(item.receivedAt)}
                        </span>
                      </div>

                      {item.rawText && (
                        <p className="text-[11px] text-slate-500 line-clamp-2">
                          Nội dung gốc: {item.rawText}
                        </p>
                      )}

                      {cat === 'REJECTED' && (item.dismissedReason || item.linkedContractNote) && (
                        <div className="rounded-lg bg-amber-50 border border-amber-200 px-2.5 py-1.5 text-[11px] text-amber-900">
                          <strong>Lý do từ chối:</strong>{' '}
                          {item.dismissedReason || item.linkedContractNote}
                          {item.dismissedAt && (
                            <span className="text-amber-700/80 ml-1.5">
                              ({formatDateTimeVN(item.dismissedAt)})
                            </span>
                          )}
                        </div>
                      )}

                      {cat === 'DELETED' && (
                        <div className="rounded-lg bg-rose-50/70 border border-rose-200 px-2.5 py-1.5 text-[11px] text-rose-800">
                          <strong>Đã xóa:</strong>{' '}
                          {item.dismissedReason || item.linkedContractNote || 'Xóa trực tiếp trên web'}
                          {item.dismissedAt && (
                            <span className="text-rose-600/80 ml-1.5">
                              ({formatDateTimeVN(item.dismissedAt)})
                            </span>
                          )}
                        </div>
                      )}

                      {cat === 'LINKED' && (
                        <div className="text-[11px] text-emerald-700">
                          ✓ {item.linkedContractNote || 'Đã xác nhận hoàn thiện'}
                          {item.linkedAt && ` • ${formatDateTimeVN(item.linkedAt)}`}
                        </div>
                      )}
                    </div>

                    {/* Action Buttons */}
                    <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                      {cat === 'NEW' ? (
                        <>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void onActionItem(item, 'saveWord')}
                            className="h-7 px-2.5 rounded-md btn-primary-vnpt text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                          >
                            {busy ? (
                              <Loader2 className="w-3 h-3 animate-spin" />
                            ) : (
                              <FileSignature className="w-3 h-3" />
                            )}
                            <span>Tạo &amp; Xuất Word</span>
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => {
                              onClose();
                              void onActionItem(item, 'modal');
                            }}
                            className="h-7 px-2.5 rounded-md bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                          >
                            <PlusCircle className="w-3 h-3" />
                            <span>{progressNote ? 'Mở lại form' : 'Mở form'}</span>
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void onActionItem(item, 'complete')}
                            className="h-7 px-2.5 rounded-md border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                          >
                            <CheckCircle2 className="w-3 h-3" />
                            <span>Đã hoàn thành</span>
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => {
                              if (isRejectOpen) {
                                setRejectingId('');
                                setRejectReason('');
                              } else {
                                setRejectingId(item.id);
                                setRejectReason('');
                              }
                            }}
                            className={`h-7 px-2.5 rounded-md border text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50 ${
                              isRejectOpen
                                ? 'border-amber-400 bg-amber-100 text-amber-800'
                                : 'border-amber-200 bg-amber-50 hover:bg-amber-100 text-amber-700'
                            }`}
                          >
                            <Ban className="w-3 h-3" />
                            <span>Từ chối</span>
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void onActionItem(item, 'delete')}
                            className="h-7 px-2 rounded-md border border-red-200 bg-red-50 hover:bg-red-100 text-red-600 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                          >
                            <Trash2 className="w-3 h-3" />
                            <span>Xóa</span>
                          </button>
                        </>
                      ) : (
                        <>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => {
                              onClose();
                              void onActionItem(item, 'modal');
                            }}
                            className="h-7 px-2.5 rounded-md bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                          >
                            <PlusCircle className="w-3 h-3" />
                            <span>Mở form</span>
                          </button>
                          {cat !== 'LINKED' && (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void onActionItem(item, 'restore')}
                              className="h-7 px-2.5 rounded-md border border-blue-200 bg-blue-50 hover:bg-blue-100 text-[#005aab] text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                            >
                              {busy ? (
                                <Loader2 className="w-3 h-3 animate-spin" />
                              ) : (
                                <RotateCcw className="w-3 h-3" />
                              )}
                              <span>Khôi phục</span>
                            </button>
                          )}
                        </>
                      )}
                    </div>
                  </div>

                  {/* Inline Reject Reason Input */}
                  {cat === 'NEW' && isRejectOpen && (
                    <div className="pt-2 border-t border-amber-100 space-y-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-[11px] font-semibold text-amber-800">
                          Chọn nhanh lý do:
                        </span>
                        {QUICK_REJECT_REASONS.map((preset) => (
                          <button
                            key={preset}
                            type="button"
                            disabled={busy}
                            onClick={() => setRejectReason(preset)}
                            className="px-2 py-0.5 rounded bg-amber-50 hover:bg-amber-100 border border-amber-200 text-[11px] text-amber-800 cursor-pointer"
                          >
                            {preset}
                          </button>
                        ))}
                      </div>
                      <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-1.5">
                        <input
                          type="text"
                          value={rejectReason}
                          disabled={busy}
                          maxLength={300}
                          onChange={(e) => setRejectReason(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' && rejectReason.trim()) {
                              e.preventDefault();
                              void Promise.resolve(
                                onActionItem(item, 'reject', rejectReason)
                              ).then(() => {
                                setRejectingId('');
                                setRejectReason('');
                              });
                            }
                          }}
                          placeholder="Nhập lý do từ chối (sẽ ghi nhận và báo ngay về Bot Telegram)..."
                          className="flex-1 h-8 px-2.5 rounded-md border border-slate-300 bg-white text-xs text-slate-800 focus:outline-none focus:border-amber-500"
                        />
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            disabled={busy || !rejectReason.trim()}
                            onClick={() =>
                              void Promise.resolve(
                                onActionItem(item, 'reject', rejectReason)
                              ).then(() => {
                                setRejectingId('');
                                setRejectReason('');
                              })
                            }
                            className="h-8 px-3 rounded-md bg-amber-600 hover:bg-amber-700 text-white text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                          >
                            {busy ? (
                              <Loader2 className="w-3 h-3 animate-spin" />
                            ) : (
                              <Ban className="w-3 h-3" />
                            )}
                            <span>Xác nhận từ chối &amp; Báo bot</span>
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => {
                              setRejectingId('');
                              setRejectReason('');
                            }}
                            className="h-8 px-2.5 rounded-md border border-slate-200 hover:bg-slate-100 text-slate-600 text-[11px] font-medium cursor-pointer"
                          >
                            Hủy
                          </button>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};
