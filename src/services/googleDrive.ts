import { getApp, getApps, initializeApp } from 'firebase/app';
import {
  browserLocalPersistence,
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  setPersistence,
  signInWithPopup,
  signOut,
  User,
} from 'firebase/auth';
import firebaseAppletConfig from '../../firebase-applet-config.json';
import {
  CloudDriveSettings,
  getCloudDriveSettings,
  safeStorage,
  saveCloudDriveSettings,
} from './storage';

export const DRIVE_WORKSPACE_APP_NAME = 'google-workspace-oauth';
export const DRIVE_VNPT_FOLDER_NAME = 'VNPT';
export const DRIVE_VNPT_2027_FOLDER_NAME = 'VNPT 2027';
export const DRIVE_ORGANIZE_START_YEAR = 2027;
export const DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive';

const DRIVE_AUTOSAVE_KEY = 'vnpt_drive_autosave_v1';
const DRIVE_AUTOBACKUP_LOGIN_KEY = 'vnpt_drive_autobackup_login_v1';
const DRIVE_ORGANIZE_MONTH_SERVICE_KEY = 'vnpt_drive_organize_month_service_v1';
const DRIVE_LINKED_EMAIL_KEY = 'vnpt_drive_linked_email_v1';
const DRIVE_FOLDER_META_KEY = 'vnpt_drive_folder_meta_v1';
const DRIVE_LAST_LOGIN_BACKUP_PREFIX = 'vnpt_drive_last_login_backup_';

const driveApp = getApps().some((a) => a.name === DRIVE_WORKSPACE_APP_NAME)
  ? getApp(DRIVE_WORKSPACE_APP_NAME)
  : initializeApp(firebaseAppletConfig, DRIVE_WORKSPACE_APP_NAME);

const driveAuth = getAuth(driveApp);
void setPersistence(driveAuth, browserLocalPersistence).catch(() => {
  // ignore persistence fallback
});

const driveProvider = new GoogleAuthProvider();
driveProvider.addScope(DRIVE_SCOPE);

export interface DriveFolderInfo {
  id: string;
  name: string;
  webViewLink: string;
}

export interface DriveUploadResult {
  fileId: string;
  fileName: string;
  webViewLink: string;
  folderId: string;
  folderName: string;
  folderPath: string;
  folderWebViewLink: string;
}

interface GisTokenResponse {
  access_token?: string;
  expires_in?: number | string;
  error?: string;
  error_description?: string;
}

interface GisTokenClient {
  requestAccessToken: (overrideConfig?: { prompt?: string; hint?: string }) => void;
}

declare global {
  interface Window {
    google?: {
      accounts?: {
        oauth2?: {
          initTokenClient: (config: {
            client_id: string;
            scope: string;
            hint?: string;
            callback: (resp: GisTokenResponse) => void;
            error_callback?: (err: { type?: string; message?: string }) => void;
          }) => GisTokenClient;
        };
      };
    };
  }
}

// Strictly in-memory token caching (never persist OAuth access tokens to localStorage/sessionStorage)
let isSigningIn = false;
let cachedAccessToken: string | null = null;
let tokenExpiresAtMs = 0;
let currentDriveUser: User | null = driveAuth.currentUser;
let cachedVnptFolder: DriveFolderInfo | null = readStoredFolderMeta();
let linkedDriveEmail = readStoredLinkedEmail();
let restoreInFlight: Promise<boolean> | null = null;
let gisLoadPromise: Promise<boolean> | null = null;
const rootFolderCache = new Map<string, DriveFolderInfo>();
const rootFolderEnsureInFlight = new Map<string, Promise<DriveFolderInfo>>();
const subFolderCache = new Map<string, DriveFolderInfo>();
const subFolderEnsureInFlight = new Map<string, Promise<DriveFolderInfo>>();

function clearSubFolderCache(): void {
  rootFolderCache.clear();
  rootFolderEnsureInFlight.clear();
  subFolderCache.clear();
  subFolderEnsureInFlight.clear();
}

const stateListeners = new Set<() => void>();

function notifyDriveStateChange(): void {
  stateListeners.forEach((cb) => {
    try {
      cb();
    } catch {
      // ignore listener errors
    }
  });
}

export function subscribeDriveState(listener: () => void): () => void {
  stateListeners.add(listener);
  return () => {
    stateListeners.delete(listener);
  };
}

function readStoredLinkedEmail(): string {
  try {
    return String(safeStorage.getItem(DRIVE_LINKED_EMAIL_KEY) || '').trim();
  } catch {
    return '';
  }
}

function writeStoredLinkedEmail(email: string): void {
  const clean = email.trim();
  linkedDriveEmail = clean;
  try {
    if (clean) {
      safeStorage.setItem(DRIVE_LINKED_EMAIL_KEY, clean);
    } else {
      safeStorage.removeItem(DRIVE_LINKED_EMAIL_KEY);
    }
  } catch {
    // ignore storage errors
  }
}

function readStoredFolderMeta(): DriveFolderInfo | null {
  try {
    const raw = safeStorage.getItem(DRIVE_FOLDER_META_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<DriveFolderInfo>;
    if (!parsed?.id) return null;
    return {
      id: String(parsed.id),
      name: String(parsed.name || DRIVE_VNPT_FOLDER_NAME),
      webViewLink: String(
        parsed.webViewLink || `https://drive.google.com/drive/folders/${parsed.id}`
      ),
    };
  } catch {
    return null;
  }
}

function writeStoredFolderMeta(folder: DriveFolderInfo | null): void {
  cachedVnptFolder = folder;
  try {
    if (folder) {
      safeStorage.setItem(DRIVE_FOLDER_META_KEY, JSON.stringify(folder));
    } else {
      safeStorage.removeItem(DRIVE_FOLDER_META_KEY);
    }
  } catch {
    // ignore
  }
}

function hasValidInMemoryToken(): boolean {
  return Boolean(cachedAccessToken && Date.now() < tokenExpiresAtMs - 60_000);
}

function setInMemoryAccessToken(token: string, expiresInSec = 3500): void {
  cachedAccessToken = token;
  const ttlMs = Math.max(300, Number(expiresInSec) || 3500) * 1000;
  tokenExpiresAtMs = Date.now() + ttlMs;
}

function loadGisClientScript(): Promise<boolean> {
  if (typeof window === 'undefined') return Promise.resolve(false);
  if (window.google?.accounts?.oauth2?.initTokenClient) {
    return Promise.resolve(true);
  }
  if (gisLoadPromise) return gisLoadPromise;

  gisLoadPromise = new Promise<boolean>((resolve) => {
    const existing = document.querySelector<HTMLScriptElement>(
      'script[data-vnpt-gis-client="true"]'
    );
    if (existing) {
      existing.addEventListener('load', () => resolve(Boolean(window.google?.accounts?.oauth2)));
      existing.addEventListener('error', () => resolve(false));
      window.setTimeout(
        () => resolve(Boolean(window.google?.accounts?.oauth2?.initTokenClient)),
        2500
      );
      return;
    }

    const script = document.createElement('script');
    script.src = 'https://accounts.google.com/gsi/client';
    script.async = true;
    script.defer = true;
    script.dataset.vnptGisClient = 'true';
    script.onload = () => resolve(Boolean(window.google?.accounts?.oauth2?.initTokenClient));
    script.onerror = () => resolve(false);
    document.head.appendChild(script);
  });

  return gisLoadPromise;
}

async function requestGisAccessToken(options: {
  prompt?: '' | 'select_account' | 'consent';
  hint?: string;
}): Promise<string | null> {
  const clientId = String(firebaseAppletConfig.oAuthClientId || '').trim();
  if (!clientId) return null;

  const loaded = await loadGisClientScript();
  const initTokenClient = window.google?.accounts?.oauth2?.initTokenClient;
  if (!loaded || !initTokenClient) return null;

  return new Promise<string | null>((resolve) => {
    let settled = false;
    const finish = (token: string | null) => {
      if (settled) return;
      settled = true;
      resolve(token);
    };

    const timer = window.setTimeout(() => finish(null), 60000);

    try {
      const tokenClient = initTokenClient({
        client_id: clientId,
        scope: DRIVE_SCOPE,
        ...(options.hint ? { hint: options.hint } : {}),
        callback: (resp: GisTokenResponse) => {
          window.clearTimeout(timer);
          if (resp && resp.access_token && !resp.error) {
            setInMemoryAccessToken(
              resp.access_token,
              Number(resp.expires_in) || 3500
            );
            finish(resp.access_token);
          } else {
            finish(null);
          }
        },
        error_callback: () => {
          window.clearTimeout(timer);
          finish(null);
        },
      });

      tokenClient.requestAccessToken({
        ...(options.prompt !== undefined ? { prompt: options.prompt } : {}),
        ...(options.hint ? { hint: options.hint } : {}),
      });
    } catch {
      window.clearTimeout(timer);
      finish(null);
    }
  });
}

async function persistDriveSettingsToCloud(
  patch?: Partial<CloudDriveSettings>
): Promise<void> {
  const payload: CloudDriveSettings = {
    linkedEmail: patch?.linkedEmail !== undefined ? patch.linkedEmail : getLinkedDriveEmail(),
    autoSaveEnabled:
      patch?.autoSaveEnabled !== undefined
        ? patch.autoSaveEnabled
        : getDriveAutoSaveEnabled(),
    autoBackupOnLogin:
      patch?.autoBackupOnLogin !== undefined
        ? patch.autoBackupOnLogin
        : getDriveAutoBackupOnLogin(),
    organizeByMonthAndService:
      patch?.organizeByMonthAndService !== undefined
        ? patch.organizeByMonthAndService
        : getDriveOrganizeByMonthAndService(),
    ...(patch?.folderId !== undefined
      ? patch.folderId
        ? { folderId: patch.folderId }
        : {}
      : cachedVnptFolder?.id
      ? { folderId: cachedVnptFolder.id }
      : {}),
    ...(patch?.folderName !== undefined
      ? patch.folderName
        ? { folderName: patch.folderName }
        : {}
      : cachedVnptFolder?.name
      ? { folderName: cachedVnptFolder.name }
      : {}),
    ...(patch?.folderWebViewLink !== undefined
      ? patch.folderWebViewLink
        ? { folderWebViewLink: patch.folderWebViewLink }
        : {}
      : cachedVnptFolder?.webViewLink
      ? { folderWebViewLink: cachedVnptFolder.webViewLink }
      : {}),
    updatedAt: new Date().toISOString(),
  };
  await saveCloudDriveSettings(payload);
}

export function getDriveAutoSaveEnabled(): boolean {
  try {
    return safeStorage.getItem(DRIVE_AUTOSAVE_KEY) !== 'false';
  } catch {
    return true;
  }
}

export function setDriveAutoSaveEnabled(enabled: boolean): void {
  try {
    safeStorage.setItem(DRIVE_AUTOSAVE_KEY, enabled ? 'true' : 'false');
  } catch {
    // ignore storage errors
  }
  void persistDriveSettingsToCloud({ autoSaveEnabled: enabled });
  notifyDriveStateChange();
}

export function getDriveAutoBackupOnLogin(): boolean {
  try {
    return safeStorage.getItem(DRIVE_AUTOBACKUP_LOGIN_KEY) !== 'false';
  } catch {
    return true;
  }
}

export function setDriveAutoBackupOnLogin(enabled: boolean): void {
  try {
    safeStorage.setItem(DRIVE_AUTOBACKUP_LOGIN_KEY, enabled ? 'true' : 'false');
  } catch {
    // ignore storage errors
  }
  void persistDriveSettingsToCloud({ autoBackupOnLogin: enabled });
  notifyDriveStateChange();
}

export function getDriveOrganizeByMonthAndService(): boolean {
  try {
    return safeStorage.getItem(DRIVE_ORGANIZE_MONTH_SERVICE_KEY) !== 'false';
  } catch {
    return true;
  }
}

export function setDriveOrganizeByMonthAndService(enabled: boolean): void {
  try {
    safeStorage.setItem(DRIVE_ORGANIZE_MONTH_SERVICE_KEY, enabled ? 'true' : 'false');
  } catch {
    // ignore storage errors
  }
  void persistDriveSettingsToCloud({ organizeByMonthAndService: enabled });
  notifyDriveStateChange();
}

function sanitizeDriveFolderSegment(name: string): string {
  return String(name || '')
    .replace(/[/\\:*?"<>|]+/g, '-')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 60);
}

/**
 * Tạo tên thư mục theo tháng từ ngày hợp đồng (VD: "Tháng 01-2026", "Tháng 02-2026").
 * Nếu chưa có ngày hợp đồng thì lấy theo tháng hiện tại.
 */
export function resolveDriveMonthFolderName(dateISO?: string): string {
  const raw = String(dateISO || '').trim();
  const isoMatch = raw.match(/^(\d{4})-(\d{1,2})(?:-\d{1,2})?/);
  if (isoMatch) {
    const year = isoMatch[1];
    const month = String(Number(isoMatch[2])).padStart(2, '0');
    if (Number(month) >= 1 && Number(month) <= 12) {
      return `Tháng ${month}-${year}`;
    }
  }
  const vnMatch = raw.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
  if (vnMatch) {
    const month = String(Number(vnMatch[2])).padStart(2, '0');
    const year = vnMatch[3];
    if (Number(month) >= 1 && Number(month) <= 12) {
      return `Tháng ${month}-${year}`;
    }
  }
  const now = new Date();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const year = String(now.getFullYear());
  return `Tháng ${month}-${year}`;
}

/**
 * Chuẩn hóa tên dịch vụ thành tên thư mục gọn gàng trên Google Drive (VD: CA, SmartCA, HDDT, BHXH...).
 */
export function normalizeServiceToDriveFolder(rawService: string): string {
  const clean = String(rawService || '').trim();
  if (!clean) return 'Khác';
  const lower = clean.toLowerCase();

  if (lower.includes('smartca') || lower.includes('smart ca') || lower.includes('ký số từ xa')) {
    return 'SmartCA';
  }
  if (
    lower.includes('vnpt-ca') ||
    lower.includes('vnpt ca') ||
    lower.includes('chữ ký số') ||
    /(?:^|[\s\-_/])ca(?:$|[\s\-_/()])/i.test(clean)
  ) {
    return 'CA';
  }
  if (
    lower.includes('invoice') ||
    lower.includes('hóa đơn điện tử') ||
    lower.includes('hddt') ||
    lower.includes('hđđt')
  ) {
    return 'HDDT';
  }
  if (lower.includes('bhxh') || lower.includes('bảo hiểm xã hội')) {
    return 'BHXH';
  }
  if (lower.includes('econtract') || lower.includes('hợp đồng điện tử')) {
    return 'eContract';
  }
  if (lower.includes('hkd') || lower.includes('hộ kinh doanh')) {
    return 'HKD';
  }
  if (lower.includes('vnpt-his') || lower.includes('his') || lower.includes('y tế')) {
    return 'HIS';
  }
  if (lower.includes('edu') || lower.includes('giáo dục')) {
    return 'VNPT-Edu';
  }
  if (
    lower.includes('fiber') ||
    lower.includes('internet') ||
    lower.includes('ftth') ||
    lower.includes('truyền số liệu')
  ) {
    return 'Internet';
  }
  if (lower.includes('mytv')) {
    return 'MyTV';
  }
  if (lower.includes('cloud') || lower.includes('vps') || lower.includes('hosting')) {
    return 'Cloud-Hosting';
  }
  if (lower.includes('vinaphone') || lower.includes('di động')) {
    return 'VinaPhone';
  }
  if (lower.includes('camera')) {
    return 'Camera';
  }
  if (lower.includes('pharmacy') || lower.includes('nhà thuốc')) {
    return 'VNPT-Pharmacy';
  }

  // Dịch vụ tùy chỉnh: bỏ phần mô tả trong ngoặc đơn để tên thư mục ngắn gọn, dễ tìm
  const withoutParens = clean.replace(/\s*\([^)]*\)\s*/g, ' ').trim();
  const safe = sanitizeDriveFolderSegment(withoutParens || clean);
  return safe || 'Khác';
}

export function resolveDriveServiceFolderName(serviceInput?: string | string[]): string {
  const rawList = Array.isArray(serviceInput)
    ? serviceInput
    : String(serviceInput || '')
        .split(/[,;]+/)
        .map((s) => s.trim())
        .filter(Boolean);

  if (rawList.length === 0) return 'Khác';

  const uniqueFolders: string[] = [];
  for (const item of rawList) {
    const mapped = normalizeServiceToDriveFolder(item);
    if (mapped && !uniqueFolders.includes(mapped)) {
      uniqueFolders.push(mapped);
    }
  }

  if (uniqueFolders.length === 0) return 'Khác';
  if (uniqueFolders.length === 1) return uniqueFolders[0];
  if (uniqueFolders.length === 2) return `${uniqueFolders[0]} - ${uniqueFolders[1]}`;
  return `${uniqueFolders[0]} - ${uniqueFolders[1]} (+${uniqueFolders.length - 2})`;
}

export interface ContractDriveDestination {
  rootFolderName: string;
  subFolderPath: string[];
  displayPath: string;
  isOrganizedMode: boolean;
  effectiveYear: number;
}

function parseContractYearMonth(dateISO?: string): { year: number; month: string } {
  const raw = String(dateISO || '').trim();
  const isoMatch = raw.match(/^(\d{4})-(\d{1,2})(?:-\d{1,2})?/);
  if (isoMatch) {
    const year = Number(isoMatch[1]);
    const monthNum = Number(isoMatch[2]);
    if (year >= 2000 && monthNum >= 1 && monthNum <= 12) {
      return { year, month: String(monthNum).padStart(2, '0') };
    }
  }
  const vnMatch = raw.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
  if (vnMatch) {
    const monthNum = Number(vnMatch[2]);
    const year = Number(vnMatch[3]);
    if (year >= 2000 && monthNum >= 1 && monthNum <= 12) {
      return { year, month: String(monthNum).padStart(2, '0') };
    }
  }
  const now = new Date();
  return {
    year: now.getFullYear(),
    month: String(now.getMonth() + 1).padStart(2, '0'),
  };
}

/**
 * Xác định thư mục đích trên Google Drive cho hợp đồng:
 * - Từ nay đến hết 31/12/2026 (năm <= 2026): lưu như cũ vào thư mục "VNPT".
 * - Từ 01/01/2027 (năm >= 2027): lưu vào "VNPT 2027" (hoặc "VNPT <năm>")
 *   và tự động chia thư mục "Tháng MM-YYYY / <Loại dịch vụ>" khi đang bật phân loại.
 */
export function resolveContractDriveDestination(params: {
  contractDateISO?: string;
  services?: string[] | string;
  organizeOverride?: boolean;
}): ContractDriveDestination {
  const { year, month } = parseContractYearMonth(params.contractDateISO);

  // Từ nay đến hết 31/12/2026 giữ nguyên thư mục "VNPT" như cũ
  if (year < DRIVE_ORGANIZE_START_YEAR) {
    return {
      rootFolderName: DRIVE_VNPT_FOLDER_NAME,
      subFolderPath: [],
      displayPath: DRIVE_VNPT_FOLDER_NAME,
      isOrganizedMode: false,
      effectiveYear: year,
    };
  }

  const rootFolderName =
    year === DRIVE_ORGANIZE_START_YEAR
      ? DRIVE_VNPT_2027_FOLDER_NAME
      : `${DRIVE_VNPT_FOLDER_NAME} ${year}`;

  const shouldOrganize =
    params.organizeOverride !== undefined
      ? params.organizeOverride
      : getDriveOrganizeByMonthAndService();

  if (!shouldOrganize) {
    return {
      rootFolderName,
      subFolderPath: [],
      displayPath: rootFolderName,
      isOrganizedMode: false,
      effectiveYear: year,
    };
  }

  const monthFolder = `Tháng ${month}-${year}`;
  const serviceFolder = resolveDriveServiceFolderName(params.services);
  const subFolderPath = [monthFolder, serviceFolder];
  return {
    rootFolderName,
    subFolderPath,
    displayPath: [rootFolderName, ...subFolderPath].join(' / '),
    isOrganizedMode: true,
    effectiveYear: year,
  };
}

/**
 * Trả về đường dẫn thư mục con bên trong thư mục gốc tương ứng.
 * - Năm <= 2026: [] (lưu trực tiếp trong "VNPT").
 * - Năm >= 2027: ['Tháng 01-2027', 'CA'] khi bật phân loại theo tháng & dịch vụ.
 */
export function buildContractDriveFolderPath(params: {
  contractDateISO?: string;
  services?: string[] | string;
  organizeOverride?: boolean;
}): string[] {
  return resolveContractDriveDestination(params).subFolderPath;
}

export function formatDriveFolderDisplayPath(
  subFolderPath?: string[],
  rootFolderName: string = DRIVE_VNPT_FOLDER_NAME
): string {
  const cleanRoot = sanitizeDriveFolderSegment(rootFolderName) || DRIVE_VNPT_FOLDER_NAME;
  const cleanSegments = (subFolderPath || [])
    .map((s) => sanitizeDriveFolderSegment(s))
    .filter(Boolean);
  return [cleanRoot, ...cleanSegments].join(' / ');
}

export function getLinkedDriveEmail(): string {
  return (
    currentDriveUser?.email ||
    driveAuth.currentUser?.email ||
    linkedDriveEmail ||
    readStoredLinkedEmail()
  );
}

export function hasDriveSyncConfigured(): boolean {
  return Boolean(
    hasValidInMemoryToken() ||
      currentDriveUser ||
      driveAuth.currentUser ||
      getLinkedDriveEmail()
  );
}

// Must ONLY be called from an explicit user click/gesture (GIS always opens a popup)
export async function tryRestoreDriveSession(hintEmail?: string): Promise<boolean> {
  if (hasValidInMemoryToken()) return true;
  if (restoreInFlight) return restoreInFlight;

  const resolvedHint = (hintEmail || getLinkedDriveEmail() || '').trim();
  if (!resolvedHint && !currentDriveUser && !driveAuth.currentUser) {
    return false;
  }

  restoreInFlight = (async () => {
    try {
      const token = await requestGisAccessToken({
        prompt: resolvedHint ? undefined : 'select_account',
        hint: resolvedHint || undefined,
      });
      if (token) {
        if (resolvedHint && !linkedDriveEmail) {
          writeStoredLinkedEmail(resolvedHint);
        }
        notifyDriveStateChange();
        return true;
      }
      return false;
    } catch {
      return false;
    } finally {
      restoreInFlight = null;
    }
  })();

  return restoreInFlight;
}

// Reads non-secret Drive link config & VNPT folder info from Firestore without opening any popup
export async function syncDriveConfigFromCloud(): Promise<{
  linkedEmail: string;
  restored: boolean;
}> {
  // Preload GIS script silently in background so click-triggered auth opens immediately without async popup-blocking delay
  void loadGisClientScript();

  const cloud = await getCloudDriveSettings();
  if (cloud) {
    try {
      safeStorage.setItem(DRIVE_AUTOSAVE_KEY, cloud.autoSaveEnabled ? 'true' : 'false');
      safeStorage.setItem(
        DRIVE_AUTOBACKUP_LOGIN_KEY,
        cloud.autoBackupOnLogin ? 'true' : 'false'
      );
      safeStorage.setItem(
        DRIVE_ORGANIZE_MONTH_SERVICE_KEY,
        cloud.organizeByMonthAndService !== false ? 'true' : 'false'
      );
    } catch {
      // ignore
    }

    if (cloud.linkedEmail) {
      writeStoredLinkedEmail(cloud.linkedEmail);
    } else if (!driveAuth.currentUser) {
      writeStoredLinkedEmail('');
    }

    if (cloud.folderId) {
      writeStoredFolderMeta({
        id: cloud.folderId,
        name: cloud.folderName || DRIVE_VNPT_FOLDER_NAME,
        webViewLink:
          cloud.folderWebViewLink ||
          `https://drive.google.com/drive/folders/${cloud.folderId}`,
      });
    }
  } else if (driveAuth.currentUser?.email && !linkedDriveEmail) {
    writeStoredLinkedEmail(driveAuth.currentUser.email);
  }

  const emailToRestore = getLinkedDriveEmail();
  notifyDriveStateChange();
  return { linkedEmail: emailToRestore, restored: hasValidInMemoryToken() };
}

export function initDriveAuth(
  onAuthSuccess?: (user: User | null, token: string, email: string) => void,
  onAuthFailure?: (user: User | null, linkedEmail: string) => void
): () => void {
  const unsubAuth = onAuthStateChanged(driveAuth, (user: User | null) => {
    currentDriveUser = user;
    if (user?.email) {
      writeStoredLinkedEmail(user.email);
    }

    if (hasValidInMemoryToken() && cachedAccessToken) {
      onAuthSuccess?.(user, cachedAccessToken, user?.email || getLinkedDriveEmail());
      return;
    }

    if (isSigningIn) return;

    const candidateEmail = user?.email || getLinkedDriveEmail();
    if (!user && !candidateEmail) {
      cachedAccessToken = null;
      tokenExpiresAtMs = 0;
    }
    onAuthFailure?.(user, candidateEmail);
  });

  const unsubState = subscribeDriveState(() => {
    const email = getLinkedDriveEmail();
    if (hasValidInMemoryToken() && cachedAccessToken) {
      onAuthSuccess?.(currentDriveUser || driveAuth.currentUser, cachedAccessToken, email);
    } else {
      onAuthFailure?.(currentDriveUser || driveAuth.currentUser, email);
    }
  });

  return () => {
    unsubAuth();
    unsubState();
  };
}

export async function signInToGoogleDrive(hintEmail?: string): Promise<{
  user: User | null;
  accessToken: string;
  email: string;
}> {
  try {
    isSigningIn = true;
    const cleanHint = (hintEmail || getLinkedDriveEmail() || '').trim();
    if (cleanHint) {
      driveProvider.setCustomParameters({ login_hint: cleanHint });
    } else {
      driveProvider.setCustomParameters({ prompt: 'select_account' });
    }

    const result = await signInWithPopup(driveAuth, driveProvider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    let token = credential?.accessToken || '';

    if (!token) {
      token =
        (await requestGisAccessToken({
          prompt: 'select_account',
          hint: result.user.email || cleanHint || undefined,
        })) || '';
    }

    if (!token) {
      throw new Error('Không lấy được mã truy cập Google Drive từ phiên đăng nhập.');
    }

    currentDriveUser = result.user;
    setInMemoryAccessToken(token, 3500);

    const email = result.user.email || cleanHint || '';
    if (email) {
      writeStoredLinkedEmail(email);
    }
    writeStoredFolderMeta(null);
    clearSubFolderCache();

    await persistDriveSettingsToCloud({
      linkedEmail: email,
      autoSaveEnabled: getDriveAutoSaveEnabled(),
      autoBackupOnLogin: getDriveAutoBackupOnLogin(),
      organizeByMonthAndService: getDriveOrganizeByMonthAndService(),
    });

    notifyDriveStateChange();
    return { user: result.user, accessToken: token, email };
  } finally {
    isSigningIn = false;
  }
}

export async function ensureDriveAccessToken(options?: {
  interactiveIfNeeded?: boolean;
  hintEmail?: string;
}): Promise<string | null> {
  if (hasValidInMemoryToken() && cachedAccessToken) {
    return cachedAccessToken;
  }

  if (!options?.interactiveIfNeeded) {
    return null;
  }

  const hint = (options.hintEmail || getLinkedDriveEmail() || '').trim();
  const clientId = String(firebaseAppletConfig.oAuthClientId || '').trim();
  if (clientId) {
    const gisToken = await requestGisAccessToken({
      prompt: hint ? undefined : 'select_account',
      hint: hint || undefined,
    });
    if (gisToken) {
      notifyDriveStateChange();
      return gisToken;
    }
    throw new Error(
      'Chưa xác thực được Google Drive. Vui lòng cho phép cửa sổ bật lên hoặc bấm "Kích hoạt ngay" trong mục Google Drive.'
    );
  }

  const signInRes = await signInToGoogleDrive(hint || undefined);
  return signInRes.accessToken;
}

export async function signOutGoogleDrive(): Promise<void> {
  cachedAccessToken = null;
  tokenExpiresAtMs = 0;
  currentDriveUser = null;
  writeStoredFolderMeta(null);
  clearSubFolderCache();
  writeStoredLinkedEmail('');
  await persistDriveSettingsToCloud({
    linkedEmail: '',
    folderId: '',
    folderName: '',
    folderWebViewLink: '',
  });
  try {
    await signOut(driveAuth);
  } catch {
    // ignore signOut errors
  }
  notifyDriveStateChange();
}

export function getDriveAccessToken(): string | null {
  return hasValidInMemoryToken() ? cachedAccessToken : null;
}

export function getCurrentDriveUser(): User | null {
  return currentDriveUser || driveAuth.currentUser;
}

export function isDriveConnected(): boolean {
  return hasValidInMemoryToken();
}

export function getCachedVnptFolder(): DriveFolderInfo | null {
  return cachedVnptFolder;
}

export function shouldRunLoginDriveBackup(username: string): boolean {
  const uname = (username || 'default').trim().toLowerCase();
  if (!getDriveAutoSaveEnabled() || !getDriveAutoBackupOnLogin()) return false;
  try {
    const raw = safeStorage.getItem(`${DRIVE_LAST_LOGIN_BACKUP_PREFIX}${uname}`);
    if (!raw) return true;
    const lastMs = Number(raw);
    // Run at most once every 12 hours per account automatically on login/restore
    return !Number.isFinite(lastMs) || Date.now() - lastMs >= 12 * 60 * 60 * 1000;
  } catch {
    return true;
  }
}

export function markLoginDriveBackupDone(username: string): void {
  const uname = (username || 'default').trim().toLowerCase();
  try {
    safeStorage.setItem(`${DRIVE_LAST_LOGIN_BACKUP_PREFIX}${uname}`, String(Date.now()));
  } catch {
    // ignore
  }
}

async function parseDriveErrorMessage(res: Response): Promise<string> {
  if (res.status === 401) {
    cachedAccessToken = null;
    tokenExpiresAtMs = 0;
    notifyDriveStateChange();
    return 'Phiên Google Drive đã hết hạn. Bấm Kết nối lại để tiếp tục đồng bộ.';
  }
  try {
    const data = (await res.json()) as {
      error?: { message?: string };
    };
    return data?.error?.message || `Lỗi Google Drive (${res.status})`;
  } catch {
    return `Lỗi Google Drive (${res.status})`;
  }
}

export async function ensureVnptDriveFolder(
  tokenOverride?: string,
  interactiveIfNeeded = false
): Promise<DriveFolderInfo> {
  const token =
    tokenOverride ||
    (await ensureDriveAccessToken({ interactiveIfNeeded }));
  if (!token) {
    throw new Error('Chưa kết nối Google Drive. Vui lòng đăng nhập Google trước.');
  }

  if (cachedVnptFolder?.id) {
    return cachedVnptFolder;
  }

  const query = `name = '${DRIVE_VNPT_FOLDER_NAME}' and mimeType = 'application/vnd.google-apps.folder' and trashed = false`;
  const searchUrl = `https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(
    query
  )}&spaces=drive&fields=files(id,name,webViewLink)&pageSize=5`;

  let searchRes = await fetch(searchUrl, {
    headers: { Authorization: `Bearer ${token}` },
  });

  if (searchRes.status === 401 && !tokenOverride) {
    cachedAccessToken = null;
    tokenExpiresAtMs = 0;
    const freshToken = await ensureDriveAccessToken({ interactiveIfNeeded });
    if (freshToken) {
      searchRes = await fetch(searchUrl, {
        headers: { Authorization: `Bearer ${freshToken}` },
      });
    }
  }

  if (!searchRes.ok) {
    throw new Error(await parseDriveErrorMessage(searchRes));
  }

  const searchJson = (await searchRes.json()) as {
    files?: Array<{ id?: string; name?: string; webViewLink?: string }>;
  };

  const existing = searchJson.files?.[0];
  if (existing?.id) {
    const folder: DriveFolderInfo = {
      id: existing.id,
      name: existing.name || DRIVE_VNPT_FOLDER_NAME,
      webViewLink:
        existing.webViewLink || `https://drive.google.com/drive/folders/${existing.id}`,
    };
    writeStoredFolderMeta(folder);
    void persistDriveSettingsToCloud({
      folderId: folder.id,
      folderName: folder.name,
      folderWebViewLink: folder.webViewLink,
    });
    return folder;
  }

  const createRes = await fetch(
    'https://www.googleapis.com/drive/v3/files?fields=id,name,webViewLink',
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${cachedAccessToken || token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        name: DRIVE_VNPT_FOLDER_NAME,
        mimeType: 'application/vnd.google-apps.folder',
      }),
    }
  );

  if (!createRes.ok) {
    throw new Error(await parseDriveErrorMessage(createRes));
  }

  const created = (await createRes.json()) as {
    id: string;
    name?: string;
    webViewLink?: string;
  };
  const createdFolder: DriveFolderInfo = {
    id: created.id,
    name: created.name || DRIVE_VNPT_FOLDER_NAME,
    webViewLink:
      created.webViewLink || `https://drive.google.com/drive/folders/${created.id}`,
  };
  writeStoredFolderMeta(createdFolder);
  void persistDriveSettingsToCloud({
    folderId: createdFolder.id,
    folderName: createdFolder.name,
    folderWebViewLink: createdFolder.webViewLink,
  });
  return createdFolder;
}

function escapeDriveQueryValue(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
}

async function ensureDriveSubfolder(params: {
  parentId: string;
  folderName: string;
  tokenOverride?: string;
  interactiveIfNeeded?: boolean;
}): Promise<DriveFolderInfo> {
  const cleanName = sanitizeDriveFolderSegment(params.folderName);
  if (!cleanName) {
    throw new Error('Tên thư mục Google Drive không hợp lệ.');
  }
  const cacheKey = `${params.parentId}::${cleanName.toLowerCase()}`;
  const cached = subFolderCache.get(cacheKey);
  if (cached?.id) {
    return cached;
  }

  const existingInFlight = subFolderEnsureInFlight.get(cacheKey);
  if (existingInFlight) {
    return existingInFlight;
  }

  const job = (async (): Promise<DriveFolderInfo> => {
    const token =
      params.tokenOverride ||
      cachedAccessToken ||
      (await ensureDriveAccessToken({ interactiveIfNeeded: Boolean(params.interactiveIfNeeded) }));
    if (!token) {
      throw new Error('Chưa kết nối Google Drive. Vui lòng đăng nhập Google trước.');
    }

    const escapedName = escapeDriveQueryValue(cleanName);
    const escapedParent = escapeDriveQueryValue(params.parentId);
    const query = `name = '${escapedName}' and '${escapedParent}' in parents and mimeType = 'application/vnd.google-apps.folder' and trashed = false`;
    const searchUrl = `https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(
      query
    )}&spaces=drive&fields=files(id,name,webViewLink)&pageSize=5`;

    let searchRes = await fetch(searchUrl, {
      headers: { Authorization: `Bearer ${token}` },
    });

    if (searchRes.status === 401 && !params.tokenOverride) {
      cachedAccessToken = null;
      tokenExpiresAtMs = 0;
      const freshToken = await ensureDriveAccessToken({
        interactiveIfNeeded: Boolean(params.interactiveIfNeeded),
      });
      if (freshToken) {
        searchRes = await fetch(searchUrl, {
          headers: { Authorization: `Bearer ${freshToken}` },
        });
      }
    }

    if (!searchRes.ok) {
      throw new Error(await parseDriveErrorMessage(searchRes));
    }

    const searchJson = (await searchRes.json()) as {
      files?: Array<{ id?: string; name?: string; webViewLink?: string }>;
    };
    const found = searchJson.files?.[0];
    if (found?.id) {
      const info: DriveFolderInfo = {
        id: found.id,
        name: found.name || cleanName,
        webViewLink:
          found.webViewLink || `https://drive.google.com/drive/folders/${found.id}`,
      };
      subFolderCache.set(cacheKey, info);
      return info;
    }

    const createRes = await fetch(
      'https://www.googleapis.com/drive/v3/files?fields=id,name,webViewLink',
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${params.tokenOverride || cachedAccessToken || token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          name: cleanName,
          mimeType: 'application/vnd.google-apps.folder',
          parents: [params.parentId],
        }),
      }
    );

    if (!createRes.ok) {
      throw new Error(await parseDriveErrorMessage(createRes));
    }

    const created = (await createRes.json()) as {
      id: string;
      name?: string;
      webViewLink?: string;
    };
    const createdInfo: DriveFolderInfo = {
      id: created.id,
      name: created.name || cleanName,
      webViewLink:
        created.webViewLink || `https://drive.google.com/drive/folders/${created.id}`,
    };
    subFolderCache.set(cacheKey, createdInfo);
    return createdInfo;
  })();

  subFolderEnsureInFlight.set(cacheKey, job);
  try {
    return await job;
  } finally {
    subFolderEnsureInFlight.delete(cacheKey);
  }
}

/**
 * Tìm hoặc tự động tạo thư mục gốc theo tên trên Google Drive (VD: "VNPT", "VNPT 2027").
 */
export async function ensureNamedRootDriveFolder(
  rootFolderName: string,
  tokenOverride?: string,
  interactiveIfNeeded = false
): Promise<DriveFolderInfo> {
  const cleanRoot = sanitizeDriveFolderSegment(rootFolderName) || DRIVE_VNPT_FOLDER_NAME;
  if (cleanRoot === DRIVE_VNPT_FOLDER_NAME) {
    return ensureVnptDriveFolder(tokenOverride, interactiveIfNeeded);
  }

  const cacheKey = cleanRoot.toLowerCase();
  const cached = rootFolderCache.get(cacheKey);
  if (cached?.id) {
    return cached;
  }

  const inFlight = rootFolderEnsureInFlight.get(cacheKey);
  if (inFlight) {
    return inFlight;
  }

  const job = (async (): Promise<DriveFolderInfo> => {
    const token =
      tokenOverride ||
      cachedAccessToken ||
      (await ensureDriveAccessToken({ interactiveIfNeeded }));
    if (!token) {
      throw new Error('Chưa kết nối Google Drive. Vui lòng đăng nhập Google trước.');
    }

    const escaped = escapeDriveQueryValue(cleanRoot);
    const query = `name = '${escaped}' and 'root' in parents and mimeType = 'application/vnd.google-apps.folder' and trashed = false`;
    const searchUrl = `https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(
      query
    )}&spaces=drive&fields=files(id,name,webViewLink)&pageSize=5`;

    let searchRes = await fetch(searchUrl, {
      headers: { Authorization: `Bearer ${token}` },
    });

    if (searchRes.status === 401 && !tokenOverride) {
      cachedAccessToken = null;
      tokenExpiresAtMs = 0;
      const freshToken = await ensureDriveAccessToken({ interactiveIfNeeded });
      if (freshToken) {
        searchRes = await fetch(searchUrl, {
          headers: { Authorization: `Bearer ${freshToken}` },
        });
      }
    }

    if (!searchRes.ok) {
      throw new Error(await parseDriveErrorMessage(searchRes));
    }

    const searchJson = (await searchRes.json()) as {
      files?: Array<{ id?: string; name?: string; webViewLink?: string }>;
    };
    const found = searchJson.files?.[0];
    if (found?.id) {
      const info: DriveFolderInfo = {
        id: found.id,
        name: found.name || cleanRoot,
        webViewLink:
          found.webViewLink || `https://drive.google.com/drive/folders/${found.id}`,
      };
      rootFolderCache.set(cacheKey, info);
      return info;
    }

    const createRes = await fetch(
      'https://www.googleapis.com/drive/v3/files?fields=id,name,webViewLink',
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${tokenOverride || cachedAccessToken || token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          name: cleanRoot,
          mimeType: 'application/vnd.google-apps.folder',
        }),
      }
    );

    if (!createRes.ok) {
      throw new Error(await parseDriveErrorMessage(createRes));
    }

    const created = (await createRes.json()) as {
      id: string;
      name?: string;
      webViewLink?: string;
    };
    const createdInfo: DriveFolderInfo = {
      id: created.id,
      name: created.name || cleanRoot,
      webViewLink:
        created.webViewLink || `https://drive.google.com/drive/folders/${created.id}`,
    };
    rootFolderCache.set(cacheKey, createdInfo);
    return createdInfo;
  })();

  rootFolderEnsureInFlight.set(cacheKey, job);
  try {
    return await job;
  } finally {
    rootFolderEnsureInFlight.delete(cacheKey);
  }
}

/**
 * Tìm hoặc tự động tạo chuỗi thư mục con bên trong thư mục gốc (mặc định "VNPT", từ 2027 là "VNPT 2027").
 * Ví dụ: rootFolderName='VNPT 2027', subFolderPath=['Tháng 01-2027', 'CA'] -> VNPT 2027 / Tháng 01-2027 / CA
 */
export async function ensureDriveFolderPath(
  subFolderPath: string[] = [],
  tokenOverride?: string,
  interactiveIfNeeded = false,
  rootFolderName: string = DRIVE_VNPT_FOLDER_NAME
): Promise<{ folder: DriveFolderInfo; fullPath: string }> {
  const rootFolder = await ensureNamedRootDriveFolder(
    rootFolderName,
    tokenOverride,
    interactiveIfNeeded
  );
  const cleanSegments = subFolderPath
    .map((seg) => sanitizeDriveFolderSegment(seg))
    .filter(Boolean);

  let current = rootFolder;
  const resolvedNames = [rootFolder.name || rootFolderName || DRIVE_VNPT_FOLDER_NAME];

  for (const segment of cleanSegments) {
    current = await ensureDriveSubfolder({
      parentId: current.id,
      folderName: segment,
      tokenOverride,
      interactiveIfNeeded,
    });
    resolvedNames.push(current.name || segment);
  }

  return {
    folder: current,
    fullPath: resolvedNames.join(' / '),
  };
}

function buildMultipartDriveBody(params: {
  fileName: string;
  parentId: string;
  mimeType: string;
  blob: Blob;
}): { body: Blob; boundary: string } {
  const metadata = {
    name: params.fileName,
    parents: [params.parentId],
    mimeType: params.mimeType,
  };
  const boundary = `vnpt_drive_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const delimiter = `\r\n--${boundary}\r\n`;
  const closeDelimiter = `\r\n--${boundary}--`;

  const metadataPart =
    `${delimiter}Content-Type: application/json; charset=UTF-8\r\n\r\n` +
    JSON.stringify(metadata);
  const mediaHeader = `${delimiter}Content-Type: ${params.mimeType}\r\n\r\n`;

  return {
    boundary,
    body: new Blob([metadataPart, mediaHeader, params.blob, closeDelimiter]),
  };
}

export async function uploadBlobToVnptDrive(params: {
  blob: Blob;
  fileName: string;
  mimeType?: string;
  rootFolderName?: string;
  subFolderPath?: string[];
  tokenOverride?: string;
  interactiveAuthFallback?: boolean;
}): Promise<DriveUploadResult> {
  const token =
    params.tokenOverride ||
    (await ensureDriveAccessToken({
      interactiveIfNeeded: Boolean(params.interactiveAuthFallback),
    }));
  if (!token) {
    throw new Error('Chưa kết nối Google Drive. Vui lòng đăng nhập Google để đồng bộ.');
  }

  const interactive = Boolean(params.interactiveAuthFallback);
  const targetRootName = params.rootFolderName || DRIVE_VNPT_FOLDER_NAME;
  const resolvedMime =
    params.mimeType ||
    params.blob.type ||
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

  const executeUpload = async (
    targetFolder: DriveFolderInfo,
    accessToken: string
  ): Promise<Response> => {
    const { body, boundary } = buildMultipartDriveBody({
      fileName: params.fileName,
      parentId: targetFolder.id,
      mimeType: resolvedMime,
      blob: params.blob,
    });
    return fetch(
      'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,webViewLink',
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': `multipart/related; boundary=${boundary}`,
        },
        body,
      }
    );
  };

  let { folder, fullPath } = await ensureDriveFolderPath(
    params.subFolderPath || [],
    token,
    interactive,
    targetRootName
  );
  let activeToken = params.tokenOverride || cachedAccessToken || token;

  let uploadRes = await executeUpload(folder, activeToken);

  // Nếu thư mục trong cache bị xóa thủ công trên Google Drive (404), tự động xóa cache và tạo lại thư mục
  if (uploadRes.status === 404) {
    if (targetRootName === DRIVE_VNPT_FOLDER_NAME) {
      writeStoredFolderMeta(null);
    }
    clearSubFolderCache();
    const recreated = await ensureDriveFolderPath(
      params.subFolderPath || [],
      activeToken,
      interactive,
      targetRootName
    );
    folder = recreated.folder;
    fullPath = recreated.fullPath;
    uploadRes = await executeUpload(folder, activeToken);
  }

  if (uploadRes.status === 401 && !params.tokenOverride) {
    cachedAccessToken = null;
    tokenExpiresAtMs = 0;
    const refreshed = await ensureDriveAccessToken({
      interactiveIfNeeded: interactive,
    });
    if (refreshed) {
      activeToken = refreshed;
      uploadRes = await executeUpload(folder, refreshed);
    }
  }

  if (!uploadRes.ok) {
    throw new Error(await parseDriveErrorMessage(uploadRes));
  }

  const uploaded = (await uploadRes.json()) as {
    id: string;
    name?: string;
    webViewLink?: string;
  };

  return {
    fileId: uploaded.id,
    fileName: uploaded.name || params.fileName,
    webViewLink:
      uploaded.webViewLink || `https://drive.google.com/file/d/${uploaded.id}/view`,
    folderId: folder.id,
    folderName: folder.name,
    folderPath: fullPath,
    folderWebViewLink: folder.webViewLink,
  };
}
