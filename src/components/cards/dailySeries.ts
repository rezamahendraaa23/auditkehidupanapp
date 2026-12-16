import type { PeriodSummary } from '../../types/finance';
import { diffDaysIso } from '../../engine/date';

export interface DailySeries {
  /** Expense per day of the period, index 0 = first day */
  values: number[];
  /** Days that have happened (today included); later days are still to come */
  elapsed: number;
}

/** What was spent on each day of the pay period, optionally for one category only */
export function dailyExpenseSeries(summary: PeriodSummary, categoryId?: string): DailySeries {
  const total = Math.max(1, summary.period.totalDays);
  const values = new Array<number>(total).fill(0);
  for (const tx of summary.transactions) {
    if (tx.deletedAt || tx.type !== 'expense') continue;
    if (categoryId && tx.categoryId !== categoryId) continue;
    const i = diffDaysIso(summary.period.startDate, tx.date);
    if (i >= 0 && i < total) values[i] += tx.amount;
  }
  const elapsed = summary.period.isActive
    ? Math.max(1, Math.min(total, summary.period.elapsedDays))
    : total;
  return { values, elapsed };
}

/** Category colours are toned down toward the muted text colour, so only status colour shouts */
export const mutedColor = (color: string) => `color-mix(in srgb, ${color} 62%, var(--text-muted))`;

const DAY_NAMES = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];
export const dayNameId = (d: Date) => DAY_NAMES[d.getDay()];
