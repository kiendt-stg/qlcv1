import { ContractRecord } from '../types';
import { ParsedZaloMessageData } from './aiZaloParser';
import { QuoteTemplateMeta, getQuotePackages } from './quoteStore';
import { TaxLookupResult } from './taxLookup';

export interface PairedTelegramChat {
  chatId: string;
  title: string;
  username: string;
  pairedAt: string;
  ownerUsername?: string;
}

export interface TelegramPresetQuestion {
  id: string;
  command: string;
  category: 'revenue' | 'debt' | 'renewal' | 'income';
  categoryLabel: string;
  buttonLabel: string;
  sampleQuestion: string;
  description: string;
}

export interface TelegramProjectSyncInfo {
  ownerUsername: string;
  displayName: string;
  recordCount: number;
  monthlyTarget: number;
  syncedAt: string;
}

export interface TelegramMorningDigestConfig {
  enabled: boolean;
  hourVN: number;
  minuteVN: number;
}

export interface TelegramCustomPreset {
  id: string;
  trigger: string;
  label: string;
  description: string;
  template: string;
  defaultOwner?: string;
  enabled: boolean;
  updatedAt: string;
}

export interface TelegramCustomVariable {
  key: string;
  label: string;
  description: string;
}

export interface TelegramPeriodicReportConfig {
  weeklyEnabled: boolean;
  monthlyEnabled: boolean;
  hourVN: number;
  minuteVN: number;
  lastWeeklySentKey?: string;
  lastMonthlySentKey?: string;
}

export interface TelegramBotStatus {
  configured: boolean;
  botUsername: string;
  botName: string;
  canJoinGroups: boolean;
  mode: 'unconfigured' | 'polling' | 'webhook';
  webhookUrl: string;
  appBaseUrl: string;
  pairedChats: PairedTelegramChat[];
  allowedEnvCount: number;
  activePairingCode: { code: string; expiresAt: string } | null;
  pendingCount: number;
  totalCount: number;
  lastSyncAt: string;
  lastError: string;
  presetQuestions?: TelegramPresetQuestion[];
  customPresets?: TelegramCustomPreset[];
  customVariables?: TelegramCustomVariable[];
  projectSync?: TelegramProjectSyncInfo | null;
  morningDigest?: TelegramMorningDigestConfig;
  periodicReport?: TelegramPeriodicReportConfig;
  error?: string;
}

export interface TelegramInboxItem {
  id: string;
  updateId: number;
  messageId: number;
  chatId: string;
  chatTitle: string;
  senderName: string;
  senderUsername: string;
  targetOwnerUsername?: string;
  receivedAt: string;
  sourceKind: 'TEXT' | 'PHOTO' | 'PDF' | 'DOCX' | 'TEXT_FILE';
  fileName?: string;
  rawText: string;
  parsed: ParsedZaloMessageData;
  taxLookup: TaxLookupResult | null;
  status: 'NEW' | 'LINKED' | 'IGNORED' | 'REJECTED' | 'DELETED';
  linkedContractNote?: string;
  linkedAt?: string;
  dismissedReason?: string;
  dismissedAt?: string;
  dismissedBy?: string;
}

// Keep server session Bearer token strictly in memory (never in localStorage/sessionStorage)
let inMemoryServerSessionToken = '';
let inMemoryServerSessionUser = '';
let inMemoryServerSessionIsAdmin = false;
let proxyRateLimitedUntilMs = 0;
let lastContextPushKey = '';
let lastContextPushAtMs = 0;

export function isProxyRateLimited(): boolean {
  return Date.now() < proxyRateLimitedUntilMs;
}

function recordProxyRateLimit(resp?: Response | null): void {
  if (resp && resp.status === 429) {
    proxyRateLimitedUntilMs = Date.now() + 30_000;
  }
}

export function clearServerSession(): void {
  inMemoryServerSessionToken = '';
  inMemoryServerSessionUser = '';
  inMemoryServerSessionIsAdmin = false;
  lastContextPushKey = '';
}

export function hasServerSession(): boolean {
  return Boolean(inMemoryServerSessionToken);
}

export function getServerSessionInfo(): { username: string; isAdmin: boolean } | null {
  if (!inMemoryServerSessionToken || !inMemoryServerSessionUser) return null;
  return {
    username: inMemoryServerSessionUser,
    isAdmin: inMemoryServerSessionIsAdmin,
  };
}

export async function establishServerSession(
  username: string,
  password: string
): Promise<{ ok: boolean; username: string; isAdmin: boolean }> {
  const uname = String(username || '').trim().toLowerCase();
  const pwd = String(password || '');
  if (!uname || !pwd) {
    clearServerSession();
    return { ok: false, username: '', isAdmin: false };
  }
  try {
    const resp = await fetch('/api/auth/session', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: uname, password: pwd }),
    });
    const data = (await resp.json().catch(() => ({}))) as {
      ok?: boolean;
      token?: string;
      username?: string;
      isAdmin?: boolean;
    };
    if (!resp.ok || !data.ok || !data.token) {
      clearServerSession();
      return { ok: false, username: '', isAdmin: false };
    }
    inMemoryServerSessionToken = String(data.token);
    inMemoryServerSessionUser = String(data.username || uname).toLowerCase();
    inMemoryServerSessionIsAdmin = Boolean(data.isAdmin);
    return {
      ok: true,
      username: inMemoryServerSessionUser,
      isAdmin: inMemoryServerSessionIsAdmin,
    };
  } catch {
    return { ok: false, username: '', isAdmin: false };
  }
}

function buildAuthHeaders(extra?: Record<string, string>): Record<string, string> {
  const headers: Record<string, string> = { ...(extra || {}) };
  if (inMemoryServerSessionToken) {
    headers.Authorization = `Bearer ${inMemoryServerSessionToken}`;
  }
  return headers;
}

export async function fetchTelegramBotStatus(forceRefresh = false): Promise<TelegramBotStatus> {
  if (!forceRefresh && isProxyRateLimited()) {
    throw new Error('Máy chủ đang tạm giới hạn tần suất (429). Vui lòng đợi vài giây.');
  }
  const resp = await fetch(`/api/telegram/status${forceRefresh ? '?refresh=1' : ''}`, {
    headers: buildAuthHeaders(),
  });
  recordProxyRateLimit(resp);
  const data = (await resp.json().catch(() => ({}))) as Partial<TelegramBotStatus> & {
    error?: string;
  };
  if (!resp.ok && !data.configured) {
    throw new Error(data.error || 'Không thể kiểm tra trạng thái Bot Telegram.');
  }
  return {
    configured: Boolean(data.configured),
    botUsername: String(data.botUsername || ''),
    botName: String(data.botName || ''),
    canJoinGroups: Boolean(data.canJoinGroups),
    mode:
      data.mode === 'webhook'
        ? 'webhook'
        : data.mode === 'polling'
          ? 'polling'
          : 'unconfigured',
    webhookUrl: String(data.webhookUrl || ''),
    appBaseUrl: String(data.appBaseUrl || ''),
    pairedChats: Array.isArray(data.pairedChats) ? data.pairedChats : [],
    allowedEnvCount: Number(data.allowedEnvCount) || 0,
    activePairingCode: data.activePairingCode || null,
    pendingCount: Number(data.pendingCount) || 0,
    totalCount: Number(data.totalCount) || 0,
    lastSyncAt: String(data.lastSyncAt || ''),
    lastError: String(data.lastError || ''),
    presetQuestions: Array.isArray(data.presetQuestions) ? data.presetQuestions : [],
    customPresets: Array.isArray(data.customPresets) ? data.customPresets : [],
    customVariables: Array.isArray(data.customVariables) ? data.customVariables : [],
    projectSync: data.projectSync || null,
    morningDigest: data.morningDigest || { enabled: true, hourVN: 8, minuteVN: 0 },
    periodicReport: data.periodicReport || {
      weeklyEnabled: true,
      monthlyEnabled: true,
      hourVN: 17,
      minuteVN: 0,
    },
    ...(data.error ? { error: String(data.error) } : {}),
  };
}

export async function pushTelegramCatalogContext(params: {
  availableServices: string[];
  quotes: QuoteTemplateMeta[];
  ownerUsername?: string;
  displayName?: string;
  monthlyTarget?: number;
  selectedPeriod?: string;
  records?: ContractRecord[];
}): Promise<{ ok?: boolean; ownerUsername?: string; recordCount?: number } | undefined> {
  if (!inMemoryServerSessionToken) return undefined;
  const quotePackagesSummary = params.quotes
    .flatMap((q) => {
      const pkgs = getQuotePackages(q);
      return pkgs.map((pkg) => ({
        quoteName: q.name,
        serviceName:
          pkg.serviceName && pkg.serviceName !== 'ALL'
            ? pkg.serviceName
            : q.serviceName !== 'ALL'
              ? q.serviceName
              : '',
        packageName: pkg.packageName,
        cycleMonths: pkg.cycleMonths || 0,
        feePreTax: pkg.feePreTax || 0,
        equipmentFee: pkg.equipmentFee || 0,
        equipmentQty: pkg.equipmentQty || 0,
      }));
    })
    .slice(0, 80);

  const compactRecords = Array.isArray(params.records)
    ? params.records.slice(0, 3000).map((r) => ({
        id: r.id,
        contractDate: r.contractDate || '',
        docStatus: r.docStatus || '',
        paymentCode: r.paymentCode || '',
        subscriberCode: r.subscriberCode || '',
        services: Array.isArray(r.services) ? r.services : [],
        service: r.service || '',
        taxId: r.taxId || '',
        customerName: r.customerName || '',
        ...(r.customerPhone ? { customerPhone: r.customerPhone } : {}),
        packageName: r.packageName || '',
        cycleMonths: r.cycleMonths || 0,
        serviceQty: r.serviceQty ?? 1,
        feePreTax: r.feePreTax || 0,
        ...(r.taxRatePct !== undefined && r.taxRatePct !== null
          ? { taxRatePct: r.taxRatePct }
          : {}),
        ...(r.serviceTaxOverride !== undefined && r.serviceTaxOverride !== null
          ? { serviceTaxOverride: r.serviceTaxOverride }
          : {}),
        equipmentFee: r.equipmentFee || 0,
        equipmentQty: r.equipmentQty || 0,
        invoiceDate: r.invoiceDate || '',
        invoiceNo: r.invoiceNo || '',
        paymentDate: r.paymentDate || '',
        unitSalaryPct: r.unitSalaryPct || 0,
        commissionPct: r.commissionPct || 0,
        ...(r.contractNumber ? { contractNumber: r.contractNumber } : {}),
        note: (r.note || '').slice(0, 300),
      }))
    : undefined;

  if (isProxyRateLimited()) return undefined;
  const payloadObj = {
    availableServices: params.availableServices,
    quotePackagesSummary,
    ...(params.ownerUsername ? { ownerUsername: params.ownerUsername } : {}),
    ...(params.displayName ? { displayName: params.displayName } : {}),
    ...(typeof params.monthlyTarget === 'number'
      ? { monthlyTarget: params.monthlyTarget }
      : {}),
    ...(params.selectedPeriod ? { selectedPeriod: params.selectedPeriod } : {}),
    ...(compactRecords ? { records: compactRecords } : {}),
  };
  const serializedPayload = JSON.stringify(payloadObj);
  const now = Date.now();
  if (serializedPayload === lastContextPushKey && now - lastContextPushAtMs < 120_000) {
    return undefined;
  }

  const resp = await fetch('/api/telegram/context', {
    method: 'POST',
    headers: buildAuthHeaders({ 'Content-Type': 'application/json' }),
    body: serializedPayload,
  }).catch(() => undefined);

  if (resp) recordProxyRateLimit(resp);
  if (!resp || !resp.ok) return undefined;
  lastContextPushKey = serializedPayload;
  lastContextPushAtMs = now;
  return (await resp.json().catch(() => undefined)) as
    | { ok?: boolean; ownerUsername?: string; recordCount?: number }
    | undefined;
}

export async function generateTelegramPairingCode(): Promise<{
  code: string;
  expiresAt: string;
}> {
  const resp = await fetch('/api/telegram/pairing-code', {
    method: 'POST',
    headers: buildAuthHeaders(),
  });
  const data = (await resp.json().catch(() => ({}))) as {
    code?: string;
    expiresAt?: string;
    error?: string;
  };
  if (!resp.ok || !data.code) {
    throw new Error(data.error || 'Không thể tạo mã ghép nối Telegram.');
  }
  return {
    code: data.code,
    expiresAt: String(data.expiresAt || ''),
  };
}

export async function assignPairedTelegramChatOwner(
  chatId: string,
  ownerUsername: string
): Promise<PairedTelegramChat[]> {
  const resp = await fetch(`/api/telegram/paired-chats/${encodeURIComponent(chatId)}`, {
    method: 'PATCH',
    headers: buildAuthHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({ ownerUsername: ownerUsername.trim().toLowerCase() }),
  });
  const data = (await resp.json().catch(() => ({}))) as {
    pairedChats?: PairedTelegramChat[];
    error?: string;
  };
  if (!resp.ok) {
    throw new Error(data.error || 'Không thể gán tài khoản cho chat Telegram.');
  }
  return Array.isArray(data.pairedChats) ? data.pairedChats : [];
}

export async function removePairedTelegramChat(
  chatId: string
): Promise<PairedTelegramChat[]> {
  const resp = await fetch(`/api/telegram/paired-chats/${encodeURIComponent(chatId)}`, {
    method: 'DELETE',
    headers: buildAuthHeaders(),
  });
  const data = (await resp.json().catch(() => ({}))) as {
    pairedChats?: PairedTelegramChat[];
    error?: string;
  };
  if (!resp.ok) {
    throw new Error(data.error || 'Không thể hủy ghép nối chat Telegram.');
  }
  return Array.isArray(data.pairedChats) ? data.pairedChats : [];
}

export async function restorePairedTelegramChats(
  chats: PairedTelegramChat[],
  ownerUsername?: string
): Promise<PairedTelegramChat[]> {
  if (!Array.isArray(chats) || chats.length === 0) return [];
  if (!inMemoryServerSessionToken) return [];
  const resp = await fetch('/api/telegram/restore-paired-chats', {
    method: 'POST',
    headers: buildAuthHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({
      chats,
      ...(ownerUsername ? { ownerUsername } : {}),
    }),
  });
  const data = (await resp.json().catch(() => ({}))) as {
    pairedChats?: PairedTelegramChat[];
  };
  return Array.isArray(data.pairedChats) ? data.pairedChats : [];
}

export async function sendTelegramPresetOrQuestion(params: {
  presetId?: string;
  question?: string;
  ownerUsername?: string;
  chatId?: string;
}): Promise<{ ok: boolean; sentCount: number; previewText: string }> {
  const resp = await fetch('/api/telegram/send-preset', {
    method: 'POST',
    headers: buildAuthHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(params),
  });
  const data = (await resp.json().catch(() => ({}))) as {
    ok?: boolean;
    sentCount?: number;
    previewText?: string;
    error?: string;
  };
  if (!resp.ok || !data.ok) {
    throw new Error(data.error || 'Không thể gửi câu hỏi lên Telegram.');
  }
  return {
    ok: true,
    sentCount: Number(data.sentCount) || 0,
    previewText: String(data.previewText || ''),
  };
}

export async function fetchTelegramInbox(ownerFilter?: string): Promise<TelegramInboxItem[]> {
  if (!inMemoryServerSessionToken || isProxyRateLimited()) return [];
  const qs = ownerFilter ? `?owner=${encodeURIComponent(ownerFilter)}` : '';
  const resp = await fetch(`/api/telegram/inbox${qs}`, {
    headers: buildAuthHeaders(),
  });
  recordProxyRateLimit(resp);
  const data = (await resp.json().catch(() => ({}))) as {
    items?: TelegramInboxItem[];
    error?: string;
  };
  if (!resp.ok) {
    throw new Error(data.error || 'Không thể tải hộp thư Telegram.');
  }
  return Array.isArray(data.items) ? data.items : [];
}

export async function syncTelegramInboxNow(): Promise<{
  synced: boolean;
  newCount: number;
  skippedBecauseWebhook?: boolean;
  items: TelegramInboxItem[];
  pairedChats: PairedTelegramChat[];
  lastSyncAt: string;
}> {
  const resp = await fetch('/api/telegram/sync', {
    method: 'POST',
    headers: buildAuthHeaders(),
  });
  const data = (await resp.json().catch(() => ({}))) as {
    synced?: boolean;
    newCount?: number;
    skippedBecauseWebhook?: boolean;
    items?: TelegramInboxItem[];
    pairedChats?: PairedTelegramChat[];
    lastSyncAt?: string;
    error?: string;
  };
  if (!resp.ok) {
    throw new Error(data.error || 'Không thể đồng bộ tin nhắn từ Telegram.');
  }
  return {
    synced: Boolean(data.synced),
    newCount: Number(data.newCount) || 0,
    skippedBecauseWebhook: Boolean(data.skippedBecauseWebhook),
    items: Array.isArray(data.items) ? data.items : [],
    pairedChats: Array.isArray(data.pairedChats) ? data.pairedChats : [],
    lastSyncAt: String(data.lastSyncAt || ''),
  };
}

export async function updateTelegramInboxStatus(
  id: string,
  status: 'NEW' | 'LINKED' | 'IGNORED' | 'REJECTED' | 'DELETED',
  linkedContractNote?: string
): Promise<TelegramInboxItem> {
  const resp = await fetch(`/api/telegram/inbox/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    headers: buildAuthHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({ status, linkedContractNote }),
  });
  const data = (await resp.json().catch(() => ({}))) as {
    item?: TelegramInboxItem;
    error?: string;
  };
  if (!resp.ok || !data.item) {
    throw new Error(data.error || 'Không thể cập nhật trạng thái tin nhắn Telegram.');
  }
  return data.item;
}

export async function deleteTelegramInboxItem(id: string): Promise<void> {
  const resp = await fetch(`/api/telegram/inbox/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    headers: buildAuthHeaders(),
  });
  if (!resp.ok) {
    const data = (await resp.json().catch(() => ({}))) as { error?: string };
    throw new Error(data.error || 'Không thể xóa tin nhắn Telegram.');
  }
}

export async function dismissTelegramInboxItem(
  id: string,
  params: { action: 'complete' | 'reject' | 'delete'; reason?: string }
): Promise<{ ok: boolean; telegramNotified: boolean; item?: TelegramInboxItem }> {
  const resp = await fetch(`/api/telegram/inbox/${encodeURIComponent(id)}/dismiss`, {
    method: 'POST',
    headers: buildAuthHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({
      action: params.action,
      ...(params.reason ? { reason: params.reason.trim().slice(0, 300) } : {}),
    }),
  });
  const data = (await resp.json().catch(() => ({}))) as {
    ok?: boolean;
    telegramNotified?: boolean;
    item?: TelegramInboxItem;
    error?: string;
  };
  if (!resp.ok || !data.ok) {
    throw new Error(
      data.error ||
        (params.action === 'complete'
          ? 'Không thể xác nhận hoàn thành yêu cầu hợp đồng.'
          : params.action === 'reject'
            ? 'Không thể gửi từ chối yêu cầu hợp đồng.'
            : 'Không thể xóa yêu cầu hợp đồng.')
    );
  }
  return {
    ok: true,
    telegramNotified: Boolean(data.telegramNotified),
    ...(data.item ? { item: data.item } : {}),
  };
}

export async function configureTelegramWebhook(enable: boolean): Promise<{
  mode: 'polling' | 'webhook';
  webhookUrl: string;
}> {
  const resp = await fetch('/api/telegram/webhook-config', {
    method: 'POST',
    headers: buildAuthHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({ enable }),
  });
  const data = (await resp.json().catch(() => ({}))) as {
    mode?: 'polling' | 'webhook';
    webhookUrl?: string;
    error?: string;
  };
  if (!resp.ok) {
    throw new Error(data.error || 'Không thể thay đổi chế độ nhận tin Telegram.');
  }
  return {
    mode: data.mode === 'webhook' ? 'webhook' : 'polling',
    webhookUrl: String(data.webhookUrl || ''),
  };
}

export async function updateTelegramDigestConfig(params: {
  enabled?: boolean;
  hourVN?: number;
  minuteVN?: number;
  testNow?: boolean;
}): Promise<{ ok: boolean; morningDigest: TelegramMorningDigestConfig; sentCount: number }> {
  const resp = await fetch('/api/telegram/digest-config', {
    method: 'POST',
    headers: buildAuthHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(params),
  });
  const data = (await resp.json().catch(() => ({}))) as {
    ok?: boolean;
    morningDigest?: TelegramMorningDigestConfig;
    sentCount?: number;
    error?: string;
  };
  if (!resp.ok || !data.ok || !data.morningDigest) {
    throw new Error(data.error || 'Không thể cập nhật lịch nhắc việc buổi sáng.');
  }
  return {
    ok: true,
    morningDigest: data.morningDigest,
    sentCount: Number(data.sentCount) || 0,
  };
}

export async function saveTelegramCustomPreset(params: {
  id?: string;
  trigger: string;
  label: string;
  description?: string;
  template: string;
  defaultOwner?: string;
  enabled?: boolean;
}): Promise<{ preset: TelegramCustomPreset; customPresets: TelegramCustomPreset[] }> {
  const resp = await fetch('/api/telegram/custom-presets', {
    method: 'POST',
    headers: buildAuthHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(params),
  });
  const data = (await resp.json().catch(() => ({}))) as {
    ok?: boolean;
    preset?: TelegramCustomPreset;
    customPresets?: TelegramCustomPreset[];
    error?: string;
  };
  if (!resp.ok || !data.ok || !data.preset) {
    throw new Error(data.error || 'Không thể lưu câu hỏi mặc định.');
  }
  return {
    preset: data.preset,
    customPresets: Array.isArray(data.customPresets) ? data.customPresets : [],
  };
}

export async function deleteTelegramCustomPreset(id: string): Promise<TelegramCustomPreset[]> {
  const resp = await fetch(`/api/telegram/custom-presets/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    headers: buildAuthHeaders(),
  });
  const data = (await resp.json().catch(() => ({}))) as {
    ok?: boolean;
    customPresets?: TelegramCustomPreset[];
    error?: string;
  };
  if (!resp.ok || !data.ok) {
    throw new Error(data.error || 'Không thể xóa câu hỏi mặc định.');
  }
  return Array.isArray(data.customPresets) ? data.customPresets : [];
}

export async function testTelegramCustomPreset(
  id: string,
  params?: { query?: string; ownerUsername?: string; sendToTelegram?: boolean }
): Promise<{ previewText: string; sentCount: number; ownerUsername: string }> {
  const resp = await fetch(`/api/telegram/custom-presets/${encodeURIComponent(id)}/test`, {
    method: 'POST',
    headers: buildAuthHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(params || {}),
  });
  const data = (await resp.json().catch(() => ({}))) as {
    ok?: boolean;
    previewText?: string;
    sentCount?: number;
    ownerUsername?: string;
    error?: string;
  };
  if (!resp.ok || !data.ok) {
    throw new Error(data.error || 'Không thể chạy thử mẫu câu hỏi.');
  }
  return {
    previewText: String(data.previewText || ''),
    sentCount: Number(data.sentCount) || 0,
    ownerUsername: String(data.ownerUsername || ''),
  };
}

export async function updateTelegramPeriodicReportConfig(params: {
  weeklyEnabled?: boolean;
  monthlyEnabled?: boolean;
  hourVN?: number;
  minuteVN?: number;
  testType?: 'weekly' | 'monthly' | 'debt' | 'chatbot';
  previewOnly?: boolean;
}): Promise<{
  ok: boolean;
  periodicReport: TelegramPeriodicReportConfig;
  sentCount: number;
  previewText: string;
}> {
  const resp = await fetch('/api/telegram/periodic-report-config', {
    method: 'POST',
    headers: buildAuthHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(params),
  });
  const data = (await resp.json().catch(() => ({}))) as {
    ok?: boolean;
    periodicReport?: TelegramPeriodicReportConfig;
    sentCount?: number;
    previewText?: string;
    error?: string;
  };
  if (!resp.ok || !data.ok || !data.periodicReport) {
    throw new Error(data.error || 'Không thể cập nhật báo cáo định kỳ Telegram.');
  }
  return {
    ok: true,
    periodicReport: data.periodicReport,
    sentCount: Number(data.sentCount) || 0,
    previewText: String(data.previewText || ''),
  };
}

export async function downloadCleanSourceCodeZip(options?: {
  keepAuthorCredit?: boolean;
}): Promise<{ fileName: string; fileCount: number; sizeKb: number }> {
  const resp = await fetch('/api/export-clean-source', {
    method: 'POST',
    headers: buildAuthHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({
      keepAuthorCredit: Boolean(options?.keepAuthorCredit),
    }),
  });
  if (!resp.ok) {
    const errData = (await resp.json().catch(() => ({}))) as { error?: string };
    throw new Error(
      errData.error || 'Không thể tải gói mã nguồn thô. Vui lòng đăng nhập lại và thử lại.'
    );
  }
  const blob = await resp.blob();
  const disposition = resp.headers.get('Content-Disposition') || '';
  const nameMatch = disposition.match(/filename="?([^"]+)"?/i);
  const fileName =
    nameMatch?.[1] || `VNPT_RawSource_Clean_${new Date().toISOString().slice(0, 10)}.zip`;
  const fileCount = Number(resp.headers.get('X-Export-File-Count') || 0);
  const sizeKb = Math.max(1, Math.round(blob.size / 1024));

  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 15_000);

  return { fileName, fileCount, sizeKb };
}

