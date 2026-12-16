import type { Category, PeriodSummary } from '../types/finance';
import { formatRupiah, formatShortMonthId } from './date';

export interface MonthlyCategoryShare {
  categoryId: string;
  name: string;
  color: string;
  amount: number;
  sharePercent: number;
}

export interface PeriodAuditBucket {
  /** PaydayPeriod id */
  key: string;
  /** Short label for the chart strip, from the period's start month (e.g. "Nov") */
  shortLabel: string;
  /** Date range of the period (e.g. "27 Nov - 26 Des") */
  fullLabel: string;
  startDate: string;
  endDate: string;
  isActive: boolean;
  income: number;
  expense: number;
  savings: number;
  netBalance: number;
  savingsRatePercent: number;
  txCount: number;
  /** Expense change vs the previous period that had spending */
  deltaPercent: number | null;
  topCategories: MonthlyCategoryShare[];
  auditNote: string;
}

export interface PeriodAuditOverview {
  /** Oldest first, only periods with at least one transaction */
  periods: PeriodAuditBucket[];
  totalIncome: number;
  totalExpense: number;
  totalSavings: number;
  avgExpensePerPeriod: number;
  avgSavingsRatePercent: number;
  dominantCategory: MonthlyCategoryShare | null;
  highestSpendPeriod: PeriodAuditBucket | null;
  mostFrugalPeriod: PeriodAuditBucket | null;
}

/**
 * Audit per payday period (salary to salary), the same windows Ringkasan and Anggaran
 * use, so the review always tallies with the budget. Calendar months were dropped: a
 * salary paid on the 27th landed in the previous month and made the next month look
 * like a deficit.
 */
export function computePeriodAudit(
  summaries: PeriodSummary[],
  categories: Category[]
): PeriodAuditOverview {
  const catMap = new Map(categories.map((c) => [c.id, c]));
  const allCatTotals = new Map<string, number>();
  const periods: PeriodAuditBucket[] = [];
  let prevExpense: number | null = null;
  let totalIncome = 0;
  let totalExpense = 0;
  let totalSavings = 0;

  const toShares = (totals: Map<string, number>, base: number): MonthlyCategoryShare[] =>
    Array.from(totals.entries())
      .map(([categoryId, amount]) => {
        const cat = catMap.get(categoryId);
        return {
          categoryId,
          name: cat?.name ?? 'Lainnya',
          color: cat?.color ?? '#2B2E38',
          amount,
          sharePercent: base > 0 ? Math.round((amount / base) * 100) : 0,
        };
      })
      .sort((a, b) => b.amount - a.amount);

  for (const s of summaries) {
    const txs = s.transactions.filter((t) => !t.deletedAt);
    if (txs.length === 0) continue;

    const catTotals = new Map<string, number>();
    for (const t of txs) {
      if (t.type !== 'expense') continue;
      catTotals.set(t.categoryId, (catTotals.get(t.categoryId) ?? 0) + t.amount);
      allCatTotals.set(t.categoryId, (allCatTotals.get(t.categoryId) ?? 0) + t.amount);
    }

    const income = s.totalIncome;
    const expense = s.totalExpense;
    const savings = s.totalSavings;
    totalIncome += income;
    totalExpense += expense;
    totalSavings += savings;

    const topCategories = toShares(catTotals, expense);
    const savingsRatePercent = income > 0 ? (savings / income) * 100 : 0;
    const deltaPercent =
      expense > 0 && prevExpense && prevExpense > 0
        ? ((expense - prevExpense) / prevExpense) * 100
        : null;
    if (expense > 0) prevExpense = expense;

    const parts: string[] = [];
    const dom = topCategories[0];
    if (dom) {
      parts.push(
        `${dom.name} mendominasi ${dom.sharePercent}% pengeluaran (${formatRupiah(dom.amount, true)}).`
      );
    }
    if (deltaPercent !== null) {
      const rounded = Math.abs(Math.round(deltaPercent));
      if (deltaPercent >= 10) parts.push(`Total belanja naik ${rounded}% dibanding periode sebelumnya.`);
      else if (deltaPercent <= -10) parts.push(`Lebih hemat ${rounded}% dibanding periode sebelumnya.`);
      else parts.push('Ritme pengeluaran stabil dibanding periode lalu.');
    }
    if (income > 0) {
      parts.push(`Tabungan tersimpan ${savingsRatePercent.toFixed(0)}% dari pemasukan.`);
    }
    if (s.period.isActive) {
      parts.push(`Periode masih berjalan, ${s.period.remainingDays} hari lagi.`);
    }

    periods.push({
      key: s.period.id,
      shortLabel: formatShortMonthId(Number(s.period.startDate.slice(5, 7)) - 1),
      fullLabel: s.period.label,
      startDate: s.period.startDate,
      endDate: s.period.endDate,
      isActive: s.period.isActive,
      income,
      expense,
      savings,
      // Includes carried-over money, which is not income but is still there to spend
      netBalance: s.remainingBalance,
      savingsRatePercent,
      txCount: txs.length,
      deltaPercent,
      topCategories,
      auditNote: parts.join(' '),
    });
  }

  const withExpense = periods.filter((p) => p.expense > 0);
  // A running period is not finished, so it never counts as the cheapest
  const finished = withExpense.filter((p) => !p.isActive);

  return {
    periods,
    totalIncome,
    totalExpense,
    totalSavings,
    avgExpensePerPeriod: finished.length > 0
      ? Math.round(finished.reduce((s, p) => s + p.expense, 0) / finished.length)
      : withExpense.length > 0
        ? Math.round(totalExpense / withExpense.length)
        : 0,
    avgSavingsRatePercent: totalIncome > 0 ? (totalSavings / totalIncome) * 100 : 0,
    dominantCategory: toShares(allCatTotals, totalExpense)[0] ?? null,
    highestSpendPeriod: withExpense.length > 0
      ? withExpense.reduce((best, cur) => (cur.expense > best.expense ? cur : best))
      : null,
    mostFrugalPeriod: finished.length > 1
      ? finished.reduce((best, cur) => (cur.expense < best.expense ? cur : best))
      : null,
  };
}
