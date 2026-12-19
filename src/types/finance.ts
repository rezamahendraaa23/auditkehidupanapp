/**
 * transfer: family books only. Money moved from one member (memberId) to another
 * (toMemberId). It changes who holds the money, never the family's income or spending.
 */
export type TransactionType = 'expense' | 'income' | 'saving' | 'transfer';

/** What a savings goal holds: plain money, gold (grams) or IDX shares (lots) */
export type SavingsAssetKind = 'cash' | 'gold' | 'stock';

/** Shares per lot on the Indonesia Stock Exchange */
export const SHARES_PER_LOT = 100;

export type BudgetType = 'percentage' | 'fixed' | 'unlimited';

export type PercentageBase = 'all_income' | 'salary_only';

export type PaydayHolidayPolicy = 'previous_workday' | 'next_workday' | 'exact';

export type BackupPreference = 'local_only' | 'google_sheets';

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
  /** Salary transaction id whose "Tutup periode" made this record (undo removes them together) */
  periodCloseOf?: string | null;
  /** Family books only: the member who recorded it (for a transfer: the one it leaves) */
  memberId?: string | null;
  /** transfer only: the member who receives the money */
  toMemberId?: string | null;
  /**
   * A saving into a gold or stock goal: the ticker ("BBCA") or "EMAS", how much was bought
   * (grams of gold, lots of shares) and the price paid per gram or per share.
   */
  assetSymbol?: string | null;
  assetQty?: number | null;
  assetPrice?: number | null;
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
  showDailyAllowance?: boolean;
  isSalaryTrigger: boolean;
  /**
   * Money that is not new income (carried over from last period, a balance correction):
   * it adds to what is left to spend but never to the income used for the savings target,
   * percentage budgets or "pemasukan" figures, and it never starts a pay period.
   */
  excludeFromIncomeBase?: boolean;
  keywords?: string[];
  /** Uploaded image or App Store icon URL; replaces the built-in icon when set */
  customIconDataUrl?: string;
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
  /** Missing = 'cash' */
  assetKind?: SavingsAssetKind;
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
  brandKey?: string;
  customLogoDataUrl?: string;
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

export interface SplitContact {
  id: string;
  name: string;
  phoneWa: string;
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
}

export interface SplitParticipant {
  id: string;
  name: string;
  phoneWa: string;
  isMe?: boolean;
}

export interface SplitBillItem {
  id: string;
  name: string;
  unitPrice: number;
  qty: number;
  mode: 'assigned' | 'shared_equal';
  assigneeIds: string[];
}

export interface SplitBillRecord {
  id: string;
  title: string;
  date: string;
  participants: SplitParticipant[];
  items: SplitBillItem[];
  finalPaidAmount: number;
  paidParticipantIds: string[];
  myExpenseTxId: string | null;
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
}

export interface AppSettings {
  theme: 'dark' | 'light';
  privacyHidden: boolean;
  onboardingCompleted: boolean;
  defaultPayday: number;
  paydayHolidayPolicy: PaydayHolidayPolicy;
  backupPreference: BackupPreference;
  savingsTargetPercent: number;
  savingsTargetBase: PercentageBase;
  defaultExpenseCategoryId: string;
  homeDeckCards?: string[];
  quickNotes: string[];
  syncEndpointUrl: string;
  syncKey: string;
  holidayApiKey: string;
  geminiApiKey: string;
  splitPaymentNote: string;
  includeJointLeave: boolean;
  lastHolidaySyncAt: string | null;
  autoSyncEnabled: boolean;
  lastSyncedAt: string | null;
  dirtySince: string | null;
  isSampleMode: boolean;
  /**
   * Salary transaction whose new period still waits for "Tutup periode lalu". Set when a
   * salary is saved, cleared once the previous period is closed (or the reminder hidden).
   */
  periodClosePendingTriggerId?: string | null;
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
  spentToday: number;
  dailyBudgetLimit: number | null;
  dailyBudgetRemaining: number | null;
}

export interface PeriodSummary {
  period: PaydayPeriod;
  /** New income only: excludes categories flagged excludeFromIncomeBase */
  totalIncome: number;
  salaryIncome: number;
  extraIncome: number;
  /** Carry-over and balance corrections: spendable, but not income */
  adjustmentIncome: number;
  totalExpense: number;
  totalSavings: number;
  /** One member's family book only: money moved to and from them by others */
  transferIn: number;
  transferOut: number;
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
  splitContacts: SplitContact[];
  splitBills: SplitBillRecord[];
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
  splitContacts?: SplitContact[];
  splitBills?: SplitBillRecord[];
  settings: Omit<
    AppSettings,
    'syncEndpointUrl' | 'syncKey' | 'holidayApiKey' | 'geminiApiKey'
  >;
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
