import type { Category, Transaction } from '../types/finance';
import type { GoalProgress } from './analytics';

/**
 * "Tutup periode" and "Sesuaikan saldo": match the books to the real balance, then decide
 * what happens to last period's leftover. Pure functions only; the store records the drafts.
 */

/** Expense: money that left without a record (leaks) */
export const SYS_UNTRACKED_ID = 'cat_tidak_tercatat';
/** Income: more money than recorded. Not income for ratios. */
export const SYS_SURPLUS_ID = 'inc_selisih_lebih';
/** Income: leftover carried into the new period. Not income for ratios. */
export const SYS_CARRY_ID = 'inc_sisa_periode';

export const SYSTEM_CATEGORY_IDS: ReadonlySet<string> = new Set([
  SYS_UNTRACKED_ID,
  SYS_SURPLUS_ID,
  SYS_CARRY_ID,
]);

/** Always excluded, even before the category itself has synced to this device */
const EXCLUDED_INCOME_IDS: ReadonlySet<string> = new Set([SYS_SURPLUS_ID, SYS_CARRY_ID]);

export function isSystemCategoryId(id: string | null | undefined): boolean {
  return Boolean(id) && SYSTEM_CATEGORY_IDS.has(id as string);
}

/** Ids of income categories that must not count as income (bases, ratios, headlines) */
export function excludedIncomeCategoryIds(categories: Category[]): Set<string> {
  const ids = new Set<string>(EXCLUDED_INCOME_IDS);
  for (const c of categories) {
    if (c.excludeFromIncomeBase) ids.add(c.id);
  }
  return ids;
}

/** Active salary-trigger categories; flagged categories can never start a period */
export function salaryTriggerCategoryIds(categories: Category[]): Set<string> {
  const excluded = excludedIncomeCategoryIds(categories);
  const ids = new Set(
    categories
      .filter(
        (c) => c.kind === 'income' && c.isSalaryTrigger && !c.deletedAt && !excluded.has(c.id)
      )
      .map((c) => c.id)
  );
  if (ids.size === 0) ids.add('inc_gaji');
  return ids;
}

const SYSTEM_DEFS: Record<string, Pick<Category, 'kind' | 'name' | 'icon' | 'color' | 'excludeFromIncomeBase'>> = {
  [SYS_UNTRACKED_ID]: { kind: 'expense', name: 'Tidak tercatat', icon: 'other', color: '#2B2E38' },
  [SYS_SURPLUS_ID]: {
    kind: 'income',
    name: 'Selisih lebih',
    icon: 'other',
    color: '#2B2E38',
    excludeFromIncomeBase: true,
  },
  [SYS_CARRY_ID]: {
    kind: 'income',
    name: 'Sisa periode lalu',
    icon: 'saving',
    color: '#2B2E38',
    excludeFromIncomeBase: true,
  },
};

/**
 * Adds the system categories that `ids` need, or brings an archived one back. Other
 * categories are returned untouched (same objects), so nothing changes for users who
 * never use the feature.
 */
export function ensureSystemCategories(
  categories: Category[],
  ids: Iterable<string>,
  nowIso: string
): Category[] {
  let next = categories;
  for (const id of ids) {
    const def = SYSTEM_DEFS[id];
    if (!def) continue;
    const existing = next.find((c) => c.id === id);
    if (existing) {
      const needsFix =
        existing.deletedAt ||
        existing.isSalaryTrigger ||
        Boolean(existing.excludeFromIncomeBase) !== Boolean(def.excludeFromIncomeBase);
      if (needsFix) {
        next = next.map((c) =>
          c.id === id
            ? {
                ...c,
                deletedAt: null,
                isSalaryTrigger: false,
                excludeFromIncomeBase: def.excludeFromIncomeBase || undefined,
                updatedAt: nowIso,
              }
            : c
        );
      }
      continue;
    }
    const sortOrder = next.filter((c) => c.kind === def.kind).length + 1;
    const cat: Category = {
      id,
      ...def,
      budgetType: 'unlimited',
      budgetValue: 0,
      percentageBase: 'all_income',
      showDailyAllowance: false,
      isSalaryTrigger: false,
      keywords: [],
      sortOrder,
      createdAt: nowIso,
      updatedAt: nowIso,
      deletedAt: null,
    };
    if (!def.excludeFromIncomeBase) delete cat.excludeFromIncomeBase;
    next = [...next, cat];
  }
  return next;
}

export type TxDraft = Omit<Transaction, 'id' | 'createdAt' | 'updatedAt' | 'deletedAt'>;

export interface ReconcileResult {
  /** untracked: actual < recorded; surplus: actual > recorded; match: equal */
  kind: 'match' | 'untracked' | 'surplus';
  /** Size of the gap, always >= 0 */
  gap: number;
  /** actual - recorded (negative when money slipped away) */
  diff: number;
  draft: TxDraft | null;
}

/**
 * Compares the recorded balance with what the user really has (may be negative, e.g. an
 * overdrawn account). The gap becomes one transaction dated `date`.
 */
export function computeReconcile(
  recordedBalance: number,
  actualBalance: number,
  date: string
): ReconcileResult {
  const recorded = Math.round(recordedBalance);
  const actual = Math.round(actualBalance);
  const diff = actual - recorded;
  if (diff === 0) return { kind: 'match', gap: 0, diff: 0, draft: null };
  const base = { amount: Math.abs(diff), date, goalId: null, billId: null, billPeriodId: null };
  if (diff < 0) {
    return {
      kind: 'untracked',
      gap: -diff,
      diff,
      draft: {
        ...base,
        type: 'expense',
        categoryId: SYS_UNTRACKED_ID,
        note: 'Selisih saldo, uang keluar tanpa catatan',
      },
    };
  }
  return {
    kind: 'surplus',
    gap: diff,
    diff,
    draft: {
      ...base,
      type: 'income',
      categoryId: SYS_SURPLUS_ID,
      note: 'Selisih saldo, uang lebih dari catatan',
    },
  };
}

/**
 * Goal to suggest for leftover money: an unfinished emergency fund first, then the goal
 * with the nearest target date, then the one closest to done.
 */
export function pickSuggestedGoal(goals: GoalProgress[]): GoalProgress | null {
  // Money goals only: gold and shares are bought in grams or lots, not topped up with cash
  const open = goals.filter(
    (g) => !g.goal.deletedAt && g.remaining > 0 && (g.goal.assetKind ?? 'cash') === 'cash'
  );
  if (open.length === 0) return null;
  const emergency = open.find(
    (g) => /darurat|emergency/i.test(g.goal.name) || g.goal.icon === 'shield'
  );
  if (emergency) return emergency;
  const dated = open
    .filter((g) => g.goal.targetDate)
    .sort((a, b) => String(a.goal.targetDate).localeCompare(String(b.goal.targetDate)));
  if (dated.length > 0) return dated[0];
  return open.slice().sort((a, b) => b.percent - a.percent)[0];
}

export interface LeftoverSplit {
  /** Covers last period's unmet savings target */
  topUp: number;
  /** Extra towards the suggested goal */
  toGoal: number;
  /** Stays spendable in the new period */
  carry: number;
}

/** Rounds down to a tidy step: Rp10.000 for bigger sums, Rp1.000 for small ones */
function tidy(n: number): number {
  const step = n >= 100_000 ? 10_000 : 1_000;
  return Math.floor(n / step) * step;
}

/**
 * Réka's suggestion for the leftover: (a) close last period's savings shortfall, (b) put
 * half of the rest into the goal (never more than it still needs), (c) carry the remainder.
 */
export function recommendLeftoverSplit(input: {
  leftover: number;
  savingsShortfall: number;
  goalRemaining: number | null;
}): LeftoverSplit {
  const leftover = Math.max(0, Math.round(input.leftover));
  const topUp = Math.min(leftover, Math.max(0, Math.round(input.savingsShortfall)));
  const rest = leftover - topUp;
  const toGoal =
    input.goalRemaining && input.goalRemaining > 0
      ? Math.min(Math.round(input.goalRemaining), tidy(rest / 2))
      : 0;
  return { topUp, toGoal, carry: leftover - topUp - toGoal };
}

/**
 * Step 1 of "Tutup periode". The sheet opens after the new salary is saved, so the money
 * the user has now is last period's remaining plus this period's net so far (salary
 * included). The gap belongs to the old period; what is left of the old period after the
 * gap is the leftover to split (never below 0).
 */
export function computeCloseReconcile(input: {
  previousRemaining: number;
  currentRemaining: number;
  actualBalance: number;
  /** Last day of the previous period */
  date: string;
}): ReconcileResult & { expected: number; leftover: number } {
  const expected = Math.round(input.previousRemaining) + Math.round(input.currentRemaining);
  const result = computeReconcile(expected, input.actualBalance, input.date);
  return {
    ...result,
    expected,
    leftover: Math.max(0, Math.round(input.previousRemaining) + result.diff),
  };
}

/**
 * Transactions for the chosen split. The part of the savings that covers last period's
 * unmet target is saved in the PREVIOUS period (its last day); the carry-over income and
 * the rest of the savings sit at the new period's start. The carry-over is the leftover
 * minus that top-up, so the new period's remaining grows by exactly leftover - savings.
 */
export function buildLeftoverDrafts(input: {
  leftover: number;
  savings: number;
  /** Last period's unmet savings target; this much of `savings` stays in that period */
  shortfall: number;
  goalId: string | null;
  /** New period's start */
  date: string;
  /** Previous period's last day */
  previousDate: string;
}): { previous: TxDraft[]; current: TxDraft[] } {
  const leftover = Math.max(0, Math.round(input.leftover));
  if (leftover === 0) return { previous: [], current: [] };
  const savings = Math.min(leftover, Math.max(0, Math.round(input.savings)));
  const topUp = Math.min(savings, Math.max(0, Math.round(input.shortfall)));
  const toGoal = savings - topUp;
  const carryIn = leftover - topUp;
  const base = { billId: null, billPeriodId: null };
  const previous: TxDraft[] = [];
  const current: TxDraft[] = [];
  if (topUp > 0) {
    previous.push({
      ...base,
      date: input.previousDate,
      type: 'saving',
      amount: topUp,
      categoryId: 'sav_tabungan',
      goalId: input.goalId,
      note: 'Menutup target tabungan periode',
    });
  }
  if (carryIn > 0) {
    current.push({
      ...base,
      date: input.date,
      type: 'income',
      amount: carryIn,
      categoryId: SYS_CARRY_ID,
      goalId: null,
      note: 'Sisa periode lalu',
    });
  }
  if (toGoal > 0) {
    current.push({
      ...base,
      date: input.date,
      type: 'saving',
      amount: toGoal,
      categoryId: 'sav_tabungan',
      goalId: input.goalId,
      note: 'Dari sisa periode lalu',
    });
  }
  return { previous, current };
}

/**
 * createdAt for a record dated in the previous period: just before the salary that
 * started the new one, so it stays in the old period even when both salaries share a date.
 */
export function createdAtBefore(triggerCreatedAt: string, ms = 1): string {
  const t = Date.parse(triggerCreatedAt);
  return Number.isFinite(t) ? new Date(t - ms).toISOString() : triggerCreatedAt;
}

/**
 * Deleting or restoring a salary takes the records of its "Tutup periode" along. Deleted
 * together means restored together: only records deleted at the same moment come back.
 */
export function cascadeTriggerDeletion(
  transactions: Transaction[],
  triggerId: string,
  deletedAt: string | null,
  nowIso: string
): Transaction[] {
  const trigger = transactions.find((t) => t.id === triggerId);
  const stampBefore = trigger?.deletedAt ?? null;
  return transactions.map((tx) => {
    if (tx.id === triggerId) return { ...tx, deletedAt, updatedAt: nowIso };
    if (tx.periodCloseOf !== triggerId) return tx;
    if (deletedAt && !tx.deletedAt) return { ...tx, deletedAt, updatedAt: nowIso };
    if (!deletedAt && tx.deletedAt && tx.deletedAt === stampBefore) {
      return { ...tx, deletedAt: null, updatedAt: nowIso };
    }
    return tx;
  });
}

/** Undo of a whole "Tutup periode": every live record it made goes */
export function undoCloseRecords(
  transactions: Transaction[],
  triggerId: string,
  nowIso: string
): Transaction[] {
  return transactions.map((tx) =>
    tx.periodCloseOf === triggerId && !tx.deletedAt ? { ...tx, deletedAt: nowIso, updatedAt: nowIso } : tx
  );
}
