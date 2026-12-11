import { getApp, getApps, initializeApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  User,
} from 'firebase/auth';
import firebaseAppletConfig from '../../firebase-applet-config.json';
import { safeStorage } from './storage';

export const DRIVE_WORKSPACE_APP_NAME = 'google-workspace-oauth';
export const DRIVE_VNPT_FOLDER_NAME = 'VNPT';
const DRIVE_AUTOSAVE_KEY = 'vnpt_drive_autosave_v1';

const driveApp = getApps().some((a) => a.name === DRIVE_WORKSPACE_APP_NAME)
  ? getApp(DRIVE_WORKSPACE_APP_NAME)
  : initializeApp(firebaseAppletConfig, DRIVE_WORKSPACE_APP_NAME);

const driveAuth = getAuth(driveApp);

const driveProvider = new GoogleAuthProvider();
driveProvider.addScope('https://www.googleapis.com/auth/drive');

// Strictly in-memory token caching (never persist OAuth access tokens to localStorage/sessionStorage)
let isSigningIn = false;
let cachedAccessToken: string | null = null;
let currentDriveUser: User | null = driveAuth.currentUser;
let cachedVnptFolder: DriveFolderInfo | null = null;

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
}

export function initDriveAuth(
  onAuthSuccess?: (user: User, token: string) => void,
  onAuthFailure?: (user: User | null) => void
): () => void {
  return onAuthStateChanged(driveAuth, (user: User | null) => {
    currentDriveUser = user;
    if (user) {
      if (cachedAccessToken) {
        onAuthSuccess?.(user, cachedAccessToken);
      } else if (!isSigningIn) {
        cachedAccessToken = null;
        cachedVnptFolder = null;
        onAuthFailure?.(user);
      }
    } else {
      cachedAccessToken = null;
      cachedVnptFolder = null;
      onAuthFailure?.(null);
    }
  });
}

export async function signInToGoogleDrive(): Promise<{
  user: User;
  accessToken: string;
}> {
  try {
    isSigningIn = true;
    const result = await signInWithPopup(driveAuth, driveProvider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (!credential?.accessToken) {
      throw new Error('Không lấy được mã truy cập Google Drive từ phiên đăng nhập.');
    }
    currentDriveUser = result.user;
    cachedAccessToken = credential.accessToken;
    cachedVnptFolder = null;
    return { user: result.user, accessToken: cachedAccessToken };
  } finally {
    isSigningIn = false;
  }
}

export async function signOutGoogleDrive(): Promise<void> {
  cachedAccessToken = null;
  cachedVnptFolder = null;
  currentDriveUser = null;
  await signOut(driveAuth);
}

export function getDriveAccessToken(): string | null {
  return cachedAccessToken;
}

export function getCurrentDriveUser(): User | null {
  return currentDriveUser || driveAuth.currentUser;
}

export function isDriveConnected(): boolean {
  return Boolean(cachedAccessToken && (currentDriveUser || driveAuth.currentUser));
}

export function getCachedVnptFolder(): DriveFolderInfo | null {
  return cachedVnptFolder;
}

async function parseDriveErrorMessage(res: Response): Promise<string> {
  if (res.status === 401) {
    cachedAccessToken = null;
    cachedVnptFolder = null;
    return 'Phiên kết nối Google Drive đã hết hạn. Vui lòng bấm Đăng nhập Google Drive lại.';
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
  tokenOverride?: string
): Promise<DriveFolderInfo> {
  const token = tokenOverride || cachedAccessToken;
  if (!token) {
    throw new Error('Chưa kết nối Google Drive. Vui lòng đăng nhập Google trước.');
  }

  if (cachedVnptFolder) {
    return cachedVnptFolder;
  }

  const query = `name = '${DRIVE_VNPT_FOLDER_NAME}' and mimeType = 'application/vnd.google-apps.folder' and trashed = false`;
  const searchUrl = `https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(
    query
  )}&spaces=drive&fields=files(id,name,webViewLink)&pageSize=5`;

  const searchRes = await fetch(searchUrl, {
    headers: { Authorization: `Bearer ${token}` },
  });

  if (!searchRes.ok) {
    throw new Error(await parseDriveErrorMessage(searchRes));
  }

  const searchJson = (await searchRes.json()) as {
    files?: Array<{ id?: string; name?: string; webViewLink?: string }>;
  };

  const existing = searchJson.files?.[0];
  if (existing?.id) {
    cachedVnptFolder = {
      id: existing.id,
      name: existing.name || DRIVE_VNPT_FOLDER_NAME,
      webViewLink:
        existing.webViewLink || `https://drive.google.com/drive/folders/${existing.id}`,
    };
    return cachedVnptFolder;
  }

  const createRes = await fetch(
    'https://www.googleapis.com/drive/v3/files?fields=id,name,webViewLink',
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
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
  cachedVnptFolder = {
    id: created.id,
    name: created.name || DRIVE_VNPT_FOLDER_NAME,
    webViewLink:
      created.webViewLink || `https://drive.google.com/drive/folders/${created.id}`,
  };
  return cachedVnptFolder;
}

export async function uploadBlobToVnptDrive(params: {
  blob: Blob;
  fileName: string;
  mimeType?: string;
  tokenOverride?: string;
}): Promise<DriveUploadResult> {
  const token = params.tokenOverride || cachedAccessToken;
  if (!token) {
    throw new Error('Chưa kết nối Google Drive. Vui lòng đăng nhập Google để đồng bộ.');
  }

  const folder = await ensureVnptDriveFolder(token);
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

  const uploadRes = await fetch(
    'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,webViewLink',
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': `multipart/related; boundary=${boundary}`,
      },
      body: bodyBlob,
    }
  );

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
