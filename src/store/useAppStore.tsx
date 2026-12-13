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
  BackupPreference,
  Category,
  DatabaseState,
  Holiday,
  PaydayHolidayPolicy,
  PercentageBase,
  PeriodSummary,
  RecurringBill,
  SavingsGoal,
  SplitBillRecord,
  SplitContact,
  SyncPayload,
  Transaction,
} from '../types/finance';
import {
  buildOptInSampleData,
  createEmptyDatabaseState,
} from '../data/defaults';
import { formatRupiah, toLocalDateIso } from '../engine/date';
import { computePaydayPeriods } from '../engine/payday';
import { computePeriodSummary } from '../engine/budget';
import {
  billPaymentNote,
  computeBillsForPeriod,
  computeGoalsProgress,
  findExistingBillPayment,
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
  writeLocalSecretsMirror,
} from '../storage/db';

export type SyncBannerState =
  | { status: 'unconfigured'; label: string }
  | { status: 'syncing'; label: string }
  | { status: 'synced'; label: string }
  | { status: 'dirty'; label: string }
  | { status: 'offline'; label: string }
  | { status: 'error'; label: string; detail: string };

export interface ToastAction {
  label: string;
  onPress: () => void;
}

export interface ToastMessage {
  id: string;
  text: string;
  tone: 'neutral' | 'success' | 'danger';
  action?: ToastAction;
  durationMs: number;
}

const TOAST_MS = 3400;
const TOAST_WITH_ACTION_MS = 4000;

export interface OnboardingCompletionInput {
  defaultPayday: number;
  paydayHolidayPolicy: PaydayHolidayPolicy;
  savingsTargetPercent: number;
  savingsTargetBase: PercentageBase;
  categories: Category[];
  defaultExpenseCategoryId: string;
  backupPreference: BackupPreference;
  syncEndpointUrl: string;
  syncKey: string;
  autoSyncEnabled: boolean;
  loadSampleAfter?: boolean;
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
  showToast: (text: string, tone?: ToastMessage['tone'], action?: ToastAction) => void;
  dismissToast: () => void;
  restoreTransaction: (id: string) => void;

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
  toggleCategoryActive: (id: string) => void;
  reorderCategories: (kind: 'expense' | 'income', orderedActiveIds: string[]) => void;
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
  mergeSyncedHolidays: (incoming: Holiday[], syncedYear?: number) => void;

  // Split bill & WA contacts actions
  saveSplitContact: (
    input: { name: string; phoneWa: string },
    existingId?: string
  ) => SplitContact;
  deleteSplitContact: (id: string) => void;
  saveSplitBill: (
    input: Omit<SplitBillRecord, 'id' | 'createdAt' | 'updatedAt' | 'deletedAt'>,
    existingId?: string
  ) => SplitBillRecord;
  deleteSplitBill: (id: string) => void;
  toggleSplitBillParticipantPaid: (billId: string, participantId: string) => void;
  recordMySplitShareAsExpense: (params: {
    billId: string;
    amount: number;
    title: string;
    date: string;
    categoryId: string;
  }) => Transaction;

  // Settings & theme actions
  updateSettings: (patch: Partial<AppSettings>, marksDirty?: boolean) => void;
  toggleTheme: () => void;
  togglePrivacy: () => void;

  // Opt-in sample preview mode & onboarding
  completeOnboarding: (input: OnboardingCompletionInput) => void;
  reopenOnboarding: () => void;
  enableSamplePreview: () => void;
  clearSamplePreview: () => void;

  // Backup & restore
  syncPushNow: () => Promise<{ ok: boolean; message: string }>;
  syncPullNow: (replaceLocal: boolean) => Promise<{ ok: boolean; message: string }>;
  exportLocalJson: () => string;
  importLocalJson: (rawJson: string, replaceLocal: boolean) => { ok: boolean; message: string };
}

const AppContext = createContext<AppContextValue | null>(null);
const ToastContext = createContext<{
  toast: ToastMessage | null;
  dismissToast: () => void;
} | null>(null);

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
    (text: string, tone: ToastMessage['tone'] = 'neutral', action?: ToastAction) => {
      if (toastTimer.current) window.clearTimeout(toastTimer.current);
      const durationMs = action ? TOAST_WITH_ACTION_MS : TOAST_MS;
      setToast({ id: String(Date.now()), text, tone, action, durationMs });
      toastTimer.current = window.setTimeout(() => setToast(null), durationMs);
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

  // Persist after changes settle: cloning ~1k transactions into IndexedDB on every
  // change blocked the main thread right when sheets were animating closed.
  const latestStateRef = useRef(state);
  latestStateRef.current = state;
  useEffect(() => {
    if (!hydratedRef.current) return;
    const t = window.setTimeout(() => {
      const write = () => saveDatabaseState(latestStateRef.current).catch(() => {});
      const ric = (window as Window & {
        requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
      }).requestIdleCallback;
      if (ric) ric(write, { timeout: 1500 });
      else write();
    }, 400);
    return () => window.clearTimeout(t);
  }, [state]);

  // Flush pending changes if the app goes to the background before the debounce fires
  useEffect(() => {
    const flush = () => {
      if (document.visibilityState === 'hidden' && hydratedRef.current) {
        saveDatabaseState(latestStateRef.current).catch(() => {});
      }
    };
    document.addEventListener('visibilitychange', flush);
    return () => document.removeEventListener('visibilitychange', flush);
  }, []);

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
      todayIso,
      state.settings.paydayHolidayPolicy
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
        state.settings,
        todayIso
      );
    });

    return {
      periodSummaries: summaries,
      activePeriodId: computed.activePeriodId,
    };
    // Only the settings fields the computation reads; theme, privacy or sync timestamps
    // changing must not recompute every period.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    state.transactions,
    state.categories,
    state.holidays,
    state.settings.defaultPayday,
    state.settings.paydayHolidayPolicy,
    state.settings.savingsTargetPercent,
    state.settings.savingsTargetBase,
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
      // A new entry can be taken back for a few seconds right from the toast
      const undoNew: ToastAction | undefined = existingId
        ? undefined
        : {
            label: 'Urungkan',
            onPress: () => {
              setDeletedAt(saved.id, new Date().toISOString());
              showToast('Catatan dibatalkan.', 'neutral');
            },
          };
      if (!existingId && input.type === 'income' && isSalaryCategory) {
        // Switch view immediately to the brand-new payday period
        setSelectedPeriodId(`period_${saved.id}`);
        showToast('Gaji tercatat. Periode gajian baru dimulai dari nol.', 'success', undoNew);
      } else if (existingId) {
        showToast('Transaksi diperbarui.', 'success');
      } else {
        const label = input.note.trim() || 'Transaksi';
        showToast(`${label} ${formatRupiah(input.amount)} tersimpan`, 'success', undoNew);
      }
      return saved;
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [mutateWithDirty, showToast, state.categories]
  );

  const setDeletedAt = useCallback(
    (id: string, deletedAt: string | null) => {
      mutateWithDirty((prev, nowIso) => ({
        ...prev,
        transactions: prev.transactions.map((tx) =>
          tx.id === id ? { ...tx, deletedAt, updatedAt: nowIso } : tx
        ),
      }));
    },
    [mutateWithDirty]
  );

  const restoreTransaction = useCallback(
    (id: string) => {
      setDeletedAt(id, null);
      triggerLightHaptic();
      showToast('Transaksi dikembalikan.', 'success');
    },
    [setDeletedAt, showToast]
  );

  const deleteTransaction = useCallback(
    (id: string) => {
      setDeletedAt(id, new Date().toISOString());
      triggerLightHaptic();
      showToast('Transaksi dihapus.', 'neutral', {
        label: 'Urungkan',
        onPress: () => restoreTransaction(id),
      });
    },
    [setDeletedAt, showToast, restoreTransaction]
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

  const toggleCategoryActive = useCallback(
    (id: string) => {
      const target = state.categories.find((c) => c.id === id);
      if (!target) return;
      if (target.isSalaryTrigger && !target.deletedAt) {
        showToast('Kategori Gaji wajib aktif sebagai penanda periode baru.', 'danger');
        return;
      }
      const turningOn = Boolean(target.deletedAt);
      mutateWithDirty((prev, nowIso) => {
        const nextCats = prev.categories.map((c) =>
          c.id === id
            ? { ...c, deletedAt: turningOn ? null : nowIso, updatedAt: nowIso }
            : c
        );
        let nextDefault = prev.settings.defaultExpenseCategoryId;
        if (!turningOn && nextDefault === id) {
          const fallback = nextCats.find((c) => c.kind === 'expense' && !c.deletedAt);
          if (fallback) nextDefault = fallback.id;
        }
        return {
          ...prev,
          categories: nextCats,
          settings: {
            ...prev.settings,
            defaultExpenseCategoryId: nextDefault,
          },
        };
      });
      triggerLightHaptic();
      showToast(
        turningOn
          ? `Kategori "${target.name}" diaktifkan kembali.`
          : `Kategori "${target.name}" dinonaktifkan (riwayat lama tetap aman).`,
        turningOn ? 'success' : 'neutral'
      );
    },
    [mutateWithDirty, showToast, state.categories]
  );

  const reorderCategories = useCallback(
    (kind: 'expense' | 'income', orderedActiveIds: string[]) => {
      if (orderedActiveIds.length === 0) return;
      const orderMap = new Map<string, number>();
      orderedActiveIds.forEach((id, idx) => {
        orderMap.set(id, idx + 1);
      });
      mutateWithDirty((prev, nowIso) => {
        let inactiveCursor = orderedActiveIds.length + 1;
        const nextCategories = prev.categories.map((cat) => {
          if (cat.kind !== kind) return cat;
          const nextOrder = orderMap.get(cat.id);
          if (nextOrder !== undefined) {
            if (cat.sortOrder === nextOrder) return cat;
            return { ...cat, sortOrder: nextOrder, updatedAt: nowIso };
          }
          const assigned = inactiveCursor++;
          if (cat.sortOrder === assigned) return cat;
          return { ...cat, sortOrder: assigned, updatedAt: nowIso };
        });
        return { ...prev, categories: nextCategories };
      });
      triggerLightHaptic();
    },
    [mutateWithDirty]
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
      const setBillLink = (txId: string, billId: string | null, billPeriodId: string | null) =>
        mutateWithDirty((prev, nowIso) => ({
          ...prev,
          transactions: prev.transactions.map((tx) =>
            tx.id === txId ? { ...tx, billId, billPeriodId, updatedAt: nowIso } : tx
          ),
        }));

      if (billStatus.isPaid && billStatus.paidTransactionId) {
        const paidTx = state.transactions.find((t) => t.id === billStatus.paidTransactionId);
        if (paidTx && paidTx.note !== billPaymentNote(billStatus.bill.name)) {
          // Logged by hand and only linked to the bill: keep the expense, just unlink it
          setBillLink(paidTx.id, null, null);
        } else {
          deleteTransaction(billStatus.paidTransactionId);
        }
        showToast(`${billStatus.bill.name} dikembalikan ke belum lunas.`, 'neutral');
        return;
      }

      // Already paid and logged by hand before the bill rule existed: link that expense
      const existing = findExistingBillPayment(billStatus.bill, selectedSummary.transactions);
      if (existing) {
        setBillLink(existing.id, billStatus.bill.id, selectedSummary.period.id);
        triggerLightHaptic();
        showToast(
          `${billStatus.bill.name} ditandai lunas pakai transaksi yang sudah ada (${existing.date}), tidak dicatat dobel.`,
          'success'
        );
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
        note: billPaymentNote(billStatus.bill.name),
      });
    },
    [
      deleteTransaction,
      mutateWithDirty,
      saveTransaction,
      selectedSummary,
      showToast,
      state.transactions,
      todayIso,
    ]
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

  const mergeSyncedHolidays = useCallback(
    (incoming: Holiday[], syncedYear?: number) => {
      if (incoming.length === 0) return;
      const yearPrefix = syncedYear ? `${syncedYear}-` : null;
      mutateWithDirty((prev, nowIso) => {
        const map = new Map<string, Holiday>();
        for (const h of prev.holidays) {
          // If syncing a specific year, drop stale official SKB dates for that year while preserving user custom holidays
          if (yearPrefix && h.date.startsWith(yearPrefix) && !h.isCustom) {
            continue;
          }
          map.set(h.date, h);
        }
        for (const h of incoming) {
          const existing = map.get(h.date);
          if (!existing || !existing.isCustom) {
            map.set(h.date, h);
          }
        }
        return {
          ...prev,
          holidays: Array.from(map.values()).sort((a, b) =>
            a.date.localeCompare(b.date)
          ),
          settings: {
            ...prev.settings,
            lastHolidaySyncAt: nowIso,
          },
        };
      });
    },
    [mutateWithDirty]
  );

  const saveSplitContact = useCallback(
    (input: { name: string; phoneWa: string }, existingId?: string): SplitContact => {
      const nowIso = new Date().toISOString();
      const id = existingId ?? generateId('wa');
      let saved!: SplitContact;
      mutateWithDirty((prev) => {
        const existing = existingId
          ? prev.splitContacts.find((c) => c.id === existingId)
          : undefined;
        saved = {
          id,
          name: input.name.trim(),
          phoneWa: input.phoneWa.trim(),
          createdAt: existing?.createdAt ?? nowIso,
          updatedAt: nowIso,
          deletedAt: null,
        };
        const nextList = existing
          ? prev.splitContacts.map((c) => (c.id === id ? saved : c))
          : [...prev.splitContacts, saved];
        return { ...prev, splitContacts: nextList };
      });
      triggerLightHaptic();
      showToast(
        existingId ? 'Kontak WA diperbarui.' : 'Kontak WA tersimpan.',
        'success'
      );
      return saved;
    },
    [mutateWithDirty, showToast]
  );

  const deleteSplitContact = useCallback(
    (id: string) => {
      mutateWithDirty((prev, nowIso) => ({
        ...prev,
        splitContacts: prev.splitContacts.map((c) =>
          c.id === id ? { ...c, deletedAt: nowIso, updatedAt: nowIso } : c
        ),
      }));
      showToast('Kontak WA dihapus.', 'neutral');
    },
    [mutateWithDirty, showToast]
  );

  const saveSplitBill = useCallback(
    (
      input: Omit<SplitBillRecord, 'id' | 'createdAt' | 'updatedAt' | 'deletedAt'>,
      existingId?: string
    ): SplitBillRecord => {
      const nowIso = new Date().toISOString();
      const id = existingId ?? generateId('sb');
      let saved!: SplitBillRecord;
      mutateWithDirty((prev) => {
        const existing = existingId
          ? prev.splitBills.find((b) => b.id === existingId)
          : undefined;
        saved = {
          ...input,
          id,
          createdAt: existing?.createdAt ?? nowIso,
          updatedAt: nowIso,
          deletedAt: null,
        };
        const nextList = existing
          ? prev.splitBills.map((b) => (b.id === id ? saved : b))
          : [saved, ...prev.splitBills];
        return { ...prev, splitBills: nextList };
      });
      triggerLightHaptic();
      showToast(
        existingId ? 'Split Bill diperbarui.' : 'Split Bill disimpan.',
        'success'
      );
      return saved;
    },
    [mutateWithDirty, showToast]
  );

  const deleteSplitBill = useCallback(
    (id: string) => {
      mutateWithDirty((prev, nowIso) => ({
        ...prev,
        splitBills: prev.splitBills.map((b) =>
          b.id === id ? { ...b, deletedAt: nowIso, updatedAt: nowIso } : b
        ),
      }));
      showToast('Riwayat Split Bill dihapus.', 'neutral');
    },
    [mutateWithDirty, showToast]
  );

  const toggleSplitBillParticipantPaid = useCallback(
    (billId: string, participantId: string) => {
      mutateWithDirty((prev, nowIso) => ({
        ...prev,
        splitBills: prev.splitBills.map((b) => {
          if (b.id !== billId) return b;
          const exists = b.paidParticipantIds.includes(participantId);
          return {
            ...b,
            paidParticipantIds: exists
              ? b.paidParticipantIds.filter((pid) => pid !== participantId)
              : [...b.paidParticipantIds, participantId],
            updatedAt: nowIso,
          };
        }),
      }));
      triggerLightHaptic();
    },
    [mutateWithDirty]
  );

  const recordMySplitShareAsExpense = useCallback(
    (params: {
      billId: string;
      amount: number;
      title: string;
      date: string;
      categoryId: string;
    }): Transaction => {
      const nowIso = new Date().toISOString();
      const txId = generateId('tx');
      const tx: Transaction = {
        id: txId,
        type: 'expense',
        amount: Math.max(1, Math.round(params.amount)),
        date: params.date,
        categoryId: params.categoryId,
        goalId: null,
        billId: null,
        billPeriodId: null,
        note: `Split Bill: ${params.title || 'Patungan'}`,
        createdAt: nowIso,
        updatedAt: nowIso,
        deletedAt: null,
      };
      mutateWithDirty((prev) => ({
        ...prev,
        transactions: [...prev.transactions, tx],
        splitBills: prev.splitBills.map((b) =>
          b.id === params.billId
            ? { ...b, myExpenseTxId: txId, updatedAt: nowIso }
            : b
        ),
      }));
      triggerLightHaptic();
      showToast('Porsi kamu dicatat ke Pengeluaran.', 'success');
      return tx;
    },
    [mutateWithDirty, showToast]
  );

  const updateSettings = useCallback(
    (patch: Partial<AppSettings>, marksDirty = true) => {
      if (
        patch.geminiApiKey !== undefined ||
        patch.holidayApiKey !== undefined ||
        patch.syncEndpointUrl !== undefined ||
        patch.syncKey !== undefined
      ) {
        writeLocalSecretsMirror({
          geminiApiKey: patch.geminiApiKey,
          holidayApiKey: patch.holidayApiKey,
          syncEndpointUrl: patch.syncEndpointUrl,
          syncKey: patch.syncKey,
        });
      }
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

  const completeOnboarding = useCallback(
    (input: OnboardingCompletionInput) => {
      const nowIso = new Date().toISOString();
      const sample = input.loadSampleAfter ? buildOptInSampleData(todayIso) : null;
      setState((prev) => ({
        ...prev,
        categories: input.categories,
        transactions: sample ? sample.transactions : prev.transactions,
        savingsGoals: sample ? sample.savingsGoals : prev.savingsGoals,
        recurringBills: sample ? sample.recurringBills : prev.recurringBills,
        settings: {
          ...prev.settings,
          onboardingCompleted: true,
          defaultPayday: input.defaultPayday,
          paydayHolidayPolicy: input.paydayHolidayPolicy,
          savingsTargetPercent: input.savingsTargetPercent,
          savingsTargetBase: input.savingsTargetBase,
          defaultExpenseCategoryId: input.defaultExpenseCategoryId,
          backupPreference: input.backupPreference,
          syncEndpointUrl: input.syncEndpointUrl.trim(),
          syncKey: input.syncKey.trim(),
          autoSyncEnabled: input.autoSyncEnabled,
          isSampleMode: Boolean(input.loadSampleAfter),
          updatedAt: nowIso,
        },
      }));
      triggerLightHaptic();
      showToast(
        input.loadSampleAfter
          ? 'Pengaturan tersimpan dengan data contoh sementara.'
          : 'Audit Kehidupan siap digunakan!',
        'success'
      );
    },
    [showToast, todayIso]
  );

  const reopenOnboarding = useCallback(() => {
    setState((prev) => ({
      ...prev,
      settings: {
        ...prev.settings,
        onboardingCompleted: false,
      },
    }));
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
          ? `Gagal mencadangkan: ${err.message}`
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
        const txCount = parsed.transactions.filter((t) => !t.deletedAt).length;
        setState((prev) => {
          const merged = mergeRemoteIntoLocalState(prev, parsed, replaceLocal);
          const nowIso = new Date().toISOString();
          return {
            ...merged,
            settings: {
              ...merged.settings,
              lastSyncedAt: prev.settings.lastSyncedAt,
              dirtySince: nowIso,
              isSampleMode: false,
              onboardingCompleted: true,
            },
          };
        });
        setSelectedPeriodId('');
        triggerLightHaptic();
        return {
          ok: true,
          message: replaceLocal
            ? `Migrasi berhasil (${txCount.toLocaleString('id-ID')} transaksi). Ketuk Cadangkan untuk kirim ke Google Sheet.`
            : `Cadangan lokal digabungkan (${txCount.toLocaleString('id-ID')} transaksi, tanpa duplikat).`,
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

  // Memoized so a toast, a sync flag or any other change that leaves these values alone
  // does not re-render every screen that reads the store.
  const value: AppContextValue = useMemo(() => ({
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
    showToast,
    dismissToast,
    restoreTransaction,
    saveTransaction,
    deleteTransaction,
    saveCategory,
    deleteCategory,
    toggleCategoryActive,
    reorderCategories,
    setDefaultExpenseCategory,
    saveSavingsGoal,
    deleteSavingsGoal,
    saveRecurringBill,
    deleteRecurringBill,
    toggleBillPaid,
    addCustomHoliday,
    removeHoliday,
    mergeSyncedHolidays,
    saveSplitContact,
    deleteSplitContact,
    saveSplitBill,
    deleteSplitBill,
    toggleSplitBillParticipantPaid,
    recordMySplitShareAsExpense,
    updateSettings,
    toggleTheme,
    togglePrivacy,
    completeOnboarding,
    reopenOnboarding,
    enableSamplePreview,
    clearSamplePreview,
    syncPushNow,
    syncPullNow,
    exportLocalJson,
    importLocalJson,
  // Every entry is state, a memo or a useCallback, so this list is exactly the deps
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }), [
    state, loading, loadError, todayIso, periodSummaries, selectedPeriodId, selectedSummary,
    previousSummary, activeBills, goalsProgress, syncState, showToast, dismissToast,
    restoreTransaction, saveTransaction, deleteTransaction, saveCategory, deleteCategory,
    toggleCategoryActive, reorderCategories, setDefaultExpenseCategory, saveSavingsGoal,
    deleteSavingsGoal, saveRecurringBill, deleteRecurringBill, toggleBillPaid, addCustomHoliday,
    removeHoliday, mergeSyncedHolidays, saveSplitContact, deleteSplitContact, saveSplitBill,
    deleteSplitBill, toggleSplitBillParticipantPaid, recordMySplitShareAsExpense, updateSettings,
    toggleTheme, togglePrivacy, completeOnboarding, reopenOnboarding, enableSamplePreview,
    clearSamplePreview, syncPushNow, syncPullNow, exportLocalJson, importLocalJson,
  ]);

  const toastValue = useMemo(() => ({ toast, dismissToast }), [toast, dismissToast]);

  return (
    <ToastContext.Provider value={toastValue}>
      <AppContext.Provider value={value}>{children}</AppContext.Provider>
    </ToastContext.Provider>
  );
};

/** Current toast, kept out of the main store so showing one does not re-render screens */
export function useToastState(): { toast: ToastMessage | null; dismissToast: () => void } {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error('useToastState must be used inside AppProvider');
  return ctx;
}

export function useAppStore(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useAppStore must be used inside AppProvider');
  return ctx;
}
