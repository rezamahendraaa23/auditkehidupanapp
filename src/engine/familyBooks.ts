import type {
  AppSettings,
  Category,
  Holiday,
  PaydayPeriod,
  PeriodSummary,
  Transaction,
} from '../types/finance';
import type { FamilyMember } from '../types/family';
import { computePeriodSummary } from './budget';
import { formatShortDateId } from './date';
import { computePaydayPeriods } from './payday';

export interface MemberBooks {
  member: FamilyMember;
  summaries: PeriodSummary[];
  activeIndex: number;
}

/** Transactions recorded by one member (rows without a recorder count for the pengelola) */
export function transactionsOfMember(
  transactions: Transaction[],
  member: FamilyMember,
  pengelolaId: string | null
): Transaction[] {
  return transactions.filter((t) =>
    t.memberId ? t.memberId === member.id : member.id === pengelolaId
  );
}

/** One member's own pay periods, from their own salary and their own payday */
export function computeMemberBooks(
  transactions: Transaction[],
  member: FamilyMember,
  pengelolaId: string | null,
  categories: Category[],
  holidays: Holiday[],
  settings: AppSettings,
  todayIso: string
): MemberBooks {
  const own = transactionsOfMember(transactions, member, pengelolaId);
  const computed = computePaydayPeriods(
    own,
    categories,
    holidays,
    member.payday,
    todayIso,
    member.paydayHolidayPolicy
  );
  const memberSettings: AppSettings = {
    ...settings,
    defaultPayday: member.payday,
    paydayHolidayPolicy: member.paydayHolidayPolicy,
  };
  const summaries = computed.periods.map((period, idx) => {
    const txs = computed.transactionsByPeriod.get(period.id) ?? [];
    const prev = idx > 0 ? computed.transactionsByPeriod.get(computed.periods[idx - 1].id) ?? [] : [];
    return computePeriodSummary(period, txs, prev, categories, memberSettings, todayIso);
  });
  const activeIndex = Math.max(
    0,
    summaries.findIndex((s) => s.period.id === computed.activePeriodId)
  );
  return { member, summaries, activeIndex };
}

function avg(values: number[]): number {
  if (values.length === 0) return 0;
  return Math.round(values.reduce((a, b) => a + b, 0) / values.length);
}

/**
 * The family's combined books. Members are paid on different days, so periods are lined up
 * by how far back they are: offset 0 is everyone's running period, offset 1 the one before.
 */
export function combineFamilyBooks(
  books: MemberBooks[],
  categories: Category[],
  settings: AppSettings,
  todayIso: string
): PeriodSummary[] {
  const depth = books.reduce((m, b) => Math.max(m, b.activeIndex + 1), 0);
  const combined: PeriodSummary[] = [];

  for (let offset = depth - 1; offset >= 0; offset -= 1) {
    const parts = books
      .map((b) => b.summaries[b.activeIndex - offset])
      .filter((s): s is PeriodSummary => Boolean(s));
    if (parts.length === 0) continue;
    const prevParts = books
      .map((b) => b.summaries[b.activeIndex - offset - 1])
      .filter((s): s is PeriodSummary => Boolean(s));

    const startDate = parts.reduce((m, s) => (s.period.startDate < m ? s.period.startDate : m), parts[0].period.startDate);
    const endDate = parts.reduce((m, s) => (s.period.endDate > m ? s.period.endDate : m), parts[0].period.endDate);
    const nextPayday = parts.reduce(
      (m, s) => (s.period.nextEstimatedPayday < m ? s.period.nextEstimatedPayday : m),
      parts[0].period.nextEstimatedPayday
    );

    const period: PaydayPeriod = {
      id: `family_all_${offset}`,
      index: depth - offset,
      label: `${formatShortDateId(startDate)} - ${formatShortDateId(endDate)}`,
      startDate,
      endDate,
      isActive: offset === 0,
      triggerTransactionId: null,
      nextEstimatedPayday: nextPayday,
      nextPaydayAdjustedFrom: null,
      nextPaydayReason: null,
      totalDays: avg(parts.map((s) => s.period.totalDays)),
      elapsedDays: avg(parts.map((s) => s.period.elapsedDays)),
      remainingDays: avg(parts.map((s) => s.period.remainingDays)),
    };

    const txs = parts.flatMap((s) => s.transactions);
    const prevTxs = prevParts.flatMap((s) => s.transactions);
    const summary = computePeriodSummary(period, txs, prevTxs, categories, settings, todayIso);

    // Each member spends against their own days left, so daily figures add up per member
    const sum = (pick: (s: PeriodSummary) => number) => parts.reduce((a, s) => a + pick(s), 0);
    combined.push({
      ...summary,
      dailySafeSpend: sum((s) => s.dailySafeSpend),
      dailyAverageSpend: sum((s) => s.dailyAverageSpend),
      idealDailySpend: sum((s) => s.idealDailySpend),
    });
  }

  return combined;
}
