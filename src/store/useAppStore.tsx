import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { Capacitor } from '@capacitor/core';
import { Haptics, ImpactStyle } from '@capacitor/haptics';
import { StatusBar, Style } from '@capacitor/status-bar';
import type {
  AppSettings,
  Category,
  DatabaseState,
  Holiday,
  PeriodSummary,
  RecurringBill,
  SavingsGoal,
  SyncPayload,
  Transaction,
} from '../types/finance';
import {
  buildOptInSampleData,
  createEmptyDatabaseState,
} from '../data/defaults';
import { toLocalDateIso } from '../engine/date';
import { computePaydayPeriods } from '../engine/payday';
import { computePeriodSummary } from '../engine/budget';
import {
  computeBillsForPeriod,
  computeGoalsProgress,
  type BillPeriodStatus,
  type GoalProgress,
} from '../engine/analytics';
import {
  buildSyncPayload,
  mergeRemoteIntoLocalState,
  pullBackupFromAppsScript,
  pushBackupToAppsScript,
} from '../engine/sync';
import {
  generateId,
  loadDatabaseState,
  saveDatabaseState,
} from '../storage/db';

export type SyncBannerState =
  | { status: 'unconfigured'; label: string }
  | { status: 'syncing'; label: string }
  | { status: 'synced'; label: string }
  | { status: 'dirty'; label: string }
  | { status: 'offline'; label: string }
  | { status: 'error'; label: string; detail: string };

export interface ToastMessage {
  id: string;
  text: string;
  tone: 'neutral' | 'success' | 'danger';
}

interface AppContextValue {
  state: DatabaseState;
  loading: boolean;
  loadError: string | null;
  todayIso: string;
  periods: PeriodSummary[];
  selectedPeriodId: string;
  setSelectedPeriodId: (id: string) => void;
  selectedSummary: PeriodSummary;
  previousSummary: PeriodSummary | null;
  activeBills: BillPeriodStatus[];
  goalsProgress: GoalProgress[];
  syncState: SyncBannerState;
  toast: ToastMessage | null;
  showToast: (text: string, tone?: ToastMessage['tone']) => void;
  dismissToast: () => void;

  // Transaction actions
  saveTransaction: (
    input: Omit<Transaction, 'id' | 'createdAt' | 'updatedAt' | 'deletedAt'>,
    existingId?: string
  ) => Transaction;
  deleteTransaction: (id: string) => void;

  // Category actions
  saveCategory: (
    input: Omit<Category, 'id' | 'createdAt' | 'updatedAt' | 'deletedAt'>,
    existingId?: string
  ) => Category;
  deleteCategory: (id: string) => void;
  setDefaultExpenseCategory: (categoryId: string) => void;

  // Savings goal actions
  saveSavingsGoal: (
    input: Omit<SavingsGoal, 'id' | 'createdAt' | 'updatedAt' | 'deletedAt'>,
    existingId?: string
  ) => SavingsGoal;
  deleteSavingsGoal: (id: string) => void;

  // Recurring bill actions
  saveRecurringBill: (
    input: Omit<RecurringBill, 'id' | 'createdAt' | 'updatedAt' | 'deletedAt'>,
    existingId?: string
  ) => RecurringBill;
  deleteRecurringBill: (id: string) => void;
  toggleBillPaid: (billStatus: BillPeriodStatus) => void;

  // Holiday actions
  addCustomHoliday: (date: string, name: string) => void;
  removeHoliday: (date: string) => void;

  // Settings & theme actions
  updateSettings: (patch: Partial<AppSettings>, marksDirty?: boolean) => void;
  toggleTheme: () => void;
  togglePrivacy: () => void;

  // Opt-in sample preview mode
  enableSamplePreview: () => void;
  clearSamplePreview: () => void;

  // Backup & restore
  syncPushNow: () => Promise<{ ok: boolean; message: string }>;
  syncPullNow: (replaceLocal: boolean) => Promise<{ ok: boolean; message: string }>;
  exportLocalJson: () => string;
  importLocalJson: (rawJson: string, replaceLocal: boolean) => { ok: boolean; message: string };
}

const AppContext = createContext<AppContextValue | null>(null);

function triggerLightHaptic(): void {
  if (Capacitor.isNativePlatform()) {
    Haptics.impact({ style: ImpactStyle.Light }).catch(() => {});
  }
}

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [state, setState] = useState<DatabaseState>(() => createEmptyDatabaseState());
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [selectedPeriodId, setSelectedPeriodId] = useState<string>('');
  const [isSyncing, setIsSyncing] = useState(false);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [isOnline, setIsOnline] = useState<boolean>(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const toastTimer = useRef<number | null>(null);
  const autoSyncTimer = useRef<number | null>(null);
  const hydratedRef = useRef(false);

  const todayIso = toLocalDateIso();

  const showToast = useCallback(
    (text: string, tone: ToastMessage['tone'] = 'neutral') => {
      if (toastTimer.current) window.clearTimeout(toastTimer.current);
      setToast({ id: String(Date.now()), text, tone });
      toastTimer.current = window.setTimeout(() => setToast(null), 3400);
    },
    []
  );

  const dismissToast = useCallback(() => {
    if (toastTimer.current) window.clearTimeout(toastTimer.current);
    setToast(null);
  }, []);

  // Load persisted offline state on startup
  useEffect(() => {
    let mounted = true;
    loadDatabaseState()
      .then((loaded) => {
        if (!mounted) return;
        setState(loaded);
        hydratedRef.current = true;
        setLoading(false);
      })
      .catch((err) => {
        if (!mounted) return;
        setLoadError(err instanceof Error ? err.message : 'Gagal memuat data lokal.');
        hydratedRef.current = true;
        setLoading(false);
      });
    return () => {
      mounted = false;
    };
  }, []);

  // Persist state on every change once hydrated
  useEffect(() => {
    if (!hydratedRef.current) return;
    saveDatabaseState(state).catch(() => {});
  }, [state]);

  // Apply theme to document & Android StatusBar
  useEffect(() => {
    const isDark = state.settings.theme === 'dark';
    const root = document.documentElement;
    root.classList.toggle('dark', isDark);
    root.classList.toggle('light', !isDark);

    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute('content', isDark ? '#09090B' : '#F4F5F7');
    }

    if (Capacitor.isNativePlatform()) {
      StatusBar.setStyle({ style: isDark ? Style.Dark : Style.Light }).catch(() => {});
      StatusBar.setBackgroundColor({ color: isDark ? '#09090B' : '#F4F5F7' }).catch(() => {});
    }
  }, [state.settings.theme]);

  // Network listeners for honest sync badge & auto-sync
  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  // Compute all payday periods and full period summaries deterministically
  const { periodSummaries, activePeriodId } = useMemo(() => {
    const computed = computePaydayPeriods(
      state.transactions,
      state.categories,
      state.holidays,
      state.settings.defaultPayday,
      todayIso
    );

    const summaries: PeriodSummary[] = computed.periods.map((period, idx) => {
      const currentTxs = computed.transactionsByPeriod.get(period.id) ?? [];
      const prevPeriod = idx > 0 ? computed.periods[idx - 1] : null;
      const prevTxs = prevPeriod
        ? computed.transactionsByPeriod.get(prevPeriod.id) ?? []
        : [];
      return computePeriodSummary(
        period,
        currentTxs,
        prevTxs,
        state.categories,
        state.settings
      );
    });

    return {
      periodSummaries: summaries,
      activePeriodId: computed.activePeriodId,
    };
  }, [
    state.transactions,
    state.categories,
    state.holidays,
    state.settings,
    todayIso,
  ]);

  // Keep selectedPeriodId valid when periods change (e.g., new Gaji recorded or deleted)
  useEffect(() => {
    if (
      !selectedPeriodId ||
      !periodSummaries.some((s) => s.period.id === selectedPeriodId)
    ) {
      setSelectedPeriodId(activePeriodId);
    }
  }, [activePeriodId, periodSummaries, selectedPeriodId]);

  const selectedIndex = useMemo(() => {
    const idx = periodSummaries.findIndex((s) => s.period.id === selectedPeriodId);
    return idx >= 0 ? idx : Math.max(0, periodSummaries.length - 1);
  }, [periodSummaries, selectedPeriodId]);

  const selectedSummary = periodSummaries[selectedIndex];
  const previousSummary = selectedIndex > 0 ? periodSummaries[selectedIndex - 1] : null;

  const activeBills = useMemo(() => {
    if (!selectedSummary) return [];
    return computeBillsForPeriod(
      state.recurringBills,
      selectedSummary.period.id,
      selectedSummary.period.startDate,
      selectedSummary.period.endDate,
      selectedSummary.transactions,
      todayIso
    );
  }, [state.recurringBills, selectedSummary, todayIso]);

  const goalsProgress = useMemo(() => {
    return computeGoalsProgress(
      state.savingsGoals,
      state.transactions,
      selectedSummary ? selectedSummary.transactions : []
    );
  }, [state.savingsGoals, state.transactions, selectedSummary]);

  const mutateWithDirty = useCallback(
    (updater: (prev: DatabaseState, nowIso: string) => DatabaseState, markDirty = true) => {
      const nowIso = new Date().toISOString();
      setState((prev) => {
        const next = updater(prev, nowIso);
        if (!markDirty) return next;
        return {
          ...next,
          settings: {
            ...next.settings,
            dirtySince: prev.settings.dirtySince ?? nowIso,
            updatedAt: nowIso,
          },
        };
      });
    },
    []
  );

  const saveTransaction = useCallback(
    (
      input: Omit<Transaction, 'id' | 'createdAt' | 'updatedAt' | 'deletedAt'>,
      existingId?: string
    ): Transaction => {
      const nowIso = new Date().toISOString();
      let saved!: Transaction;
      const isSalaryCategory = state.categories.some(
        (c) => c.id === input.categoryId && c.kind === 'income' && c.isSalaryTrigger
      );

      mutateWithDirty((prev) => {
        if (existingId) {
          const updated = prev.transactions.map((tx) => {
            if (tx.id !== existingId) return tx;
            saved = {
              ...tx,
              ...input,
              updatedAt: nowIso,
            };
            return saved;
          });
          return { ...prev, transactions: updated };
        }
        saved = {
          ...input,
          id: generateId('tx'),
          createdAt: nowIso,
          updatedAt: nowIso,
          deletedAt: null,
        };
        return { ...prev, transactions: [...prev.transactions, saved] };
      });

      triggerLightHaptic();
      if (!existingId && input.type === 'income' && isSalaryCategory) {
        // Switch view immediately to the brand-new payday period
        setSelectedPeriodId(`period_${saved.id}`);
        showToast('Gaji tercatat. Periode gajian baru dimulai dari nol.', 'success');
      } else {
        showToast(
          existingId ? 'Transaksi diperbarui.' : 'Transaksi tersimpan.',
          'success'
        );
      }
      return saved;
    },
    [mutateWithDirty, showToast, state.categories]
  );

  const deleteTransaction = useCallback(
    (id: string) => {
      mutateWithDirty((prev, nowIso) => ({
        ...prev,
        transactions: prev.transactions.map((tx) =>
          tx.id === id ? { ...tx, deletedAt: nowIso, updatedAt: nowIso } : tx
        ),
      }));
      triggerLightHaptic();
      showToast('Transaksi dihapus dan hitungan periode diperbarui.', 'neutral');
    },
    [mutateWithDirty, showToast]
  );

  const saveCategory = useCallback(
    (
      input: Omit<Category, 'id' | 'createdAt' | 'updatedAt' | 'deletedAt'>,
      existingId?: string
    ): Category => {
      const nowIso = new Date().toISOString();
      let saved!: Category;
      mutateWithDirty((prev) => {
        if (existingId) {
          const updated = prev.categories.map((cat) => {
            if (cat.id !== existingId) return cat;
            saved = { ...cat, ...input, updatedAt: nowIso };
            return saved;
          });
          return { ...prev, categories: updated };
        }
        saved = {
          ...input,
          id: generateId(input.kind === 'income' ? 'inc' : 'cat'),
          createdAt: nowIso,
          updatedAt: nowIso,
          deletedAt: null,
        };
        return { ...prev, categories: [...prev.categories, saved] };
      });
      showToast(existingId ? 'Kategori diperbarui.' : 'Kategori baru ditambahkan.', 'success');
      return saved;
    },
    [mutateWithDirty, showToast]
  );

  const deleteCategory = useCallback(
    (id: string) => {
      mutateWithDirty((prev, nowIso) => {
        const nextCategories = prev.categories.map((cat) =>
          cat.id === id ? { ...cat, deletedAt: nowIso, updatedAt: nowIso } : cat
        );
        let nextDefault = prev.settings.defaultExpenseCategoryId;
        if (nextDefault === id) {
          const fallback = nextCategories.find(
            (c) => c.kind === 'expense' && !c.deletedAt
          );
          if (fallback) nextDefault = fallback.id;
        }
        return {
          ...prev,
          categories: nextCategories,
          settings: { ...prev.settings, defaultExpenseCategoryId: nextDefault },
        };
      });
      showToast('Kategori diarsipkan. Riwayat transaksi lama tetap aman.', 'neutral');
    },
    [mutateWithDirty, showToast]
  );

  const setDefaultExpenseCategory = useCallback(
    (categoryId: string) => {
      mutateWithDirty((prev) => ({
        ...prev,
        settings: { ...prev.settings, defaultExpenseCategoryId: categoryId },
      }));
      triggerLightHaptic();
      showToast('Kategori bawaan pengeluaran diubah.', 'success');
    },
    [mutateWithDirty, showToast]
  );

  const saveSavingsGoal = useCallback(
    (
      input: Omit<SavingsGoal, 'id' | 'createdAt' | 'updatedAt' | 'deletedAt'>,
      existingId?: string
    ): SavingsGoal => {
      const nowIso = new Date().toISOString();
      let saved!: SavingsGoal;
      mutateWithDirty((prev) => {
        if (existingId) {
          const updated = prev.savingsGoals.map((g) => {
            if (g.id !== existingId) return g;
            saved = { ...g, ...input, updatedAt: nowIso };
            return saved;
          });
          return { ...prev, savingsGoals: updated };
        }
        saved = {
          ...input,
          id: generateId('goal'),
          createdAt: nowIso,
          updatedAt: nowIso,
          deletedAt: null,
        };
        return { ...prev, savingsGoals: [...prev.savingsGoals, saved] };
      });
      showToast(existingId ? 'Target tabungan diperbarui.' : 'Target tabungan dibuat.', 'success');
      return saved;
    },
    [mutateWithDirty, showToast]
  );

  const deleteSavingsGoal = useCallback(
    (id: string) => {
      mutateWithDirty((prev, nowIso) => ({
        ...prev,
        savingsGoals: prev.savingsGoals.map((g) =>
          g.id === id ? { ...g, deletedAt: nowIso, updatedAt: nowIso } : g
        ),
      }));
      showToast('Target tabungan dihapus.', 'neutral');
    },
    [mutateWithDirty, showToast]
  );

  const saveRecurringBill = useCallback(
    (
      input: Omit<RecurringBill, 'id' | 'createdAt' | 'updatedAt' | 'deletedAt'>,
      existingId?: string
    ): RecurringBill => {
      const nowIso = new Date().toISOString();
      let saved!: RecurringBill;
      mutateWithDirty((prev) => {
        if (existingId) {
          const updated = prev.recurringBills.map((b) => {
            if (b.id !== existingId) return b;
            saved = { ...b, ...input, updatedAt: nowIso };
            return saved;
          });
          return { ...prev, recurringBills: updated };
        }
        saved = {
          ...input,
          id: generateId('bill'),
          createdAt: nowIso,
          updatedAt: nowIso,
          deletedAt: null,
        };
        return { ...prev, recurringBills: [...prev.recurringBills, saved] };
      });
      showToast(existingId ? 'Tagihan rutin diperbarui.' : 'Tagihan rutin ditambahkan.', 'success');
      return saved;
    },
    [mutateWithDirty, showToast]
  );

  const deleteRecurringBill = useCallback(
    (id: string) => {
      mutateWithDirty((prev, nowIso) => ({
        ...prev,
        recurringBills: prev.recurringBills.map((b) =>
          b.id === id ? { ...b, deletedAt: nowIso, updatedAt: nowIso } : b
        ),
      }));
      showToast('Tagihan rutin dihapus.', 'neutral');
    },
    [mutateWithDirty, showToast]
  );

  const toggleBillPaid = useCallback(
    (billStatus: BillPeriodStatus) => {
      if (!selectedSummary) return;
      if (billStatus.isPaid && billStatus.paidTransactionId) {
        deleteTransaction(billStatus.paidTransactionId);
        showToast(`${billStatus.bill.name} dikembalikan ke belum lunas.`, 'neutral');
        return;
      }
      const logDate =
        todayIso >= selectedSummary.period.startDate &&
        todayIso <= selectedSummary.period.endDate
          ? todayIso
          : selectedSummary.period.startDate;

      saveTransaction({
        type: 'expense',
        amount: billStatus.bill.amount,
        date: logDate,
        categoryId: billStatus.bill.categoryId,
        goalId: null,
        billId: billStatus.bill.id,
        billPeriodId: selectedSummary.period.id,
        note: `Tagihan: ${billStatus.bill.name}`,
      });
    },
    [deleteTransaction, saveTransaction, selectedSummary, showToast, todayIso]
  );

  const addCustomHoliday = useCallback(
    (date: string, name: string) => {
      const cleanName = name.trim();
      if (!date || !cleanName) return;
      mutateWithDirty((prev) => {
        const filtered = prev.holidays.filter((h) => h.date !== date);
        const next: Holiday = { date, name: cleanName, isCustom: true, deletedAt: null };
        return {
          ...prev,
          holidays: [...filtered, next].sort((a, b) => a.date.localeCompare(b.date)),
        };
      });
      showToast('Hari libur kustom disimpan.', 'success');
    },
    [mutateWithDirty, showToast]
  );

  const removeHoliday = useCallback(
    (date: string) => {
      mutateWithDirty((prev, nowIso) => ({
        ...prev,
        holidays: prev.holidays.map((h) =>
          h.date === date ? { ...h, deletedAt: nowIso } : h
        ),
      }));
      showToast('Tanggal libur dihapus dari perhitungan.', 'neutral');
    },
    [mutateWithDirty, showToast]
  );

  const updateSettings = useCallback(
    (patch: Partial<AppSettings>, marksDirty = true) => {
      mutateWithDirty(
        (prev, nowIso) => ({
          ...prev,
          settings: { ...prev.settings, ...patch, updatedAt: nowIso },
        }),
        marksDirty
      );
    },
    [mutateWithDirty]
  );

  const toggleTheme = useCallback(() => {
    setState((prev) => ({
      ...prev,
      settings: {
        ...prev.settings,
        theme: prev.settings.theme === 'dark' ? 'light' : 'dark',
      },
    }));
    triggerLightHaptic();
  }, []);

  const togglePrivacy = useCallback(() => {
    setState((prev) => ({
      ...prev,
      settings: {
        ...prev.settings,
        privacyHidden: !prev.settings.privacyHidden,
      },
    }));
    triggerLightHaptic();
  }, []);

  const enableSamplePreview = useCallback(() => {
    const sample = buildOptInSampleData(todayIso);
    const nowIso = new Date().toISOString();
    setState((prev) => ({
      ...prev,
      transactions: sample.transactions,
      savingsGoals: sample.savingsGoals,
      recurringBills: sample.recurringBills,
      settings: {
        ...prev.settings,
        isSampleMode: true,
        updatedAt: nowIso,
      },
    }));
    showToast('Data contoh dimuat. Kamu bisa menghapusnya kapan saja.', 'neutral');
  }, [showToast, todayIso]);

  const clearSamplePreview = useCallback(() => {
    const nowIso = new Date().toISOString();
    setState((prev) => ({
      ...prev,
      transactions: prev.transactions.filter((t) => !t.id.startsWith('sample_')),
      savingsGoals: prev.savingsGoals.filter((g) => !g.id.startsWith('sample_')),
      recurringBills: prev.recurringBills.filter((b) => !b.id.startsWith('sample_')),
      settings: {
        ...prev.settings,
        isSampleMode: false,
        updatedAt: nowIso,
      },
    }));
    showToast('Data contoh dihapus. Siap mencatat keuangan pribadimu.', 'success');
  }, [showToast]);

  const syncPushNow = useCallback(async () => {
    const { syncEndpointUrl, syncKey } = state.settings;
    if (!syncEndpointUrl.trim() || !syncKey.trim()) {
      return {
        ok: false,
        message: 'Lengkapi URL Apps Script dan Kunci Sinkronisasi di menu Pengaturan.',
      };
    }
    if (!navigator.onLine) {
      return {
        ok: false,
        message: 'Perangkat sedang offline. Data tetap aman di HP dan bisa dicadangkan saat online.',
      };
    }

    setIsSyncing(true);
    setSyncError(null);
    try {
      const payload = buildSyncPayload(state, periodSummaries);
      const res = await pushBackupToAppsScript(syncEndpointUrl, syncKey, payload);
      if (!res.ok) {
        setSyncError(res.message);
        return { ok: false, message: res.message };
      }
      const syncedAt = res.syncedAt ?? new Date().toISOString();
      setState((prev) => ({
        ...prev,
        settings: {
          ...prev.settings,
          lastSyncedAt: syncedAt,
          dirtySince: null,
        },
      }));
      return { ok: true, message: res.message || 'Cadangan berhasil dikirim ke Google Sheet.' };
    } catch (err) {
      const msg =
        err instanceof Error
          ? `Gagal terhubung ke Apps Script: ${err.message}`
          : 'Gagal terhubung ke server cadangan.';
      setSyncError(msg);
      return { ok: false, message: msg };
    } finally {
      setIsSyncing(false);
    }
  }, [periodSummaries, state]);

  const syncPullNow = useCallback(
    async (replaceLocal: boolean) => {
      const { syncEndpointUrl, syncKey } = state.settings;
      if (!syncEndpointUrl.trim() || !syncKey.trim()) {
        return {
          ok: false,
          message: 'Lengkapi URL Apps Script dan Kunci Sinkronisasi di menu Pengaturan.',
        };
      }
      if (!navigator.onLine) {
        return { ok: false, message: 'Perangkat sedang offline.' };
      }

      setIsSyncing(true);
      setSyncError(null);
      try {
        const res = await pullBackupFromAppsScript(syncEndpointUrl, syncKey);
        if (!res.ok || !res.payload) {
          setSyncError(res.message);
          return { ok: false, message: res.message };
        }
        setState((prev) =>
          mergeRemoteIntoLocalState(prev, res.payload!, replaceLocal)
        );
        return {
          ok: true,
          message: replaceLocal
            ? 'Data HP berhasil dipulihkan sepenuhnya dari Google Sheet.'
            : 'Data dari Google Sheet berhasil digabungkan tanpa duplikasi.',
        };
      } catch (err) {
        const msg =
          err instanceof Error
            ? `Gagal memulihkan data: ${err.message}`
            : 'Gagal memulihkan data dari Google Sheet.';
        setSyncError(msg);
        return { ok: false, message: msg };
      } finally {
        setIsSyncing(false);
      }
    },
    [state.settings]
  );

  // Debounced silent Auto-Sync when online, configured, and local changes exist
  useEffect(() => {
    if (!hydratedRef.current) return;
    const { autoSyncEnabled, syncEndpointUrl, syncKey, dirtySince, isSampleMode } =
      state.settings;
    if (
      !autoSyncEnabled ||
      !isOnline ||
      !dirtySince ||
      isSampleMode ||
      !syncEndpointUrl.trim() ||
      !syncKey.trim() ||
      isSyncing
    ) {
      return;
    }

    if (autoSyncTimer.current) window.clearTimeout(autoSyncTimer.current);
    autoSyncTimer.current = window.setTimeout(() => {
      syncPushNow().catch(() => {});
    }, 3500);

    return () => {
      if (autoSyncTimer.current) window.clearTimeout(autoSyncTimer.current);
    };
  }, [
    isOnline,
    isSyncing,
    state.settings,
    syncPushNow,
  ]);

  const exportLocalJson = useCallback(() => {
    const payload = buildSyncPayload(state, periodSummaries);
    return JSON.stringify(payload, null, 2);
  }, [periodSummaries, state]);

  const importLocalJson = useCallback(
    (rawJson: string, replaceLocal: boolean) => {
      try {
        const parsed = JSON.parse(rawJson) as Partial<SyncPayload>;
        if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.transactions)) {
          return {
            ok: false,
            message: 'Format file cadangan JSON tidak valid atau rusak.',
          };
        }
        setState((prev) => mergeRemoteIntoLocalState(prev, parsed, replaceLocal));
        return {
          ok: true,
          message: replaceLocal
            ? 'Cadangan lokal berhasil dipulihkan.'
            : 'Cadangan lokal berhasil digabungkan tanpa duplikat.',
        };
      } catch {
        return { ok: false, message: 'File JSON tidak dapat dibaca.' };
      }
    },
    []
  );

  const syncState: SyncBannerState = useMemo(() => {
    const configured =
      Boolean(state.settings.syncEndpointUrl.trim()) &&
      Boolean(state.settings.syncKey.trim());
    if (!configured) {
      return { status: 'unconfigured', label: 'Offline lokal' };
    }
    if (isSyncing) {
      return { status: 'syncing', label: 'Menyinkronkan...' };
    }
    if (!isOnline) {
      return { status: 'offline', label: 'Offline' };
    }
    if (syncError) {
      return { status: 'error', label: 'Gagal sinkron', detail: syncError };
    }
    if (state.settings.dirtySince) {
      return { status: 'dirty', label: 'Belum dicadangkan' };
    }
    return { status: 'synced', label: 'Tersinkron' };
  }, [isOnline, isSyncing, state.settings, syncError]);

  const value: AppContextValue = {
    state,
    loading,
    loadError,
    todayIso,
    periods: periodSummaries,
    selectedPeriodId,
    setSelectedPeriodId,
    selectedSummary,
    previousSummary,
    activeBills,
    goalsProgress,
    syncState,
    toast,
    showToast,
    dismissToast,
    saveTransaction,
    deleteTransaction,
    saveCategory,
    deleteCategory,
    setDefaultExpenseCategory,
    saveSavingsGoal,
    deleteSavingsGoal,
    saveRecurringBill,
    deleteRecurringBill,
    toggleBillPaid,
    addCustomHoliday,
    removeHoliday,
    updateSettings,
    toggleTheme,
    togglePrivacy,
    enableSamplePreview,
    clearSamplePreview,
    syncPushNow,
    syncPullNow,
    exportLocalJson,
    importLocalJson,
  };

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
};

export function useAppStore(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useAppStore must be used inside AppProvider');
  return ctx;
}
