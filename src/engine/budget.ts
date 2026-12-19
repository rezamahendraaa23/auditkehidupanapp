import type {
  AppSettings,
  BudgetStatus,
  Category,
  CategoryBudgetProgress,
  PaydayPeriod,
  PeriodSummary,
  Transaction,
} from '../types/finance';
import { toLocalDateIso } from './date';
import { excludedIncomeCategoryIds, salaryTriggerCategoryIds } from './periodClose';

export function resolveCategoryLimit(
  category: Category,
  totalIncome: number,
  salaryIncome: number
): number | null {
  if (category.budgetType === 'unlimited') return null;
  if (category.budgetType === 'fixed') return Math.max(0, Math.round(category.budgetValue));
  const baseIncome =
    category.percentageBase === 'salary_only' ? salaryIncome : totalIncome;
  return Math.max(0, Math.round((baseIncome * category.budgetValue) / 100));
}

export function resolveBudgetStatus(
  spent: number,
  limit: number | null
): { status: BudgetStatus; percentUsed: number | null } {
  if (limit === null) {
    return { status: 'unlimited', percentUsed: null };
  }
  if (limit === 0) {
    return {
      status: spent > 0 ? 'exceeded' : 'safe',
      percentUsed: spent > 0 ? 100 : 0,
    };
  }
  const pct = (spent / limit) * 100;
  if (spent > limit) return { status: 'exceeded', percentUsed: pct };
  if (pct >= 80) return { status: 'warning', percentUsed: pct };
  return { status: 'safe', percentUsed: pct };
}

export function computePeriodSummary(
  period: PaydayPeriod,
  periodTransactions: Transaction[],
  previousPeriodTransactions: Transaction[],
  categories: Category[],
  settings: AppSettings,
  todayIso: string = toLocalDateIso(),
  /**
   * One family member's book: transfers to them add to their balance and transfers from
   * them take away. Without it (Pribadi, the whole family) transfers change nothing.
   */
  viewMemberId?: string
): PeriodSummary {
  const salaryCategoryIds = salaryTriggerCategoryIds(categories);
  const excludedIncomeIds = excludedIncomeCategoryIds(categories);

  let totalIncome = 0;
  let salaryIncome = 0;
  let adjustmentIncome = 0;
  let totalExpense = 0;
  let totalSavings = 0;
  let transferIn = 0;
  let transferOut = 0;

  const spentByCategory = new Map<string, number>();
  const spentTodayByCategory = new Map<string, number>();
  const countByCategory = new Map<string, number>();

  for (const tx of periodTransactions) {
    if (tx.deletedAt) continue;
    if (tx.type === 'income' && excludedIncomeIds.has(tx.categoryId)) {
      adjustmentIncome += tx.amount;
    } else if (tx.type === 'income') {
      totalIncome += tx.amount;
      if (salaryCategoryIds.has(tx.categoryId)) {
        salaryIncome += tx.amount;
      }
    } else if (tx.type === 'expense') {
      totalExpense += tx.amount;
      spentByCategory.set(
        tx.categoryId,
        (spentByCategory.get(tx.categoryId) ?? 0) + tx.amount
      );
      if (period.isActive && tx.date === todayIso) {
        spentTodayByCategory.set(
          tx.categoryId,
          (spentTodayByCategory.get(tx.categoryId) ?? 0) + tx.amount
        );
      }
      countByCategory.set(
        tx.categoryId,
        (countByCategory.get(tx.categoryId) ?? 0) + 1
      );
    } else if (tx.type === 'saving') {
      totalSavings += tx.amount;
    } else if (tx.type === 'transfer' && viewMemberId && tx.memberId !== tx.toMemberId) {
      if (tx.toMemberId === viewMemberId) transferIn += tx.amount;
      else if (tx.memberId === viewMemberId) transferOut += tx.amount;
    }
  }

  const prevSpentByCategory = new Map<string, number>();
  for (const tx of previousPeriodTransactions) {
    if (tx.deletedAt || tx.type !== 'expense') continue;
    prevSpentByCategory.set(
      tx.categoryId,
      (prevSpentByCategory.get(tx.categoryId) ?? 0) + tx.amount
    );
  }

  const extraIncome = Math.max(0, totalIncome - salaryIncome);
  const remainingBalance =
    totalIncome + adjustmentIncome + transferIn - transferOut - totalExpense - totalSavings;
  const expenseRatioPercent = totalIncome > 0 ? (totalExpense / totalIncome) * 100 : 0;

  const savingsBase =
    settings.savingsTargetBase === 'salary_only' ? salaryIncome : totalIncome;
  const savingsRatePercent = savingsBase > 0 ? (totalSavings / savingsBase) * 100 : 0;
  const savingsTargetAmount = Math.round(
    (savingsBase * settings.savingsTargetPercent) / 100
  );
  const savingsGapAmount = Math.max(0, savingsTargetAmount - totalSavings);

  const expenseCategories = categories
    .filter((c) => c.kind === 'expense' && !c.deletedAt)
    .slice()
    .sort((a, b) => a.sortOrder - b.sortOrder);

  let totalPlannedBudget = 0;

  const categoryProgress: CategoryBudgetProgress[] = expenseCategories.map((cat) => {
    const spent = spentByCategory.get(cat.id) ?? 0;
    const limit = resolveCategoryLimit(cat, totalIncome, salaryIncome);
    if (limit !== null) totalPlannedBudget += limit;

    const remaining = limit !== null ? limit - spent : null;
    const { status, percentUsed } = resolveBudgetStatus(spent, limit);
    const previousSpent = prevSpentByCategory.get(cat.id) ?? 0;
    const deltaAmount = spent - previousSpent;
    const deltaPercent =
      previousSpent > 0 ? ((spent - previousSpent) / previousSpent) * 100 : null;

    const spentToday = spentTodayByCategory.get(cat.id) ?? 0;
    let dailyBudgetLimit: number | null = null;
    let dailyBudgetRemaining: number | null = null;
    if (cat.showDailyAllowance && limit !== null) {
      if (period.isActive) {
        const daysLeft = Math.max(1, period.remainingDays);
        const remainingBeforeToday = limit - (spent - spentToday);
        dailyBudgetLimit =
          remainingBeforeToday > 0 ? Math.floor(remainingBeforeToday / daysLeft) : 0;
        dailyBudgetRemaining =
          remainingBeforeToday > 0
            ? dailyBudgetLimit - spentToday
            : remainingBeforeToday - spentToday;
      } else {
        dailyBudgetLimit = Math.round(limit / Math.max(1, period.totalDays));
        dailyBudgetRemaining = null;
      }
    }

    return {
      category: cat,
      spent,
      limit,
      remaining,
      percentUsed,
      status,
      transactionCount: countByCategory.get(cat.id) ?? 0,
      previousSpent,
      deltaAmount,
      deltaPercent,
      spentToday,
      dailyBudgetLimit,
      dailyBudgetRemaining,
    };
  });

  // Safe spend base: prefer remaining cash after planned savings target when income exists;
  // otherwise fall back to planned fixed budgets if user hasn't recorded salary yet.
  // Carried-over money is spendable even though it is not income, and so is money another
  // family member moved over (money moved away is not).
  // Without income, only money actually held counts: a member who gave money away must not
  // fall back to the whole family's planned budget.
  const otherMoney = adjustmentIncome + transferIn - transferOut;
  const holdsOtherMoney = adjustmentIncome > 0 || transferIn > 0 || transferOut > 0;
  const spendableCap =
    totalIncome > 0
      ? Math.max(0, totalIncome + otherMoney - Math.max(totalSavings, savingsTargetAmount))
      : holdsOtherMoney
        ? Math.max(0, otherMoney - totalSavings)
        : totalPlannedBudget;

  const remainingSpendable = Math.max(0, spendableCap - totalExpense);
  const daysLeftForSpend = Math.max(1, period.remainingDays);
  const dailySafeSpend = Math.round(remainingSpendable / daysLeftForSpend);
  const dailyAverageSpend = Math.round(totalExpense / Math.max(1, period.elapsedDays));
  const idealDailySpend = Math.round(spendableCap / Math.max(1, period.totalDays));

  const timeProgress = period.elapsedDays / Math.max(1, period.totalDays);
  const spendProgress = spendableCap > 0 ? totalExpense / spendableCap : 0;
  const pacingRatio = timeProgress > 0 ? spendProgress / timeProgress : 0;

  let pacingStatus: 'hemat' | 'sesuai' | 'cepat' = 'sesuai';
  if (spendableCap === 0 && totalExpense === 0) {
    pacingStatus = 'sesuai';
  } else if (pacingRatio > 1.12 || totalExpense > spendableCap) {
    pacingStatus = 'cepat';
  } else if (pacingRatio < 0.85) {
    pacingStatus = 'hemat';
  }

  return {
    period,
    totalIncome,
    salaryIncome,
    extraIncome,
    adjustmentIncome,
    totalExpense,
    totalSavings,
    transferIn,
    transferOut,
    remainingBalance,
    expenseRatioPercent,
    savingsRatePercent,
    savingsTargetAmount,
    savingsGapAmount,
    totalPlannedBudget,
    dailySafeSpend,
    dailyAverageSpend,
    idealDailySpend,
    pacingRatio,
    pacingStatus,
    categories: categoryProgress,
    transactions: periodTransactions,
  };
}
