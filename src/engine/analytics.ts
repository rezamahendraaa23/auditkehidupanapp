import type {
  PeriodSummary,
  RecurringBill,
  SavingsGoal,
  Transaction,
} from '../types/finance';
import { addDaysIso, diffDaysIso, parseIsoDate } from './date';

export interface CumulativePoint {
  dayIndex: number;
  date: string;
  currentCumulative: number | null;
  previousCumulative: number | null;
}

// Builds day-by-day cumulative spending curve comparing current period vs previous period.
export function buildCumulativeComparisonCurve(
  current: PeriodSummary,
  previous: PeriodSummary | null
): CumulativePoint[] {
  const maxDays = Math.max(
    current.period.totalDays,
    previous ? previous.period.totalDays : 0,
    1
  );

  const currentDaily = new Map<number, number>();
  for (const tx of current.transactions) {
    if (tx.deletedAt || tx.type !== 'expense') continue;
    const idx = Math.max(0, diffDaysIso(current.period.startDate, tx.date));
    currentDaily.set(idx, (currentDaily.get(idx) ?? 0) + tx.amount);
  }

  const previousDaily = new Map<number, number>();
  if (previous) {
    for (const tx of previous.transactions) {
      if (tx.deletedAt || tx.type !== 'expense') continue;
      const idx = Math.max(0, diffDaysIso(previous.period.startDate, tx.date));
      previousDaily.set(idx, (previousDaily.get(idx) ?? 0) + tx.amount);
    }
  }

  const points: CumulativePoint[] = [];
  let runCurrent = 0;
  let runPrevious = 0;
  const elapsedCutoff = current.period.isActive
    ? current.period.elapsedDays
    : current.period.totalDays;

  for (let d = 0; d < maxDays; d += 1) {
    const hasCurrent = d < elapsedCutoff;
    if (hasCurrent) {
      runCurrent += currentDaily.get(d) ?? 0;
    }
    const hasPrev = previous !== null && d < previous.period.totalDays;
    if (hasPrev) {
      runPrevious += previousDaily.get(d) ?? 0;
    }

    points.push({
      dayIndex: d + 1,
      date: addDaysIso(current.period.startDate, d),
      currentCumulative: hasCurrent ? runCurrent : null,
      previousCumulative: hasPrev ? runPrevious : null,
    });
  }

  return points;
}

// Compares spending in the same elapsed window (e.g. first 9 days vs first 9 days of previous period).
export function computeSameWindowDelta(
  current: PeriodSummary,
  previous: PeriodSummary | null
): {
  currentWindowSpent: number;
  previousWindowSpent: number;
  deltaAmount: number;
  deltaPercent: number | null;
  windowDays: number;
} {
  const windowDays = current.period.isActive
    ? current.period.elapsedDays
    : current.period.totalDays;

  let currentWindowSpent = 0;
  for (const tx of current.transactions) {
    if (tx.deletedAt || tx.type !== 'expense') continue;
    const dayIdx = diffDaysIso(current.period.startDate, tx.date) + 1;
    if (dayIdx >= 1 && dayIdx <= windowDays) {
      currentWindowSpent += tx.amount;
    }
  }

  let previousWindowSpent = 0;
  if (previous) {
    for (const tx of previous.transactions) {
      if (tx.deletedAt || tx.type !== 'expense') continue;
      const dayIdx = diffDaysIso(previous.period.startDate, tx.date) + 1;
      if (dayIdx >= 1 && dayIdx <= windowDays) {
        previousWindowSpent += tx.amount;
      }
    }
  }

  const deltaAmount = currentWindowSpent - previousWindowSpent;
  const deltaPercent =
    previous && previousWindowSpent > 0
      ? (deltaAmount / previousWindowSpent) * 100
      : null;

  return {
    currentWindowSpent,
    previousWindowSpent,
    deltaAmount,
    deltaPercent,
    windowDays,
  };
}

export interface DailySpendingMapEntry {
  date: string;
  expenseTotal: number;
  incomeTotal: number;
  savingTotal: number;
  transactions: Transaction[];
}

export function buildDailySpendingMap(
  transactions: Transaction[]
): Map<string, DailySpendingMapEntry> {
  const map = new Map<string, DailySpendingMapEntry>();
  for (const tx of transactions) {
    if (tx.deletedAt) continue;
    let entry = map.get(tx.date);
    if (!entry) {
      entry = {
        date: tx.date,
        expenseTotal: 0,
        incomeTotal: 0,
        savingTotal: 0,
        transactions: [],
      };
      map.set(tx.date, entry);
    }
    if (tx.type === 'expense') entry.expenseTotal += tx.amount;
    if (tx.type === 'income') entry.incomeTotal += tx.amount;
    if (tx.type === 'saving') entry.savingTotal += tx.amount;
    entry.transactions.push(tx);
  }
  return map;
}

export interface GoalProgress {
  goal: SavingsGoal;
  totalSaved: number;
  periodAdded: number;
  remaining: number;
  percent: number;
}

export function computeGoalsProgress(
  goals: SavingsGoal[],
  allTransactions: Transaction[],
  activePeriodTransactions: Transaction[]
): GoalProgress[] {
  const allByGoal = new Map<string, number>();
  for (const tx of allTransactions) {
    if (tx.deletedAt || tx.type !== 'saving' || !tx.goalId) continue;
    allByGoal.set(tx.goalId, (allByGoal.get(tx.goalId) ?? 0) + tx.amount);
  }

  const periodByGoal = new Map<string, number>();
  for (const tx of activePeriodTransactions) {
    if (tx.deletedAt || tx.type !== 'saving' || !tx.goalId) continue;
    periodByGoal.set(tx.goalId, (periodByGoal.get(tx.goalId) ?? 0) + tx.amount);
  }

  return goals
    .filter((g) => !g.deletedAt)
    .map((goal) => {
      const totalSaved = Math.max(0, goal.initialSaved) + (allByGoal.get(goal.id) ?? 0);
      const periodAdded = periodByGoal.get(goal.id) ?? 0;
      const remaining = Math.max(0, goal.targetAmount - totalSaved);
      const percent =
        goal.targetAmount > 0 ? Math.min(100, (totalSaved / goal.targetAmount) * 100) : 0;
      return {
        goal,
        totalSaved,
        periodAdded,
        remaining,
        percent,
      };
    });
}

export interface BillPeriodStatus {
  bill: RecurringBill;
  isPaid: boolean;
  paidTransactionId: string | null;
  dueDate: string;
  daysUntilDue: number;
}

export function resolveBillDueDateInPeriod(
  dueDay: number,
  periodStartIso: string,
  periodEndIso: string
): string {
  const startDt = parseIsoDate(periodStartIso);
  const endDt = parseIsoDate(periodEndIso);

  const clampInMonth = (year: number, month: number): string => {
    const lastDay = new Date(year, month + 1, 0).getDate();
    const d = Math.min(Math.max(1, dueDay), lastDay);
    return `${year}-${String(month + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  };

  const candStart = clampInMonth(startDt.getFullYear(), startDt.getMonth());
  if (candStart >= periodStartIso && candStart <= periodEndIso) return candStart;

  const candEnd = clampInMonth(endDt.getFullYear(), endDt.getMonth());
  if (candEnd >= periodStartIso && candEnd <= periodEndIso) return candEnd;

  return candEnd;
}

/** Note used on transactions the "Bayar" button creates itself */
export function billPaymentNote(billName: string): string {
  return `Tagihan: ${billName}`;
}

/**
 * An expense already logged by hand for this bill in the period: same amount, and the
 * same category or a note mentioning the bill name. Marking the bill paid links this
 * transaction instead of logging the payment a second time.
 */
export function findExistingBillPayment(
  bill: RecurringBill,
  periodTransactions: Transaction[]
): Transaction | null {
  const billName = bill.name.trim().toLowerCase();
  const candidates = periodTransactions.filter(
    (t) =>
      !t.deletedAt &&
      t.type === 'expense' &&
      !t.billId &&
      t.amount === bill.amount &&
      (t.categoryId === bill.categoryId ||
        (billName.length > 0 && t.note.toLowerCase().includes(billName)))
  );
  if (candidates.length === 0) return null;
  // Prefer a note match, then the most recent entry
  return candidates.sort((a, b) => {
    const aNote = billName && a.note.toLowerCase().includes(billName) ? 1 : 0;
    const bNote = billName && b.note.toLowerCase().includes(billName) ? 1 : 0;
    if (aNote !== bNote) return bNote - aNote;
    return (b.date + b.createdAt).localeCompare(a.date + a.createdAt);
  })[0];
}

export function computeBillsForPeriod(
  bills: RecurringBill[],
  periodId: string,
  periodStartIso: string,
  periodEndIso: string,
  periodTransactions: Transaction[],
  todayIso: string
): BillPeriodStatus[] {
  const paidByBill = new Map<string, string>();
  for (const tx of periodTransactions) {
    if (tx.deletedAt || tx.type !== 'expense' || !tx.billId) continue;
    if (tx.billPeriodId === periodId || tx.billPeriodId === null) {
      paidByBill.set(tx.billId, tx.id);
    }
  }

  return bills
    .filter((b) => !b.deletedAt && b.active)
    .map((bill) => {
      const paidTxId = paidByBill.get(bill.id) ?? null;
      const dueDate = resolveBillDueDateInPeriod(
        bill.dueDay,
        periodStartIso,
        periodEndIso
      );
      const daysUntilDue = diffDaysIso(todayIso, dueDate);
      return {
        bill,
        isPaid: paidTxId !== null,
        paidTransactionId: paidTxId,
        dueDate,
        daysUntilDue,
      };
    })
    .sort((a, b) => {
      if (a.isPaid !== b.isPaid) return a.isPaid ? 1 : -1;
      return a.daysUntilDue - b.daysUntilDue;
    });
}
