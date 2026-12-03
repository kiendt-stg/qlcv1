import { initializeApp, FirebaseApp } from 'firebase/app';
import { getAuth, signInAnonymously, Auth } from 'firebase/auth';
import {
  getFirestore,
  doc,
  getDoc,
  setDoc,
  deleteDoc,
  collection,
  getDocs,
  onSnapshot,
  Firestore,
} from 'firebase/firestore';
import {
  DEFAULT_DOC_STATUSES,
  DEFAULT_SERVICES,
  DEFAULT_UNIT_HEADER,
  DELETED_USER_TTL_MS,
  LOCAL_USERS_DB_KEY,
  createSampleRecords,
} from '../constants';
import { UserAccountData } from '../types';
import { compareRecordsByContractDateAsc, createDefaultProfile } from '../utils/formatters';

const memoryStorageFallback: Record<string, string> = {};

export const safeStorage = {
  getItem(key: string): string | null {
    try {
      return window.localStorage.getItem(key);
    } catch {
      return Object.prototype.hasOwnProperty.call(memoryStorageFallback, key)
        ? memoryStorageFallback[key]
        : null;
    }
  },
  setItem(key: string, value: string): void {
    try {
      window.localStorage.setItem(key, value);
    } catch {
      memoryStorageFallback[key] = String(value);
    }
  },
  removeItem(key: string): void {
    try {
      window.localStorage.removeItem(key);
    } catch {
      delete memoryStorageFallback[key];
    }
  },
};

const MANUAL_FIREBASE_CONFIG = {
  apiKey: 'AIzaSyB7qHYQpVRXoG6JrL36FpZFNMNB4jQBg40',
  authDomain: 'congviec-f0f8c.firebaseapp.com',
  projectId: 'congviec-f0f8c',
  storageBucket: 'congviec-f0f8c.firebasestorage.app',
  messagingSenderId: '413070619583',
  appId: '1:413070619583:web:2e21c686ef02197554270a',
};

const appId = 'vnpt-worklog-payroll-app';
let firebaseApp: FirebaseApp | null = null;
let db: Firestore | null = null;
let auth: Auth | null = null;

try {
  firebaseApp = initializeApp(MANUAL_FIREBASE_CONFIG);
  auth = getAuth(firebaseApp);
  db = getFirestore(firebaseApp);
} catch (err) {
  console.warn('Firebase init fallback to localStorage:', err);
}

export function getLocalUsersStore(): Record<string, UserAccountData> {
  try {
    return JSON.parse(safeStorage.getItem(LOCAL_USERS_DB_KEY) || '{}');
  } catch {
    return {};
  }
}

export function setLocalUsersStore(store: Record<string, UserAccountData>): void {
  safeStorage.setItem(LOCAL_USERS_DB_KEY, JSON.stringify(store));
}

function getUserDocRef(username: string) {
  if (!db) throw new Error('Firestore not initialized');
  return doc(db, 'artifacts', appId, 'public', 'data', 'users', username);
}

export async function ensureAuthSignedIn(): Promise<void> {
  if (auth && !auth.currentUser) {
    try {
      await signInAnonymously(auth);
    } catch {
      // Ignore anonymous auth failure and continue with local fallback
    }
  }
}

export async function ensureDefaultAdminAccount(): Promise<void> {
  const defaultAdminProfile = createDefaultProfile({
    employeeCode: 'ADMIN-VNPT',
    jobTitle: 'Quản trị hệ thống',
    workplace: 'Trung tâm Kinh doanh VNPT',
  });

  if (db) {
    try {
      await ensureAuthSignedIn();
      const adminRef = getUserDocRef('admin');
      const snap = await getDoc(adminRef);
      if (!snap.exists()) {
        await setDoc(adminRef, {
          username: 'admin',
          displayName: 'Quản Trị Viên Hệ Thống',
          password: 'admin',
          role: 'admin',
          mustChangePassword: false,
          ...defaultAdminProfile,
          records: [],
          services: [...DEFAULT_SERVICES],
          docStatuses: [...DEFAULT_DOC_STATUSES],
          lockedPeriods: {},
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        });
      }
    } catch (e) {
      console.warn('Ensure admin account firestore skipped:', e);
    }
  }

  const store = getLocalUsersStore();
  if (!store['admin']) {
    store['admin'] = {
      username: 'admin',
      displayName: 'Quản Trị Viên Hệ Thống',
      password: 'admin',
      role: 'admin',
      mustChangePassword: false,
      ...defaultAdminProfile,
      records: [],
      services: [...DEFAULT_SERVICES],
      docStatuses: [...DEFAULT_DOC_STATUSES],
      lockedPeriods: {},
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    setLocalUsersStore(store);
  }
}

export async function fetchUserByUsername(username: string): Promise<UserAccountData | null> {
  const uname = username.trim().toLowerCase();
  let userData: UserAccountData | null = null;

  if (db) {
    try {
      await ensureAuthSignedIn();
      const snap = await getDoc(getUserDocRef(uname));
      if (snap.exists()) {
        userData = snap.data() as UserAccountData;
      }
    } catch (err) {
      console.warn('Firestore login lookup fallback:', err);
    }
  }

  if (!userData) {
    const store = getLocalUsersStore();
    userData = store[uname] || null;
  }

  return userData;
}

export interface SaveUserDataResult {
  localSaved: boolean;
  cloudSynced: boolean;
  error?: string;
}

export async function saveFullUserData(
  username: string,
  data: Partial<UserAccountData>
): Promise<SaveUserDataResult> {
  const uname = username.trim().toLowerCase();
  if (!uname) return { localSaved: false, cloudSynced: false };

  const store = getLocalUsersStore();
  const existing = store[uname] || ({ username: uname } as UserAccountData);
  const merged = {
    ...existing,
    ...data,
    username: uname,
    updatedAt: new Date().toISOString(),
  } as UserAccountData;

  store[uname] = merged;
  setLocalUsersStore(store);

  if (!db) {
    return { localSaved: true, cloudSynced: false, error: 'Firestore chưa được khởi tạo.' };
  }

  try {
    await ensureAuthSignedIn();
    await setDoc(
      getUserDocRef(uname),
      {
        ...data,
        username: uname,
        updatedAt: new Date().toISOString(),
      },
      { merge: true }
    );
    return { localSaved: true, cloudSynced: true };
  } catch (err) {
    console.warn('Firestore save warning:', err);
    return {
      localSaved: true,
      cloudSynced: false,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

export function subscribeUserAccount(
  username: string,
  onData: (data: UserAccountData, meta: { fromCache: boolean; hasPendingWrites: boolean }) => void,
  onError?: (err: unknown) => void
): () => void {
  const uname = username.trim().toLowerCase();
  if (!db || !uname) return () => {};

  let unsubFirestore: (() => void) | null = null;
  let cancelled = false;

  void ensureAuthSignedIn().finally(() => {
    if (cancelled || !db) return;
    try {
      unsubFirestore = onSnapshot(
        getUserDocRef(uname),
        (snap) => {
          if (cancelled || !snap.exists()) return;
          const remoteData = {
            ...(snap.data() as UserAccountData),
            username: uname,
          };

          if (!snap.metadata.hasPendingWrites) {
            const store = getLocalUsersStore();
            store[uname] = {
              ...(store[uname] || {}),
              ...remoteData,
              username: uname,
            };
            setLocalUsersStore(store);
          }

          onData(remoteData, {
            fromCache: snap.metadata.fromCache,
            hasPendingWrites: snap.metadata.hasPendingWrites,
          });
        },
        (err) => {
          console.warn('Firestore realtime subscription warning:', err);
          if (onError) onError(err);
        }
      );
    } catch (err) {
      console.warn('Firestore realtime setup warning:', err);
      if (onError) onError(err);
    }
  });

  return () => {
    cancelled = true;
    if (unsubFirestore) {
      unsubFirestore();
      unsubFirestore = null;
    }
  };
}

export async function countActiveRegularUsers(): Promise<number> {
  const usernames = new Set<string>();
  const now = Date.now();

  if (db) {
    try {
      await ensureAuthSignedIn();
      const colRef = collection(db, 'artifacts', appId, 'public', 'data', 'users');
      const snap = await getDocs(colRef);
      snap.forEach((d) => {
        const data = (d.data() || {}) as Partial<UserAccountData>;
        const uname = (data.username || d.id || '').toLowerCase();
        if (!uname || uname === 'admin' || data.role === 'admin') return;
        if (data.deletedAt && now - new Date(data.deletedAt).getTime() < DELETED_USER_TTL_MS) return;
        if (!data.deletedAt) usernames.add(uname);
      });
    } catch (e) {
      console.warn('Quota firestore check fallback:', e);
    }
  }

  const store = getLocalUsersStore();
  Object.keys(store).forEach((k) => {
    const data = store[k] || ({} as Partial<UserAccountData>);
    const uname = k.toLowerCase();
    if (!uname || uname === 'admin' || data.role === 'admin') return;
    if (!data.deletedAt) usernames.add(uname);
  });

  return usernames.size;
}

export async function listAllAdminMembers(): Promise<UserAccountData[]> {
  const membersMap = new Map<string, UserAccountData>();
  const now = Date.now();

  if (db) {
    try {
      await ensureAuthSignedIn();
      const colRef = collection(db, 'artifacts', appId, 'public', 'data', 'users');
      const snap = await getDocs(colRef);
      for (const d of snap.docs) {
        const data = (d.data() || {}) as Partial<UserAccountData>;
        const uname = (data.username || d.id || '').toLowerCase();
        if (!uname) continue;
        if (data.deletedAt && now - new Date(data.deletedAt).getTime() >= DELETED_USER_TTL_MS) {
          try {
            await deleteDoc(getUserDocRef(uname));
          } catch {
            // ignore
          }
          continue;
        }
        membersMap.set(uname, {
          username: uname,
          displayName: data.displayName || uname,
          role: uname === 'admin' ? 'admin' : data.role || 'member',
          records: Array.isArray(data.records) ? data.records : [],
          trashedRecords: Array.isArray(data.trashedRecords) ? data.trashedRecords : [],
          services: Array.isArray(data.services) ? data.services : [...DEFAULT_SERVICES],
          docStatuses: Array.isArray(data.docStatuses) ? data.docStatuses : [...DEFAULT_DOC_STATUSES],
          lockedPeriods: data.lockedPeriods || {},
          employeeCode: data.employeeCode || '',
          jobTitle: data.jobTitle || '',
          workplace: data.workplace || '',
          unitHeader: data.unitHeader || DEFAULT_UNIT_HEADER,
          approverTitle: data.approverTitle || 'Xác nhận của Quản lý / Kế toán',
          approverJobTitle: data.approverJobTitle || '',
          approverName: data.approverName || '',
          lastActiveAt: data.lastActiveAt || '',
          sessionStartedAt: data.sessionStartedAt || '',
          deletedAt: data.deletedAt || null,
        });
      }
    } catch (err) {
      console.warn('Firestore list members fallback:', err);
    }
  }

  const store = getLocalUsersStore();
  let localDirty = false;
  Object.keys(store).forEach((k) => {
    const data = store[k] || ({} as Partial<UserAccountData>);
    const uname = k.toLowerCase();
    if (!uname) return;
    if (data.deletedAt && now - new Date(data.deletedAt).getTime() >= DELETED_USER_TTL_MS) {
      delete store[k];
      localDirty = true;
      return;
    }
    if (!membersMap.has(uname)) {
      membersMap.set(uname, {
        username: uname,
        displayName: data.displayName || uname,
        role: uname === 'admin' ? 'admin' : data.role || 'member',
        records: Array.isArray(data.records) ? data.records : [],
        trashedRecords: Array.isArray(data.trashedRecords) ? data.trashedRecords : [],
        services: Array.isArray(data.services) ? data.services : [...DEFAULT_SERVICES],
        docStatuses: Array.isArray(data.docStatuses) ? data.docStatuses : [...DEFAULT_DOC_STATUSES],
        lockedPeriods: data.lockedPeriods || {},
        employeeCode: data.employeeCode || '',
        jobTitle: data.jobTitle || '',
        workplace: data.workplace || '',
        unitHeader: data.unitHeader || DEFAULT_UNIT_HEADER,
        approverTitle: data.approverTitle || 'Xác nhận của Quản lý / Kế toán',
        approverJobTitle: data.approverJobTitle || '',
        approverName: data.approverName || '',
        lastActiveAt: data.lastActiveAt || '',
        sessionStartedAt: data.sessionStartedAt || '',
        deletedAt: data.deletedAt || null,
      });
    }
  });
  if (localDirty) setLocalUsersStore(store);

  return Array.from(membersMap.values()).sort((a, b) => {
    if (a.username === 'admin') return -1;
    if (b.username === 'admin') return 1;
    return a.username.localeCompare(b.username);
  });
}

export async function getOrCreateDemoAccount(): Promise<UserAccountData> {
  const demoUser = 'kinhdoanh_vnpt';
  const demoDisplay = 'Nhân Viên Kinh Doanh Mẫu';
  const demoProfile = createDefaultProfile({
    employeeCode: 'VNP00168',
    jobTitle: 'Chuyên viên Kinh doanh Giải pháp CNTT',
    workplace: 'VNPT Ngã Năm - Viễn Thông Cần Thơ',
    unitHeader: DEFAULT_UNIT_HEADER,
  });

  await ensureAuthSignedIn();
  if (db) {
    try {
      const userDocRef = getUserDocRef(demoUser);
      const snap = await getDoc(userDocRef);
      if (snap.exists()) {
        return snap.data() as UserAccountData;
      }
      const initRecs = createSampleRecords().sort(compareRecordsByContractDateAsc);
      const newDemo: UserAccountData = {
        username: demoUser,
        displayName: demoDisplay,
        password: '1234',
        ...demoProfile,
        records: initRecs,
        services: [...DEFAULT_SERVICES],
        docStatuses: [...DEFAULT_DOC_STATUSES],
        lockedPeriods: {},
        googleClientId: '',
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
      await setDoc(userDocRef, newDemo);
      return newDemo;
    } catch (err) {
      console.warn('Demo login firestore fallback:', err);
    }
  }

  const store = getLocalUsersStore();
  const d: UserAccountData = store[demoUser] || {
    username: demoUser,
    displayName: demoDisplay,
    password: '1234',
    ...demoProfile,
    records: createSampleRecords().sort(compareRecordsByContractDateAsc),
    services: [...DEFAULT_SERVICES],
    docStatuses: [...DEFAULT_DOC_STATUSES],
    lockedPeriods: {},
    googleClientId: '',
  };
  store[demoUser] = d;
  setLocalUsersStore(store);
  return d;
}
