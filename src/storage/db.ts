import type { AppSettings, DatabaseState } from '../types/finance';
import { createEmptyDatabaseState } from '../data/defaults';
import { BUILTIN_INDONESIA_HOLIDAYS } from '../data/holidays';

const DB_NAME = 'audit_kehidupan_db';
const DB_VERSION = 1;
const STORE_NAME = 'app_state';
const STATE_KEY = 'singleton_v1';
const FALLBACK_LS_KEY = 'audit_kehidupan_state_v1';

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
  try {
    const db = await openDatabase();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const req = store.put(state, STATE_KEY);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error ?? new Error('Gagal menyimpan ke IndexedDB.'));
    });
    db.close();
  } catch {
    // Fallback to localStorage if IndexedDB fails
    localStorage.setItem(FALLBACK_LS_KEY, JSON.stringify(state));
  }
}

export function generateId(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID()}`;
  }
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}
