import type {
  AppSettings,
  Category,
  Holiday,
  PaydayHolidayPolicy,
  PaydayPeriod,
  PeriodSummary,
  Transaction,
} from '../types/finance';
import type { FamilyMember, FamilySharedSettings } from '../types/family';
import { computePeriodSummary } from './budget';
import { addDaysIso, diffDaysIso, formatShortDateId } from './date';
import { salaryTriggerCategoryIds } from './periodClose';
import {
  buildHolidayMap,
  computePaydayPeriods,
  getMostRecentDefaultPaydayOnOrBefore,
  getNextEstimatedPaydayAfter,
  type ComputedPeriodsResult,
} from './payday';

export interface BookSummaries {
  periodSummaries: PeriodSummary[];
  activePeriodId: string;
}

export function memberEarns(m: FamilyMember): boolean {
  return m.earns !== false;
}

export function familyPayMode(shared: FamilySharedSettings): 'single' | 'each' {
  return shared.payMode === 'each' ? 'each' : 'single';
}

/** Records belong to whoever made them; rows without a recorder belong to the pengelola */
export function recordedBy(tx: Transaction, memberId: string, pengelolaId: string | null): boolean {
  return tx.memberId ? tx.memberId === memberId : memberId === pengelolaId;
}

/** What one member's book holds: their own records and the money moved to them */
export function inMemberBook(tx: Transaction, memberId: string, pengelolaId: string | null): boolean {
  return recordedBy(tx, memberId, pengelolaId) || (tx.type === 'transfer' && tx.toMemberId === memberId);
}

/** How early (or late) a salary may land around the family pay date and still open its period */
export const FAMILY_PAYDAY_TOLERANCE_DAYS = 7;

/**
 * Salaries that open a family period in 'single' mode. Each family pay date starts a cycle
 * that begins FAMILY_PAYDAY_TOLERANCE_DAYS before it; the first salary in a cycle opens the
 * period, any later salary in the same cycle is just income. Husband paid on the 25th and
 * wife on the 1st or the 15th: one period a month, opened by the salary near the 25th.
 */
export function familyTriggerIds(
  transactions: Transaction[],
  categories: Category[],
  holidays: Holiday[] = [],
  payday = 25,
  policy: PaydayHolidayPolicy = 'previous_workday'
): Set<string> {
  const salaryIds = salaryTriggerCategoryIds(categories);
  const holidayMap = buildHolidayMap(holidays);
  const salaries = transactions
    .filter((t) => !t.deletedAt && t.type === 'income' && salaryIds.has(t.categoryId))
    .sort((a, b) =>
      a.date !== b.date
        ? a.date.localeCompare(b.date)
        : a.createdAt !== b.createdAt
          ? a.createdAt.localeCompare(b.createdAt)
          : a.id.localeCompare(b.id)
    );
  const ids = new Set<string>();
  const openedCycles = new Set<string>();
  for (const s of salaries) {
    const cycle = getMostRecentDefaultPaydayOnOrBefore(
      addDaysIso(s.date, FAMILY_PAYDAY_TOLERANCE_DAYS),
      payday,
      holidayMap,
      policy
    ).effectiveDate;
    if (!openedCycles.has(cycle)) {
      openedCycles.add(cycle);
      ids.add(s.id);
    }
  }
  return ids;
}

/** The family's one period ('single' mode): opened by salaries, estimated on the family date */
export function computeFamilyPeriods(
  transactions: Transaction[],
  categories: Category[],
  holidays: Holiday[],
  payday: number,
  policy: PaydayHolidayPolicy,
  todayIso: string
): ComputedPeriodsResult {
  const triggers = familyTriggerIds(transactions, categories, holidays, payday, policy);
  return computePaydayPeriods(
    transactions,
    categories,
    holidays,
    payday,
    todayIso,
    policy,
    (t) => triggers.has(t.id)
  );
}

/**
 * Plain date windows on the family pay date ('each' mode family view): every record falls
 * in the window of its date, whoever's salary it followed.
 */
export function computeDateWindows(
  transactions: Transaction[],
  holidays: Holiday[],
  payday: number,
  policy: PaydayHolidayPolicy,
  todayIso: string
): ComputedPeriodsResult {
  const holidayMap = buildHolidayMap(holidays);
  const live = transactions.filter((t) => !t.deletedAt);
  // A mistyped year must not walk centuries of windows: look back at most 20 years
  const floor = addDaysIso(todayIso, -365 * 20);
  const earliest = live.reduce((m, t) => (t.date < m && t.date >= floor ? t.date : m), todayIso);
  // Records dated ahead still need a window to land in
  const latest = live.reduce((m, t) => (t.date > m ? t.date : m), todayIso);
  let start = getMostRecentDefaultPaydayOnOrBefore(earliest, payday, holidayMap, policy).effectiveDate;

  const periods: PaydayPeriod[] = [];
  const transactionsByPeriod = new Map<string, Transaction[]>();
  let guard = 0;
  while (start <= latest && guard < 400) {
    guard += 1;
    const next = getNextEstimatedPaydayAfter(start, payday, holidayMap, policy);
    const endDate = addDaysIso(next.effectiveDate, -1);
    const isActive = todayIso >= start && todayIso <= endDate;
    const totalDays = Math.max(1, diffDaysIso(start, next.effectiveDate));
    const id = `family_window_${start}`;
    periods.push({
      id,
      index: periods.length + 1,
      label: `${formatShortDateId(start)} - ${formatShortDateId(endDate)}`,
      startDate: start,
      endDate,
      isActive,
      triggerTransactionId: null,
      nextEstimatedPayday: next.effectiveDate,
      nextPaydayAdjustedFrom: isActive && next.adjusted ? next.nominalDate : null,
      nextPaydayReason: isActive ? next.reason : null,
      totalDays,
      elapsedDays: isActive
        ? Math.min(totalDays, Math.max(1, diffDaysIso(start, todayIso) + 1))
        : totalDays,
      remainingDays: isActive ? Math.max(0, diffDaysIso(todayIso, next.effectiveDate)) : 0,
    });
    transactionsByPeriod.set(
      id,
      live.filter((t) => t.date >= start && t.date <= endDate)
    );
    start = next.effectiveDate;
  }
  const active = periods.find((p) => p.isActive) ?? periods[periods.length - 1];
  return { periods, transactionsByPeriod, activePeriodId: active.id };
}

/** Summaries for computed periods, optionally of one member's records only */
export function summarize(
  computed: ComputedPeriodsResult,
  categories: Category[],
  settings: AppSettings,
  todayIso: string,
  pick?: (tx: Transaction) => boolean,
  /** The member whose book this is, so transfers count for or against them */
  viewMemberId?: string
): BookSummaries {
  const txsOf = (id: string) => {
    const all = computed.transactionsByPeriod.get(id) ?? [];
    return pick ? all.filter(pick) : all;
  };
  const periodSummaries = computed.periods.map((period, idx) =>
    computePeriodSummary(
      period,
      txsOf(period.id),
      idx > 0 ? txsOf(computed.periods[idx - 1].id) : [],
      categories,
      settings,
      todayIso,
      viewMemberId
    )
  );
  return { periodSummaries, activePeriodId: computed.activePeriodId };
}

/** An earner's own periods ('each' mode): from their own salary and their own pay date */
export function computeMemberOwnBooks(
  transactions: Transaction[],
  member: FamilyMember,
  pengelolaId: string | null,
  categories: Category[],
  holidays: Holiday[],
  settings: AppSettings,
  todayIso: string
): BookSummaries {
  const own = transactions.filter((t) => inMemberBook(t, member.id, pengelolaId));
  const computed = computePaydayPeriods(
    own,
    categories,
    holidays,
    member.payday,
    todayIso,
    member.paydayHolidayPolicy
  );
  return summarize(
    computed,
    categories,
    { ...settings, defaultPayday: member.payday, paydayHolidayPolicy: member.paydayHolidayPolicy },
    todayIso,
    undefined,
    member.id
  );
}

export function activeSummary(books: BookSummaries): PeriodSummary | null {
  return (
    books.periodSummaries.find((s) => s.period.id === books.activePeriodId) ??
    books.periodSummaries[books.periodSummaries.length - 1] ??
    null
  );
}
