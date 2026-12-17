import type { AppSettings, DatabaseState, Transaction } from '../types/finance';
import type { FamilyMember, FamilyStore } from '../types/family';
import { familyPayMode } from './familyBooks';
import { isSystemCategoryId } from './periodClose';
import { mergeById } from './sync';

export const MEMBER_COLORS = ['#C9B37E', '#8FA6C9', '#7FA38A', '#C99A7E', '#A893C2', '#9AA0A6'];

export function activeMembers(store: FamilyStore): FamilyMember[] {
  const myId = store.link.myMemberId;
  return store.members
    .filter((m) => !m.deletedAt)
    .slice()
    .sort((a, b) => (a.id === myId ? -1 : b.id === myId ? 1 : a.joinedAt.localeCompare(b.joinedAt)));
}

export function myMember(store: FamilyStore): FamilyMember | null {
  return store.members.find((m) => m.id === store.link.myMemberId) ?? null;
}

export function pengelolaId(store: FamilyStore): string | null {
  return store.members.find((m) => m.role === 'pengelola' && !m.deletedAt)?.id ?? null;
}

/** The family book shaped like the personal one, so every screen works unchanged */
export function composeFamilyState(personal: DatabaseState, family: FamilyStore): DatabaseState {
  const me = myMember(family);
  const owner = family.members.find((m) => m.role === 'pengelola' && !m.deletedAt) ?? null;
  const expenseIds = new Set(
    family.categories.filter((c) => c.kind === 'expense' && !c.deletedAt).map((c) => c.id)
  );
  const defaultExpense = expenseIds.has(family.defaultExpenseCategoryId)
    ? family.defaultExpenseCategoryId
    : family.categories.find((c) => c.kind === 'expense' && !c.deletedAt)?.id ?? '';
  return {
    transactions: family.transactions,
    categories: family.categories,
    savingsGoals: family.savingsGoals,
    recurringBills: family.recurringBills,
    holidays: personal.holidays,
    splitContacts: personal.splitContacts,
    splitBills: personal.splitBills,
    settings: {
      ...personal.settings,
      // One pot: the family date. Each their own: my date.
      defaultPayday:
        familyPayMode(family.shared) === 'single'
          ? family.shared.familyPayday ?? owner?.payday ?? me?.payday ?? personal.settings.defaultPayday
          : me?.payday ?? personal.settings.defaultPayday,
      paydayHolidayPolicy:
        familyPayMode(family.shared) === 'single'
          ? family.shared.familyPaydayPolicy ??
            owner?.paydayHolidayPolicy ??
            me?.paydayHolidayPolicy ??
            personal.settings.paydayHolidayPolicy
          : me?.paydayHolidayPolicy ?? personal.settings.paydayHolidayPolicy,
      savingsTargetPercent: family.shared.savingsTargetPercent,
      savingsTargetBase: family.shared.savingsTargetBase,
      defaultExpenseCategoryId: defaultExpense,
      periodClosePendingTriggerId: family.periodClosePendingTriggerId,
      dirtySince: family.dirtySince,
      lastSyncedAt: family.lastSyncedAt,
      isSampleMode: false,
    },
  };
}

/** Settings that belong to the family book rather than to this device */
const FAMILY_SETTING_KEYS = new Set<keyof AppSettings>([
  'defaultPayday',
  'paydayHolidayPolicy',
  'savingsTargetPercent',
  'savingsTargetBase',
  'defaultExpenseCategoryId',
  'periodClosePendingTriggerId',
  'dirtySince',
  'lastSyncedAt',
  'isSampleMode',
  'updatedAt',
]);

function sameDeviceSettings(a: AppSettings, b: AppSettings): boolean {
  for (const key of Object.keys(b) as (keyof AppSettings)[]) {
    if (FAMILY_SETTING_KEYS.has(key)) continue;
    if (a[key] !== b[key]) return false;
  }
  return true;
}

function withAddedSystemCategories(
  prev: FamilyStore['categories'],
  next: FamilyStore['categories']
): FamilyStore['categories'] {
  const have = new Set(prev.map((c) => c.id));
  const added = next.filter((c) => !have.has(c.id) && isSystemCategoryId(c.id));
  return added.length > 0 ? [...prev, ...added] : prev;
}

function deviceSettingsFrom(personal: AppSettings, next: AppSettings): AppSettings {
  const out = { ...personal } as Record<string, unknown>;
  for (const [key, value] of Object.entries(next)) {
    if (!FAMILY_SETTING_KEYS.has(key as keyof AppSettings)) out[key] = value;
  }
  return out as unknown as AppSettings;
}

function guardTransactions(
  prev: Transaction[],
  next: Transaction[],
  myId: string,
  isPengelola: boolean
): Transaction[] {
  const prevById = new Map(prev.map((t) => [t.id, t]));
  const out: Transaction[] = [];
  const seen = new Set<string>();
  for (const tx of next) {
    seen.add(tx.id);
    const before = prevById.get(tx.id);
    if (!before) {
      // New rows are always recorded by this device's member
      out.push(tx.memberId ? tx : { ...tx, memberId: myId });
      continue;
    }
    const owner = before.memberId ?? null;
    if (!isPengelola && owner !== myId && tx !== before) {
      out.push(before);
      continue;
    }
    out.push(tx);
  }
  // A row dropped from the list is kept: deletion is a deletedAt change, never a removal
  for (const tx of prev) if (!seen.has(tx.id)) out.push(tx);
  return out;
}

/**
 * Writes a change made on the composed family view back to where it lives: device
 * settings to the personal book, the rest to the family book. An anggota cannot change
 * budgets, bills, goals or someone else's records, so those edits are dropped here too.
 */
export function splitFamilyState(
  next: DatabaseState,
  personal: DatabaseState,
  family: FamilyStore
): { personal: DatabaseState; family: FamilyStore } {
  const me = myMember(family);
  const myId = family.link.myMemberId;
  const isPengelola = family.link.role === 'pengelola';
  const nowIso = new Date().toISOString();

  const personalNext: DatabaseState =
    next.holidays === personal.holidays &&
    next.splitContacts === personal.splitContacts &&
    next.splitBills === personal.splitBills &&
    sameDeviceSettings(personal.settings, next.settings)
      ? personal
      : {
          ...personal,
          holidays: next.holidays,
          splitContacts: next.splitContacts,
          splitBills: next.splitBills,
          settings: deviceSettingsFrom(personal.settings, next.settings),
        };

  const single = familyPayMode(family.shared) === 'single';
  const shownPayday = composeFamilyState(personal, family).settings;
  const paydayChanged =
    next.settings.defaultPayday !== shownPayday.defaultPayday ||
    next.settings.paydayHolidayPolicy !== shownPayday.paydayHolidayPolicy;

  let members = family.members;
  // 'each': the payday control is mine. 'single': it is the family's, the pengelola's to set.
  if (
    !single &&
    me &&
    paydayChanged &&
    (next.settings.defaultPayday !== me.payday ||
      next.settings.paydayHolidayPolicy !== me.paydayHolidayPolicy)
  ) {
    members = family.members.map((m) =>
      m.id === myId
        ? {
            ...m,
            payday: next.settings.defaultPayday,
            paydayHolidayPolicy: next.settings.paydayHolidayPolicy,
            updatedAt: nowIso,
          }
        : m
    );
  }

  const familyDateChanged = single && isPengelola && paydayChanged;
  const shared =
    isPengelola &&
    (familyDateChanged ||
      next.settings.savingsTargetPercent !== family.shared.savingsTargetPercent ||
      next.settings.savingsTargetBase !== family.shared.savingsTargetBase)
      ? {
          ...family.shared,
          savingsTargetPercent: next.settings.savingsTargetPercent,
          savingsTargetBase: next.settings.savingsTargetBase,
          ...(familyDateChanged
            ? {
                familyPayday: next.settings.defaultPayday,
                familyPaydayPolicy: next.settings.paydayHolidayPolicy,
              }
            : {}),
          updatedAt: nowIso,
        }
      : family.shared;

  const familyNext: FamilyStore = {
    ...family,
    members,
    shared,
    transactions:
      next.transactions === family.transactions
        ? family.transactions
        : guardTransactions(family.transactions, next.transactions, myId, isPengelola),
    // An anggota's edits to the family's budget setup are dropped, except adding the fixed
    // categories "Tutup periode" records into
    categories: isPengelola ? next.categories : withAddedSystemCategories(family.categories, next.categories),
    savingsGoals: isPengelola ? next.savingsGoals : family.savingsGoals,
    recurringBills: isPengelola ? next.recurringBills : family.recurringBills,
    defaultExpenseCategoryId: next.settings.defaultExpenseCategoryId,
    periodClosePendingTriggerId: next.settings.periodClosePendingTriggerId ?? null,
    dirtySince: next.settings.dirtySince,
    lastSyncedAt: next.settings.lastSyncedAt,
  };

  return { personal: personalNext, family: familyNext };
}

/** Folds what the server holds into this device's family book (newer updatedAt wins) */
export function mergeFamilyRemote(
  local: FamilyStore,
  remote: {
    transactions: Transaction[];
    members: FamilyMember[];
    categories?: FamilyStore['categories'];
    savingsGoals?: FamilyStore['savingsGoals'];
    recurringBills?: FamilyStore['recurringBills'];
    settings?: FamilyStore['shared'];
  },
  syncedAt: string
): FamilyStore {
  const shared =
    remote.settings && remote.settings.updatedAt >= local.shared.updatedAt
      ? { ...local.shared, ...remote.settings }
      : local.shared;
  return {
    ...local,
    transactions: mergeById(local.transactions, remote.transactions),
    members: mergeById(local.members, remote.members),
    categories: remote.categories ? mergeById(local.categories, remote.categories) : local.categories,
    savingsGoals: remote.savingsGoals
      ? mergeById(local.savingsGoals, remote.savingsGoals)
      : local.savingsGoals,
    recurringBills: remote.recurringBills
      ? mergeById(local.recurringBills, remote.recurringBills)
      : local.recurringBills,
    shared,
    link: { ...local.link, familyName: shared.familyName || local.link.familyName },
    lastSyncedAt: syncedAt,
  };
}
