import type {
  AppSettings,
  DatabaseState,
  Holiday,
  PeriodSummary,
  SyncPayload,
} from '../types/finance';

export const SYNC_SCHEMA_VERSION = 1;

export function buildSyncPayload(
  state: DatabaseState,
  summaries: PeriodSummary[]
): SyncPayload {
  const {
    syncEndpointUrl: _u,
    syncKey: _k,
    holidayApiKey: _h,
    geminiApiKey: _g,
    ...safeSettings
  } = state.settings;
  return {
    schemaVersion: SYNC_SCHEMA_VERSION,
    exportedAt: new Date().toISOString(),
    deviceLabel: 'Audit Kehidupan Android',
    transactions: state.transactions,
    categories: state.categories,
    savingsGoals: state.savingsGoals,
    recurringBills: state.recurringBills,
    holidays: state.holidays.filter((h) => h.isCustom || h.deletedAt !== null),
    splitContacts: state.splitContacts,
    splitBills: state.splitBills,
    settings: safeSettings,
    materializedPeriods: summaries.map((s) => ({
      periodId: s.period.id,
      label: s.period.label,
      startDate: s.period.startDate,
      endDate: s.period.endDate,
      isActive: s.period.isActive,
      totalIncome: s.totalIncome,
      salaryIncome: s.salaryIncome,
      totalExpense: s.totalExpense,
      totalSavings: s.totalSavings,
      remainingBalance: s.remainingBalance,
      savingsRatePercent: Number(s.savingsRatePercent.toFixed(2)),
    })),
  };
}

// Last-write-wins merge by unique ID using updatedAt timestamps so repeated backups/restores
// never produce duplicate transactions, categories, goals, bills, or holidays.
export function mergeById<T extends { id: string; updatedAt: string }>(
  localItems: T[],
  remoteItems: T[]
): T[] {
  const map = new Map<string, T>();
  for (const item of localItems) {
    map.set(item.id, item);
  }
  for (const remote of remoteItems) {
    const existing = map.get(remote.id);
    if (!existing || remote.updatedAt >= existing.updatedAt) {
      map.set(remote.id, remote);
    }
  }
  return Array.from(map.values());
}

export function mergeHolidays(local: Holiday[], remote: Holiday[]): Holiday[] {
  const map = new Map<string, Holiday>();
  for (const h of local) {
    map.set(h.date, h);
  }
  for (const r of remote) {
    map.set(r.date, r);
  }
  return Array.from(map.values()).sort((a, b) => a.date.localeCompare(b.date));
}

export function mergeRemoteIntoLocalState(
  local: DatabaseState,
  remote: Partial<SyncPayload>,
  replaceLocal: boolean
): DatabaseState {
  const remoteTransactions = Array.isArray(remote.transactions) ? remote.transactions : [];
  const remoteCategories = Array.isArray(remote.categories) ? remote.categories : [];
  const remoteGoals = Array.isArray(remote.savingsGoals) ? remote.savingsGoals : [];
  const remoteBills = Array.isArray(remote.recurringBills) ? remote.recurringBills : [];
  const remoteHolidays = Array.isArray(remote.holidays) ? remote.holidays : [];
  const remoteSplitContacts = Array.isArray(remote.splitContacts)
    ? remote.splitContacts
    : [];
  const remoteSplitBills = Array.isArray(remote.splitBills)
    ? remote.splitBills
    : [];

  const mergedSettings: AppSettings = remote.settings
    ? {
        ...local.settings,
        ...remote.settings,
        // Never overwrite local secret credentials from remote payload
        syncEndpointUrl: local.settings.syncEndpointUrl,
        syncKey: local.settings.syncKey,
        holidayApiKey: local.settings.holidayApiKey,
        geminiApiKey: local.settings.geminiApiKey,
        lastSyncedAt: new Date().toISOString(),
        dirtySince: null,
      }
    : {
        ...local.settings,
        lastSyncedAt: new Date().toISOString(),
        dirtySince: null,
      };

  if (replaceLocal) {
    return {
      transactions: remoteTransactions,
      categories: remoteCategories.length > 0 ? remoteCategories : local.categories,
      savingsGoals: remoteGoals,
      recurringBills: remoteBills,
      holidays: mergeHolidays(local.holidays, remoteHolidays),
      splitContacts:
        remoteSplitContacts.length > 0 ? remoteSplitContacts : local.splitContacts,
      splitBills: remoteSplitBills.length > 0 ? remoteSplitBills : local.splitBills,
      settings: mergedSettings,
    };
  }

  return {
    transactions: mergeById(local.transactions, remoteTransactions),
    categories: mergeById(local.categories, remoteCategories),
    savingsGoals: mergeById(local.savingsGoals, remoteGoals),
    recurringBills: mergeById(local.recurringBills, remoteBills),
    holidays: mergeHolidays(local.holidays, remoteHolidays),
    splitContacts: mergeById(local.splitContacts, remoteSplitContacts),
    splitBills: mergeById(local.splitBills, remoteSplitBills),
    settings: mergedSettings,
  };
}

export interface SyncApiResult {
  ok: boolean;
  message: string;
  syncedAt?: string;
  counts?: {
    transactions: number;
    categories: number;
    savingsGoals: number;
    recurringBills: number;
  };
  payload?: SyncPayload;
}

// Apps Script Web App rejects custom CORS preflight headers, so POST uses text/plain JSON body.
export async function pushBackupToAppsScript(
  endpointUrl: string,
  syncKey: string,
  payload: SyncPayload
): Promise<SyncApiResult> {
  const cleanUrl = endpointUrl.trim();
  const cleanKey = syncKey.trim();
  if (!cleanUrl || !cleanKey) {
    return {
      ok: false,
      message: 'URL Apps Script dan Kunci Sinkronisasi harus diisi terlebih dahulu di Pengaturan.',
    };
  }

  const response = await fetch(cleanUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify({
      action: 'push',
      syncKey: cleanKey,
      payload,
    }),
  });

  if (!response.ok) {
    return {
      ok: false,
      message: `Server Google Sheet membalas status HTTP ${response.status}. Periksa URL deployment Web App.`,
    };
  }

  const data = (await response.json()) as SyncApiResult;
  if (!data.ok) {
    return {
      ok: false,
      message: data.message || 'Cadangan ditolak oleh Apps Script. Periksa Kunci Sinkronisasi.',
    };
  }
  return data;
}

export async function pullBackupFromAppsScript(
  endpointUrl: string,
  syncKey: string
): Promise<SyncApiResult> {
  const cleanUrl = endpointUrl.trim();
  const cleanKey = syncKey.trim();
  if (!cleanUrl || !cleanKey) {
    return {
      ok: false,
      message: 'URL Apps Script dan Kunci Sinkronisasi harus diisi terlebih dahulu di Pengaturan.',
    };
  }

  const response = await fetch(cleanUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify({
      action: 'pull',
      syncKey: cleanKey,
    }),
  });

  if (!response.ok) {
    return {
      ok: false,
      message: `Gagal menarik data (HTTP ${response.status}). Periksa URL Web App.`,
    };
  }

  const data = (await response.json()) as SyncApiResult;
  if (!data.ok || !data.payload) {
    return {
      ok: false,
      message: data.message || 'Gagal membaca cadangan dari Google Sheet.',
    };
  }
  return data;
}
