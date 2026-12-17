import type { AppSettings, DatabaseState } from '../types/finance';
import type { FamilyStore, WorkspaceMode } from '../types/family';
import { createEmptyDatabaseState } from '../data/defaults';
import { BUILTIN_INDONESIA_HOLIDAYS } from '../data/holidays';
import {
  readLocalGeminiApiKey,
  sanitizeGeminiApiKey,
  saveLocalGeminiApiKey,
} from '../engine/receiptScanner';

const DB_NAME = 'audit_kehidupan_db';
const DB_VERSION = 1;
const STORE_NAME = 'app_state';
const STATE_KEY = 'singleton_v1';
const FALLBACK_LS_KEY = 'audit_kehidupan_state_v1';
const LOCAL_SECRETS_LS_KEY = 'ak_local_secrets_v1';

export interface LocalSecretsMirror {
  geminiApiKey?: string;
  holidayApiKey?: string;
  syncEndpointUrl?: string;
  syncKey?: string;
}

export function readLocalSecretsMirror(): LocalSecretsMirror {
  try {
    if (typeof localStorage === 'undefined') return {};
    const raw = localStorage.getItem(LOCAL_SECRETS_LS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as LocalSecretsMirror;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export function writeLocalSecretsMirror(patch: Partial<LocalSecretsMirror>): void {
  try {
    if (typeof localStorage === 'undefined') return;
    const prev = readLocalSecretsMirror();
    const next: LocalSecretsMirror = { ...prev };
    if (patch.geminiApiKey !== undefined) {
      next.geminiApiKey = sanitizeGeminiApiKey(patch.geminiApiKey);
      saveLocalGeminiApiKey(next.geminiApiKey);
    }
    if (patch.holidayApiKey !== undefined) {
      next.holidayApiKey = String(patch.holidayApiKey).replace(/\s+/g, '');
    }
    if (patch.syncEndpointUrl !== undefined) {
      next.syncEndpointUrl = String(patch.syncEndpointUrl).trim();
    }
    if (patch.syncKey !== undefined) {
      next.syncKey = String(patch.syncKey).trim();
    }
    localStorage.setItem(LOCAL_SECRETS_LS_KEY, JSON.stringify(next));
  } catch {
    // Ignore restricted storage environments
  }
}

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB tidak tersedia di lingkungan ini.'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Gagal membuka IndexedDB.'));
  });
}

function hydrateState(raw: Partial<DatabaseState> | null | undefined): DatabaseState {
  const base = createEmptyDatabaseState();
  if (!raw || typeof raw !== 'object') return base;

  // Ensure built-in national holidays stay merged with user custom holidays/deletions
  const holidayMap = new Map(BUILTIN_INDONESIA_HOLIDAYS.map((h) => [h.date, h]));
  if (Array.isArray(raw.holidays)) {
    for (const h of raw.holidays) {
      if (h && typeof h.date === 'string') {
        holidayMap.set(h.date, h);
      }
    }
  }

  const loadedTxs = Array.isArray(raw.transactions) ? raw.transactions : [];
  const rawSettings: Partial<AppSettings> =
    raw.settings && typeof raw.settings === 'object' ? raw.settings : {};
  // Existing users who already recorded data before v1.1 skip onboarding automatically.
  const inferredOnboarded =
    typeof rawSettings.onboardingCompleted === 'boolean'
      ? rawSettings.onboardingCompleted
      : loadedTxs.some((t) => !t.deletedAt);

  const secrets = readLocalSecretsMirror();
  const hydratedGeminiKey =
    sanitizeGeminiApiKey(rawSettings.geminiApiKey) ||
    sanitizeGeminiApiKey(secrets.geminiApiKey) ||
    readLocalGeminiApiKey();
  const hydratedHolidayKey =
    String(rawSettings.holidayApiKey || '').replace(/\s+/g, '') ||
    String(secrets.holidayApiKey || '').replace(/\s+/g, '');
  const hydratedSyncUrl =
    String(rawSettings.syncEndpointUrl || '').trim() ||
    String(secrets.syncEndpointUrl || '').trim();
  const hydratedSyncKey =
    String(rawSettings.syncKey || '').trim() ||
    String(secrets.syncKey || '').trim();

  return {
    transactions: loadedTxs,
    categories:
      Array.isArray(raw.categories) && raw.categories.length > 0
        ? raw.categories
        : base.categories,
    savingsGoals: Array.isArray(raw.savingsGoals) ? raw.savingsGoals : [],
    recurringBills: Array.isArray(raw.recurringBills) ? raw.recurringBills : [],
    holidays: Array.from(holidayMap.values()).sort((a, b) =>
      a.date.localeCompare(b.date)
    ),
    splitContacts: Array.isArray(raw.splitContacts) ? raw.splitContacts : [],
    splitBills: Array.isArray(raw.splitBills) ? raw.splitBills : [],
    settings: {
      ...base.settings,
      ...rawSettings,
      geminiApiKey: hydratedGeminiKey,
      holidayApiKey: hydratedHolidayKey,
      syncEndpointUrl: hydratedSyncUrl,
      syncKey: hydratedSyncKey,
      onboardingCompleted: inferredOnboarded,
    },
  };
}

export async function loadDatabaseState(): Promise<DatabaseState> {
  try {
    const db = await openDatabase();
    const loaded = await new Promise<DatabaseState | null>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(STATE_KEY);
      req.onsuccess = () => resolve((req.result as DatabaseState | undefined) ?? null);
      req.onerror = () => reject(req.error ?? new Error('Gagal membaca database lokal.'));
    });
    db.close();
    if (loaded) return hydrateState(loaded);
  } catch {
    // Fall through to localStorage backup when IndexedDB is unavailable
  }

  try {
    const lsRaw = localStorage.getItem(FALLBACK_LS_KEY);
    if (lsRaw) {
      return hydrateState(JSON.parse(lsRaw) as Partial<DatabaseState>);
    }
  } catch {
    // Ignore corrupt localStorage fallback
  }

  return createEmptyDatabaseState();
}

export async function saveDatabaseState(state: DatabaseState): Promise<void> {
  // Always flush local credentials synchronously so Android Activity pause/kill never loses them
  writeLocalSecretsMirror({
    geminiApiKey: state.settings.geminiApiKey,
    holidayApiKey: state.settings.holidayApiKey,
    syncEndpointUrl: state.settings.syncEndpointUrl,
    syncKey: state.settings.syncKey,
  });
  try {
    const db = await openDatabase();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      store.put(state, STATE_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('Gagal menyimpan ke IndexedDB.'));
      tx.onabort = () => reject(tx.error ?? new Error('Transaksi penyimpanan dibatalkan.'));
    });
    db.close();
  } catch {
    // Fallback to localStorage if IndexedDB fails
    try {
      localStorage.setItem(FALLBACK_LS_KEY, JSON.stringify(state));
    } catch {
      // Ignore quota errors
    }
  }
}

const FAMILY_KEY = 'family_v1';
const FAMILY_LS_KEY = 'reka_family_v1';
const MODE_LS_KEY = 'reka_workspace_mode';

async function idbGet<T>(key: string): Promise<T | null> {
  const db = await openDatabase();
  try {
    return await new Promise<T | null>((resolve, reject) => {
      const req = db.transaction(STORE_NAME, 'readonly').objectStore(STORE_NAME).get(key);
      req.onsuccess = () => resolve((req.result as T | undefined) ?? null);
      req.onerror = () => reject(req.error ?? new Error('Gagal membaca database lokal.'));
    });
  } finally {
    db.close();
  }
}

async function idbPut(key: string, value: unknown): Promise<void> {
  const db = await openDatabase();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      if (value === null) tx.objectStore(STORE_NAME).delete(key);
      else tx.objectStore(STORE_NAME).put(value, key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('Gagal menyimpan ke IndexedDB.'));
      tx.onabort = () => reject(tx.error ?? new Error('Transaksi penyimpanan dibatalkan.'));
    });
  } finally {
    db.close();
  }
}

function hydrateFamilyStore(raw: Partial<FamilyStore> | null): FamilyStore | null {
  if (!raw || typeof raw !== 'object' || !raw.link || !raw.link.familyKey) return null;
  return {
    link: raw.link,
    members: Array.isArray(raw.members) ? raw.members : [],
    transactions: Array.isArray(raw.transactions) ? raw.transactions : [],
    categories: Array.isArray(raw.categories) ? raw.categories : [],
    savingsGoals: Array.isArray(raw.savingsGoals) ? raw.savingsGoals : [],
    recurringBills: Array.isArray(raw.recurringBills) ? raw.recurringBills : [],
    shared: raw.shared ?? {
      familyName: raw.link.familyName,
      savingsTargetPercent: 20,
      savingsTargetBase: 'all_income',
      updatedAt: '',
    },
    defaultExpenseCategoryId: raw.defaultExpenseCategoryId ?? '',
    periodClosePendingTriggerId: raw.periodClosePendingTriggerId ?? null,
    // Missing (a book from before this field): the next run records instead of offering
    offeredCloseIds: Array.isArray(raw.offeredCloseIds) ? raw.offeredCloseIds : undefined,
    serverSchema: typeof raw.serverSchema === 'number' ? raw.serverSchema : undefined,
    dirtySince: raw.dirtySince ?? null,
    lastSyncedAt: raw.lastSyncedAt ?? null,
  };
}

/** The family book on this device, or null when this device is not in a family */
export async function loadFamilyStore(): Promise<FamilyStore | null> {
  try {
    const loaded = await idbGet<FamilyStore>(FAMILY_KEY);
    if (loaded) return hydrateFamilyStore(loaded);
  } catch {
    // Fall through to localStorage
  }
  try {
    const ls = localStorage.getItem(FAMILY_LS_KEY);
    return ls ? hydrateFamilyStore(JSON.parse(ls) as Partial<FamilyStore>) : null;
  } catch {
    return null;
  }
}

/** Saves the family book; null removes it (leaving the family) */
export async function saveFamilyStore(store: FamilyStore | null): Promise<void> {
  // A copy left in the fallback would bring a family back after leaving
  if (store === null) {
    try {
      localStorage.removeItem(FAMILY_LS_KEY);
    } catch {
      // Ignore restricted storage environments
    }
  }
  try {
    await idbPut(FAMILY_KEY, store);
  } catch {
    try {
      if (store) localStorage.setItem(FAMILY_LS_KEY, JSON.stringify(store));
      else localStorage.removeItem(FAMILY_LS_KEY);
    } catch {
      // Ignore quota errors
    }
  }
}

export function readWorkspaceMode(): WorkspaceMode {
  try {
    return localStorage.getItem(MODE_LS_KEY) === 'family' ? 'family' : 'personal';
  } catch {
    return 'personal';
  }
}

export function writeWorkspaceMode(mode: WorkspaceMode): void {
  try {
    localStorage.setItem(MODE_LS_KEY, mode);
  } catch {
    // Ignore restricted storage environments
  }
}

export function generateId(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID()}`;
  }
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}
