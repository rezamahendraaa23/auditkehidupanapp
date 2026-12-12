import type { Category, Transaction } from '../types/finance';
import { formatMonthYearId, formatRupiah, formatShortMonthId } from './date';

export interface MonthlyCategoryShare {
  categoryId: string;
  name: string;
  color: string;
  amount: number;
  sharePercent: number;
}

export interface MonthlyAuditBucket {
  monthKey: string; // YYYY-MM
  year: number;
  monthIndex: number; // 0-11
  shortLabel: string; // Jan..Des
  fullLabel: string; // Desember 2026
  income: number;
  expense: number;
  savings: number;
  netBalance: number;
  savingsRatePercent: number;
  txCount: number;
  momExpenseDeltaPercent: number | null;
  topCategories: MonthlyCategoryShare[];
  auditNote: string;
}

export interface YearlyAuditOverview {
  year: number;
  availableYears: number[];
  months: MonthlyAuditBucket[]; // all 12 months Jan..Des
  activeMonths: MonthlyAuditBucket[]; // months with txCount > 0 (newest first)
  totalIncome: number;
  totalExpense: number;
  totalSavings: number;
  avgMonthlyExpense: number;
  avgSavingsRatePercent: number;
  dominantCategory: MonthlyCategoryShare | null;
  highestSpendMonth: MonthlyAuditBucket | null;
  mostFrugalMonth: MonthlyAuditBucket | null;
}

export function computeYearlyMonthlyAudit(
  transactions: Transaction[],
  categories: Category[],
  selectedYear: number
): YearlyAuditOverview {
  const activeTxs = transactions.filter((t) => !t.deletedAt);
  const catMap = new Map(categories.map((c) => [c.id, c]));

  const yearSet = new Set<number>([selectedYear]);
  for (const tx of activeTxs) {
    const yr = Number(tx.date.slice(0, 4));
    if (yr >= 2000 && yr <= 2100) yearSet.add(yr);
  }
  const availableYears = Array.from(yearSet).sort((a, b) => b - a);

  // Build 12 month slots for selectedYear
  const monthTxMap = new Map<string, Transaction[]>();
  const yearCatTotals = new Map<string, number>();

  for (const tx of activeTxs) {
    if (Number(tx.date.slice(0, 4)) !== selectedYear) continue;
    const mk = tx.date.slice(0, 7);
    const list = monthTxMap.get(mk) ?? [];
    list.push(tx);
    monthTxMap.set(mk, list);
  }

  const months: MonthlyAuditBucket[] = [];
  let prevRecordedExpense: number | null = null;
  let totalIncome = 0;
  let totalExpense = 0;
  let totalSavings = 0;

  for (let m = 0; m < 12; m += 1) {
    const monthKey = `${selectedYear}-${String(m + 1).padStart(2, '0')}`;
    const list = monthTxMap.get(monthKey) ?? [];

    let income = 0;
    let expense = 0;
    let savings = 0;
    const catTotals = new Map<string, number>();

    for (const tx of list) {
      if (tx.type === 'income') {
        income += tx.amount;
      } else if (tx.type === 'expense') {
        expense += tx.amount;
        catTotals.set(tx.categoryId, (catTotals.get(tx.categoryId) ?? 0) + tx.amount);
        yearCatTotals.set(
          tx.categoryId,
          (yearCatTotals.get(tx.categoryId) ?? 0) + tx.amount
        );
      } else if (tx.type === 'saving') {
        savings += tx.amount;
      }
    }

    totalIncome += income;
    totalExpense += expense;
    totalSavings += savings;

    const topCategories: MonthlyCategoryShare[] = Array.from(catTotals.entries())
      .map(([categoryId, amount]) => {
        const cat = catMap.get(categoryId);
        return {
          categoryId,
          name: cat?.name ?? 'Lainnya',
          color: cat?.color ?? '#2B2E38',
          amount,
          sharePercent: expense > 0 ? Math.round((amount / expense) * 100) : 0,
        };
      })
      .sort((a, b) => b.amount - a.amount);

    const savingsRatePercent = income > 0 ? (savings / income) * 100 : 0;
    const momExpenseDeltaPercent =
      expense > 0 && prevRecordedExpense && prevRecordedExpense > 0
        ? ((expense - prevRecordedExpense) / prevRecordedExpense) * 100
        : null;

    if (expense > 0) {
      prevRecordedExpense = expense;
    }

    const dom = topCategories[0];
    let auditNote = 'Belum ada catatan transaksi di bulan ini.';
    if (list.length > 0) {
      const parts: string[] = [];
      if (dom) {
        parts.push(
          `${dom.name} mendominasi ${dom.sharePercent}% pengeluaran (${formatRupiah(dom.amount, true)}).`
        );
      }
      if (momExpenseDeltaPercent !== null) {
        const rounded = Math.abs(Math.round(momExpenseDeltaPercent));
        if (momExpenseDeltaPercent >= 10) {
          parts.push(`Total belanja naik ${rounded}% dibanding bulan sebelumnya.`);
        } else if (momExpenseDeltaPercent <= -10) {
          parts.push(`Lebih hemat ${rounded}% dibanding bulan sebelumnya.`);
        } else {
          parts.push('Ritme pengeluaran stabil dibanding bulan lalu.');
        }
      }
      if (income > 0) {
        parts.push(
          `Tabungan tersimpan ${savingsRatePercent.toFixed(0)}% dari pemasukan.`
        );
      }
      auditNote = parts.join(' ');
    }

    months.push({
      monthKey,
      year: selectedYear,
      monthIndex: m,
      shortLabel: formatShortMonthId(m),
      fullLabel: formatMonthYearId(selectedYear, m),
      income,
      expense,
      savings,
      netBalance: income - expense - savings,
      savingsRatePercent,
      txCount: list.length,
      momExpenseDeltaPercent,
      topCategories,
      auditNote,
    });
  }

  const activeMonths = months
    .filter((m) => m.txCount > 0)
    .slice()
    .reverse();

  const expenseMonths = months.filter((m) => m.expense > 0);
  const avgMonthlyExpense =
    expenseMonths.length > 0
      ? Math.round(totalExpense / expenseMonths.length)
      : 0;
  const avgSavingsRatePercent =
    totalIncome > 0 ? (totalSavings / totalIncome) * 100 : 0;

  const sortedYearCats: MonthlyCategoryShare[] = Array.from(yearCatTotals.entries())
    .map(([categoryId, amount]) => {
      const cat = catMap.get(categoryId);
      return {
        categoryId,
        name: cat?.name ?? 'Lainnya',
        color: cat?.color ?? '#2B2E38',
        amount,
        sharePercent: totalExpense > 0 ? Math.round((amount / totalExpense) * 100) : 0,
      };
    })
    .sort((a, b) => b.amount - a.amount);

  const highestSpendMonth =
    expenseMonths.length > 0
      ? expenseMonths.reduce((best, cur) =>
          cur.expense > best.expense ? cur : best
        )
      : null;

  const mostFrugalMonth =
    expenseMonths.length > 1
      ? expenseMonths.reduce((best, cur) =>
          cur.expense < best.expense ? cur : best
        )
      : null;

  return {
    year: selectedYear,
    availableYears,
    months,
    activeMonths,
    totalIncome,
    totalExpense,
    totalSavings,
    avgMonthlyExpense,
    avgSavingsRatePercent,
    dominantCategory: sortedYearCats[0] ?? null,
    highestSpendMonth,
    mostFrugalMonth,
  };
}
