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
export const DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive';

const DRIVE_AUTOSAVE_KEY = 'vnpt_drive_autosave_v1';
const DRIVE_AUTOBACKUP_LOGIN_KEY = 'vnpt_drive_autobackup_login_v1';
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

    await persistDriveSettingsToCloud({
      linkedEmail: email,
      autoSaveEnabled: getDriveAutoSaveEnabled(),
      autoBackupOnLogin: getDriveAutoBackupOnLogin(),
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

export async function uploadBlobToVnptDrive(params: {
  blob: Blob;
  fileName: string;
  mimeType?: string;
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

  const folder = await ensureVnptDriveFolder(
    token,
    Boolean(params.interactiveAuthFallback)
  );
  const activeToken = params.tokenOverride || cachedAccessToken || token;
  const resolvedMime =
    params.mimeType ||
    params.blob.type ||
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

  const metadata = {
    name: params.fileName,
    parents: [folder.id],
    mimeType: resolvedMime,
  };

  const boundary = `vnpt_drive_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const delimiter = `\r\n--${boundary}\r\n`;
  const closeDelimiter = `\r\n--${boundary}--`;

  const metadataPart =
    `${delimiter}Content-Type: application/json; charset=UTF-8\r\n\r\n` +
    JSON.stringify(metadata);
  const mediaHeader =
    `${delimiter}Content-Type: ${resolvedMime}\r\n\r\n`;

  const bodyBlob = new Blob([metadataPart, mediaHeader, params.blob, closeDelimiter]);

  let uploadRes = await fetch(
    'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,webViewLink',
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${activeToken}`,
        'Content-Type': `multipart/related; boundary=${boundary}`,
      },
      body: bodyBlob,
    }
  );

  if (uploadRes.status === 401 && !params.tokenOverride) {
    cachedAccessToken = null;
    tokenExpiresAtMs = 0;
    const refreshed = await ensureDriveAccessToken({
      interactiveIfNeeded: Boolean(params.interactiveAuthFallback),
    });
    if (refreshed) {
      uploadRes = await fetch(
        'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,webViewLink',
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${refreshed}`,
            'Content-Type': `multipart/related; boundary=${boundary}`,
          },
          body: bodyBlob,
        }
      );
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
    folderWebViewLink: folder.webViewLink,
  };
}
