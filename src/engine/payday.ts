import type {
  Category,
  Holiday,
  PaydayHolidayPolicy,
  PaydayPeriod,
  Transaction,
} from '../types/finance';
import {
  addDaysIso,
  daysInMonth,
  diffDaysIso,
  formatShortDateId,
  parseIsoDate,
  toLocalDateIso,
} from './date';
import { salaryTriggerCategoryIds } from './periodClose';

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

// Resolves payday for a given year/month using the user's chosen holiday policy:
// previous_workday (default), next_workday, or exact (no shift).
export function getAdjustedPaydayForMonth(
  year: number,
  monthIndexZeroBased: number,
  defaultPayday: number,
  holidayMap: Map<string, string>,
  policy: PaydayHolidayPolicy = 'previous_workday'
): AdjustedPaydayResult {
  const clampedDay = Math.min(
    Math.max(1, Math.floor(defaultPayday)),
    daysInMonth(year, monthIndexZeroBased)
  );
  const nominalDate = `${year}-${String(monthIndexZeroBased + 1).padStart(2, '0')}-${String(clampedDay).padStart(2, '0')}`;

  if (policy === 'exact') {
    return {
      nominalDate,
      effectiveDate: nominalDate,
      adjusted: false,
      reason: null,
    };
  }

  const step = policy === 'next_workday' ? 1 : -1;
  let current = nominalDate;
  const reasons: string[] = [];

  for (let i = 0; i < 15; i += 1) {
    const dt = parseIsoDate(current);
    const dow = dt.getDay();
    const holidayName = holidayMap.get(current);

    if (dow === 0) {
      reasons.push('Minggu');
      current = addDaysIso(current, step);
      continue;
    }
    if (dow === 6) {
      reasons.push('Sabtu');
      current = addDaysIso(current, step);
      continue;
    }
    if (holidayName) {
      reasons.push(holidayName);
      current = addDaysIso(current, step);
      continue;
    }
    break;
  }

  const adjusted = current !== nominalDate;
  const uniqueReasons = Array.from(new Set(reasons));
  const verb = policy === 'next_workday' ? 'Dimajukan' : 'Dimundurkan';
  return {
    nominalDate,
    effectiveDate: current,
    adjusted,
    reason: adjusted
      ? `${verb} dari tgl ${clampedDay} (${uniqueReasons.join(', ')})`
      : null,
  };
}

export function getNextEstimatedPaydayAfter(
  startDateIso: string,
  defaultPayday: number,
  holidayMap: Map<string, string>,
  policy: PaydayHolidayPolicy = 'previous_workday'
): AdjustedPaydayResult {
  const startDt = parseIsoDate(startDateIso);
  let year = startDt.getFullYear();
  let month = startDt.getMonth();

  for (let step = 0; step < 3; step += 1) {
    const candidate = getAdjustedPaydayForMonth(
      year,
      month,
      defaultPayday,
      holidayMap,
      policy
    );
    if (diffDaysIso(startDateIso, candidate.effectiveDate) >= 14) {
      return candidate;
    }
    month += 1;
    if (month > 11) {
      month = 0;
      year += 1;
    }
  }

  return getAdjustedPaydayForMonth(year, month, defaultPayday, holidayMap, policy);
}

export function getMostRecentDefaultPaydayOnOrBefore(
  referenceDateIso: string,
  defaultPayday: number,
  holidayMap: Map<string, string>,
  policy: PaydayHolidayPolicy = 'previous_workday'
): AdjustedPaydayResult {
  const refDt = parseIsoDate(referenceDateIso);
  const currentMonth = getAdjustedPaydayForMonth(
    refDt.getFullYear(),
    refDt.getMonth(),
    defaultPayday,
    holidayMap,
    policy
  );
  if (currentMonth.effectiveDate <= referenceDateIso) {
    return currentMonth;
  }
  const prevMonthDate = new Date(refDt.getFullYear(), refDt.getMonth() - 1, 1);
  return getAdjustedPaydayForMonth(
    prevMonthDate.getFullYear(),
    prevMonthDate.getMonth(),
    defaultPayday,
    holidayMap,
    policy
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

export function computePaydayPeriods(
  allTransactions: Transaction[],
  categories: Category[],
  holidays: Holiday[],
  defaultPayday: number,
  todayIso: string = toLocalDateIso(),
  policy: PaydayHolidayPolicy = 'previous_workday',
  /** Family books only: which salaries may start a period (default: every salary) */
  isTrigger?: (tx: Transaction) => boolean
): ComputedPeriodsResult {
  const holidayMap = buildHolidayMap(holidays);
  // Carry-over and balance corrections are never salary, so they never start a period
  const salaryCategoryIds = salaryTriggerCategoryIds(categories);

  const activeTxs = allTransactions
    .filter((t) => !t.deletedAt)
    .slice()
    .sort(compareTxChronological);

  const salaryTriggers = activeTxs.filter(
    (t) =>
      t.type === 'income' &&
      salaryCategoryIds.has(t.categoryId) &&
      (!isTrigger || isTrigger(t))
  );

  const periods: PaydayPeriod[] = [];
  const transactionsByPeriod = new Map<string, Transaction[]>();

  if (salaryTriggers.length === 0) {
    const startInfo = getMostRecentDefaultPaydayOnOrBefore(
      todayIso,
      defaultPayday,
      holidayMap,
      policy
    );
    const nextInfo = getNextEstimatedPaydayAfter(
      startInfo.effectiveDate,
      defaultPayday,
      holidayMap,
      policy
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

  const firstSalary = salaryTriggers[0];
  const preSalaryTxs = activeTxs.filter(
    (t) => compareTxChronological(t, firstSalary) < 0
  );

  if (preSalaryTxs.length > 0) {
    const earliestTxDate = preSalaryTxs[0].date;
    const preStart = getMostRecentDefaultPaydayOnOrBefore(
      earliestTxDate,
      defaultPayday,
      holidayMap,
      policy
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

  for (let i = 0; i < salaryTriggers.length; i += 1) {
    const trigger = salaryTriggers[i];
    const nextTrigger = salaryTriggers[i + 1] ?? null;
    const isActive = nextTrigger === null;

    const nextEstimate = getNextEstimatedPaydayAfter(
      trigger.date,
      defaultPayday,
      holidayMap,
      policy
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
      nextPaydayAdjustedFrom:
        !nextTrigger && nextEstimate.adjusted ? nextEstimate.nominalDate : null,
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
