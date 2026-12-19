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
  buildLeftoverDrafts,
  cascadeTriggerDeletion,
  computeReconcile,
  SYS_CARRY_ID,
  SYS_SURPLUS_ID,
  SYS_UNTRACKED_ID,
  createdAtBefore,
  ensureSystemCategories,
  isSystemCategoryId,
  salaryTriggerCategoryIds,
  undoCloseRecords,
  type ReconcileResult,
  type TxDraft,
} from '../engine/periodClose';
import { maskAmounts } from '../components/common/PrivacyAmount';
import {
  generateId,
  loadDatabaseState,
  loadFamilyStore,
  readWorkspaceMode,
  saveDatabaseState,
  saveFamilyStore,
  writeLocalSecretsMirror,
  writeWorkspaceMode,
} from '../storage/db';
import type {
  FamilyLink,
  FamilyMember,
  FamilyPayMode,
  FamilyStore,
  FamilySyncPayload,
  FamilyView,
  WorkspaceMode,
} from '../types/family';
import {
  activeSummary,
  computeDateWindows,
  familyTriggerIds,
  computeFamilyPeriods,
  computeMemberOwnBooks,
  familyPayMode,
  memberEarns,
  inMemberBook,
  summarize,
  type BookSummaries,
} from '../engine/familyBooks';
import {
  MEMBER_COLORS,
  activeMembers,
  composeFamilyState,
  mergeFamilyRemote,
  myMember,
  pengelolaId,
  splitFamilyState,
} from '../engine/familyWorkspace';
import { syncScriptVersion, type ScriptStatus } from '../engine/scriptUpdate';
import {
  FAMILY_SCHEMA_NEW_RECORDS,
  FAMILY_SCHEMA_VERSION,
  buildInviteMessage,
  createFamilyOnServer,
  decodeInvite,
  familyPull,
  familyPush,
  joinFamilyOnServer,
  recoverFamilyOnServer,
  rotateFamilyKeyOnServer,
} from '../engine/familySync';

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

export type PeriodCloseMode = 'close' | 'adjust';

/** The new period waiting for "Tutup periode lalu", with the period it closes */
export interface PendingPeriodClose {
  triggerTransactionId: string;
  previous: PeriodSummary;
  current: PeriodSummary;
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
  /** The personal Google Sheet backup's own status (Pengaturan, Cadangan) */
  backupSyncState: SyncBannerState;
  backupLastSyncedAt: string | null;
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
  /**
   * keepOpen: save the choices but leave onboarding on screen (a family is still being
   * made from them). quiet: no toast, the caller shows its own.
   */
  completeOnboarding: (
    input: OnboardingCompletionInput,
    opts?: { keepOpen?: boolean; quiet?: boolean }
  ) => void;
  /** The family's own pay date (null outside a family) */
  familyPayday: number | null;
  /** The pengelola's Apps Script is older than v2.3.0: pay mode and "tidak gajian" do not sync */
  familyServerOutdated: boolean;
  /**
   * The family's Apps Script keeps transfers and gold/stock details (v2.4.0 and newer).
   * Outside a family always true: the personal book keeps them on the device.
   */
  familyKeepsNewRecords: boolean;
  /** The Google Sheet's Apps Script against this app's version (null: not checked) */
  scriptStatus: ScriptStatus | null;
  /** Checks (and updates) the Apps Script again now */
  recheckScript: () => void;
  /** Whether "Tutup periode" and "Sesuaikan saldo" belong to the book on screen */
  canClosePeriod: boolean;
  reopenOnboarding: () => void;
  enableSamplePreview: () => void;
  clearSamplePreview: () => void;

  // Tutup periode & sesuaikan saldo
  pendingPeriodClose: PendingPeriodClose | null;
  /** Which balance sheet is open, if any (in memory only) */
  periodCloseMode: PeriodCloseMode | null;
  openPeriodClose: (mode: PeriodCloseMode) => void;
  dismissPeriodCloseSheet: () => void;
  /**
   * Records the gap between the recorded and the actual balance on `date`. With `closeOf`
   * (the salary that started the new period) the record belongs to that close and sorts
   * into the previous period.
   */
  recordBalanceReconcile: (
    recordedBalance: number,
    actualBalance: number,
    date: string,
    closeOf?: string
  ) => ReconcileResult;
  /**
   * Splits the leftover: the shortfall top-up saved in the previous period, the rest of the
   * savings and the carry-over in the new one; then marks the close done
   */
  recordLeftoverPlan: (input: {
    triggerId: string;
    leftover: number;
    savings: number;
    shortfall: number;
    goalId: string | null;
    date: string;
    previousDate: string;
  }) => void;
  /** Marks the pending period as closed without moving money */
  finishPeriodClose: () => void;

  // Backup & restore
  syncPushNow: () => Promise<{ ok: boolean; message: string }>;
  syncPullNow: (replaceLocal: boolean) => Promise<{ ok: boolean; message: string }>;
  exportLocalJson: () => string;
  importLocalJson: (rawJson: string, replaceLocal: boolean) => { ok: boolean; message: string };

  // Mode Keluarga
  workspaceMode: WorkspaceMode;
  switchWorkspace: (mode: WorkspaceMode) => void;
  familyLink: FamilyLink | null;
  familyMembers: FamilyMember[];
  familyMe: FamilyMember | null;
  familyView: FamilyView;
  setFamilyView: (v: FamilyView) => void;
  familyMemberSummaries: { member: FamilyMember; summary: PeriodSummary | null }[];
  familySyncing: boolean;
  familySyncError: string | null;
  familyLastSyncedAt: string | null;
  canEditBudget: boolean;
  canEditTransaction: (tx: Transaction) => boolean;
  memberById: (id: string | null | undefined) => FamilyMember | undefined;
  /** 'single' (one family pay date, the default) or 'each' (every earner their own) */
  familyPayMode: FamilyPayMode;
  createFamily: (input: {
    familyName: string;
    myName: string;
    payMode?: FamilyPayMode;
    /** The family's pay date; defaults to the personal one */
    familyPayday?: number;
    /** false when the pengelola has no salary of their own */
    myEarns?: boolean;
  }) => Promise<{ ok: boolean; message: string }>;
  /** Pengelola only: name, pay mode and the family pay date */
  updateFamilySettings: (patch: {
    familyName?: string;
    payMode?: FamilyPayMode;
    familyPayday?: number;
    familyPaydayPolicy?: PaydayHolidayPolicy;
  }) => void;
  joinFamily: (
    inviteText: string,
    /** payday null: no salary of my own */
    input: { myName: string; payday: number | null }
  ) => Promise<{ ok: boolean; message: string }>;
  getFamilyInviteMessage: () => string | null;
  syncFamilyNow: () => Promise<void>;
  updateMyFamilyProfile: (patch: {
    name?: string;
    color?: string;
    /** false: no salary of my own; true with payday: my pay date */
    earns?: boolean;
    payday?: number;
  }) => void;
  removeFamilyMember: (memberId: string) => void;
  leaveFamily: () => Promise<void>;
  rotateFamilyInvite: () => Promise<{ ok: boolean; message: string }>;
}

/** Every pay period of one book, with its summary */
function computeBookSummaries(
  db: DatabaseState,
  todayIso: string
): { periodSummaries: PeriodSummary[]; activePeriodId: string } {
  const computed = computePaydayPeriods(
    db.transactions,
    db.categories,
    db.holidays,
    db.settings.defaultPayday,
    todayIso,
    db.settings.paydayHolidayPolicy
  );
  const periodSummaries = computed.periods.map((period, idx) => {
    const currentTxs = computed.transactionsByPeriod.get(period.id) ?? [];
    const prevPeriod = idx > 0 ? computed.periods[idx - 1] : null;
    const prevTxs = prevPeriod ? computed.transactionsByPeriod.get(prevPeriod.id) ?? [] : [];
    return computePeriodSummary(period, currentTxs, prevTxs, db.categories, db.settings, todayIso);
  });
  return { periodSummaries, activePeriodId: computed.activePeriodId };
}

function newMember(
  name: string,
  role: FamilyMember['role'],
  payday: number,
  policy: PaydayHolidayPolicy,
  color: string
): FamilyMember {
  const nowIso = new Date().toISOString();
  return {
    id: generateId('mem'),
    name: name.trim(),
    role,
    payday: Math.min(28, Math.max(1, Math.round(payday) || 1)),
    paydayHolidayPolicy: policy,
    color,
    joinedAt: nowIso,
    updatedAt: nowIso,
    deletedAt: null,
  };
}

const AppContext = createContext<AppContextValue | null>(null);
const ToastContext = createContext<{
  toast: ToastMessage | null;
  dismissToast: () => void;
} | null>(null);

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [personalState, setPersonalRaw] = useState<DatabaseState>(() => createEmptyDatabaseState());
  const [family, setFamilyRaw] = useState<FamilyStore | null>(null);
  const [mode, setModeRaw] = useState<WorkspaceMode>('personal');
  const [familyView, setFamilyView] = useState<FamilyView>('all');
  const [familySyncing, setFamilySyncing] = useState(false);
  const [familySyncError, setFamilySyncError] = useState<string | null>(null);
  // Written synchronously so two changes in one tick build on each other
  const personalRef = useRef(personalState);
  const familyRef = useRef(family);
  const modeRef = useRef(mode);
  const setPersonal = useCallback((next: DatabaseState) => {
    personalRef.current = next;
    setPersonalRaw(next);
  }, []);
  const setFamily = useCallback((next: FamilyStore | null) => {
    familyRef.current = next;
    setFamilyRaw(next);
  }, []);
  const inFamily =
    mode === 'family' && family !== null && family.members.some((m) => !m.deletedAt);

  /** The book every screen reads: the personal one, or the family one shaped like it */
  const state = useMemo(
    () => (inFamily && family ? composeFamilyState(personalState, family) : personalState),
    [family, inFamily, personalState]
  );

  /** Same contract as React's setState, routed to whichever book is open */
  const setState = useCallback(
    (update: DatabaseState | ((prev: DatabaseState) => DatabaseState)) => {
      const fam = familyRef.current;
      const personal = personalRef.current;
      if (modeRef.current !== 'family' || !fam || !fam.members.some((m) => !m.deletedAt)) {
        setPersonal(typeof update === 'function' ? update(personal) : update);
        return;
      }
      const prevView = composeFamilyState(personal, fam);
      const next = typeof update === 'function' ? update(prevView) : update;
      const split = splitFamilyState(next, personal, fam);
      if (split.personal !== personal) {
        // Holidays, split bills or settings changed from the family view still belong to the
        // personal backup, so mark it as not yet backed up
        const nowIso = new Date().toISOString();
        const dataChanged =
          split.personal.holidays !== personal.holidays ||
          split.personal.splitContacts !== personal.splitContacts ||
          split.personal.splitBills !== personal.splitBills;
        setPersonal(
          dataChanged
            ? {
                ...split.personal,
                settings: {
                  ...split.personal.settings,
                  dirtySince: personal.settings.dirtySince ?? nowIso,
                  updatedAt: nowIso,
                },
              }
            : split.personal
        );
      }
      setFamily(split.family);
    },
    [setFamily, setPersonal]
  );

  /** Changes to the personal book only, whichever book is open (backup, restore) */
  const setPersonalState = useCallback(
    (update: (prev: DatabaseState) => DatabaseState) => setPersonal(update(personalRef.current)),
    [setPersonal]
  );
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
  const periodCloseTimer = useRef(0);
  /** New salary id -> the close that was waiting before it (for undo) */
  const prevPendingRef = useRef(new Map<string, string | null>());
  /** Salaries deleted while their close was waiting; restoring one makes it wait again */
  const suspendedPendingRef = useRef(new Set<string>());
  const [periodCloseMode, setPeriodCloseMode] = useState<PeriodCloseMode | null>(null);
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
    Promise.all([loadDatabaseState(), loadFamilyStore().catch(() => null)])
      .then(([loaded, fam]) => {
        if (!mounted) return;
        setPersonal(loaded);
        setFamily(fam);
        const savedMode = fam ? readWorkspaceMode() : 'personal';
        modeRef.current = savedMode;
        setModeRaw(savedMode);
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
  const latestStateRef = useRef(personalState);
  latestStateRef.current = personalState;
  /** The open book (personal or family view), for callbacks that read it after a change */
  const activeStateRef = useRef(state);
  activeStateRef.current = state;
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
  }, [personalState]);

  // The family book persists on its own; leaving the family (null) deletes it
  useEffect(() => {
    if (!hydratedRef.current) return;
    const t = window.setTimeout(() => {
      // Leaving saves "no family" itself
      if (familyRef.current) saveFamilyStore(familyRef.current).catch(() => {});
    }, 400);
    return () => window.clearTimeout(t);
  }, [family]);

  // Flush pending changes if the app goes to the background before the debounce fires
  useEffect(() => {
    const flush = () => {
      if (document.visibilityState === 'hidden' && hydratedRef.current) {
        saveDatabaseState(latestStateRef.current).catch(() => {});
        // Never write "no family" here: a family that failed to load must not be erased
        if (familyRef.current) saveFamilyStore(familyRef.current).catch(() => {});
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

  const familyMembers = useMemo(() => (family ? activeMembers(family) : []), [family]);
  const familyMe = useMemo(() => (family ? myMember(family) : null), [family]);
  const familyPengelolaId = useMemo(() => (family ? pengelolaId(family) : null), [family]);

  const payMode = family ? familyPayMode(family.shared) : 'single';
  // A family from before v2.3.0 has no family date yet: use the pengelola's own, the same
  // on every phone and on the web dashboard
  const familyOwner = family?.members.find((m) => m.id === familyPengelolaId) ?? null;
  const familyPaydayValue =
    family?.shared.familyPayday ??
    familyOwner?.payday ??
    familyMe?.payday ??
    personalState.settings.defaultPayday;
  const familyPolicy =
    family?.shared.familyPaydayPolicy ??
    familyOwner?.paydayHolidayPolicy ??
    familyMe?.paydayHolidayPolicy ??
    personalState.settings.paydayHolidayPolicy;

  // The family's own periods: one pot opened by salaries ('single'), or plain windows on
  // the family pay date ('each')
  const familyPeriods = useMemo(() => {
    if (!inFamily || !family) return null;
    return payMode === 'single'
      ? computeFamilyPeriods(
          family.transactions,
          family.categories,
          state.holidays,
          familyPaydayValue,
          familyPolicy,
          todayIso
        )
      : computeDateWindows(family.transactions, state.holidays, familyPaydayValue, familyPolicy, todayIso);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [inFamily, family?.transactions, family?.categories, payMode, familyPaydayValue, familyPolicy, state.holidays, todayIso]);

  // What each view shows: the whole family, or one member (an earner in 'each' mode has
  // their own periods; everyone else is their share of the family periods)
  const familyBooksByView = useMemo(() => {
    if (!familyPeriods || !family) return null;
    const settings = state.settings;
    const all = summarize(familyPeriods, family.categories, settings, todayIso);
    const byMember = new Map<string, BookSummaries>();
    for (const m of familyMembers) {
      byMember.set(
        m.id,
        payMode === 'each' && memberEarns(m)
          ? computeMemberOwnBooks(
              family.transactions,
              m,
              familyPengelolaId,
              family.categories,
              state.holidays,
              settings,
              todayIso
            )
          : summarize(
              familyPeriods,
              family.categories,
              settings,
              todayIso,
              (t) => inMemberBook(t, m.id, familyPengelolaId),
              m.id
            )
      );
    }
    return { all, byMember };
    // Only the settings fields the computation reads
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    familyPeriods,
    family?.categories,
    family?.transactions,
    familyMembers,
    familyPengelolaId,
    payMode,
    state.holidays,
    state.settings.savingsTargetPercent,
    state.settings.savingsTargetBase,
    todayIso,
  ]);

  // A view of a member who left falls back to the whole family
  const effectiveView: FamilyView =
    familyView !== 'all' && !familyMembers.some((m) => m.id === familyView) ? 'all' : familyView;

  const familyComputed = useMemo(() => {
    if (!familyBooksByView) return null;
    if (effectiveView === 'all') return familyBooksByView.all;
    return familyBooksByView.byMember.get(effectiveView) ?? familyBooksByView.all;
  }, [familyBooksByView, effectiveView]);

  // Family, one pay date: whoever records the salary that opens a new period, the
  // pengelola's phone offers "Tutup periode lalu" once (the waiting id is device-local)
  useEffect(() => {
    const fam = familyRef.current;
    if (!inFamily || payMode !== 'single' || !fam || fam.link.role !== 'pengelola') return;
    if (!familyPeriods) return;
    const periods = familyPeriods.periods;
    const idx = periods.findIndex((p) => p.id === familyPeriods.activePeriodId);
    const trigger = idx > 0 ? periods[idx].triggerTransactionId : null;
    if (!trigger) return;
    // Keyed by the period being closed, not by the salary: the salary that opens a cycle
    // can change (a back-dated one), the period it closes does not
    const previous = periods[idx - 1];
    const key = previous.startDate;
    const offered = fam.offeredCloseIds;
    // First run after an update or a recovery: remember what is there, offer nothing old
    if (offered === undefined) {
      setFamily({ ...fam, offeredCloseIds: [key] });
      return;
    }
    if (offered.includes(key)) return;
    const remember = [...offered, key].slice(-24);
    const alreadyClosed = fam.transactions.some(
      (t) =>
        !t.deletedAt &&
        Boolean(t.periodCloseOf) &&
        t.date >= previous.startDate &&
        t.date <= periods[idx].endDate
    );
    const hasRecords = (familyPeriods.transactionsByPeriod.get(previous.id) ?? []).length > 0;
    setFamily({
      ...fam,
      offeredCloseIds: remember,
      periodClosePendingTriggerId:
        alreadyClosed || !hasRecords ? fam.periodClosePendingTriggerId : trigger,
    });
  }, [familyPeriods, inFamily, payMode, setFamily]);

  const familyMemberSummaries = useMemo(
    () =>
      familyMembers.map((m) => {
        const books = familyBooksByView?.byMember.get(m.id);
        return { member: m, summary: books ? activeSummary(books) : null };
      }),
    [familyBooksByView, familyMembers]
  );

  // Compute all payday periods and full period summaries deterministically
  const personalComputed = useMemo(() => {
    if (inFamily) return null;
    return computeBookSummaries(state, todayIso);
    // Only the settings fields the computation reads; theme, privacy or sync timestamps
    // changing must not recompute every period.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    inFamily,
    state.transactions,
    state.categories,
    state.holidays,
    state.settings.defaultPayday,
    state.settings.paydayHolidayPolicy,
    state.settings.savingsTargetPercent,
    state.settings.savingsTargetBase,
    todayIso,
  ]);

  const { periodSummaries, activePeriodId } = familyComputed ??
    personalComputed ?? { periodSummaries: [] as PeriodSummary[], activePeriodId: '' };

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

  const pendingTriggerId = state.settings.periodClosePendingTriggerId ?? null;
  // In the family book only the one who owns the period closes it: the pengelola for the
  // family pot ('single'), each earner for their own period ('each')
  const closeAllowedHere =
    !inFamily ||
    (payMode === 'single'
      ? family?.link.role === 'pengelola' && effectiveView === 'all'
      : effectiveView === family?.link.myMemberId && familyMe?.earns !== false);
  const pendingPeriodClose = useMemo((): PendingPeriodClose | null => {
    if (!pendingTriggerId || !closeAllowedHere) return null;
    const idx = periodSummaries.findIndex(
      (s) => s.period.triggerTransactionId === pendingTriggerId
    );
    // Only while that salary still opens the running period
    if (idx <= 0 || !periodSummaries[idx].period.isActive) return null;
    return {
      triggerTransactionId: pendingTriggerId,
      previous: periodSummaries[idx - 1],
      current: periodSummaries[idx],
    };
  }, [closeAllowedHere, pendingTriggerId, periodSummaries]);

  // The salary was undone or the close finished elsewhere: nothing left to show, so the
  // sheet must not pop up later or keep catching Back
  useEffect(() => {
    if (periodCloseMode === 'close' && !pendingPeriodClose) {
      window.clearTimeout(periodCloseTimer.current);
      setPeriodCloseMode(null);
    }
  }, [periodCloseMode, pendingPeriodClose]);

  const activeBills = useMemo(() => {
    if (!selectedSummary) return [];
    // Family bills are shared: anyone's payment inside these dates counts, whoever's
    // period it was logged against
    const txs = inFamily
      ? state.transactions
          .filter(
            (t) =>
              t.billId &&
              t.date >= selectedSummary.period.startDate &&
              t.date <= selectedSummary.period.endDate
          )
          .map((t) => ({ ...t, billPeriodId: null }))
      : selectedSummary.transactions;
    return computeBillsForPeriod(
      state.recurringBills,
      selectedSummary.period.id,
      selectedSummary.period.startDate,
      selectedSummary.period.endDate,
      txs,
      todayIso
    );
  }, [inFamily, state.recurringBills, state.transactions, selectedSummary, todayIso]);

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
      const salaryIds = salaryTriggerCategoryIds(state.categories);
      const isSalaryCategory =
        salaryIds.has(input.categoryId) &&
        state.categories.some((c) => c.id === input.categoryId && c.isSalaryTrigger);
      // Offer "Tutup periode lalu" only when this salary opens the newest period and an
      // older period with records sits right before it (not for back-dated salaries)
      const newId = generateId('tx');
      // Family, one pay date: only the salary near the family date opens a period; the
      // others are income in the running one. Only the pengelola closes it.
      const familySingle = inFamily && payMode === 'single';
      const opensPeriod =
        !familySingle ||
        (input.type === 'income' &&
          familyTriggerIds(
            [
              ...state.transactions,
              { ...input, id: newId, createdAt: nowIso, updatedAt: nowIso, deletedAt: null },
            ],
            state.categories,
            state.holidays,
            familyPaydayValue,
            familyPolicy
          ).has(newId));
      const offerPeriodClose =
        !existingId &&
        input.type === 'income' &&
        isSalaryCategory &&
        opensPeriod &&
        (!familySingle || family?.link.role === 'pengelola') &&
        !state.transactions.some(
          (t) =>
            !t.deletedAt && t.type === 'income' && salaryIds.has(t.categoryId) && t.date > input.date
        ) &&
        state.transactions.some((t) => !t.deletedAt && t.date <= input.date);
      if (offerPeriodClose) {
        // Undoing this salary brings back whatever close was waiting before it
        prevPendingRef.current.set(
          newId,
          activeStateRef.current.settings.periodClosePendingTriggerId ?? null
        );
      }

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
          id: newId,
          createdAt: nowIso,
          updatedAt: nowIso,
          deletedAt: null,
        };
        return {
          ...prev,
          transactions: [...prev.transactions, saved],
          settings: offerPeriodClose
            ? { ...prev.settings, periodClosePendingTriggerId: saved.id }
            : prev.settings,
        };
      });
      if (offerPeriodClose) {
        // After the quick-add sheet has slid away
        window.clearTimeout(periodCloseTimer.current);
        periodCloseTimer.current = window.setTimeout(() => setPeriodCloseMode('close'), 380);
      }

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
      if (!existingId && input.type === 'income' && isSalaryCategory && !opensPeriod) {
        showToast('Gaji tercatat sebagai pemasukan di periode keluarga yang sedang jalan.', 'success', undoNew);
      } else if (!existingId && input.type === 'income' && isSalaryCategory) {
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
    [
      mutateWithDirty,
      showToast,
      state.categories,
      state.transactions,
      state.holidays,
      inFamily,
      payMode,
      familyPaydayValue,
      familyPolicy,
      family?.link.role,
    ]
  );

  // A salary goes (and comes back) together with the records its "Tutup periode" made,
  // and the waiting close it replaced is waiting again
  const setDeletedAt = useCallback(
    (id: string, deletedAt: string | null) => {
      const pendingNow = activeStateRef.current.settings.periodClosePendingTriggerId ?? null;
      let pendingPatch: { value: string | null } | null = null;
      if (deletedAt && pendingNow === id) {
        suspendedPendingRef.current.add(id);
        pendingPatch = { value: prevPendingRef.current.get(id) ?? null };
      } else if (!deletedAt && suspendedPendingRef.current.has(id)) {
        suspendedPendingRef.current.delete(id);
        pendingPatch = { value: id };
      }
      mutateWithDirty((prev, nowIso) => ({
        ...prev,
        transactions: cascadeTriggerDeletion(prev.transactions, id, deletedAt, nowIso),
        settings: pendingPatch
          ? { ...prev.settings, periodClosePendingTriggerId: pendingPatch.value }
          : prev.settings,
      }));
    },
    [mutateWithDirty]
  );

  const restoreTransaction = useCallback(
    (id: string) => {
      setDeletedAt(id, null);
      showToast('Transaksi dikembalikan.', 'success');
    },
    [setDeletedAt, showToast]
  );

  const deleteTransaction = useCallback(
    (id: string) => {
      setDeletedAt(id, new Date().toISOString());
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
            // Money that is not income stays that way through any edit, and never
            // becomes a salary trigger
            if (cat.excludeFromIncomeBase && input.excludeFromIncomeBase === undefined) {
              saved.excludeFromIncomeBase = true;
            }
            if (saved.excludeFromIncomeBase) saved.isSalaryTrigger = false;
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
      if (isSystemCategoryId(id)) {
        showToast('Kategori ini dipakai buat cocokkan saldo, jadi tetap ada.', 'neutral');
        return;
      }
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
      if (isSystemCategoryId(id) && !target.deletedAt) {
        showToast('Kategori ini dipakai buat cocokkan saldo, jadi tetap aktif.', 'neutral');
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
    },
    [mutateWithDirty]
  );

  const setDefaultExpenseCategory = useCallback(
    (categoryId: string) => {
      mutateWithDirty((prev) => ({
        ...prev,
        settings: { ...prev.settings, defaultExpenseCategoryId: categoryId },
      }));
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

      // An anggota cannot change a payment someone else recorded
      const fam = familyRef.current;
      const notMine = (tx: Transaction | undefined) =>
        Boolean(
          tx &&
            modeRef.current === 'family' &&
            fam &&
            fam.link.role !== 'pengelola' &&
            (tx.memberId ?? null) !== fam.link.myMemberId
        );
      const ownerName = (tx: Transaction | undefined) =>
        fam?.members.find((m) => m.id === tx?.memberId)?.name ?? 'anggota lain';

      if (billStatus.isPaid && billStatus.paidTransactionId) {
        const paidTx = state.transactions.find((t) => t.id === billStatus.paidTransactionId);
        if (notMine(paidTx)) {
          showToast(
            `${billStatus.bill.name} dilunasi ${ownerName(paidTx)}. Hanya dia atau pengelola yang bisa membatalkannya.`,
            'neutral'
          );
          return;
        }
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
      if (existing && notMine(existing)) {
        showToast(
          `${billStatus.bill.name} sudah dibayar ${ownerName(existing)} (${existing.date}). Minta dia atau pengelola menandai lunas, biar tidak tercatat dobel.`,
          'neutral'
        );
        return;
      }
      if (existing) {
        setBillLink(existing.id, billStatus.bill.id, selectedSummary.period.id);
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
      showToast('Porsi kamu dicatat ke Pengeluaran.', 'success');
      return tx;
    },
    [mutateWithDirty, showToast]
  );

  /** Adds system-made transactions (and the categories they need) in one change */
  const addSystemTransactions = useCallback(
    (
      entries: Array<{ draft: TxDraft; createdAt?: string }>,
      opts: { closeOf?: string; settingsPatch?: Partial<AppSettings> } = {}
    ): Transaction[] => {
      const nowIso = new Date().toISOString();
      const created: Transaction[] = entries.map(({ draft, createdAt }) => ({
        ...draft,
        ...(opts.closeOf ? { periodCloseOf: opts.closeOf } : {}),
        id: generateId('tx'),
        createdAt: createdAt ?? nowIso,
        updatedAt: nowIso,
        deletedAt: null,
      }));
      const settingsPatch = opts.settingsPatch;
      mutateWithDirty((prev) => ({
        ...prev,
        categories:
          created.length > 0
            ? ensureSystemCategories(prev.categories, created.map((t) => t.categoryId), nowIso)
            : prev.categories,
        transactions: created.length > 0 ? [...prev.transactions, ...created] : prev.transactions,
        settings: settingsPatch ? { ...prev.settings, ...settingsPatch } : prev.settings,
      }));
      return created;
    },
    [mutateWithDirty]
  );

  const undoCreated = useCallback(
    (ids: string[]): ToastAction => ({
      label: 'Urungkan',
      onPress: () => {
        const set = new Set(ids);
        mutateWithDirty((prev, nowIso) => ({
          ...prev,
          transactions: prev.transactions.map((tx) =>
            set.has(tx.id) ? { ...tx, deletedAt: nowIso, updatedAt: nowIso } : tx
          ),
        }));
        showToast('Penyesuaian dibatalkan.', 'neutral');
      },
    }),
    [mutateWithDirty, showToast]
  );

  /** Amounts in these toasts follow privacy mode */
  const moneyToast = useCallback(
    (text: string, tone: ToastMessage['tone'], action?: ToastAction) =>
      showToast(maskAmounts(text, latestStateRef.current.settings.privacyHidden), tone, action),
    [showToast]
  );

  /** One "Urungkan" for a whole close: every record it made goes and it waits again */
  const undoPeriodClose = useCallback(
    (triggerId: string): ToastAction => ({
      label: 'Urungkan',
      onPress: () => {
        mutateWithDirty((prev, nowIso) => ({
          ...prev,
          transactions: undoCloseRecords(prev.transactions, triggerId, nowIso),
          settings: prev.transactions.some((t) => t.id === triggerId && !t.deletedAt)
            ? { ...prev.settings, periodClosePendingTriggerId: triggerId }
            : prev.settings,
        }));
        showToast('Tutup periode dibatalkan.', 'neutral');
      },
    }),
    [mutateWithDirty, showToast]
  );

  /** createdAt just before a salary, so records dated in the old period stay there */
  const beforeTrigger = useCallback((triggerId: string): string | undefined => {
    const trigger = activeStateRef.current.transactions.find((t) => t.id === triggerId);
    return trigger ? createdAtBefore(trigger.createdAt) : undefined;
  }, []);

  const recordBalanceReconcile = useCallback(
    (
      recordedBalance: number,
      actualBalance: number,
      date: string,
      closeOf?: string
    ): ReconcileResult => {
      const result = computeReconcile(recordedBalance, actualBalance, date);
      if (!result.draft) return result;
      const created = addSystemTransactions(
        [{ draft: result.draft, createdAt: closeOf ? beforeTrigger(closeOf) : undefined }],
        { closeOf }
      );
      moneyToast(
        result.kind === 'untracked'
          ? `${formatRupiah(result.gap)} dicatat sebagai Tidak tercatat.`
          : `Selisih lebih ${formatRupiah(result.gap)} dicatat.`,
        'success',
        closeOf ? undoPeriodClose(closeOf) : undoCreated(created.map((t) => t.id))
      );
      return result;
    },
    [addSystemTransactions, beforeTrigger, moneyToast, undoCreated, undoPeriodClose]
  );

  const recordLeftoverPlan = useCallback(
    (input: {
      triggerId: string;
      leftover: number;
      savings: number;
      shortfall: number;
      goalId: string | null;
      date: string;
      previousDate: string;
    }) => {
      const drafts = buildLeftoverDrafts(input);
      const before = beforeTrigger(input.triggerId);
      addSystemTransactions(
        [
          ...drafts.previous.map((draft) => ({ draft, createdAt: before })),
          ...drafts.current.map((draft) => ({ draft })),
        ],
        { closeOf: input.triggerId, settingsPatch: { periodClosePendingTriggerId: null } }
      );
      const saving = Math.min(Math.max(0, Math.round(input.leftover)), Math.max(0, Math.round(input.savings)));
      const carry = Math.max(0, Math.round(input.leftover) - saving);
      moneyToast(
        input.leftover <= 0
          ? 'Periode lalu ditutup.'
          : saving > 0 && carry > 0
            ? `Periode lalu ditutup. ${formatRupiah(saving)} ditabung, ${formatRupiah(carry)} dibawa.`
            : saving > 0
              ? `Periode lalu ditutup. ${formatRupiah(saving)} masuk tabungan.`
              : `Periode lalu ditutup. ${formatRupiah(carry)} dibawa ke periode ini.`,
        'success',
        undoPeriodClose(input.triggerId)
      );
    },
    [addSystemTransactions, beforeTrigger, moneyToast, undoPeriodClose]
  );

  const finishPeriodClose = useCallback(() => {
    mutateWithDirty((prev) => ({
      ...prev,
      settings: { ...prev.settings, periodClosePendingTriggerId: null },
    }));
  }, [mutateWithDirty]);

  const openPeriodClose = useCallback(
    (mode: PeriodCloseMode) => {
      window.clearTimeout(periodCloseTimer.current);
      // While last period still waits to be closed, the real balance still holds its
      // leftover: adjusting now would book it twice, so the close flow runs instead
      setPeriodCloseMode(mode === 'adjust' && pendingPeriodClose ? 'close' : mode);
    },
    [pendingPeriodClose]
  );

  const dismissPeriodCloseSheet = useCallback(() => {
    window.clearTimeout(periodCloseTimer.current);
    setPeriodCloseMode(null);
  }, []);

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
  }, []);

  const togglePrivacy = useCallback(() => {
    setState((prev) => ({
      ...prev,
      settings: {
        ...prev.settings,
        privacyHidden: !prev.settings.privacyHidden,
      },
    }));
  }, []);

  const completeOnboarding = useCallback(
    (input: OnboardingCompletionInput, opts?: { keepOpen?: boolean; quiet?: boolean }) => {
      const nowIso = new Date().toISOString();
      const sample = input.loadSampleAfter ? buildOptInSampleData(todayIso) : null;
      setPersonalState((prev) => ({
        ...prev,
        categories: input.categories,
        transactions: sample ? sample.transactions : prev.transactions,
        savingsGoals: sample ? sample.savingsGoals : prev.savingsGoals,
        recurringBills: sample ? sample.recurringBills : prev.recurringBills,
        settings: {
          ...prev.settings,
          onboardingCompleted: !opts?.keepOpen,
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
      if (opts?.quiet) return;
      showToast(
        input.loadSampleAfter
          ? 'Pengaturan tersimpan dengan data contoh sementara.'
          : 'RÉKA siap digunakan!',
        'success'
      );
    },
    [setPersonalState, showToast, todayIso]
  );

  const reopenOnboarding = useCallback(() => {
    setPersonalState((prev) => ({
      ...prev,
      settings: {
        ...prev.settings,
        onboardingCompleted: false,
      },
    }));
  }, [setPersonalState]);

  const enableSamplePreview = useCallback(() => {
    const sample = buildOptInSampleData(todayIso);
    const nowIso = new Date().toISOString();
    setPersonalState((prev) => ({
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
  }, [setPersonalState, showToast, todayIso]);

  const clearSamplePreview = useCallback(() => {
    const nowIso = new Date().toISOString();
    setPersonalState((prev) => ({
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
  }, [setPersonalState, showToast]);

  // Backup & restore always work on the personal book, whichever book is open
  const syncPushNow = useCallback(async () => {
    const personal = personalRef.current;
    const { syncEndpointUrl, syncKey } = personal.settings;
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
      const summaries =
        personalComputed?.periodSummaries ?? computeBookSummaries(personal, todayIso).periodSummaries;
      const payload = buildSyncPayload(personal, summaries);
      const res = await pushBackupToAppsScript(syncEndpointUrl, syncKey, payload);
      if (!res.ok) {
        setSyncError(res.message);
        return { ok: false, message: res.message };
      }
      const syncedAt = res.syncedAt ?? new Date().toISOString();
      setPersonalState((prev) => ({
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
  }, [personalComputed, setPersonalState, todayIso]);

  const syncPullNow = useCallback(
    async (replaceLocal: boolean) => {
      const { syncEndpointUrl, syncKey } = personalRef.current.settings;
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
        setPersonalState((prev) =>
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
    [setPersonalState]
  );

  // Debounced silent Auto-Sync when online, configured, and local changes exist
  useEffect(() => {
    if (!hydratedRef.current) return;
    const { autoSyncEnabled, syncEndpointUrl, syncKey, dirtySince, isSampleMode } =
      personalState.settings;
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
    personalState.settings,
    syncPushNow,
  ]);

  // Once per app start (and again when the connection changes): the Google Sheet's Apps
  // Script is brought to this app's version. Silent unless it actually updated.
  const [scriptStatus, setScriptStatus] = useState<ScriptStatus | null>(null);
  const [scriptRecheck, setScriptRecheck] = useState(0);
  const scriptCheckedFor = useRef('');
  const scriptEndpoint = personalState.settings.syncEndpointUrl.trim();
  const scriptKey = personalState.settings.syncKey.trim();
  useEffect(() => {
    if (!hydratedRef.current || !isOnline || personalState.settings.isSampleMode) return;
    if (!scriptEndpoint || !scriptKey) return;
    const target = `${scriptEndpoint}|${scriptKey}`;
    if (scriptCheckedFor.current === target) return;
    scriptCheckedFor.current = target;
    // Each check is done once even if this effect runs again meanwhile (the ref above)
    syncScriptVersion(scriptEndpoint, scriptKey).then((status) => {
      if (scriptCheckedFor.current !== target) return; // the connection changed meanwhile
      setScriptStatus(status);
      if (status.kind === 'updated') {
        showToast(`Apps Script di Google Sheet ikut diperbarui ke versi ${status.version}.`, 'success');
      } else if (status.kind === 'failed') {
        // Try again when the app comes back online or starts again
        scriptCheckedFor.current = '';
      }
    });
  }, [isOnline, scriptEndpoint, scriptKey, personalState.settings.isSampleMode, showToast, loading, scriptRecheck]);

  const recheckScript = useCallback(() => {
    scriptCheckedFor.current = '';
    setScriptStatus(null);
    setScriptRecheck((n) => n + 1);
  }, []);

  const exportLocalJson = useCallback(() => {
    const personal = personalRef.current;
    const summaries =
      personalComputed?.periodSummaries ?? computeBookSummaries(personal, todayIso).periodSummaries;
    return JSON.stringify(buildSyncPayload(personal, summaries), null, 2);
  }, [personalComputed, todayIso]);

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
        setPersonalState((prev) => {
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
    [setPersonalState]
  );

  // ---------------------------------------------------------------- Mode Keluarga

  const familySyncBusy = useRef(false);
  /** Set when the server says this member was removed: no more automatic retries */
  const [familyBlocked, setFamilyBlocked] = useState(false);
  const isRemovedMessage = (msg: string) => /dikeluarkan/i.test(msg);

  /** Sends this device's changes, then folds in everyone else's */
  const runFamilySync = useCallback(
    async (silent: boolean): Promise<{ ok: boolean; message: string }> => {
      const fam = familyRef.current;
      if (!fam) return { ok: false, message: 'Kamu belum tergabung di keluarga.' };
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        const message = 'Lagi offline. Catatan keluarga tersimpan di HP dan dikirim saat online.';
        if (!silent) setFamilySyncError(message);
        return { ok: false, message };
      }
      if (familySyncBusy.current) return { ok: true, message: 'Sedang menyinkronkan.' };
      familySyncBusy.current = true;
      setFamilySyncing(true);
      try {
        const isPengelola = fam.link.role === 'pengelola';
        const myId = fam.link.myMemberId;
        const payload: FamilySyncPayload = {
          schemaVersion: FAMILY_SCHEMA_VERSION,
          familyId: fam.link.familyId,
          exportedAt: new Date().toISOString(),
          memberId: myId,
          transactions: isPengelola
            ? fam.transactions
            : fam.transactions.filter((t) => t.memberId === myId),
          members: isPengelola ? fam.members : fam.members.filter((m) => m.id === myId),
          ...(isPengelola
            ? {
                categories: fam.categories,
                savingsGoals: fam.savingsGoals,
                recurringBills: fam.recurringBills,
                settings: fam.shared,
              }
            : { categories: fam.categories.filter((c) => isSystemCategoryId(c.id)) }),
        };
        const adminKey = isPengelola ? personalRef.current.settings.syncKey : undefined;
        if (fam.dirtySince) {
          const pushed = await familyPush(fam.link, payload, adminKey);
          if (!pushed.ok) {
            if (isRemovedMessage(pushed.message)) setFamilyBlocked(true);
            setFamilySyncError(pushed.message);
            return pushed;
          }
          if (isPengelola && pushed.adminKeyRejected) {
            const message =
              'Perubahan anggaran keluarga belum tersimpan: Kunci Sinkronisasi di Cadangan tidak cocok dengan Google Sheet keluarga.';
            setFamilySyncError(message);
            return { ok: false, message };
          }
        }
        const pulled = await familyPull(fam.link);
        if (!pulled.ok || !pulled.payload) {
          if (isRemovedMessage(pulled.message)) setFamilyBlocked(true);
          setFamilySyncError(pulled.message);
          return { ok: false, message: pulled.message };
        }
        const latest = familyRef.current;
        if (!latest || latest.link.familyId !== fam.link.familyId) {
          return { ok: false, message: 'Keluarga berubah saat sinkron.' };
        }
        const merged = mergeFamilyRemote(
          latest,
          pulled.payload,
          new Date().toISOString()
        );
        // Changes made while the request was out stay marked for the next round
        const changedMeanwhile =
          latest.transactions !== fam.transactions ||
          latest.members !== fam.members ||
          latest.categories !== fam.categories ||
          latest.savingsGoals !== fam.savingsGoals ||
          latest.recurringBills !== fam.recurringBills ||
          latest.shared !== fam.shared;
        const newKey = pulled.familyKey;
        setFamily({
          ...merged,
          serverSchema: pulled.payload.schemaVersion,
          // The pengelola changed the invite code: this device moves to the new one
          link: newKey ? { ...merged.link, familyKey: newKey } : merged.link,
          dirtySince: changedMeanwhile ? latest.dirtySince ?? new Date().toISOString() : null,
        });
        setFamilySyncError(null);
        return { ok: true, message: 'Buku keluarga sudah terbaru.' };
      } catch (err) {
        const message =
          err instanceof Error ? `Gagal sinkron keluarga: ${err.message}` : 'Gagal sinkron keluarga.';
        setFamilySyncError(message);
        return { ok: false, message };
      } finally {
        familySyncBusy.current = false;
        setFamilySyncing(false);
      }
    },
    [setFamily]
  );

  const syncFamilyNow = useCallback(async () => {
    const res = await runFamilySync(false);
    showToast(res.message, res.ok ? 'success' : 'danger');
  }, [runFamilySync, showToast]);

  // Family book stays current on its own: shortly after a change, on return to the app,
  // and every 45 seconds while it is open
  const familyDirty = family?.dirtySince ?? null;
  useEffect(() => {
    if (!inFamily || !isOnline || !familyDirty || familyBlocked) return;
    const t = window.setTimeout(() => void runFamilySync(true), 2500);
    return () => window.clearTimeout(t);
  }, [familyBlocked, familyDirty, inFamily, isOnline, runFamilySync]);

  useEffect(() => {
    if (!inFamily || !isOnline || familyBlocked) return;
    void runFamilySync(true);
    const tick = window.setInterval(() => {
      if (document.visibilityState === 'visible') void runFamilySync(true);
    }, 45000);
    const onVisible = () => {
      if (document.visibilityState === 'visible') void runFamilySync(true);
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.clearInterval(tick);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [familyBlocked, inFamily, isOnline, runFamilySync]);

  const switchWorkspace = useCallback(
    (next: WorkspaceMode) => {
      if (next === 'family' && !familyRef.current) return;
      modeRef.current = next;
      setModeRaw(next);
      writeWorkspaceMode(next);
      setSelectedPeriodId('');
    },
    []
  );

  const enterFamily = useCallback(
    (store: FamilyStore) => {
      setFamilyBlocked(false);
      setFamilySyncError(null);
      setFamily(store);
      saveFamilyStore(store).catch(() => {});
      setFamilyView('all');
      modeRef.current = 'family';
      setModeRaw('family');
      writeWorkspaceMode('family');
      setSelectedPeriodId('');
    },
    [setFamily]
  );

  const createFamily = useCallback(
    async (input: {
      familyName: string;
      myName: string;
      payMode?: FamilyPayMode;
      familyPayday?: number;
      myEarns?: boolean;
    }) => {
      const current = familyRef.current;
      if (current && current.members.some((m) => !m.deletedAt)) {
        return {
          ok: false,
          message: `HP ini sudah tergabung di ${current.shared.familyName || current.link.familyName}. Keluar dulu dari keluarga itu di Pengaturan.`,
        };
      }
      const personal = personalRef.current;
      const { syncEndpointUrl, syncKey } = personal.settings;
      if (!syncEndpointUrl.trim() || !syncKey.trim()) {
        return {
          ok: false,
          message: 'Pasang Cadangan Google Sheet dulu. Buku keluarga disimpan di Google Sheet milikmu.',
        };
      }
      if (!input.familyName.trim() || !input.myName.trim()) {
        return { ok: false, message: 'Isi nama keluarga dan nama kamu dulu.' };
      }
      const nowIso = new Date().toISOString();
      const me = {
        ...newMember(
          input.myName,
          'pengelola',
          personal.settings.defaultPayday,
          personal.settings.paydayHolidayPolicy,
          MEMBER_COLORS[0]
        ),
        earns: input.myEarns !== false,
      };
      // The family starts with the pengelola's own categories and budgets, plus the ones
      // "Tutup periode" needs, so an anggota never records into a category that is missing
      const categories = ensureSystemCategories(
        personal.categories.filter((c) => !c.deletedAt),
        [SYS_CARRY_ID, SYS_SURPLUS_ID, SYS_UNTRACKED_ID],
        nowIso
      );
      const shared = {
        familyName: input.familyName.trim(),
        payMode: input.payMode ?? ('single' as FamilyPayMode),
        familyPayday: Math.min(
          28,
          Math.max(1, Math.round(input.familyPayday ?? personal.settings.defaultPayday) || 1)
        ),
        familyPaydayPolicy: personal.settings.paydayHolidayPolicy,
        savingsTargetPercent: personal.settings.savingsTargetPercent,
        savingsTargetBase: personal.settings.savingsTargetBase,
        updatedAt: nowIso,
      };
      const res = await createFamilyOnServer(syncEndpointUrl, syncKey, {
        familyName: shared.familyName,
        member: me,
        categories,
        settings: shared,
      });
      if (res.exists) {
        // This Google Sheet already holds a family (reinstall, or the pengelola left):
        // the sync key proves who owns it, so take it back instead of starting over
        const rec = await recoverFamilyOnServer(syncEndpointUrl, syncKey);
        if (!rec.ok || !rec.familyId || !rec.familyKey || !rec.payload) {
          return { ok: false, message: rec.message || 'Keluarga lama gagal dipulihkan.' };
        }
        const p = rec.payload;
        const owner = p.members.find((m) => m.role === 'pengelola' && !m.deletedAt);
        const restoredName = p.familyName || p.settings?.familyName || shared.familyName;
        const meRow = owner ?? me;
        enterFamily({
          link: {
            familyId: rec.familyId,
            familyName: restoredName,
            endpointUrl: syncEndpointUrl.trim(),
            familyKey: rec.familyKey,
            myMemberId: meRow.id,
            role: 'pengelola',
            joinedAt: nowIso,
          },
          members: owner ? p.members : [...p.members, me],
          transactions: p.transactions,
          categories: p.categories && p.categories.length > 0 ? p.categories : categories,
          savingsGoals: p.savingsGoals ?? [],
          recurringBills: p.recurringBills ?? [],
          shared: p.settings ?? { ...shared, familyName: restoredName },
          defaultExpenseCategoryId: personal.settings.defaultExpenseCategoryId,
          periodClosePendingTriggerId: null,
          dirtySince: owner ? null : nowIso,
          serverSchema: p.schemaVersion,
          lastSyncedAt: nowIso,
        });
        return {
          ok: true,
          message: `Keluarga ${restoredName} yang sudah ada di Google Sheet kamu dipulihkan, kamu tetap pengelolanya.`,
        };
      }
      if (!res.ok || !res.familyId || !res.familyKey) {
        return { ok: false, message: res.message || 'Keluarga gagal dibuat.' };
      }
      enterFamily({
        link: {
          familyId: res.familyId,
          familyName: shared.familyName,
          endpointUrl: syncEndpointUrl.trim(),
          familyKey: res.familyKey,
          myMemberId: me.id,
          role: 'pengelola',
          joinedAt: nowIso,
        },
        members: [me],
        transactions: [],
        categories,
        savingsGoals: [],
        recurringBills: [],
        shared,
        defaultExpenseCategoryId: personal.settings.defaultExpenseCategoryId,
        periodClosePendingTriggerId: null,
        dirtySince: null,
        lastSyncedAt: nowIso,
      });
      return { ok: true, message: `Keluarga ${shared.familyName} siap. Undang anggota lewat WhatsApp.` };
    },
    [enterFamily]
  );

  const joinFamily = useCallback(
    async (inviteText: string, input: { myName: string; payday: number | null }) => {
      const current = familyRef.current;
      if (current && current.members.some((m) => !m.deletedAt)) {
        return {
          ok: false,
          message: `HP ini sudah tergabung di ${current.shared.familyName || current.link.familyName}. Keluar dulu dari keluarga itu di Pengaturan.`,
        };
      }
      const invite = decodeInvite(inviteText);
      if (!invite) {
        return {
          ok: false,
          message: 'Kode undangan tidak terbaca. Tempel pesan undangan dari pengelola apa adanya.',
        };
      }
      if (!input.myName.trim()) return { ok: false, message: 'Isi nama kamu dulu.' };
      const personal = personalRef.current;
      const me = {
        ...newMember(
          input.myName,
          'anggota',
          input.payday ?? personal.settings.defaultPayday,
          personal.settings.paydayHolidayPolicy,
          MEMBER_COLORS[1]
        ),
        earns: input.payday !== null,
      };
      const res = await joinFamilyOnServer(invite, me);
      if (!res.ok || !res.payload) {
        return { ok: false, message: res.message || 'Gagal bergabung ke keluarga.' };
      }
      const p = res.payload;
      const used = new Set(p.members.filter((m) => !m.deletedAt).map((m) => m.color));
      const color = MEMBER_COLORS.find((c) => !used.has(c)) ?? me.color;
      const meColored = { ...me, color };
      const nowIso = new Date().toISOString();
      const familyName = p.familyName || p.settings?.familyName || invite.familyName;
      enterFamily({
        link: {
          familyId: invite.familyId,
          familyName,
          endpointUrl: invite.endpointUrl,
          familyKey: invite.familyKey,
          myMemberId: me.id,
          role: 'anggota',
          joinedAt: nowIso,
        },
        members: [...p.members.filter((m) => m.id !== me.id), meColored],
        transactions: p.transactions,
        categories: p.categories ?? [],
        savingsGoals: p.savingsGoals ?? [],
        recurringBills: p.recurringBills ?? [],
        shared: p.settings ?? {
          familyName,
          savingsTargetPercent: personal.settings.savingsTargetPercent,
          savingsTargetBase: personal.settings.savingsTargetBase,
          updatedAt: '',
        },
        defaultExpenseCategoryId: '',
        periodClosePendingTriggerId: null,
        serverSchema: p.schemaVersion,
        // The chosen color still needs to reach the server
        dirtySince: color !== me.color ? nowIso : null,
        lastSyncedAt: nowIso,
      });
      return { ok: true, message: `Kamu sudah bergabung di ${familyName}.` };
    },
    [enterFamily]
  );

  const getFamilyInviteMessage = useCallback((): string | null => {
    const fam = familyRef.current;
    if (!fam) return null;
    return buildInviteMessage({
      v: 1,
      familyId: fam.link.familyId,
      familyName: fam.shared.familyName || fam.link.familyName,
      endpointUrl: fam.link.endpointUrl,
      familyKey: fam.link.familyKey,
    });
  }, []);

  const editFamily = useCallback(
    (update: (fam: FamilyStore, nowIso: string) => FamilyStore) => {
      const fam = familyRef.current;
      if (!fam) return;
      const nowIso = new Date().toISOString();
      setFamily({ ...update(fam, nowIso), dirtySince: fam.dirtySince ?? nowIso });
    },
    [setFamily]
  );

  const updateMyFamilyProfile = useCallback(
    (patch: { name?: string; color?: string; earns?: boolean; payday?: number }) => {
      editFamily((fam, nowIso) => ({
        ...fam,
        members: fam.members.map((m) =>
          m.id === fam.link.myMemberId
            ? {
                ...m,
                name: patch.name !== undefined && patch.name.trim() ? patch.name.trim() : m.name,
                color: patch.color ?? m.color,
                earns: patch.earns ?? m.earns,
                payday:
                  patch.payday !== undefined
                    ? Math.min(28, Math.max(1, Math.round(patch.payday) || 1))
                    : m.payday,
                updatedAt: nowIso,
              }
            : m
        ),
      }));
    },
    [editFamily]
  );

  const updateFamilySettings = useCallback(
    (patch: {
      familyName?: string;
      payMode?: FamilyPayMode;
      familyPayday?: number;
      familyPaydayPolicy?: PaydayHolidayPolicy;
    }) => {
      const famNow = familyRef.current;
      if (famNow?.link.role !== 'pengelola') return;
      // An Apps Script older than v2.3.0 drops these, so phones would disagree
      const oldServer = famNow.serverSchema !== undefined && famNow.serverSchema < 2;
      if (oldServer && (patch.payMode || patch.familyPayday !== undefined || patch.familyPaydayPolicy)) {
        showToast('Perbarui Apps Script di Google Sheet kamu dulu, baru cara dan tanggal gajian keluarga bisa diubah.', 'danger');
        return;
      }
      editFamily((fam, nowIso) => {
        const name = patch.familyName?.trim();
        return {
          ...fam,
          shared: {
            ...fam.shared,
            ...(name ? { familyName: name } : {}),
            ...(patch.payMode ? { payMode: patch.payMode } : {}),
            ...(patch.familyPayday !== undefined
              ? { familyPayday: Math.min(28, Math.max(1, Math.round(patch.familyPayday) || 1)) }
              : {}),
            ...(patch.familyPaydayPolicy ? { familyPaydayPolicy: patch.familyPaydayPolicy } : {}),
            updatedAt: nowIso,
          },
          link: name ? { ...fam.link, familyName: name } : fam.link,
        };
      });
      setSelectedPeriodId('');
    },
    [editFamily, showToast]
  );

  // Once, on the pengelola's phone: a family from before v2.3.0 gets its family date
  // written down, so the date never depends on which phone is looking
  useEffect(() => {
    if (!inFamily || !family || family.link.role !== 'pengelola') return;
    if (family.shared.familyPayday !== undefined || !familyOwner) return;
    if (family.serverSchema === undefined || family.serverSchema < 2) return;
    updateFamilySettings({
      familyPayday: familyOwner.payday,
      familyPaydayPolicy: familyOwner.paydayHolidayPolicy,
    });
  }, [family, familyOwner, inFamily, updateFamilySettings]);

  const removeFamilyMember = useCallback(
    (memberId: string) => {
      const fam = familyRef.current;
      if (!fam || fam.link.role !== 'pengelola' || memberId === fam.link.myMemberId) return;
      const name = fam.members.find((m) => m.id === memberId)?.name ?? 'Anggota';
      editFamily((f, nowIso) => ({
        ...f,
        members: f.members.map((m) =>
          m.id === memberId ? { ...m, deletedAt: nowIso, updatedAt: nowIso } : m
        ),
      }));
      setFamilyView((v) => (v === memberId ? 'all' : v));
      showToast(`${name} dikeluarkan. Catatannya tetap ada di buku keluarga.`, 'neutral');
    },
    [editFamily, showToast]
  );

  const leaveFamily = useCallback(async () => {
    // Send what this phone still holds before its copy of the family book is deleted
    const fam = familyRef.current;
    if (fam?.dirtySince && !familyBlocked) {
      const res = await runFamilySync(true);
      if (familyRef.current?.dirtySince) {
        showToast(
          res.ok
            ? 'Catatan keluarga terakhir masih dikirim. Coba keluar lagi sebentar.'
            : `Catatan keluarga terakhir belum terkirim, jadi kamu belum keluar. ${res.message}`,
          'danger'
        );
        return;
      }
    }
    setFamilyBlocked(false);
    setFamily(null);
    saveFamilyStore(null).catch(() => {});
    modeRef.current = 'personal';
    setModeRaw('personal');
    writeWorkspaceMode('personal');
    setFamilyView('all');
    setFamilySyncError(null);
    setSelectedPeriodId('');
    showToast('Kamu keluar dari keluarga. Buku pribadimu tetap utuh.', 'neutral');
  }, [familyBlocked, runFamilySync, setFamily, showToast]);

  const rotateFamilyInvite = useCallback(async () => {
    const fam = familyRef.current;
    if (!fam || fam.link.role !== 'pengelola') {
      return { ok: false, message: 'Hanya pengelola yang bisa mengganti kode undangan.' };
    }
    const { syncKey } = personalRef.current.settings;
    const res = await rotateFamilyKeyOnServer(fam.link.endpointUrl, syncKey);
    if (!res.ok || !res.familyKey) {
      return { ok: false, message: res.message || 'Kode undangan gagal diganti.' };
    }
    const latest = familyRef.current;
    if (latest) setFamily({ ...latest, link: { ...latest.link, familyKey: res.familyKey } });
    return {
      ok: true,
      message:
      'Kode baru siap. Undangan lama tidak berlaku lagi; anggota yang sudah gabung pindah otomatis.',
    };
  }, [setFamily]);

  const isPengelolaHere = inFamily && family?.link.role === 'pengelola';
  const canEditBudget = !inFamily || isPengelolaHere;
  const myFamilyId = family?.link.myMemberId ?? null;
  const canEditTransaction = useCallback(
    (tx: Transaction) => !inFamily || isPengelolaHere || (tx.memberId ?? null) === myFamilyId,
    [inFamily, isPengelolaHere, myFamilyId]
  );

  const memberById = useCallback(
    (id: string | null | undefined) => {
      if (!family) return undefined;
      // Rows saved before a recorder was kept belong to the pengelola
      const target = id ?? familyPengelolaId;
      return family.members.find((m) => m.id === target);
    },
    [family, familyPengelolaId]
  );

  /** The personal Google Sheet backup, whichever book is open */
  const backupSyncState: SyncBannerState = useMemo(() => {
    const settings = personalState.settings;
    const configured =
      Boolean(settings.syncEndpointUrl.trim()) && Boolean(settings.syncKey.trim());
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
    if (settings.dirtySince) {
      return { status: 'dirty', label: 'Belum dicadangkan' };
    }
    return { status: 'synced', label: 'Tersinkron' };
  }, [isOnline, isSyncing, personalState.settings, syncError]);

  /** What the header shows: the family book's sync while it is open, else the backup */
  const syncState: SyncBannerState = useMemo(() => {
    if (!inFamily) return backupSyncState;
    if (familySyncing) return { status: 'syncing', label: 'Menyinkronkan keluarga...' };
    if (!isOnline) return { status: 'offline', label: 'Offline' };
    if (familySyncError) {
      return { status: 'error', label: 'Gagal sinkron', detail: familySyncError };
    }
    if (family?.dirtySince) return { status: 'dirty', label: 'Belum terkirim' };
    return { status: 'synced', label: 'Keluarga tersinkron' };
  }, [backupSyncState, family?.dirtySince, familySyncError, familySyncing, inFamily, isOnline]);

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
    backupSyncState,
    backupLastSyncedAt: personalState.settings.lastSyncedAt,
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
    pendingPeriodClose,
    periodCloseMode,
    openPeriodClose,
    dismissPeriodCloseSheet,
    recordBalanceReconcile,
    recordLeftoverPlan,
    finishPeriodClose,
    syncPushNow,
    syncPullNow,
    exportLocalJson,
    importLocalJson,
    workspaceMode: inFamily ? 'family' : 'personal',
    switchWorkspace,
    familyLink: family?.link ?? null,
    familyMembers,
    familyMe,
    familyView: effectiveView,
    setFamilyView,
    familyMemberSummaries,
    familySyncing,
    familySyncError,
    familyLastSyncedAt: family?.lastSyncedAt ?? null,
    canEditBudget,
    canEditTransaction,
    memberById,
    createFamily,
    joinFamily,
    getFamilyInviteMessage,
    syncFamilyNow,
    updateMyFamilyProfile,
    removeFamilyMember,
    leaveFamily,
    rotateFamilyInvite,
    familyPayMode: payMode,
    familyPayday: family ? familyPaydayValue : null,
    familyServerOutdated: Boolean(
      inFamily && family?.serverSchema !== undefined && family.serverSchema < 2
    ),
    familyKeepsNewRecords: !inFamily || (family?.serverSchema ?? 0) >= FAMILY_SCHEMA_NEW_RECORDS,
    scriptStatus,
    recheckScript,
    canClosePeriod: closeAllowedHere,
    updateFamilySettings,
  // Every entry is state, a memo or a useCallback, so this list is exactly the deps
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }), [
    state, loading, loadError, todayIso, periodSummaries, selectedPeriodId, selectedSummary,
    previousSummary, activeBills, goalsProgress, syncState, backupSyncState,
    personalState.settings.lastSyncedAt, showToast, dismissToast,
    restoreTransaction, saveTransaction, deleteTransaction, saveCategory, deleteCategory,
    toggleCategoryActive, reorderCategories, setDefaultExpenseCategory, saveSavingsGoal,
    deleteSavingsGoal, saveRecurringBill, deleteRecurringBill, toggleBillPaid, addCustomHoliday,
    removeHoliday, mergeSyncedHolidays, saveSplitContact, deleteSplitContact, saveSplitBill,
    deleteSplitBill, toggleSplitBillParticipantPaid, recordMySplitShareAsExpense, updateSettings,
    toggleTheme, togglePrivacy, completeOnboarding, reopenOnboarding, enableSamplePreview,
    clearSamplePreview, syncPushNow, syncPullNow, exportLocalJson, importLocalJson,
    pendingPeriodClose, periodCloseMode, openPeriodClose, dismissPeriodCloseSheet,
    recordBalanceReconcile, recordLeftoverPlan, finishPeriodClose,
    inFamily, switchWorkspace, family, familyMembers, familyMe, effectiveView,
    familyMemberSummaries, familySyncing, familySyncError, canEditBudget, canEditTransaction,
    memberById, createFamily, joinFamily, getFamilyInviteMessage, syncFamilyNow,
    updateMyFamilyProfile, removeFamilyMember, leaveFamily, rotateFamilyInvite,
    payMode, updateFamilySettings, familyPaydayValue, closeAllowedHere,
    scriptStatus, recheckScript,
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
