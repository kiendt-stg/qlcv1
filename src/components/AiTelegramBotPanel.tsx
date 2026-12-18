import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  BarChart3,
  Bell,
  Bot,
  Building2,
  CheckCircle2,
  Code2,
  Copy,
  Database,
  ExternalLink,
  Eye,
  FileImage,
  FilePlus2,
  FileSignature,
  FileText,
  KeyRound,
  LayoutGrid,
  Link2,
  Loader2,
  MessageSquare,
  Mic,
  Pencil,
  Plus,
  QrCode,
  Receipt,
  RefreshCw,
  Search,
  Send,
  ShieldCheck,
  Sparkles,
  Trash2,
  Unlink,
  UserCheck,
  UserPlus,
  Wand2,
  X,
} from 'lucide-react';
import {
  ContractRecord,
  CustomerDirectoryItem,
  PairedTelegramChatEntry,
  ToastType,
} from '../types';
import { formatVND } from '../utils/formatters';
import { QuoteTemplateMeta } from '../utils/quoteStore';
import {
  TelegramBotStatus,
  TelegramCustomPreset,
  TelegramInboxItem,
  TelegramPresetQuestion,
  assignPairedTelegramChatOwner,
  configureTelegramWebhook,
  deleteTelegramCustomPreset,
  deleteTelegramInboxItem,
  fetchTelegramBotStatus,
  fetchTelegramInbox,
  generateTelegramPairingCode,
  pushTelegramCatalogContext,
  removePairedTelegramChat,
  restorePairedTelegramChats,
  saveTelegramCustomPreset,
  sendTelegramPresetOrQuestion,
  syncTelegramInboxNow,
  testTelegramCustomPreset,
  updateTelegramDigestConfig,
  updateTelegramInboxStatus,
  updateTelegramPeriodicReportConfig,
} from '../utils/telegramBotApi';

interface AiTelegramBotPanelProps {
  isAdminUser?: boolean;
  availableMembers?: Array<{ username: string; displayName: string }>;
  ownerUsername?: string;
  ownerDisplayName?: string;
  records?: ContractRecord[];
  monthlyTarget?: number;
  selectedPeriod?: string;
  services: string[];
  quotes: QuoteTemplateMeta[];
  customerDirectory: CustomerDirectoryItem[];
  initialSelectedItemId?: string;
  savedPairedChats?: PairedTelegramChatEntry[];
  onSavePairedChats?: (chats: PairedTelegramChatEntry[]) => Promise<void> | void;
  onLinkToZaloDraft?: (
    item: TelegramInboxItem,
    matchedCustomer: CustomerDirectoryItem | null
  ) => void;
  onCreateWorkFromTelegram?: (
    item: TelegramInboxItem,
    matchedCustomer: CustomerDirectoryItem | null,
    options: { openFullModal: boolean; openWordExportAfterSave: boolean }
  ) => Promise<void> | void;
  onExportDraftFromTelegram?: (
    item: TelegramInboxItem,
    matchedCustomer: CustomerDirectoryItem | null
  ) => Promise<void> | void;
  showToast: (msg: string, type?: ToastType) => void;
}

function normalizeTaxCompare(val?: string): string {
  return String(val || '')
    .replace(/^mst[:\s]*/i, '')
    .replace(/[\s-]+/g, '')
    .trim()
    .toLowerCase();
}

function formatTimeShort(iso: string): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleString('vi-VN', {
    hour: '2-digit',
    minute: '2-digit',
    day: '2-digit',
    month: '2-digit',
  });
}

function sourceKindLabel(kind: TelegramInboxItem['sourceKind']): string {
  switch (kind) {
    case 'PHOTO':
      return 'Ảnh chụp';
    case 'PDF':
      return 'Tệp PDF';
    case 'DOCX':
      return 'Tệp Word';
    case 'TEXT_FILE':
      return 'Tệp văn bản';
    default:
      return 'Tin nhắn';
  }
}

export const AiTelegramBotPanel: React.FC<AiTelegramBotPanelProps> = ({
  isAdminUser = false,
  availableMembers = [],
  ownerUsername = '',
  ownerDisplayName = '',
  records = [],
  monthlyTarget = 0,
  selectedPeriod = 'ALL',
  services,
  quotes,
  customerDirectory,
  initialSelectedItemId,
  savedPairedChats = [],
  onSavePairedChats,
  onLinkToZaloDraft,
  onCreateWorkFromTelegram,
  onExportDraftFromTelegram,
  showToast,
}) => {
  const [status, setStatus] = useState<TelegramBotStatus | null>(null);
  const [statusLoading, setStatusLoading] = useState(true);
  const [items, setItems] = useState<TelegramInboxItem[]>([]);
  const [inboxLoading, setInboxLoading] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [pairingBusy, setPairingBusy] = useState(false);
  const [webhookBusy, setWebhookBusy] = useState(false);
  const [syncingProject, setSyncingProject] = useState(false);
  const [sendingPresetId, setSendingPresetId] = useState('');
  const [customQuestion, setCustomQuestion] = useState('');
  const [presetCategoryFilter, setPresetCategoryFilter] = useState<
    'ALL' | TelegramPresetQuestion['category']
  >('ALL');
  const [creatingId, setCreatingId] = useState('');
  const [digestBusy, setDigestBusy] = useState(false);
  const [digestTimeInput, setDigestTimeInput] = useState('08:00');
  const [periodicBusy, setPeriodicBusy] = useState(false);
  const [periodicActionBusy, setPeriodicActionBusy] = useState('');
  const [periodicTimeInput, setPeriodicTimeInput] = useState('17:00');
  const [periodicPreview, setPeriodicPreview] = useState<{
    title: string;
    text: string;
  } | null>(null);
  const [filterStatus, setFilterStatus] = useState<'ALL' | 'NEW' | 'LINKED'>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedId, setSelectedId] = useState<string>(initialSelectedItemId || '');
  const [assigningChatId, setAssigningChatId] = useState('');

  // Admin custom default questions & variable templates
  const [customEditorOpen, setCustomEditorOpen] = useState(false);
  const [editingCustomId, setEditingCustomId] = useState<string | null>(null);
  const [customTrigger, setCustomTrigger] = useState('');
  const [customLabel, setCustomLabel] = useState('');
  const [customDescription, setCustomDescription] = useState('');
  const [customTemplate, setCustomTemplate] = useState('');
  const [customDefaultOwner, setCustomDefaultOwner] = useState('kiendt.stg');
  const [customEnabled, setCustomEnabled] = useState(true);
  const [savingCustomPreset, setSavingCustomPreset] = useState(false);
  const [deletingCustomId, setDeletingCustomId] = useState('');
  const [testingCustomId, setTestingCustomId] = useState('');
  const [customTestQueryById, setCustomTestQueryById] = useState<Record<string, string>>({});
  const [customPreview, setCustomPreview] = useState<{
    presetLabel: string;
    trigger: string;
    ownerUsername: string;
    text: string;
  } | null>(null);

  const loadAll = useCallback(async (forceStatusRefresh = false) => {
    if (!isAdminUser) {
      setStatusLoading(false);
      setInboxLoading(false);
      return;
    }
    try {
      let [st, list] = await Promise.all([
        fetchTelegramBotStatus(forceStatusRefresh),
        fetchTelegramInbox().catch(() => [] as TelegramInboxItem[]),
      ]);

      // Restore any saved paired chats from Firestore if the server restarted
      if (st.configured && savedPairedChats.length > 0) {
        const missingOnServer = savedPairedChats.some(
          (saved) => !st.pairedChats.some((srv) => srv.chatId === saved.chatId)
        );
        if (missingOnServer) {
          const restored = await restorePairedTelegramChats(
            savedPairedChats,
            ownerUsername
          ).catch(() => st.pairedChats);
          st = { ...st, pairedChats: restored };
        }
      }

      // Persist newly paired chats from server into Firestore for long-term use
      if (onSavePairedChats && st.pairedChats.length > 0) {
        const missingInAccount = st.pairedChats.some(
          (srv) => !savedPairedChats.some((saved) => saved.chatId === srv.chatId)
        );
        if (missingInAccount) {
          const mergedMap = new Map<string, PairedTelegramChatEntry>();
          savedPairedChats.forEach((c) => mergedMap.set(c.chatId, c));
          st.pairedChats.forEach((c) => mergedMap.set(c.chatId, c));
          void onSavePairedChats(Array.from(mergedMap.values()));
        }
      }

      setStatus(st);
      if (st.morningDigest) {
        setDigestTimeInput(
          `${String(st.morningDigest.hourVN).padStart(2, '0')}:${String(
            st.morningDigest.minuteVN
          ).padStart(2, '0')}`
        );
      }
      if (st.periodicReport) {
        setPeriodicTimeInput(
          `${String(st.periodicReport.hourVN).padStart(2, '0')}:${String(
            st.periodicReport.minuteVN
          ).padStart(2, '0')}`
        );
      }
      setItems(list);
      setSelectedId((prev) => {
        if (initialSelectedItemId && list.some((it) => it.id === initialSelectedItemId)) {
          return initialSelectedItemId;
        }
        if (prev && list.some((it) => it.id === prev)) return prev;
        return list.find((it) => it.status === 'NEW')?.id || list[0]?.id || '';
      });
    } catch (err: unknown) {
      showToast(
        err instanceof Error ? err.message : 'Không thể tải trạng thái Bot Telegram.',
        'error'
      );
    } finally {
      setStatusLoading(false);
      setInboxLoading(false);
    }
  }, [isAdminUser, initialSelectedItemId, onSavePairedChats, ownerUsername, savedPairedChats, showToast]);

  useEffect(() => {
    void loadAll(false);
  }, [loadAll]);

  useEffect(() => {
    if (initialSelectedItemId) {
      setSelectedId(initialSelectedItemId);
    }
  }, [initialSelectedItemId]);

  useEffect(() => {
    if (!isAdminUser) return;
    void pushTelegramCatalogContext({
      availableServices: services,
      quotes,
      ownerUsername,
      displayName: ownerDisplayName,
      monthlyTarget,
      selectedPeriod,
      records,
    });
  }, [isAdminUser, services, quotes, ownerUsername, ownerDisplayName, monthlyTarget, selectedPeriod, records]);

  useEffect(() => {
    if (!isAdminUser || !status?.configured) return;
    const timer = window.setInterval(() => {
      void fetchTelegramInbox()
        .then((list) => {
          setItems(list);
        })
        .catch(() => undefined);
    }, 6000);
    return () => window.clearInterval(timer);
  }, [isAdminUser, status?.configured]);

  const handleSyncNow = async () => {
    if (syncing) return;
    setSyncing(true);
    try {
      const res = await syncTelegramInboxNow();
      setItems(res.items);
      setStatus((prev) =>
        prev
          ? {
              ...prev,
              pairedChats: res.pairedChats,
              lastSyncAt: res.lastSyncAt,
              pendingCount: res.items.filter((it) => it.status === 'NEW').length,
              totalCount: res.items.length,
            }
          : prev
      );
      if (res.skippedBecauseWebhook) {
        showToast('Bot đang nhận tin tức thời qua Webhook HTTPS.', 'info');
      } else if (res.newCount > 0) {
        setSelectedId(res.items[0]?.id || '');
        showToast(`Đã đồng bộ ${res.newCount} tin nhắn hợp đồng mới từ Telegram!`, 'success');
      } else {
        showToast('Không có tin nhắn Telegram mới.', 'info');
      }
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Không thể đồng bộ Telegram.', 'error');
    } finally {
      setSyncing(false);
    }
  };

  const handleGeneratePairingCode = async () => {
    if (pairingBusy) return;
    setPairingBusy(true);
    try {
      const pairing = await generateTelegramPairingCode();
      setStatus((prev) => (prev ? { ...prev, activePairingCode: pairing } : prev));
      showToast(`Đã tạo mã ghép nối /link ${pairing.code} (hiệu lực 15 phút).`, 'success');
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Không thể tạo mã ghép nối.', 'error');
    } finally {
      setPairingBusy(false);
    }
  };

  const handleUnpairChat = async (chatId: string) => {
    try {
      const nextPaired = await removePairedTelegramChat(chatId);
      setStatus((prev) => (prev ? { ...prev, pairedChats: nextPaired } : prev));
      if (onSavePairedChats) {
        const nextSaved = savedPairedChats.filter((c) => c.chatId !== chatId);
        await onSavePairedChats(nextSaved);
      }
      showToast('Đã ngắt kết nối chat Telegram này.', 'info');
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Không thể ngắt kết nối.', 'error');
    }
  };

  const handleAssignChatOwner = async (chatId: string, nextOwner: string) => {
    setAssigningChatId(chatId);
    try {
      const nextPaired = await assignPairedTelegramChatOwner(chatId, nextOwner);
      setStatus((prev) => (prev ? { ...prev, pairedChats: nextPaired } : prev));
      if (onSavePairedChats) {
        await onSavePairedChats(nextPaired);
      }
      showToast(
        nextOwner
          ? `Đã gán mặc định chat này cho tài khoản @${nextOwner}.`
          : 'Đã chuyển chat về chế độ gọi đích danh theo tài khoản.',
        'success'
      );
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Không thể gán tài khoản.', 'error');
    } finally {
      setAssigningChatId('');
    }
  };

  const handleToggleWebhook = async (enable: boolean) => {
    if (webhookBusy) return;
    setWebhookBusy(true);
    try {
      const res = await configureTelegramWebhook(enable);
      setStatus((prev) =>
        prev ? { ...prev, mode: res.mode, webhookUrl: res.webhookUrl } : prev
      );
      showToast(
        res.mode === 'webhook'
          ? 'Đã bật chế độ Webhook nhận tin tức thời.'
          : 'Đã chuyển về chế độ Tự động đồng bộ (Polling).',
        'success'
      );
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Không thể đổi chế độ nhận tin.', 'error');
    } finally {
      setWebhookBusy(false);
    }
  };

  const handleCopyText = async (text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      showToast(`Đã sao chép ${label}.`, 'success');
    } catch {
      showToast('Trình duyệt không cho phép sao chép tự động.', 'warning');
    }
  };

  const handleSyncProjectNow = async () => {
    if (syncingProject) return;
    setSyncingProject(true);
    try {
      const res = await pushTelegramCatalogContext({
        availableServices: services,
        quotes,
        ownerUsername,
        displayName: ownerDisplayName,
        monthlyTarget,
        selectedPeriod,
        records,
      });
      await loadAll(false);
      showToast(
        `Đã đồng bộ ${res?.recordCount ?? records.length} hợp đồng lên Bot Telegram!`,
        'success'
      );
    } catch {
      showToast('Không thể đồng bộ dữ liệu dự án lên Telegram.', 'error');
    } finally {
      setSyncingProject(false);
    }
  };

  const handleSendPresetToTelegram = async (presetId: string, label?: string) => {
    if (sendingPresetId) return;
    setSendingPresetId(presetId);
    try {
      const res = await sendTelegramPresetOrQuestion({
        presetId,
        ownerUsername,
      });
      showToast(
        `Đã gửi ${label || 'báo cáo'} tới ${res.sentCount} đoạn chat Telegram!`,
        'success'
      );
    } catch (err: unknown) {
      showToast(
        err instanceof Error ? err.message : 'Không thể gửi câu hỏi lên Telegram.',
        'error'
      );
    } finally {
      setSendingPresetId('');
    }
  };

  const handleSendCustomQuestionToTelegram = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const q = customQuestion.trim();
    if (!q || sendingPresetId) return;
    setSendingPresetId('custom');
    try {
      const res = await sendTelegramPresetOrQuestion({
        question: q,
        ownerUsername,
      });
      setCustomQuestion('');
      showToast(`Đã trả lời và gửi kết quả tới ${res.sentCount} đoạn chat Telegram!`, 'success');
    } catch (err: unknown) {
      showToast(
        err instanceof Error ? err.message : 'Không thể hỏi Bot Telegram.',
        'error'
      );
    } finally {
      setSendingPresetId('');
    }
  };

  const handleSaveDigestConfig = async (opts: {
    enabled?: boolean;
    timeStr?: string;
    testNow?: boolean;
  }) => {
    if (digestBusy) return;
    setDigestBusy(true);
    try {
      const timeSource = opts.timeStr ?? digestTimeInput;
      const [hRaw, mRaw] = timeSource.split(':');
      const hourVN = Math.min(23, Math.max(0, Number(hRaw) || 0));
      const minuteVN = Math.min(59, Math.max(0, Number(mRaw) || 0));
      const res = await updateTelegramDigestConfig({
        ...(typeof opts.enabled === 'boolean' ? { enabled: opts.enabled } : {}),
        hourVN,
        minuteVN,
        ...(opts.testNow ? { testNow: true } : {}),
      });
      setStatus((prev) => (prev ? { ...prev, morningDigest: res.morningDigest } : prev));
      setDigestTimeInput(
        `${String(res.morningDigest.hourVN).padStart(2, '0')}:${String(
          res.morningDigest.minuteVN
        ).padStart(2, '0')}`
      );
      if (opts.testNow) {
        showToast(`Đã gửi bản tin nhắc việc buổi sáng tới ${res.sentCount} đoạn chat!`, 'success');
      } else {
        showToast(
          res.morningDigest.enabled
            ? `Đã bật nhắc việc buổi sáng: 1 tin/ngày lúc ${String(res.morningDigest.hourVN).padStart(2, '0')}:${String(
                res.morningDigest.minuteVN
              ).padStart(2, '0')} (Thứ 2 – Thứ 6).`
            : 'Đã tắt bản tin nhắc việc buổi sáng.',
          'info'
        );
      }
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Không thể cập nhật nhắc việc.', 'error');
    } finally {
      setDigestBusy(false);
    }
  };

  const presetQuestions = useMemo(
    () => (Array.isArray(status?.presetQuestions) ? status.presetQuestions : []),
    [status?.presetQuestions]
  );

  const customPresets = useMemo(
    () => (Array.isArray(status?.customPresets) ? status.customPresets : []),
    [status?.customPresets]
  );

  const customVariables = useMemo(
    () => (Array.isArray(status?.customVariables) ? status.customVariables : []),
    [status?.customVariables]
  );

  const customOwnerOptions = useMemo(() => {
    const map = new Map<string, string>();
    map.set('kiendt.stg', 'kiendt.stg (Mặc định)');
    availableMembers.forEach((m) => {
      const u = String(m.username || '').trim().toLowerCase();
      if (!u) return;
      if (!map.has(u)) {
        map.set(u, m.displayName ? `${u} (${m.displayName})` : u);
      }
    });
    return Array.from(map.entries()).map(([username, label]) => ({ username, label }));
  }, [availableMembers]);

  const openNewCustomPresetEditor = () => {
    setEditingCustomId(null);
    setCustomTrigger('');
    setCustomLabel('');
    setCustomDescription('');
    setCustomTemplate(
      '📊 BÁO CÁO NHANH ({{tai_khoan}} - {{ngay_hom_nay}})\n• Doanh thu tháng: {{doanh_thu_thang}}\n• Tiến độ KPI: {{kpi_thang}}\n• Công nợ: {{cong_no}}'
    );
    setCustomDefaultOwner('kiendt.stg');
    setCustomEnabled(true);
    setCustomEditorOpen(true);
  };

  const openEditCustomPresetEditor = (preset: TelegramCustomPreset) => {
    setEditingCustomId(preset.id);
    setCustomTrigger(preset.trigger);
    setCustomLabel(preset.label);
    setCustomDescription(preset.description || '');
    setCustomTemplate(preset.template);
    setCustomDefaultOwner(preset.defaultOwner || '');
    setCustomEnabled(preset.enabled !== false);
    setCustomEditorOpen(true);
  };

  const handleInsertCustomVariable = (token: string) => {
    setCustomTemplate((prev) => {
      const trimmed = prev;
      if (!trimmed) return token;
      const needsSpace = !trimmed.endsWith(' ') && !trimmed.endsWith('\n');
      return `${trimmed}${needsSpace ? ' ' : ''}${token}`;
    });
  };

  const handleSaveCustomPreset = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!customTrigger.trim()) {
      showToast('Vui lòng nhập từ khóa gọi lệnh (vd: mst, kpi, baocao).', 'warning');
      return;
    }
    if (!customLabel.trim()) {
      showToast('Vui lòng nhập tên hiển thị cho câu hỏi mặc định.', 'warning');
      return;
    }
    if (!customTemplate.trim()) {
      showToast('Vui lòng nhập nội dung trả lời hoặc chọn các biến dữ liệu.', 'warning');
      return;
    }
    setSavingCustomPreset(true);
    try {
      const res = await saveTelegramCustomPreset({
        ...(editingCustomId ? { id: editingCustomId } : {}),
        trigger: customTrigger.trim(),
        label: customLabel.trim(),
        description: customDescription.trim(),
        template: customTemplate,
        defaultOwner: customDefaultOwner.trim(),
        enabled: customEnabled,
      });
      setStatus((prev) => (prev ? { ...prev, customPresets: res.customPresets } : prev));
      setCustomEditorOpen(false);
      setEditingCustomId(null);
      showToast(
        editingCustomId
          ? `Đã cập nhật câu hỏi mặc định "${res.preset.trigger}".`
          : `Đã thêm câu hỏi mặc định "${res.preset.trigger}" cho Bot Telegram!`,
        'success'
      );
    } catch (err: unknown) {
      showToast(
        err instanceof Error ? err.message : 'Không thể lưu câu hỏi mặc định.',
        'error'
      );
    } finally {
      setSavingCustomPreset(false);
    }
  };

  const handleToggleCustomPresetEnabled = async (preset: TelegramCustomPreset) => {
    setSavingCustomPreset(true);
    try {
      const res = await saveTelegramCustomPreset({
        id: preset.id,
        trigger: preset.trigger,
        label: preset.label,
        description: preset.description,
        template: preset.template,
        defaultOwner: preset.defaultOwner,
        enabled: !preset.enabled,
      });
      setStatus((prev) => (prev ? { ...prev, customPresets: res.customPresets } : prev));
      showToast(
        res.preset.enabled
          ? `Đã bật lệnh "${res.preset.trigger}".`
          : `Đã tạm tắt lệnh "${res.preset.trigger}".`,
        'info'
      );
    } catch (err: unknown) {
      showToast(
        err instanceof Error ? err.message : 'Không thể cập nhật trạng thái lệnh.',
        'error'
      );
    } finally {
      setSavingCustomPreset(false);
    }
  };

  const handleDeleteCustomPreset = async (preset: TelegramCustomPreset) => {
    setDeletingCustomId(preset.id);
    try {
      const updated = await deleteTelegramCustomPreset(preset.id);
      setStatus((prev) => (prev ? { ...prev, customPresets: updated } : prev));
      if (editingCustomId === preset.id) {
        setCustomEditorOpen(false);
        setEditingCustomId(null);
      }
      showToast(`Đã xóa câu hỏi mặc định "${preset.trigger}".`, 'info');
    } catch (err: unknown) {
      showToast(
        err instanceof Error ? err.message : 'Không thể xóa câu hỏi mặc định.',
        'error'
      );
    } finally {
      setDeletingCustomId('');
    }
  };

  const handleTestCustomPreset = async (
    preset: TelegramCustomPreset,
    sendToTelegram: boolean
  ) => {
    const query = (customTestQueryById[preset.id] || '').trim();
    setTestingCustomId(`${preset.id}:${sendToTelegram ? 'send' : 'preview'}`);
    try {
      const res = await testTelegramCustomPreset(preset.id, {
        query,
        ownerUsername: preset.defaultOwner || undefined,
        sendToTelegram,
      });
      setCustomPreview({
        presetLabel: preset.label,
        trigger: query ? `${preset.trigger} ${query}` : preset.trigger,
        ownerUsername: res.ownerUsername,
        text: res.previewText,
      });
      if (sendToTelegram) {
        showToast(
          `Đã gửi kết quả lệnh "${preset.trigger}" tới ${res.sentCount} đoạn chat Telegram!`,
          'success'
        );
      }
    } catch (err: unknown) {
      showToast(
        err instanceof Error ? err.message : 'Không thể chạy thử câu hỏi mặc định.',
        'error'
      );
    } finally {
      setTestingCustomId('');
    }
  };

  const handleSavePeriodicReport = async (opts: {
    weeklyEnabled?: boolean;
    monthlyEnabled?: boolean;
    timeStr?: string;
    testType?: 'weekly' | 'monthly' | 'debt' | 'chatbot';
    previewOnly?: boolean;
  }) => {
    const busyTag = opts.testType
      ? `${opts.testType}:${opts.previewOnly ? 'preview' : 'send'}`
      : 'config';
    setPeriodicBusy(true);
    setPeriodicActionBusy(busyTag);
    try {
      let hourVN: number | undefined;
      let minuteVN: number | undefined;
      if (opts.timeStr && /^\d{1,2}:\d{2}$/.test(opts.timeStr)) {
        const [h, m] = opts.timeStr.split(':').map(Number);
        hourVN = h;
        minuteVN = m;
      }
      const res = await updateTelegramPeriodicReportConfig({
        ...(typeof opts.weeklyEnabled === 'boolean' ? { weeklyEnabled: opts.weeklyEnabled } : {}),
        ...(typeof opts.monthlyEnabled === 'boolean'
          ? { monthlyEnabled: opts.monthlyEnabled }
          : {}),
        ...(hourVN !== undefined ? { hourVN } : {}),
        ...(minuteVN !== undefined ? { minuteVN } : {}),
        ...(opts.testType ? { testType: opts.testType } : {}),
        ...(opts.previewOnly ? { previewOnly: true } : {}),
      });
      setStatus((prev) => (prev ? { ...prev, periodicReport: res.periodicReport } : prev));
      setPeriodicTimeInput(
        `${String(res.periodicReport.hourVN).padStart(2, '0')}:${String(
          res.periodicReport.minuteVN
        ).padStart(2, '0')}`
      );
      if (opts.testType && res.previewText) {
        const titleMap: Record<'weekly' | 'monthly' | 'debt' | 'chatbot', string> = {
          weekly: 'Báo cáo tổng hợp cuối tuần',
          monthly: 'Báo cáo tổng kết cuối tháng',
          debt: 'Tra cứu công nợ toàn nhóm',
          chatbot: 'Tra cứu HĐ từ ChatBot chưa xử lý',
        };
        setPeriodicPreview({ title: titleMap[opts.testType], text: res.previewText });
      }
      if (opts.testType && !opts.previewOnly) {
        showToast(`Đã gửi báo cáo lên ${res.sentCount} đoạn chat Telegram!`, 'success');
      } else if (!opts.testType) {
        showToast('Đã lưu cấu hình báo cáo tự động cuối tuần / cuối tháng.', 'success');
      }
    } catch (err: unknown) {
      showToast(
        err instanceof Error ? err.message : 'Không thể xử lý báo cáo tổng hợp Telegram.',
        'error'
      );
    } finally {
      setPeriodicBusy(false);
      setPeriodicActionBusy('');
    }
  };

  const filteredPresets = useMemo(() => {
    if (presetCategoryFilter === 'ALL') return presetQuestions;
    return presetQuestions.filter((p) => p.category === presetCategoryFilter);
  }, [presetQuestions, presetCategoryFilter]);

  const hasAuthorizedChats =
    Boolean(status) && (status!.pairedChats.length > 0 || status!.allowedEnvCount > 0);

  const filteredItems = useMemo(() => {
    const kw = searchQuery.trim().toLowerCase();
    return items.filter((it) => {
      if (filterStatus === 'NEW' && it.status !== 'NEW') return false;
      if (filterStatus === 'LINKED' && it.status !== 'LINKED') return false;
      if (!kw) return true;
      const hay = [
        it.parsed.customerName,
        it.parsed.taxId,
        it.parsed.services.join(' '),
        it.parsed.packageName,
        it.senderName,
        it.senderUsername,
        it.chatTitle,
        it.rawText,
        it.fileName || '',
      ]
        .join(' ')
        .toLowerCase();
      return hay.includes(kw);
    });
  }, [items, filterStatus, searchQuery]);

  const selectedItem = useMemo(
    () => items.find((it) => it.id === selectedId) || filteredItems[0] || null,
    [items, selectedId, filteredItems]
  );

  const findCustomerMatch = useCallback(
    (item: TelegramInboxItem | null): CustomerDirectoryItem | null => {
      if (!item) return null;
      const normTax = normalizeTaxCompare(item.parsed.taxId || item.taxLookup?.taxId);
      if (normTax) {
        const byTax = customerDirectory.find(
          (c) => normalizeTaxCompare(c.taxId) === normTax
        );
        if (byTax) return byTax;
      }
      const normName = String(item.parsed.customerName || '').trim().toLowerCase();
      if (normName) {
        const byName = customerDirectory.find(
          (c) => (c.customerName || '').trim().toLowerCase() === normName
        );
        if (byName) return byName;
      }
      return null;
    },
    [customerDirectory]
  );

  const selectedMatchedCustomer = useMemo(
    () => findCustomerMatch(selectedItem),
    [findCustomerMatch, selectedItem]
  );

  const markLinkedLocally = async (item: TelegramInboxItem, note: string) => {
    try {
      const updated = await updateTelegramInboxStatus(item.id, 'LINKED', note);
      setItems((prev) => prev.map((it) => (it.id === updated.id ? updated : it)));
    } catch {
      // Non-fatal UI sync
    }
  };

  const handleTriggerAction = async (
    item: TelegramInboxItem,
    action: 'zalo' | 'modal' | 'saveWord' | 'exportDraft'
  ) => {
    const matched = findCustomerMatch(item);
    if (action === 'zalo') {
      if (!onLinkToZaloDraft) {
        showToast('Mở hồ sơ tài khoản nhận để thao tác tạo hợp đồng trên biểu mẫu.', 'info');
        return;
      }
      await markLinkedLocally(item, 'Đã chuyển sang Form bóc tách');
      onLinkToZaloDraft(item, matched);
      return;
    }

    setCreatingId(item.id);
    try {
      if (action === 'exportDraft') {
        if (!onExportDraftFromTelegram) {
          showToast('Vui lòng truy cập tài khoản nhận để xuất Word hợp đồng.', 'info');
          return;
        }
        await onExportDraftFromTelegram(item, matched);
        await markLinkedLocally(item, 'Đã mở xuất Word hợp đồng nháp');
        return;
      }
      if (!onCreateWorkFromTelegram) {
        showToast('Vui lòng truy cập tài khoản nhận để tạo hợp đồng.', 'info');
        return;
      }
      await onCreateWorkFromTelegram(item, matched, {
        openFullModal: action === 'modal',
        openWordExportAfterSave: action === 'saveWord',
      });
      await markLinkedLocally(
        item,
        action === 'saveWord' ? 'Đã tạo công việc & xuất HĐ' : 'Đã mở form tạo công việc'
      );
    } finally {
      setCreatingId('');
    }
  };

  const handleToggleIgnore = async (item: TelegramInboxItem) => {
    const next = item.status === 'IGNORED' ? 'NEW' : 'IGNORED';
    try {
      const updated = await updateTelegramInboxStatus(item.id, next);
      setItems((prev) => prev.map((it) => (it.id === updated.id ? updated : it)));
      showToast(
        next === 'IGNORED' ? 'Đã đánh dấu ẩn tin nhắn này.' : 'Đã khôi phục về Chờ tạo HĐ.',
        'info'
      );
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Không thể cập nhật.', 'error');
    }
  };

  const handleDeleteItem = async (item: TelegramInboxItem) => {
    try {
      await deleteTelegramInboxItem(item.id);
      setItems((prev) => prev.filter((it) => it.id !== item.id));
      showToast('Đã xóa tin nhắn khỏi hộp thư Telegram.', 'info');
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Không thể xóa tin nhắn.', 'error');
    }
  };

  const pendingCount = useMemo(
    () => items.filter((it) => it.status === 'NEW').length,
    [items]
  );

  if (!isAdminUser) {
    return (
      <div className="p-8 flex flex-col items-center justify-center text-center gap-2 text-slate-600">
        <ShieldCheck className="w-8 h-8 text-slate-400" />
        <h3 className="text-sm font-bold text-slate-800">
          Khu vực cấu hình Bot Telegram chỉ dành cho Quản trị viên (Admin)
        </h3>
        <p className="text-xs text-slate-500 max-w-md">
          Tài khoản thành viên không thể xem hoặc thay đổi cấu hình Bot Telegram. Khi có hợp đồng được gửi đích danh cho tài khoản của bạn, hệ thống sẽ tự động hiển thị thông báo ngay tại Bảng công việc.
        </p>
      </div>
    );
  }

  if (statusLoading) {
    return (
      <div className="p-8 flex items-center justify-center gap-2 text-xs font-medium text-slate-500">
        <Loader2 className="w-4 h-4 animate-spin text-[#005aab]" />
        <span>Đang kiểm tra kết nối Bot Telegram...</span>
      </div>
    );
  }

  return (
    <div className="p-4 sm:p-5 flex-1 flex flex-col gap-4">
      {/* Top Status & Bot Connection Card */}
      <div className="rounded-xl border border-slate-200 bg-gradient-to-br from-sky-50/80 via-white to-indigo-50/50 p-4 space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-sky-600 text-white flex items-center justify-center shrink-0 shadow-xs">
              <Send className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-sm font-bold text-slate-900">
                  Quản trị Bot Telegram (Chỉ Admin)
                </h3>
                {status?.configured && !status.error ? (
                  <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[10.5px] font-bold inline-flex items-center gap-1">
                    <CheckCircle2 className="w-3 h-3" />
                    <span>Đã kết nối</span>
                  </span>
                ) : (
                  <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 text-[10.5px] font-bold">
                    Chưa cấu hình Token
                  </span>
                )}
                {status?.botUsername && (
                  <a
                    href={`https://t.me/${status.botUsername}`}
                    target="_blank"
                    rel="noreferrer"
                    className="px-2 py-0.5 rounded-full bg-sky-100 hover:bg-sky-200 text-sky-800 text-[10.5px] font-bold inline-flex items-center gap-1 transition"
                  >
                    <Bot className="w-3 h-3" />
                    <span>@{status.botUsername}</span>
                    <ExternalLink className="w-2.5 h-2.5" />
                  </a>
                )}
              </div>
              <p className="text-xs text-slate-600 mt-0.5 leading-relaxed">
                Chỉ Admin được cấu hình bot; các tài khoản con tự động ẩn mục Telegram. Để gửi hợp đồng đích danh về đúng nhân viên, nhắn:{' '}
                <code className="px-1.5 py-0.5 rounded bg-white border border-slate-200 font-mono text-[11px] font-semibold text-[#005aab]">
                  kiendt.stg tạo hợp đồng ...
                </code>{' '}
                hoặc{' '}
                <code className="px-1.5 py-0.5 rounded bg-white border border-slate-200 font-mono text-[11px] font-semibold text-[#005aab]">
                  /taohd kiendt.stg ...
                </code>{' '}
                — chỉ đúng tài khoản đó mới nhìn thấy trên phần mềm.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void loadAll(true)}
              className="h-8 px-2.5 rounded-lg bg-white hover:bg-slate-100 border border-slate-200 text-slate-700 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Kiểm tra</span>
            </button>
            {status?.configured && !status.error && (
              <>
                <button
                  type="button"
                  disabled={pairingBusy}
                  onClick={() => void handleGeneratePairingCode()}
                  className="h-8 px-3 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                >
                  {pairingBusy ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <KeyRound className="w-3.5 h-3.5" />
                  )}
                  <span>Tạo mã ghép nối</span>
                </button>
                <button
                  type="button"
                  disabled={syncing}
                  onClick={() => void handleSyncNow()}
                  className="h-8 px-3 rounded-lg btn-primary-vnpt text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                >
                  {syncing ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <RefreshCw className="w-3.5 h-3.5" />
                  )}
                  <span>Đồng bộ tin mới</span>
                </button>
              </>
            )}
          </div>
        </div>

        {/* Setup Guide when unconfigured or error */}
        {(!status?.configured || status.error) && (
          <div className="rounded-xl border border-amber-200 bg-amber-50/80 p-3.5 space-y-2.5 text-xs text-amber-950">
            {status?.error && (
              <div className="font-semibold text-rose-700">{status.error}</div>
            )}
            <div className="font-bold flex items-center gap-1.5 text-amber-900">
              <Sparkles className="w-4 h-4 text-amber-600 shrink-0" />
              <span>Hướng dẫn kích hoạt Bot Telegram riêng của bạn (chỉ 2 phút):</span>
            </div>
            <ol className="list-decimal list-inside space-y-1.5 text-[11.5px] leading-relaxed">
              <li>
                Mở ứng dụng Telegram, tìm <strong>@BotFather</strong> → gửi lệnh{' '}
                <code className="px-1.5 py-0.5 rounded bg-white border border-amber-200 font-mono">
                  /newbot
                </code>{' '}
                để đặt tên bot và nhận <strong>Bot Token</strong>.
              </li>
              <li>
                Mở mục <strong>Settings → Secrets</strong> của ứng dụng, thêm biến môi trường{' '}
                <code className="px-1.5 py-0.5 rounded bg-white border border-amber-200 font-mono font-bold">
                  TELEGRAM_BOT_TOKEN
                </code>{' '}
                với token vừa tạo (tuỳ chọn thêm{' '}
                <code className="px-1.5 py-0.5 rounded bg-white border border-amber-200 font-mono">
                  TELEGRAM_ALLOWED_CHAT_IDS
                </code>{' '}
                nếu muốn cố định Chat ID).
              </li>
              <li>
                Bấm nút <strong>Kiểm tra</strong> ở góc trên → tạo mã ghép nối{' '}
                <code className="px-1.5 py-0.5 rounded bg-white border border-amber-200 font-mono">
                  /link
                </code>{' '}
                và nhắn thử hợp đồng lên Telegram!
              </li>
            </ol>
          </div>
        )}

        {/* Active Pairing & Chat Controls when configured */}
        {status?.configured && !status.error && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 pt-1">
            {/* Pairing Code Box */}
            <div className="lg:col-span-6 rounded-xl border border-slate-200 bg-white p-3 flex flex-col justify-between gap-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11.5px] font-bold text-slate-800 flex items-center gap-1.5">
                  <ShieldCheck className="w-4 h-4 text-indigo-600" />
                  <span>Ghép nối tài khoản / nhóm Telegram</span>
                </span>
                <span className="text-[10.5px] text-slate-500">
                  Chế độ:{' '}
                  <strong className="text-slate-700">
                    {status.mode === 'webhook' ? 'Webhook HTTPS' : 'Tự động đồng bộ'}
                  </strong>
                </span>
              </div>

              {status.activePairingCode ? (
                <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-lg bg-indigo-50 border border-indigo-200">
                  <div className="text-xs text-indigo-950">
                    Gửi lệnh này cho <strong>@{status.botUsername || 'bot'}</strong>:{' '}
                    <code className="ml-1 px-2 py-0.5 rounded bg-white border border-indigo-200 font-mono font-bold text-indigo-700">
                      /link {status.activePairingCode.code}
                    </code>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      void handleCopyText(
                        `/link ${status.activePairingCode?.code || ''}`,
                        'lệnh ghép nối'
                      )
                    }
                    className="h-7 px-2 rounded-md bg-white hover:bg-indigo-100 border border-indigo-200 text-[11px] font-semibold text-indigo-700 inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Copy className="w-3 h-3" />
                    <span>Sao chép</span>
                  </button>
                </div>
              ) : (
                <p className="text-[11px] text-slate-500">
                  Bấm <strong>Tạo mã ghép nối</strong> rồi gửi{' '}
                  <code className="font-mono text-slate-700">/link MÃ</code> vào chat Telegram
                  (hoặc nhóm Telegram có bot) để cấp quyền gửi hợp đồng.
                </p>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
                <span>
                  Lệnh trên Telegram:{' '}
                  <code className="font-mono text-slate-700">/mst &lt;mã thuế&gt;</code>,{' '}
                  <code className="font-mono text-slate-700">/recent</code>
                </span>
                {status.appBaseUrl.startsWith('https://') && (
                  <button
                    type="button"
                    disabled={webhookBusy}
                    onClick={() => void handleToggleWebhook(status.mode !== 'webhook')}
                    className="text-[11px] font-semibold text-[#005aab] hover:underline cursor-pointer disabled:opacity-60"
                  >
                    {webhookBusy
                      ? 'Đang đổi...'
                      : status.mode === 'webhook'
                        ? 'Chuyển sang Polling'
                        : 'Bật Webhook tức thời'}
                  </button>
                )}
              </div>
            </div>

            {/* Paired Chats Box */}
            <div className="lg:col-span-6 rounded-xl border border-slate-200 bg-white p-3 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11.5px] font-bold text-slate-800 flex items-center gap-1.5">
                  <MessageSquare className="w-4 h-4 text-sky-600" />
                  <span>
                    Chat đã cấp quyền ({status.pairedChats.length + status.allowedEnvCount})
                  </span>
                </span>
                {status.lastSyncAt && (
                  <span className="text-[10.5px] text-slate-400">
                    Đồng bộ lúc {formatTimeShort(status.lastSyncAt)}
                  </span>
                )}
              </div>

              {status.pairedChats.length === 0 && status.allowedEnvCount === 0 ? (
                <div className="text-[11px] text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-2">
                  Chưa có chat Telegram nào được ghép nối. Hãy tạo mã ghép nối và nhắn{' '}
                  <code className="font-mono font-semibold">/link</code> cho bot trên Telegram.
                </div>
              ) : (
                <div className="flex flex-wrap gap-1.5 max-h-20 overflow-y-auto">
                  {status.allowedEnvCount > 0 && (
                    <span className="px-2 py-1 rounded-lg bg-emerald-50 border border-emerald-200 text-[11px] font-medium text-emerald-800">
                      {status.allowedEnvCount} Chat ID cố định (Secrets)
                    </span>
                  )}
                  {status.pairedChats.map((c) => (
                    <span
                      key={c.chatId}
                      className="inline-flex flex-wrap items-center gap-1.5 px-2 py-1 rounded-lg bg-slate-50 border border-slate-200 text-[11px] text-slate-700"
                    >
                      <span className="font-semibold">{c.title}</span>
                      <button
                        type="button"
                        onClick={() => void handleCopyText(c.chatId, `Chat ID ${c.chatId}`)}
                        title="Sao chép Chat ID (có thể dán vào TELEGRAM_ALLOWED_CHAT_IDS trong Settings > Secrets)"
                        className="text-slate-500 hover:text-[#005aab] font-mono text-[10px] inline-flex items-center gap-0.5 cursor-pointer"
                      >
                        <span>{c.chatId}</span>
                        <Copy className="w-2.5 h-2.5" />
                      </button>
                      {availableMembers.length > 0 && (
                        <select
                          value={c.ownerUsername || ''}
                          disabled={assigningChatId === c.chatId}
                          onChange={(e) => void handleAssignChatOwner(c.chatId, e.target.value)}
                          title="Gán tài khoản mặc định cho chat này (để trống = chỉ nhận khi gọi đích danh tên tài khoản)"
                          className="h-5 px-1 rounded border border-slate-300 bg-white text-[10px] font-medium text-slate-700"
                        >
                          <option value="">Theo lệnh gọi user</option>
                          <option value="admin">@admin</option>
                          {availableMembers.map((m) => (
                            <option key={m.username} value={m.username}>
                              @{m.username}
                            </option>
                          ))}
                        </select>
                      )}
                      {availableMembers.length === 0 && c.ownerUsername && (
                        <span className="px-1.5 py-0.5 rounded bg-blue-50 text-[#005aab] font-mono text-[10px] font-semibold">
                          @{c.ownerUsername}
                        </span>
                      )}
                      <button
                        type="button"
                        onClick={() => void handleUnpairChat(c.chatId)}
                        title="Ngắt kết nối chat này"
                        className="text-slate-400 hover:text-rose-600 cursor-pointer"
                      >
                        <Unlink className="w-3 h-3" />
                      </button>
                    </span>
                  ))}
                </div>
              )}
              {(status.pairedChats.length > 0 || status.allowedEnvCount > 0) && (
                <p className="text-[10.5px] text-emerald-700">
                  ✓ Đã tự động lưu vào tài khoản để dùng lâu dài — không cần nhập lại mã /link mỗi lần vào web.
                </p>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Admin Custom Default Questions & Dynamic Variable Assignment */}
      {status?.configured && !status.error && (
        <div className="rounded-xl border border-emerald-200/90 bg-gradient-to-br from-emerald-50/50 via-white to-teal-50/40 p-4 space-y-3.5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex items-start gap-2.5 min-w-0">
              <div className="w-9 h-9 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0 shadow-xs">
                <Code2 className="w-4.5 h-4.5" />
              </div>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h4 className="text-sm font-bold text-slate-900">
                    Câu hỏi mặc định &amp; Gán biến tùy chỉnh (Admin)
                  </h4>
                  <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[10.5px] font-bold">
                    {customPresets.length} mẫu đang lưu
                  </span>
                </div>
                <p className="text-xs text-slate-600 mt-0.5 leading-relaxed">
                  Tạo câu lệnh nhanh kèm biến dữ liệu tự động. Đã cài sẵn ví dụ{' '}
                  <code className="px-1.5 py-0.5 rounded bg-white border border-emerald-200 font-mono text-[11px] font-bold text-emerald-700">
                    mst
                  </code>
                  : nhắn <strong>mst</strong> để hiện toàn bộ Mã số thuế &amp; tên khách hàng đã lưu, hoặc nhắn{' '}
                  <strong>mst + tên gần đúng</strong> (hay nhắn thẳng <strong>tên khách hàng gần đúng</strong>) trên Telegram để hiện ngay Mã số thuế.
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() =>
                customEditorOpen && !editingCustomId
                  ? setCustomEditorOpen(false)
                  : openNewCustomPresetEditor()
              }
              className="h-8 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer shadow-xs shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Thêm câu hỏi mặc định</span>
            </button>
          </div>

          {/* Create / Edit Form */}
          {customEditorOpen && (
            <form
              onSubmit={(e) => void handleSaveCustomPreset(e)}
              className="rounded-xl border border-emerald-300 bg-white p-3.5 space-y-3 shadow-xs"
            >
              <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-100">
                <span className="text-xs font-bold text-emerald-900">
                  {editingCustomId
                    ? 'Chỉnh sửa câu hỏi mặc định'
                    : 'Tạo câu hỏi mặc định mới & gán biến'}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setCustomEditorOpen(false);
                    setEditingCustomId(null);
                  }}
                  className="p-1 rounded-md text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
                  title="Đóng"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                    Từ khóa gọi trên Telegram *
                  </label>
                  <input
                    type="text"
                    value={customTrigger}
                    onChange={(e) => setCustomTrigger(e.target.value)}
                    placeholder="vd: mst, kpi, congno"
                    className="w-full h-8 px-2.5 rounded-lg border border-slate-300 bg-white text-xs font-mono text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500"
                  />
                  <p className="text-[10px] text-slate-500 mt-0.5">
                    Dùng được cả dạng <code className="font-mono">{customTrigger.trim() || 'mst'}</code> và{' '}
                    <code className="font-mono">/{customTrigger.trim() || 'mst'}</code>
                  </p>
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                    Tên câu hỏi / mô tả ngắn *
                  </label>
                  <input
                    type="text"
                    value={customLabel}
                    onChange={(e) => setCustomLabel(e.target.value)}
                    placeholder="vd: Tra cứu Mã số thuế khách hàng"
                    className="w-full h-8 px-2.5 rounded-lg border border-slate-300 bg-white text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                    Tài khoản dữ liệu mặc định
                  </label>
                  <select
                    value={customDefaultOwner}
                    onChange={(e) => setCustomDefaultOwner(e.target.value)}
                    className="w-full h-8 px-2 rounded-lg border border-slate-300 bg-white text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500"
                  >
                    <option value="">Tự động theo người gọi / kiendt.stg</option>
                    {customOwnerOptions.map((opt) => (
                      <option key={opt.username} value={opt.username}>
                        @{opt.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                  Ghi chú hướng dẫn sử dụng (tuỳ chọn)
                </label>
                <input
                  type="text"
                  value={customDescription}
                  onChange={(e) => setCustomDescription(e.target.value)}
                  placeholder="vd: Gõ mst để hiện toàn bộ MST, hoặc gõ mst + tên gần đúng để tìm nhanh"
                  className="w-full h-8 px-2.5 rounded-lg border border-slate-300 bg-white text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500"
                />
              </div>

              {/* Variable Picker */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <label className="text-[11px] font-semibold text-slate-700">
                    Bấm để chèn biến dữ liệu tự động vào nội dung trả lời:
                  </label>
                  <span className="text-[10.5px] text-slate-500">
                    Di chuột vào từng biến để xem giải thích
                  </span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {customVariables.map((v) => (
                    <button
                      key={v.key}
                      type="button"
                      title={v.description}
                      onClick={() => handleInsertCustomVariable(v.key)}
                      className="px-2 py-1 rounded-md border border-emerald-200 bg-emerald-50/70 hover:bg-emerald-100 text-emerald-900 text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer transition"
                    >
                      <code className="font-mono font-bold text-emerald-700">{v.key}</code>
                      <span className="text-slate-600">· {v.label}</span>
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                  Mẫu nội dung Bot trả lời (hỗ trợ các biến {'{{...}}'} ở trên) *
                </label>
                <textarea
                  rows={4}
                  value={customTemplate}
                  onChange={(e) => setCustomTemplate(e.target.value)}
                  placeholder="Nhập nội dung trả lời kèm biến, vd: {{ds_mst_kh}}"
                  className="w-full p-2.5 rounded-lg border border-slate-300 bg-white text-xs font-mono text-slate-800 leading-relaxed focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500"
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={customEnabled}
                    onChange={(e) => setCustomEnabled(e.target.checked)}
                    className="rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
                  />
                  <span>Kích hoạt ngay trên Bot Telegram</span>
                </label>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setCustomEditorOpen(false);
                      setEditingCustomId(null);
                    }}
                    className="h-8 px-3 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer"
                  >
                    Hủy
                  </button>
                  <button
                    type="submit"
                    disabled={savingCustomPreset}
                    className="h-8 px-3.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                  >
                    {savingCustomPreset ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <CheckCircle2 className="w-3.5 h-3.5" />
                    )}
                    <span>{editingCustomId ? 'Lưu thay đổi' : 'Lưu câu hỏi mặc định'}</span>
                  </button>
                </div>
              </div>
            </form>
          )}

          {/* Custom Preset Cards */}
          {customPresets.length === 0 ? (
            <div className="rounded-xl border border-dashed border-emerald-300 bg-white/80 p-4 text-center text-xs text-slate-500">
              Chưa có câu hỏi mặc định tùy chỉnh nào. Bấm <strong>Thêm câu hỏi mặc định</strong> ở góc phải để tạo mới.
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-2.5">
              {customPresets.map((preset) => {
                const isPreviewBusy = testingCustomId === `${preset.id}:preview`;
                const isSendBusy = testingCustomId === `${preset.id}:send`;
                const isDeleting = deletingCustomId === preset.id;
                const supportsKeyword =
                  preset.template.includes('{{ds_mst_kh}}') ||
                  preset.template.includes('{{tim_kh}}') ||
                  preset.template.includes('{{tu_khoa}}') ||
                  preset.trigger === 'mst';

                return (
                  <div
                    key={preset.id}
                    className={`rounded-xl border p-3 bg-white flex flex-col justify-between gap-2.5 transition ${
                      preset.enabled
                        ? 'border-emerald-200 hover:border-emerald-400'
                        : 'border-slate-200 opacity-75'
                    }`}
                  >
                    <div className="space-y-1.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                          <code className="px-2 py-0.5 rounded-md bg-emerald-50 border border-emerald-200 text-emerald-800 font-mono text-xs font-bold">
                            {preset.trigger}
                          </code>
                          <span className="text-xs font-bold text-slate-900 truncate">
                            {preset.label}
                          </span>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            disabled={savingCustomPreset}
                            onClick={() => void handleToggleCustomPresetEnabled(preset)}
                            className={`px-2 py-0.5 rounded-full text-[10px] font-bold cursor-pointer transition ${
                              preset.enabled
                                ? 'bg-emerald-100 text-emerald-800 hover:bg-emerald-200'
                                : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                            }`}
                          >
                            {preset.enabled ? 'Đang bật' : 'Đang tắt'}
                          </button>
                          <button
                            type="button"
                            onClick={() => openEditCustomPresetEditor(preset)}
                            className="p-1 rounded-md text-slate-500 hover:text-[#005aab] hover:bg-sky-50 cursor-pointer"
                            title="Sửa câu hỏi & biến"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={isDeleting}
                            onClick={() => void handleDeleteCustomPreset(preset)}
                            className="p-1 rounded-md text-slate-500 hover:text-rose-600 hover:bg-rose-50 cursor-pointer disabled:opacity-50"
                            title="Xóa câu hỏi mặc định"
                          >
                            {isDeleting ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <Trash2 className="w-3.5 h-3.5" />
                            )}
                          </button>
                        </div>
                      </div>

                      {preset.description && (
                        <p className="text-[11px] text-slate-600 leading-relaxed">
                          {preset.description}
                        </p>
                      )}

                      <div className="rounded-lg bg-slate-50 border border-slate-200/80 px-2.5 py-1.5 font-mono text-[10.5px] text-slate-700 whitespace-pre-wrap line-clamp-3">
                        {preset.template}
                      </div>

                      <div className="flex flex-wrap items-center gap-2 text-[10.5px] text-slate-500">
                        <span>
                          Dữ liệu:{' '}
                          <strong className="text-slate-700">
                            {preset.defaultOwner ? `@${preset.defaultOwner}` : 'Tự động theo người gọi'}
                          </strong>
                        </span>
                        <span>•</span>
                        <span>
                          Cú pháp Tele:{' '}
                          <code className="font-mono text-emerald-700 font-semibold">
                            {preset.trigger}
                          </code>
                          {supportsKeyword && (
                            <>
                              {' '}hoặc{' '}
                              <code className="font-mono text-emerald-700 font-semibold">
                                {preset.trigger} &lt;tên gần đúng&gt;
                              </code>
                            </>
                          )}
                        </span>
                      </div>
                    </div>

                    {/* Quick Test Bar */}
                    <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-slate-100">
                      {supportsKeyword && (
                        <input
                          type="text"
                          value={customTestQueryById[preset.id] || ''}
                          onChange={(e) =>
                            setCustomTestQueryById((prev) => ({
                              ...prev,
                              [preset.id]: e.target.value,
                            }))
                          }
                          placeholder="Tên KH gần đúng (bỏ trống = tất cả)..."
                          className="flex-1 min-w-[150px] h-7 px-2 rounded-md border border-slate-200 bg-white text-[11px] text-slate-800 focus:outline-none focus:border-emerald-500"
                        />
                      )}
                      <button
                        type="button"
                        disabled={Boolean(testingCustomId)}
                        onClick={() => void handleTestCustomPreset(preset, false)}
                        className="h-7 px-2.5 rounded-md bg-slate-50 hover:bg-slate-100 border border-slate-200 text-[11px] font-semibold text-slate-700 inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                      >
                        {isPreviewBusy ? (
                          <Loader2 className="w-3 h-3 animate-spin" />
                        ) : (
                          <Eye className="w-3 h-3" />
                        )}
                        <span>Xem trước</span>
                      </button>
                      <button
                        type="button"
                        disabled={!hasAuthorizedChats || Boolean(testingCustomId)}
                        onClick={() => void handleTestCustomPreset(preset, true)}
                        className="h-7 px-2.5 rounded-md bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-[11px] font-bold text-emerald-800 inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                      >
                        {isSendBusy ? (
                          <Loader2 className="w-3 h-3 animate-spin" />
                        ) : (
                          <Send className="w-3 h-3" />
                        )}
                        <span>Gửi thử Tele</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Live Preview Output */}
          {customPreview && (
            <div className="rounded-xl border border-slate-200 bg-slate-900 text-slate-100 p-3.5 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-700/80">
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="font-bold text-emerald-400">Xem trước kết quả Bot trả lời</span>
                  <code className="px-1.5 py-0.5 rounded bg-slate-800 text-sky-300 font-mono text-[11px]">
                    {customPreview.trigger}
                  </code>
                  {customPreview.ownerUsername && (
                    <span className="text-[11px] text-slate-400">
                      • Dữ liệu @{customPreview.ownerUsername}
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() =>
                      void handleCopyText(customPreview.text, 'kết quả xem trước')
                    }
                    className="h-6 px-2 rounded bg-slate-800 hover:bg-slate-700 text-[11px] font-semibold text-slate-200 inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Copy className="w-3 h-3" />
                    <span>Sao chép</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setCustomPreview(null)}
                    className="p-1 rounded hover:bg-slate-800 text-slate-400 hover:text-white cursor-pointer"
                    title="Đóng xem trước"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
              <pre className="text-[11.5px] leading-relaxed whitespace-pre-wrap font-sans max-h-64 overflow-y-auto text-slate-100">
                {customPreview.text}
              </pre>
            </div>
          )}
        </div>
      )}

      {/* Interactive Project Q&A & Preset Templates Card */}
      {status?.configured && !status.error && (
        <div className="rounded-xl border border-indigo-200/80 bg-gradient-to-br from-indigo-50/50 via-white to-sky-50/50 p-4 space-y-3">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex items-start gap-2.5 min-w-0">
              <div className="w-9 h-9 rounded-xl bg-indigo-600 text-white flex items-center justify-center shrink-0 shadow-xs">
                <BarChart3 className="w-4.5 h-4.5" />
              </div>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h4 className="text-sm font-bold text-slate-900">
                    Hỏi – đáp Dự án trực tiếp trên Telegram (Không cần mở Web)
                  </h4>
                  <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[10.5px] font-bold inline-flex items-center gap-1">
                    <Database className="w-3 h-3" />
                    <span>
                      {records.length || status.projectSync?.recordCount || 0} HĐ
                      {ownerUsername || status.projectSync?.ownerUsername
                        ? ` • @${ownerUsername || status.projectSync?.ownerUsername}`
                        : ''}
                    </span>
                  </span>
                </div>
                <p className="text-xs text-slate-600 mt-0.5 leading-relaxed">
                  Trên Telegram, nhắn tự nhiên như <em>&ldquo;doanh thu hiện tại là bao nhiêu&rdquo;</em>, gõ{' '}
                  <code className="px-1 py-0.5 rounded bg-white border border-slate-200 font-mono text-[11px] text-indigo-700">
                    /menu
                  </code>{' '}
                  để mở danh sách nút bấm (mọi câu hỏi/trò chuyện đều trả lời trực tiếp, không tạo hợp đồng nhầm). Chỉ khi nhắn <strong className="text-slate-800">&ldquo;tạo hợp đồng ...&rdquo;</strong> hoặc <code className="px-1 py-0.5 rounded bg-white border border-slate-200 font-mono text-[11px] text-[#005aab]">/taohd ...</code> mới tạo hợp đồng mới.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                disabled={syncingProject}
                onClick={() => void handleSyncProjectNow()}
                className="h-8 px-2.5 rounded-lg bg-white hover:bg-slate-100 border border-slate-200 text-slate-700 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
              >
                {syncingProject ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <RefreshCw className="w-3.5 h-3.5" />
                )}
                <span>Đồng bộ số liệu</span>
              </button>
              <button
                type="button"
                disabled={!hasAuthorizedChats || sendingPresetId === 'menu'}
                onClick={() => void handleSendPresetToTelegram('menu', 'Menu câu hỏi nhanh')}
                className="h-8 px-3 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 shadow-xs"
              >
                {sendingPresetId === 'menu' ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <LayoutGrid className="w-3.5 h-3.5" />
                )}
                <span>Gửi Menu câu hỏi lên Telegram</span>
              </button>
            </div>
          </div>

          {/* Category filter pills */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              {[
                { id: 'ALL' as const, label: 'Tất cả mẫu (12)' },
                { id: 'revenue' as const, label: 'Doanh thu & KPI' },
                { id: 'debt' as const, label: 'Công nợ & Hóa đơn' },
                { id: 'renewal' as const, label: 'Gia hạn & Khách hàng' },
                { id: 'income' as const, label: 'Thu nhập & Dịch vụ' },
              ].map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setPresetCategoryFilter(cat.id)}
                  className={`h-7 px-2.5 rounded-lg text-[11px] font-semibold transition cursor-pointer ${
                    presetCategoryFilter === cat.id
                      ? 'bg-[#005aab] text-white shadow-xs'
                      : 'bg-white border border-slate-200 text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {cat.label}
                </button>
              ))}
            </div>
            {!hasAuthorizedChats && (
              <span className="text-[11px] text-amber-700 font-medium">
                Hãy ghép nối Telegram (/link) trước để bật nút &ldquo;Hỏi thử lên Tele&rdquo;.
              </span>
            )}
          </div>

          {/* Preset question cards */}
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-2.5">
            {filteredPresets.map((preset) => {
              const isSearchTemplate = preset.id === 'search_customer';
              const busy = sendingPresetId === preset.id;
              return (
                <div
                  key={preset.id}
                  className="rounded-xl border border-slate-200 bg-white p-3 flex flex-col justify-between gap-2 hover:border-indigo-300 transition"
                >
                  <div className="space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-slate-900 truncate">
                        {preset.buttonLabel}
                      </span>
                      <code className="px-1.5 py-0.5 rounded bg-slate-100 text-[#005aab] font-mono text-[10.5px] font-bold shrink-0">
                        {preset.command}
                      </code>
                    </div>
                    <p className="text-[11.5px] font-medium text-indigo-900">
                      &ldquo;{preset.sampleQuestion}&rdquo;
                    </p>
                    <p className="text-[10.5px] text-slate-500 leading-relaxed">
                      {preset.description}
                    </p>
                  </div>

                  <div className="flex items-center justify-between gap-1.5 pt-1 border-t border-slate-100">
                    <button
                      type="button"
                      onClick={() =>
                        void handleCopyText(
                          isSearchTemplate ? '/tim ' : preset.sampleQuestion,
                          `câu hỏi mẫu (${preset.command})`
                        )
                      }
                      className="h-7 px-2 rounded-md bg-slate-50 hover:bg-slate-100 border border-slate-200 text-[11px] font-semibold text-slate-700 inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Copy className="w-3 h-3" />
                      <span>Sao chép</span>
                    </button>

                    {!isSearchTemplate ? (
                      <button
                        type="button"
                        disabled={!hasAuthorizedChats || Boolean(sendingPresetId)}
                        onClick={() =>
                          void handleSendPresetToTelegram(preset.id, preset.buttonLabel)
                        }
                        className="h-7 px-2.5 rounded-md bg-sky-50 hover:bg-sky-100 border border-sky-200 text-[11px] font-bold text-[#005aab] inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                      >
                        {busy ? (
                          <Loader2 className="w-3 h-3 animate-spin" />
                        ) : (
                          <Send className="w-3 h-3" />
                        )}
                        <span>Hỏi thử lên Tele</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setCustomQuestion('Tìm hợp đồng của khách hàng ')}
                        className="h-7 px-2.5 rounded-md bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 text-[11px] font-bold text-indigo-700 inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Search className="w-3 h-3" />
                        <span>Điền tên KH dưới</span>
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Free-form Question Bar */}
          <form
            onSubmit={(e) => void handleSendCustomQuestionToTelegram(e)}
            className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 pt-1"
          >
            <div className="relative flex-1">
              <Sparkles className="w-3.5 h-3.5 text-indigo-500 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={customQuestion}
                onChange={(e) => setCustomQuestion(e.target.value)}
                placeholder="Hỏi thử bất kỳ câu nào lên Bot Telegram (vd: tháng này còn thiếu bao nhiêu đạt KPI, tìm khách hàng...)"
                className="w-full h-9 pl-8 pr-3 rounded-lg border border-slate-300 bg-white text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500/30 focus:border-indigo-500"
              />
            </div>
            <button
              type="submit"
              disabled={!hasAuthorizedChats || !customQuestion.trim() || Boolean(sendingPresetId)}
              className="h-9 px-3.5 rounded-lg btn-primary-vnpt text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 shrink-0"
            >
              {sendingPresetId === 'custom' ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Send className="w-3.5 h-3.5" />
              )}
              <span>Hỏi ngay trên Telegram</span>
            </button>
          </form>
        </div>
      )}

      {/* Automation & 7 Power Features Summary Card */}
      {status?.configured && !status.error && (
        <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3 pb-2.5 border-b border-slate-100">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-amber-50 border border-amber-200 text-amber-600 flex items-center justify-center shrink-0">
                <Bell className="w-4 h-4" />
              </div>
              <div>
                <h4 className="text-xs font-bold text-slate-900">
                  Bản tin nhắc việc tự động buổi sáng (08:00 · tài khoản @kiendt.stg)
                </h4>
                <p className="text-[11px] text-slate-500">
                  Chỉ tự động thông báo dữ liệu của tài khoản <strong>@kiendt.stg</strong> lúc 08:00 mỗi ngày. Các tài khoản khác Admin gọi trực tiếp khi cần tra cứu.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  disabled={digestBusy}
                  checked={Boolean(status.morningDigest?.enabled ?? true)}
                  onChange={(e) => void handleSaveDigestConfig({ enabled: e.target.checked })}
                  className="rounded border-slate-300 text-[#005aab] focus:ring-[#005aab]"
                />
                <span>{status.morningDigest?.enabled ? 'Đang bật' : 'Đang tắt'}</span>
              </label>

              <input
                type="time"
                value={digestTimeInput}
                disabled={digestBusy}
                onChange={(e) => setDigestTimeInput(e.target.value)}
                onBlur={(e) => void handleSaveDigestConfig({ timeStr: e.target.value })}
                className="h-8 px-2 rounded-lg border border-slate-300 bg-white text-xs font-mono text-slate-800"
              />

              <button
                type="button"
                disabled={!hasAuthorizedChats || digestBusy}
                onClick={() => void handleSaveDigestConfig({ testNow: true })}
                className="h-8 px-2.5 rounded-lg bg-amber-50 hover:bg-amber-100 border border-amber-200 text-amber-800 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                {digestBusy ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Send className="w-3.5 h-3.5" />
                )}
                <span>Gửi thử bản tin</span>
              </button>
            </div>
          </div>

          {/* Admin Weekly / Monthly Auto Reports & Instant Team Debt / ChatBot Lookup */}
          <div className="rounded-xl border border-blue-200/80 bg-sky-50/40 p-3.5 space-y-3">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0">
                <h5 className="text-xs font-extrabold text-slate-900 flex items-center gap-1.5">
                  <BarChart3 className="w-3.5 h-3.5 text-[#005aab]" />
                  <span>Báo cáo Tổng hợp Cuối tuần / Cuối tháng &amp; Tra cứu Toàn nhóm (Admin)</span>
                </h5>
                <p className="text-[11px] text-slate-600 mt-0.5 leading-relaxed">
                  Tự động tổng hợp doanh thu, công nợ &amp; tồn đọng ChatBot của toàn bộ tài khoản con vào chiều <strong>Thứ 6</strong> và <strong>Ngày cuối tháng</strong>. Trên Telegram, Admin có thể gõ{' '}
                  <code className="px-1 py-0.5 rounded bg-white border border-slate-200 font-mono text-[10.5px] text-[#005aab]">
                    /tonghop
                  </code>
                  ,{' '}
                  <code className="px-1 py-0.5 rounded bg-white border border-slate-200 font-mono text-[10.5px] text-[#005aab]">
                    /congno_nhom
                  </code>
                  ,{' '}
                  <code className="px-1 py-0.5 rounded bg-white border border-slate-200 font-mono text-[10.5px] text-[#005aab]">
                    /chatbot_ton
                  </code>{' '}
                  hoặc nhắn tự nhiên: <em>&ldquo;ai đang còn nhiều công nợ&rdquo;</em>,{' '}
                  <em>&ldquo;ai còn hợp đồng từ chatbot chưa xử lý&rdquo;</em>.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <label className="inline-flex items-center gap-1.5 text-[11.5px] font-semibold text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    disabled={periodicBusy}
                    checked={Boolean(status.periodicReport?.weeklyEnabled ?? true)}
                    onChange={(e) =>
                      void handleSavePeriodicReport({ weeklyEnabled: e.target.checked })
                    }
                    className="rounded border-slate-300 text-[#005aab] focus:ring-[#005aab]"
                  />
                  <span>Cuối tuần (T6)</span>
                </label>
                <label className="inline-flex items-center gap-1.5 text-[11.5px] font-semibold text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    disabled={periodicBusy}
                    checked={Boolean(status.periodicReport?.monthlyEnabled ?? true)}
                    onChange={(e) =>
                      void handleSavePeriodicReport({ monthlyEnabled: e.target.checked })
                    }
                    className="rounded border-slate-300 text-[#005aab] focus:ring-[#005aab]"
                  />
                  <span>Cuối tháng</span>
                </label>
                <input
                  type="time"
                  value={periodicTimeInput}
                  disabled={periodicBusy}
                  onChange={(e) => setPeriodicTimeInput(e.target.value)}
                  onBlur={(e) => void handleSavePeriodicReport({ timeStr: e.target.value })}
                  className="h-7 px-2 rounded-lg border border-slate-300 bg-white text-[11px] font-mono text-slate-800"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  { type: 'debt' as const, label: 'Tra công nợ toàn nhóm' },
                  { type: 'chatbot' as const, label: 'Tra HĐ ChatBot tồn đọng' },
                  { type: 'weekly' as const, label: 'Báo cáo cuối tuần' },
                  { type: 'monthly' as const, label: 'Báo cáo cuối tháng' },
                ]
              ).map((btn) => (
                <div key={btn.type} className="inline-flex items-center rounded-lg border border-slate-200 bg-white overflow-hidden shadow-2xs">
                  <button
                    type="button"
                    disabled={periodicBusy}
                    onClick={() =>
                      void handleSavePeriodicReport({ testType: btn.type, previewOnly: true })
                    }
                    className="h-7 px-2.5 hover:bg-slate-50 text-[11px] font-semibold text-slate-700 inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                    title="Xem trước ngay trên Web"
                  >
                    {periodicActionBusy === `${btn.type}:preview` ? (
                      <Loader2 className="w-3 h-3 animate-spin" />
                    ) : (
                      <Eye className="w-3 h-3 text-slate-500" />
                    )}
                    <span>{btn.label}</span>
                  </button>
                  <button
                    type="button"
                    disabled={!hasAuthorizedChats || periodicBusy}
                    onClick={() =>
                      void handleSavePeriodicReport({ testType: btn.type, previewOnly: false })
                    }
                    className="h-7 px-2 border-l border-slate-200 bg-sky-50 hover:bg-sky-100 text-[#005aab] text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                    title="Gửi báo cáo này lên Telegram ngay"
                  >
                    {periodicActionBusy === `${btn.type}:send` ? (
                      <Loader2 className="w-3 h-3 animate-spin" />
                    ) : (
                      <Send className="w-3 h-3" />
                    )}
                    <span>Tele</span>
                  </button>
                </div>
              ))}
            </div>

            {periodicPreview && (
              <div className="rounded-lg bg-slate-900 text-slate-100 p-3 space-y-1.5">
                <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-slate-700/80">
                  <span className="text-[11px] font-bold text-sky-300">
                    {periodicPreview.title}
                  </span>
                  <button
                    type="button"
                    onClick={() => setPeriodicPreview(null)}
                    className="p-0.5 rounded hover:bg-slate-800 text-slate-400 hover:text-white cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
                <pre className="text-[11px] leading-relaxed whitespace-pre-wrap font-sans max-h-60 overflow-y-auto text-slate-100">
                  {periodicPreview.text}
                </pre>
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 text-[11px]">
            <div className="rounded-lg border border-slate-100 bg-slate-50/70 p-2.5 flex items-start gap-2">
              <FileSignature className="w-4 h-4 text-[#005aab] shrink-0 mt-0.5" />
              <div>
                <div className="font-bold text-slate-800">
                  Xuất Word (.docx) — <code className="font-mono text-[#005aab]">/xuatword</code>
                </div>
                <div className="text-slate-500">
                  Tải file Word chuẩn mẫu VNPT trực tiếp trong Telegram bằng nút bấm hoặc lệnh.
                </div>
              </div>
            </div>

            <div className="rounded-lg border border-slate-100 bg-slate-50/70 p-2.5 flex items-start gap-2">
              <QrCode className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
              <div>
                <div className="font-bold text-slate-800">
                  Báo giá &amp; VietQR — <code className="font-mono text-[#005aab]">/baogia</code>,{' '}
                  <code className="font-mono text-[#005aab]">/qr</code>
                </div>
                <div className="text-slate-500">
                  Tra nhanh giá gói cước và gửi ảnh mã QR SHB kèm đúng số tiền chuyển tiếp khách.
                </div>
              </div>
            </div>

            <div className="rounded-lg border border-slate-100 bg-slate-50/70 p-2.5 flex items-start gap-2">
              <Receipt className="w-4 h-4 text-indigo-600 shrink-0 mt-0.5" />
              <div>
                <div className="font-bold text-slate-800">Gạch nợ 1 chạm &amp; OCR UNC/HĐ</div>
                <div className="text-slate-500">
                  Bấm nút Thu tiền / Xuất HĐ trong <code className="font-mono">/congno</code> hoặc gửi ảnh UNC kèm chữ &ldquo;đối soát&rdquo;.
                </div>
              </div>
            </div>

            <div className="rounded-lg border border-slate-100 bg-slate-50/70 p-2.5 flex items-start gap-2">
              <Mic className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
              <div>
                <div className="font-bold text-slate-800">Ra lệnh bằng Giọng nói (Voice)</div>
                <div className="text-slate-500">
                  Gửi ghi âm hỏi doanh thu, công nợ, báo giá hoặc đọc &ldquo;tạo hợp đồng...&rdquo; khi di chuyển.
                </div>
              </div>
            </div>

            <div className="rounded-lg border border-slate-100 bg-slate-50/70 p-2.5 flex items-start gap-2">
              <MessageSquare className="w-4 h-4 text-sky-600 shrink-0 mt-0.5" />
              <div>
                <div className="font-bold text-slate-800">
                  Soạn tin nhắc khách — <code className="font-mono text-[#005aab]">/nhackh</code>
                </div>
                <div className="text-slate-500">
                  Tự soạn tin nhắn thanh toán/gia hạn chuẩn lịch sự để chạm copy gửi Zalo khách.
                </div>
              </div>
            </div>

            <div className="rounded-lg border border-slate-100 bg-slate-50/70 p-2.5 flex items-start gap-2">
              <UserPlus className="w-4 h-4 text-teal-600 shrink-0 mt-0.5" />
              <div>
                <div className="font-bold text-slate-800">
                  Lưu danh bạ KH — <code className="font-mono text-[#005aab]">/luukh</code>
                </div>
                <div className="text-slate-500">
                  Gửi ảnh GPKD/CCCD hoặc text kèm <code className="font-mono">/luukh</code> để lưu vào Danh bạ web.
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Main Inbox Split Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 flex-1 min-h-[420px]">
        {/* Left List */}
        <div className="lg:col-span-5 rounded-xl border border-slate-200 bg-white flex flex-col overflow-hidden">
          <div className="p-3 border-b border-slate-100 space-y-2.5 bg-slate-50/70">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-slate-800">
                Hộp thư hợp đồng từ Telegram ({items.length})
              </span>
              {pendingCount > 0 && (
                <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 text-[10.5px] font-bold">
                  {pendingCount} chờ tạo HĐ
                </span>
              )}
            </div>

            <div className="flex items-center gap-1.5">
              <div className="relative flex-1">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Tìm tên KH, MST, dịch vụ..."
                  className="w-full h-8 pl-8 pr-2.5 rounded-lg border border-slate-200 bg-white text-xs focus:outline-none focus:ring-2 focus:ring-[#005aab]/25"
                />
              </div>
              <div className="flex rounded-lg border border-slate-200 bg-white p-0.5 shrink-0">
                {[
                  { id: 'ALL' as const, label: 'Tất cả' },
                  { id: 'NEW' as const, label: 'Chờ tạo' },
                  { id: 'LINKED' as const, label: 'Đã link' },
                ].map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setFilterStatus(f.id)}
                    className={`h-6 px-2 rounded-md text-[11px] font-semibold cursor-pointer ${
                      filterStatus === f.id
                        ? 'bg-[#005aab] text-white'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="flex-1 overflow-y-auto divide-y divide-slate-100">
            {inboxLoading ? (
              <div className="p-6 text-center text-xs text-slate-500">
                Đang tải hộp thư Telegram...
              </div>
            ) : filteredItems.length === 0 ? (
              <div className="p-8 text-center space-y-2 text-slate-500">
                <Bot className="w-8 h-8 mx-auto text-slate-300" />
                <p className="text-xs font-semibold text-slate-700">
                  Chưa có tin nhắn hợp đồng nào từ Telegram
                </p>
                <p className="text-[11px] leading-relaxed">
                  Khi bạn nhắn tin, gửi ảnh GPKD/Zalo hoặc gửi PDF/Word cho bot trên Telegram, AI sẽ bóc tách và hiện ngay tại đây để bạn bấm tạo hợp đồng.
                </p>
              </div>
            ) : (
              filteredItems.map((it) => {
                const active = selectedItem?.id === it.id;
                const customerLabel =
                  it.parsed.customerName ||
                  it.taxLookup?.customerName ||
                  it.parsed.taxId ||
                  'Chưa rõ khách hàng';
                const svcLabel =
                  it.parsed.services.join(', ') || it.parsed.serviceName || 'Chưa rõ dịch vụ';
                return (
                  <button
                    key={it.id}
                    type="button"
                    onClick={() => setSelectedId(it.id)}
                    className={`w-full text-left p-3 transition cursor-pointer flex flex-col gap-1.5 ${
                      active
                        ? 'bg-sky-50/90 border-l-4 border-l-[#005aab]'
                        : 'hover:bg-slate-50 border-l-4 border-l-transparent'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span className="text-xs font-bold text-slate-900 line-clamp-1">
                        {customerLabel}
                      </span>
                      <span
                        className={`px-1.5 py-0.5 rounded text-[10px] font-bold shrink-0 ${
                          it.status === 'LINKED'
                            ? 'bg-emerald-100 text-emerald-700'
                            : it.status === 'REJECTED'
                              ? 'bg-amber-100 text-amber-800'
                              : it.status === 'DELETED'
                                ? 'bg-rose-100 text-rose-700'
                                : it.status === 'IGNORED'
                                  ? 'bg-slate-100 text-slate-500'
                                  : 'bg-sky-100 text-sky-800'
                        }`}
                      >
                        {it.status === 'LINKED'
                          ? 'Đã hoàn thiện'
                          : it.status === 'REJECTED'
                            ? 'Đã từ chối'
                            : it.status === 'DELETED'
                              ? 'Đã xóa'
                              : it.status === 'IGNORED'
                                ? 'Đã ẩn'
                                : 'Chờ tạo HĐ'}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-600">
                      {it.parsed.taxId && (
                        <span className="font-mono font-semibold text-slate-700">
                          MST: {it.parsed.taxId}
                        </span>
                      )}
                      <span className="text-[#005aab] font-semibold truncate">{svcLabel}</span>
                      {it.parsed.feePreTax > 0 && (
                        <span className="font-bold text-emerald-700 tabular-nums">
                          • {formatVND(it.parsed.feePreTax)}
                        </span>
                      )}
                    </div>

                    <div className="flex items-center justify-between gap-2 text-[10.5px] text-slate-400">
                      <span className="inline-flex items-center gap-1.5 truncate">
                        {it.sourceKind === 'PHOTO' ? (
                          <FileImage className="w-3 h-3 text-indigo-500 shrink-0" />
                        ) : (
                          <FileText className="w-3 h-3 text-sky-500 shrink-0" />
                        )}
                        <span className="truncate">
                          {sourceKindLabel(it.sourceKind)} • {it.senderName}
                        </span>
                        <span className="px-1.5 py-0.5 rounded bg-blue-50 text-[#005aab] font-mono font-semibold text-[10px] shrink-0">
                          → @{it.targetOwnerUsername || 'admin'}
                        </span>
                      </span>
                      <span className="shrink-0">{formatTimeShort(it.receivedAt)}</span>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* Right Detail & Link to Contract Actions */}
        <div className="lg:col-span-7 rounded-xl border border-slate-200 bg-white flex flex-col overflow-hidden">
          {!selectedItem ? (
            <div className="flex-1 flex flex-col items-center justify-center p-8 text-center text-slate-400 space-y-2">
              <Link2 className="w-9 h-9 text-slate-300" />
              <p className="text-xs font-semibold text-slate-600">
                Chọn một tin nhắn Telegram bên trái để xem thông tin bóc tách và link tạo hợp đồng
              </p>
            </div>
          ) : (
            <div className="p-4 space-y-4 flex-1 flex flex-col">
              {/* Header */}
              <div className="flex flex-wrap items-start justify-between gap-2 pb-3 border-b border-slate-100">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h4 className="text-sm font-bold text-slate-900">
                      {selectedItem.parsed.customerName ||
                        selectedMatchedCustomer?.customerName ||
                        selectedItem.taxLookup?.customerName ||
                        'Hồ sơ chưa rõ tên đơn vị'}
                    </h4>
                    {selectedMatchedCustomer ? (
                      <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[10.5px] font-bold inline-flex items-center gap-1">
                        <UserCheck className="w-3 h-3" />
                        <span>Khách hàng cũ ({selectedMatchedCustomer.contractCount} HĐ)</span>
                      </span>
                    ) : selectedItem.taxLookup?.found ? (
                      <span className="px-2 py-0.5 rounded-full bg-blue-100 text-blue-800 text-[10.5px] font-bold inline-flex items-center gap-1">
                        <Building2 className="w-3 h-3" />
                        <span>Đã đối chiếu Thuế</span>
                      </span>
                    ) : null}
                  </div>
                  <p className="text-[11px] text-slate-500 mt-0.5 flex flex-wrap items-center gap-1.5">
                    <span>
                      Gửi từ <strong>{selectedItem.senderName}</strong>{' '}
                      {selectedItem.senderUsername && `(${selectedItem.senderUsername})`} •{' '}
                      {formatTimeShort(selectedItem.receivedAt)}
                      {selectedItem.fileName ? ` • Tệp: ${selectedItem.fileName}` : ''}
                    </span>
                    <span className="px-1.5 py-0.5 rounded bg-blue-50 border border-blue-200 text-[#005aab] font-mono font-semibold text-[10.5px]">
                      Tài khoản nhận: @{selectedItem.targetOwnerUsername || 'admin'}
                    </span>
                  </p>
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => void handleToggleIgnore(selectedItem)}
                    className="h-7 px-2.5 rounded-lg border border-slate-200 hover:bg-slate-100 text-[11px] font-semibold text-slate-600 cursor-pointer"
                  >
                    {selectedItem.status === 'IGNORED' ? 'Khôi phục' : 'Ẩn tin'}
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleDeleteItem(selectedItem)}
                    className="h-7 w-7 rounded-lg border border-slate-200 hover:bg-rose-50 hover:text-rose-600 text-slate-400 inline-flex items-center justify-center cursor-pointer"
                    title="Xóa tin nhắn"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              {/* Raw Message & AI Summary */}
              {selectedItem.rawText && (
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 space-y-1">
                  <div className="text-[10.5px] font-bold uppercase tracking-wide text-slate-500">
                    Nội dung gốc gửi từ Telegram
                  </div>
                  <p className="text-xs text-slate-800 whitespace-pre-wrap leading-relaxed">
                    {selectedItem.rawText}
                  </p>
                </div>
              )}

              {selectedItem.parsed.summaryNote && (
                <div className="rounded-xl border border-indigo-200 bg-indigo-50/70 px-3 py-2 text-xs text-indigo-950 flex items-start gap-2">
                  <Sparkles className="w-4 h-4 text-indigo-600 shrink-0 mt-0.5" />
                  <span>{selectedItem.parsed.summaryNote}</span>
                </div>
              )}

              {/* Structured Extracted Grid */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div className="rounded-xl border border-slate-200 p-3 space-y-1.5">
                  <div className="font-bold text-slate-800 border-b border-slate-100 pb-1">
                    Thông tin Bên A (Khách hàng)
                  </div>
                  <div>
                    <span className="text-slate-500">MST / CCCD: </span>
                    <strong className="font-mono text-slate-900">
                      {selectedItem.parsed.taxId || selectedMatchedCustomer?.taxId || '—'}
                    </strong>
                  </div>
                  <div>
                    <span className="text-slate-500">Đơn vị: </span>
                    <span className="font-semibold text-slate-800">
                      {selectedMatchedCustomer?.customerName ||
                        selectedItem.parsed.customerName ||
                        selectedItem.taxLookup?.customerName ||
                        '—'}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-500">Địa chỉ: </span>
                    <span className="text-slate-700">
                      {selectedMatchedCustomer?.customerAddress ||
                        selectedItem.parsed.customerAddress ||
                        selectedItem.taxLookup?.address ||
                        '—'}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-500">Đại diện: </span>
                    <span className="text-slate-700">
                      {selectedMatchedCustomer?.representativeName ||
                        selectedItem.parsed.representativeName ||
                        selectedItem.taxLookup?.representativeName ||
                        '—'}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-500">Đầu mối / SĐT / Email: </span>
                    <span className="text-slate-700">
                      {[
                        selectedItem.parsed.handoverContactName ||
                          selectedMatchedCustomer?.handoverContactName,
                        selectedItem.parsed.handoverContactPhone ||
                          selectedItem.parsed.phone ||
                          selectedMatchedCustomer?.customerPhone,
                        selectedItem.parsed.email || selectedMatchedCustomer?.customerEmail,
                      ]
                        .filter(Boolean)
                        .join(' • ') || '—'}
                    </span>
                  </div>
                </div>

                <div className="rounded-xl border border-slate-200 p-3 space-y-1.5">
                  <div className="font-bold text-slate-800 border-b border-slate-100 pb-1">
                    Dịch vụ &amp; Giá trị Hợp đồng
                  </div>
                  <div>
                    <span className="text-slate-500">Dịch vụ: </span>
                    <strong className="text-[#005aab]">
                      {selectedItem.parsed.services.join(', ') ||
                        selectedItem.parsed.serviceName ||
                        '—'}
                    </strong>
                  </div>
                  <div>
                    <span className="text-slate-500">Hình thức: </span>
                    <span className="font-semibold text-slate-800">
                      {selectedItem.parsed.registrationType === 'RENEW' ? 'Gia hạn' : 'Cấp mới'}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-500">Gói cước: </span>
                    <span className="font-semibold text-slate-800">
                      {selectedItem.parsed.matchedQuotePackageName ||
                        selectedItem.parsed.packageName ||
                        '—'}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-500">Chu kỳ / SL: </span>
                    <span className="text-slate-800">
                      {selectedItem.parsed.cycleMonths > 0
                        ? `${selectedItem.parsed.cycleMonths} tháng`
                        : 'Theo gói'}{' '}
                      • SL: {selectedItem.parsed.serviceQty || 1}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-500">Phí DV trước thuế: </span>
                    <strong className="text-emerald-700 tabular-nums">
                      {selectedItem.parsed.feePreTax > 0
                        ? formatVND(selectedItem.parsed.feePreTax)
                        : 'Chưa rõ (nhập hoặc chọn báo giá)'}
                    </strong>
                  </div>
                  {selectedItem.parsed.equipmentFee > 0 && (
                    <div>
                      <span className="text-slate-500">Thiết bị / Token: </span>
                      <span className="font-semibold text-slate-800 tabular-nums">
                        {formatVND(selectedItem.parsed.equipmentFee)} (x
                        {selectedItem.parsed.equipmentQty || 1})
                      </span>
                    </div>
                  )}
                </div>
              </div>

              {selectedItem.linkedContractNote && (
                <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-[11.5px] text-emerald-800 flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span>
                    {selectedItem.linkedContractNote}
                    {selectedItem.linkedAt
                      ? ` (${formatTimeShort(selectedItem.linkedAt)})`
                      : ''}
                  </span>
                </div>
              )}

              {/* Action Buttons */}
              <div className="mt-auto pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
                <button
                  type="button"
                  disabled={creatingId === selectedItem.id}
                  onClick={() => void handleTriggerAction(selectedItem, 'zalo')}
                  className="h-9 px-3.5 rounded-lg bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 text-indigo-700 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                >
                  <Wand2 className="w-3.5 h-3.5" />
                  <span>Đưa sang Bóc tách &amp; Sửa chi tiết</span>
                </button>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={creatingId === selectedItem.id}
                    onClick={() => void handleTriggerAction(selectedItem, 'modal')}
                    className="h-9 px-3 rounded-lg bg-white hover:bg-slate-100 border border-slate-300 text-slate-700 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                  >
                    <FilePlus2 className="w-3.5 h-3.5 text-[#005aab]" />
                    <span>Mở form Công việc</span>
                  </button>

                  <button
                    type="button"
                    disabled={creatingId === selectedItem.id}
                    onClick={() => void handleTriggerAction(selectedItem, 'exportDraft')}
                    className="h-9 px-3 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                  >
                    <FileSignature className="w-3.5 h-3.5" />
                    <span>Xuất Word HĐ</span>
                  </button>

                  <button
                    type="button"
                    disabled={creatingId === selectedItem.id}
                    onClick={() => void handleTriggerAction(selectedItem, 'saveWord')}
                    className="h-9 px-3.5 rounded-lg btn-primary-vnpt text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60 shadow-xs"
                  >
                    {creatingId === selectedItem.id ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Plus className="w-3.5 h-3.5" />
                    )}
                    <span>Lưu CV &amp; Xuất HĐ</span>
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
