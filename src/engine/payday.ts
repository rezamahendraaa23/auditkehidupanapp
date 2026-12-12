import type { Category, Holiday, PaydayPeriod, Transaction } from '../types/finance';
import {
  addDaysIso,
  daysInMonth,
  diffDaysIso,
  formatShortDateId,
  parseIsoDate,
  toLocalDateIso,
} from './date';

export interface AdjustedPaydayResult {
  nominalDate: string;
  effectiveDate: string;
  adjusted: boolean;
  reason: string | null;
}

export function buildHolidayMap(holidays: Holiday[]): Map<string, string> {
  const map = new Map<string, string>();
  for (const h of holidays) {
    if (!h.deletedAt) {
      map.set(h.date, h.name);
    }
  }
  return map;
}

// Resolves payday for a given year/month: defaults to day 28 (clamped to month length)
// and rolls backward to the previous working day if it falls on weekend or national holiday.
export function getAdjustedPaydayForMonth(
  year: number,
  monthIndexZeroBased: number,
  defaultPayday: number,
  holidayMap: Map<string, string>
): AdjustedPaydayResult {
  const clampedDay = Math.min(
    Math.max(1, Math.floor(defaultPayday)),
    daysInMonth(year, monthIndexZeroBased)
  );
  const nominalDate = `${year}-${String(monthIndexZeroBased + 1).padStart(2, '0')}-${String(clampedDay).padStart(2, '0')}`;

  let current = nominalDate;
  const reasons: string[] = [];

  // Guard at 15 days backward to avoid infinite loops if someone marks an entire month as holidays
  for (let i = 0; i < 15; i += 1) {
    const dt = parseIsoDate(current);
    const dow = dt.getDay();
    const holidayName = holidayMap.get(current);

    if (dow === 0) {
      reasons.push('Minggu');
      current = addDaysIso(current, -1);
      continue;
    }
    if (dow === 6) {
      reasons.push('Sabtu');
      current = addDaysIso(current, -1);
      continue;
    }
    if (holidayName) {
      reasons.push(holidayName);
      current = addDaysIso(current, -1);
      continue;
    }
    break;
  }

  const adjusted = current !== nominalDate;
  const uniqueReasons = Array.from(new Set(reasons));
  return {
    nominalDate,
    effectiveDate: current,
    adjusted,
    reason: adjusted
      ? `Dimundurkan dari tgl ${clampedDay} (${uniqueReasons.join(', ')})`
      : null,
  };
}

export function getNextEstimatedPaydayAfter(
  startDateIso: string,
  defaultPayday: number,
  holidayMap: Map<string, string>
): AdjustedPaydayResult {
  const startDt = parseIsoDate(startDateIso);
  let year = startDt.getFullYear();
  let month = startDt.getMonth();

  // Inspect current month and next two months to find the first adjusted payday
  // that is at least 14 days after the current cycle start (prevents same-month edge wrap
  // when salary arrives early on e.g. the 25th due to holidays).
  for (let step = 0; step < 3; step += 1) {
    const candidate = getAdjustedPaydayForMonth(year, month, defaultPayday, holidayMap);
    if (diffDaysIso(startDateIso, candidate.effectiveDate) >= 14) {
      return candidate;
    }
    month += 1;
    if (month > 11) {
      month = 0;
      year += 1;
    }
  }

  return getAdjustedPaydayForMonth(year, month, defaultPayday, holidayMap);
}

export function getMostRecentDefaultPaydayOnOrBefore(
  referenceDateIso: string,
  defaultPayday: number,
  holidayMap: Map<string, string>
): AdjustedPaydayResult {
  const refDt = parseIsoDate(referenceDateIso);
  const currentMonth = getAdjustedPaydayForMonth(
    refDt.getFullYear(),
    refDt.getMonth(),
    defaultPayday,
    holidayMap
  );
  if (currentMonth.effectiveDate <= referenceDateIso) {
    return currentMonth;
  }
  const prevMonthDate = new Date(refDt.getFullYear(), refDt.getMonth() - 1, 1);
  return getAdjustedPaydayForMonth(
    prevMonthDate.getFullYear(),
    prevMonthDate.getMonth(),
    defaultPayday,
    holidayMap
  );
}

function compareTxChronological(a: Transaction, b: Transaction): number {
  if (a.date !== b.date) return a.date.localeCompare(b.date);
  if (a.createdAt !== b.createdAt) return a.createdAt.localeCompare(b.createdAt);
  return a.id.localeCompare(b.id);
}

export interface ComputedPeriodsResult {
  periods: PaydayPeriod[];
  transactionsByPeriod: Map<string, Transaction[]>;
  activePeriodId: string;
}

// Deterministically derives all payday periods from live transactions.
// Editing or deleting ANY transaction (including a Gaji entry) cleanly recalculates periods.
export function computePaydayPeriods(
  allTransactions: Transaction[],
  categories: Category[],
  holidays: Holiday[],
  defaultPayday: number,
  todayIso: string = toLocalDateIso()
): ComputedPeriodsResult {
  const holidayMap = buildHolidayMap(holidays);
  const salaryCategoryIds = new Set(
    categories
      .filter((c) => c.kind === 'income' && c.isSalaryTrigger && !c.deletedAt)
      .map((c) => c.id)
  );
  // Fallback safety if user archived all salary categories
  if (salaryCategoryIds.size === 0) {
    salaryCategoryIds.add('inc_gaji');
  }

  const activeTxs = allTransactions
    .filter((t) => !t.deletedAt)
    .slice()
    .sort(compareTxChronological);

  const salaryTriggers = activeTxs.filter(
    (t) => t.type === 'income' && salaryCategoryIds.has(t.categoryId)
  );

  const periods: PaydayPeriod[] = [];
  const transactionsByPeriod = new Map<string, Transaction[]>();

  // Case 1: No Gaji recorded yet -> fallback automatic period based on adjusted 28th
  if (salaryTriggers.length === 0) {
    const startInfo = getMostRecentDefaultPaydayOnOrBefore(
      todayIso,
      defaultPayday,
      holidayMap
    );
    const nextInfo = getNextEstimatedPaydayAfter(
      startInfo.effectiveDate,
      defaultPayday,
      holidayMap
    );
    const endIso = addDaysIso(nextInfo.effectiveDate, -1);
    const totalDays = Math.max(1, diffDaysIso(startInfo.effectiveDate, nextInfo.effectiveDate));
    const elapsedDays = Math.min(
      totalDays,
      Math.max(1, diffDaysIso(startInfo.effectiveDate, todayIso) + 1)
    );
    const remainingDays = Math.max(0, diffDaysIso(todayIso, nextInfo.effectiveDate));

    const fallbackId = `period_auto_${startInfo.effectiveDate}`;
    periods.push({
      id: fallbackId,
      index: 1,
      label: `${formatShortDateId(startInfo.effectiveDate)} - ${formatShortDateId(endIso)}`,
      startDate: startInfo.effectiveDate,
      endDate: endIso,
      isActive: true,
      triggerTransactionId: null,
      nextEstimatedPayday: nextInfo.effectiveDate,
      nextPaydayAdjustedFrom: nextInfo.adjusted ? nextInfo.nominalDate : null,
      nextPaydayReason: nextInfo.reason,
      totalDays,
      elapsedDays,
      remainingDays,
    });
    transactionsByPeriod.set(fallbackId, activeTxs);
    return { periods, transactionsByPeriod, activePeriodId: fallbackId };
  }

  // Case 2: One or more Gaji transactions exist.
  // Transactions strictly before the first Gaji belong to an automatic pre-salary period.
  const firstSalary = salaryTriggers[0];
  const preSalaryTxs = activeTxs.filter(
    (t) => compareTxChronological(t, firstSalary) < 0
  );

  if (preSalaryTxs.length > 0) {
    const earliestTxDate = preSalaryTxs[0].date;
    const preStart = getMostRecentDefaultPaydayOnOrBefore(
      earliestTxDate,
      defaultPayday,
      holidayMap
    ).effectiveDate;
    const preEnd = addDaysIso(firstSalary.date, -1);
    const safeStart = preStart <= preEnd ? preStart : earliestTxDate;
    const preId = `period_pre_${safeStart}`;
    const totalDays = Math.max(1, diffDaysIso(safeStart, firstSalary.date));
    periods.push({
      id: preId,
      index: 0,
      label: `${formatShortDateId(safeStart)} - ${formatShortDateId(preEnd >= safeStart ? preEnd : safeStart)}`,
      startDate: safeStart,
      endDate: preEnd >= safeStart ? preEnd : safeStart,
      isActive: false,
      triggerTransactionId: null,
      nextEstimatedPayday: firstSalary.date,
      nextPaydayAdjustedFrom: null,
      nextPaydayReason: null,
      totalDays,
      elapsedDays: totalDays,
      remainingDays: 0,
    });
    transactionsByPeriod.set(preId, preSalaryTxs);
  }

  // Build one period per Gaji trigger transaction
  for (let i = 0; i < salaryTriggers.length; i += 1) {
    const trigger = salaryTriggers[i];
    const nextTrigger = salaryTriggers[i + 1] ?? null;
    const isActive = nextTrigger === null;

    const nextEstimate = getNextEstimatedPaydayAfter(
      trigger.date,
      defaultPayday,
      holidayMap
    );

    const endDate = nextTrigger
      ? addDaysIso(nextTrigger.date, -1) >= trigger.date
        ? addDaysIso(nextTrigger.date, -1)
        : trigger.date
      : addDaysIso(nextEstimate.effectiveDate, -1);

    const totalDays = nextTrigger
      ? Math.max(1, diffDaysIso(trigger.date, nextTrigger.date))
      : Math.max(1, diffDaysIso(trigger.date, nextEstimate.effectiveDate));

    const elapsedDays = isActive
      ? Math.min(totalDays, Math.max(1, diffDaysIso(trigger.date, todayIso) + 1))
      : totalDays;

    const remainingDays = isActive
      ? Math.max(0, diffDaysIso(todayIso, nextEstimate.effectiveDate))
      : 0;

    const periodId = `period_${trigger.id}`;
    const periodTxs = activeTxs.filter((t) => {
      const afterOrAtStart = compareTxChronological(t, trigger) >= 0;
      const beforeNext = nextTrigger ? compareTxChronological(t, nextTrigger) < 0 : true;
      return afterOrAtStart && beforeNext;
    });

    periods.push({
      id: periodId,
      index: periods.length + 1,
      label: `${formatShortDateId(trigger.date)} - ${formatShortDateId(endDate)}`,
      startDate: trigger.date,
      endDate,
      isActive,
      triggerTransactionId: trigger.id,
      nextEstimatedPayday: nextTrigger ? nextTrigger.date : nextEstimate.effectiveDate,
      nextPaydayAdjustedFrom: !nextTrigger && nextEstimate.adjusted ? nextEstimate.nominalDate : null,
      nextPaydayReason: !nextTrigger ? nextEstimate.reason : null,
      totalDays,
      elapsedDays,
      remainingDays,
    });
    transactionsByPeriod.set(periodId, periodTxs);
  }

  const activePeriod = periods.find((p) => p.isActive) ?? periods[periods.length - 1];
  return {
    periods,
    transactionsByPeriod,
    activePeriodId: activePeriod.id,
  };
}
