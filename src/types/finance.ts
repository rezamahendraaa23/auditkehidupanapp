export type TransactionType = 'expense' | 'income' | 'saving';

export type BudgetType = 'percentage' | 'fixed' | 'unlimited';

export type PercentageBase = 'all_income' | 'salary_only';

export type BudgetStatus = 'safe' | 'warning' | 'exceeded' | 'unlimited';

export type IconName =
  | 'summary'
  | 'wallet-budget'
  | 'calendar'
  | 'history'
  | 'settings'
  | 'plus'
  | 'food'
  | 'charity'
  | 'snack'
  | 'transport'
  | 'bill'
  | 'home'
  | 'health'
  | 'shopping'
  | 'subscription'
  | 'salary'
  | 'bonus'
  | 'freelance'
  | 'saving'
  | 'target'
  | 'shield'
  | 'plane'
  | 'spark'
  | 'other';

export interface Transaction {
  id: string;
  type: TransactionType;
  amount: number;
  date: string;
  categoryId: string;
  goalId: string | null;
  billId: string | null;
  billPeriodId: string | null;
  note: string;
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
}

export interface Category {
  id: string;
  kind: 'expense' | 'income';
  name: string;
  icon: IconName;
  color: string;
  budgetType: BudgetType;
  budgetValue: number;
  percentageBase: PercentageBase;
  isSalaryTrigger: boolean;
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
}

export interface SavingsGoal {
  id: string;
  name: string;
  targetAmount: number;
  initialSaved: number;
  targetDate: string | null;
  color: string;
  icon: IconName;
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
}

export interface RecurringBill {
  id: string;
  name: string;
  amount: number;
  dueDay: number;
  categoryId: string;
  color: string;
  icon: IconName;
  active: boolean;
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
}

export interface Holiday {
  date: string;
  name: string;
  isCustom: boolean;
  deletedAt: string | null;
}

export interface AppSettings {
  theme: 'dark' | 'light';
  privacyHidden: boolean;
  defaultPayday: number;
  savingsTargetPercent: number;
  savingsTargetBase: PercentageBase;
  defaultExpenseCategoryId: string;
  quickNotes: string[];
  syncEndpointUrl: string;
  syncKey: string;
  autoSyncEnabled: boolean;
  lastSyncedAt: string | null;
  dirtySince: string | null;
  isSampleMode: boolean;
  updatedAt: string;
}

export interface PaydayPeriod {
  id: string;
  index: number;
  label: string;
  startDate: string;
  endDate: string;
  isActive: boolean;
  triggerTransactionId: string | null;
  nextEstimatedPayday: string;
  nextPaydayAdjustedFrom: string | null;
  nextPaydayReason: string | null;
  totalDays: number;
  elapsedDays: number;
  remainingDays: number;
}

export interface CategoryBudgetProgress {
  category: Category;
  spent: number;
  limit: number | null;
  remaining: number | null;
  percentUsed: number | null;
  status: BudgetStatus;
  transactionCount: number;
  previousSpent: number;
  deltaAmount: number;
  deltaPercent: number | null;
}

export interface PeriodSummary {
  period: PaydayPeriod;
  totalIncome: number;
  salaryIncome: number;
  extraIncome: number;
  totalExpense: number;
  totalSavings: number;
  remainingBalance: number;
  expenseRatioPercent: number;
  savingsRatePercent: number;
  savingsTargetAmount: number;
  savingsGapAmount: number;
  totalPlannedBudget: number;
  dailySafeSpend: number;
  dailyAverageSpend: number;
  idealDailySpend: number;
  pacingRatio: number;
  pacingStatus: 'hemat' | 'sesuai' | 'cepat';
  categories: CategoryBudgetProgress[];
  transactions: Transaction[];
}

export interface AuditRecommendation {
  id: string;
  severity: 'danger' | 'warning' | 'info' | 'positive';
  title: string;
  detail: string;
  metricLabel: string;
}

export interface DatabaseState {
  transactions: Transaction[];
  categories: Category[];
  savingsGoals: SavingsGoal[];
  recurringBills: RecurringBill[];
  holidays: Holiday[];
  settings: AppSettings;
}

export interface SyncPayload {
  schemaVersion: number;
  exportedAt: string;
  deviceLabel: string;
  transactions: Transaction[];
  categories: Category[];
  savingsGoals: SavingsGoal[];
  recurringBills: RecurringBill[];
  holidays: Holiday[];
  settings: Omit<AppSettings, 'syncEndpointUrl' | 'syncKey'>;
  materializedPeriods?: Array<{
    periodId: string;
    label: string;
    startDate: string;
    endDate: string;
    isActive: boolean;
    totalIncome: number;
    salaryIncome: number;
    totalExpense: number;
    totalSavings: number;
    remainingBalance: number;
    savingsRatePercent: number;
  }>;
}
