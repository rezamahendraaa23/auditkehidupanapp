import type {
  AppSettings,
  Category,
  DatabaseState,
  RecurringBill,
  SavingsGoal,
  Transaction,
} from '../types/finance';
import { BUILTIN_INDONESIA_HOLIDAYS } from './holidays';

// Verified WCAG AA (>= 4.5:1 with white text) pass-card & category palette.
export const PASS_COLORS = [
  { id: 'emerald', label: 'Hijau Hutan', hex: '#157A4C' },
  { id: 'terracotta', label: 'Terakota', hex: '#B34B1D' },
  { id: 'cobalt', label: 'Biru Kobalt', hex: '#1958B8' },
  { id: 'crimson', label: 'Merah Tua', hex: '#B82535' },
  { id: 'teal', label: 'Teal Dalam', hex: '#0F6E7A' },
  { id: 'plum', label: 'Plum Tua', hex: '#8F2D5E' },
  { id: 'charcoal', label: 'Arang', hex: '#2B2E38' },
] as const;

const INIT_TS = '2026-01-01T00:00:00.000Z';

export const DEFAULT_CATEGORIES: Category[] = [
  // Expense categories matching user examples (Konsumsi default, Sedekah 2.5%, Uang Jajan 5%, Uang Makan 1.5jt, etc.)
  {
    id: 'cat_konsumsi',
    kind: 'expense',
    name: 'Konsumsi',
    icon: 'food',
    color: '#B34B1D',
    budgetType: 'fixed',
    budgetValue: 1500000,
    percentageBase: 'all_income',
    isSalaryTrigger: false,
    sortOrder: 1,
    createdAt: INIT_TS,
    updatedAt: INIT_TS,
    deletedAt: null,
  },
  {
    id: 'cat_sedekah',
    kind: 'expense',
    name: 'Sedekah',
    icon: 'charity',
    color: '#157A4C',
    budgetType: 'percentage',
    budgetValue: 2.5,
    percentageBase: 'all_income',
    isSalaryTrigger: false,
    sortOrder: 2,
    createdAt: INIT_TS,
    updatedAt: INIT_TS,
    deletedAt: null,
  },
  {
    id: 'cat_jajan',
    kind: 'expense',
    name: 'Uang Jajan',
    icon: 'snack',
    color: '#8F2D5E',
    budgetType: 'percentage',
    budgetValue: 5,
    percentageBase: 'all_income',
    isSalaryTrigger: false,
    sortOrder: 3,
    createdAt: INIT_TS,
    updatedAt: INIT_TS,
    deletedAt: null,
  },
  {
    id: 'cat_tagihan',
    kind: 'expense',
    name: 'Tagihan & Utilitas',
    icon: 'bill',
    color: '#1958B8',
    budgetType: 'fixed',
    budgetValue: 1000000,
    percentageBase: 'all_income',
    isSalaryTrigger: false,
    sortOrder: 4,
    createdAt: INIT_TS,
    updatedAt: INIT_TS,
    deletedAt: null,
  },
  {
    id: 'cat_transport',
    kind: 'expense',
    name: 'Transportasi',
    icon: 'transport',
    color: '#0F6E7A',
    budgetType: 'fixed',
    budgetValue: 500000,
    percentageBase: 'all_income',
    isSalaryTrigger: false,
    sortOrder: 5,
    createdAt: INIT_TS,
    updatedAt: INIT_TS,
    deletedAt: null,
  },
  {
    id: 'cat_kesehatan',
    kind: 'expense',
    name: 'Kesehatan',
    icon: 'health',
    color: '#B82535',
    budgetType: 'unlimited',
    budgetValue: 0,
    percentageBase: 'all_income',
    isSalaryTrigger: false,
    sortOrder: 6,
    createdAt: INIT_TS,
    updatedAt: INIT_TS,
    deletedAt: null,
  },
  {
    id: 'cat_lainnya',
    kind: 'expense',
    name: 'Lainnya',
    icon: 'other',
    color: '#2B2E38',
    budgetType: 'unlimited',
    budgetValue: 0,
    percentageBase: 'all_income',
    isSalaryTrigger: false,
    sortOrder: 7,
    createdAt: INIT_TS,
    updatedAt: INIT_TS,
    deletedAt: null,
  },

  // Income source categories (ONLY Gaji triggers a new payday period!)
  {
    id: 'inc_gaji',
    kind: 'income',
    name: 'Gaji',
    icon: 'salary',
    color: '#157A4C',
    budgetType: 'unlimited',
    budgetValue: 0,
    percentageBase: 'all_income',
    isSalaryTrigger: true,
    sortOrder: 1,
    createdAt: INIT_TS,
    updatedAt: INIT_TS,
    deletedAt: null,
  },
  {
    id: 'inc_bonus',
    kind: 'income',
    name: 'Bonus & THR',
    icon: 'bonus',
    color: '#1958B8',
    budgetType: 'unlimited',
    budgetValue: 0,
    percentageBase: 'all_income',
    isSalaryTrigger: false,
    sortOrder: 2,
    createdAt: INIT_TS,
    updatedAt: INIT_TS,
    deletedAt: null,
  },
  {
    id: 'inc_freelance',
    kind: 'income',
    name: 'Sampingan',
    icon: 'freelance',
    color: '#0F6E7A',
    budgetType: 'unlimited',
    budgetValue: 0,
    percentageBase: 'all_income',
    isSalaryTrigger: false,
    sortOrder: 3,
    createdAt: INIT_TS,
    updatedAt: INIT_TS,
    deletedAt: null,
  },
  {
    id: 'inc_lainnya',
    kind: 'income',
    name: 'Pemasukan Lain',
    icon: 'other',
    color: '#2B2E38',
    budgetType: 'unlimited',
    budgetValue: 0,
    percentageBase: 'all_income',
    isSalaryTrigger: false,
    sortOrder: 4,
    createdAt: INIT_TS,
    updatedAt: INIT_TS,
    deletedAt: null,
  },
];

export const DEFAULT_SETTINGS: AppSettings = {
  theme: 'dark',
  privacyHidden: false,
  defaultPayday: 28,
  savingsTargetPercent: 20,
  savingsTargetBase: 'all_income',
  defaultExpenseCategoryId: 'cat_konsumsi',
  quickNotes: ['Makan siang', 'Kopi', 'Sarapan', 'Bensin', 'Parkir', 'Belanja harian'],
  syncEndpointUrl: '',
  syncKey: '',
  autoSyncEnabled: true,
  lastSyncedAt: null,
  dirtySince: null,
  isSampleMode: false,
  updatedAt: INIT_TS,
};

// Default fresh app state has ZERO fake transactions, goals, or bills (R-17, R-27, R-38).
export function createEmptyDatabaseState(): DatabaseState {
  return {
    transactions: [],
    categories: DEFAULT_CATEGORIES.map((c) => ({ ...c })),
    savingsGoals: [],
    recurringBills: [],
    holidays: BUILTIN_INDONESIA_HOLIDAYS.map((h) => ({ ...h })),
    settings: { ...DEFAULT_SETTINGS },
  };
}

// Strictly opt-in sample dataset clearly labeled with a dismissible "Data Contoh" banner.
// Anchored around today's real date so charts & comparisons render accurately when previewed.
export function buildOptInSampleData(todayIso: string): {
  transactions: Transaction[];
  savingsGoals: SavingsGoal[];
  recurringBills: RecurringBill[];
} {
  const [y, m, d] = todayIso.split('-').map(Number);
  const makeDate = (offsetDays: number): string => {
    const dt = new Date(y, m - 1, d + offsetDays);
    const yy = dt.getFullYear();
    const mm = String(dt.getMonth() + 1).padStart(2, '0');
    const dd = String(dt.getDate()).padStart(2, '0');
    return `${yy}-${mm}-${dd}`;
  };

  const now = new Date().toISOString();

  const savingsGoals: SavingsGoal[] = [
    {
      id: 'sample_goal_darurat',
      name: 'Dana Darurat 6 Bulan',
      targetAmount: 36000000,
      initialSaved: 12500000,
      targetDate: null,
      color: '#157A4C',
      icon: 'shield',
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
    },
    {
      id: 'sample_goal_liburan',
      name: 'Dana Liburan Akhir Tahun',
      targetAmount: 8000000,
      initialSaved: 3200000,
      targetDate: `${y + 1}-12-01`,
      color: '#8F2D5E',
      icon: 'plane',
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
    },
    {
      id: 'sample_goal_gadget',
      name: 'Upgrade Perangkat Kerja',
      targetAmount: 12000000,
      initialSaved: 4000000,
      targetDate: null,
      color: '#1958B8',
      icon: 'target',
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
    },
  ];

  const recurringBills: RecurringBill[] = [
    {
      id: 'sample_bill_listrik',
      name: 'Listrik PLN',
      amount: 265000,
      dueDay: Math.min(28, d + 4),
      categoryId: 'cat_tagihan',
      color: '#1958B8',
      icon: 'bill',
      active: true,
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
    },
    {
      id: 'sample_bill_internet',
      name: 'Internet Rumah',
      amount: 325000,
      dueDay: Math.min(28, d + 7),
      categoryId: 'cat_tagihan',
      color: '#B34B1D',
      icon: 'subscription',
      active: true,
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
    },
    {
      id: 'sample_bill_bpjs',
      name: 'BPJS Kesehatan',
      amount: 150000,
      dueDay: 10,
      categoryId: 'cat_kesehatan',
      color: '#157A4C',
      icon: 'health',
      active: true,
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
    },
  ];

  const tx = (
    id: string,
    type: Transaction['type'],
    amount: number,
    offsetDays: number,
    categoryId: string,
    note: string,
    goalId: string | null = null
  ): Transaction => ({
    id,
    type,
    amount,
    date: makeDate(offsetDays),
    categoryId,
    goalId,
    billId: null,
    billPeriodId: null,
    note,
    createdAt: new Date(Date.now() + offsetDays * 86400000).toISOString(),
    updatedAt: now,
    deletedAt: null,
  });

  // Two clear payday cycles so cross-period comparison and recommendations have real deltas
  const transactions: Transaction[] = [
    // Previous payday cycle (started 42 days ago)
    tx('sample_tx_01', 'income', 9500000, -42, 'inc_gaji', 'Gaji periode sebelumnya'),
    tx('sample_tx_02', 'expense', 250000, -41, 'cat_sedekah', 'Sedekah awal periode'),
    tx('sample_tx_03', 'expense', 325000, -39, 'cat_tagihan', 'Internet rumah'),
    tx('sample_tx_04', 'expense', 240000, -37, 'cat_tagihan', 'Listrik PLN'),
    tx('sample_tx_05', 'expense', 420000, -35, 'cat_konsumsi', 'Belanja bahan masakan'),
    tx('sample_tx_06', 'expense', 380000, -31, 'cat_konsumsi', 'Makan siang dan malam'),
    tx('sample_tx_07', 'expense', 290000, -28, 'cat_transport', 'Bensin dan parkir'),
    tx('sample_tx_08', 'expense', 340000, -25, 'cat_jajan', 'Kopi dan nongkrong'),
    tx('sample_tx_09', 'expense', 510000, -21, 'cat_konsumsi', 'Belanja bulanan dapur'),
    tx('sample_tx_10', 'saving', 1800000, -40, 'sav_tabungan', 'Setoran dana darurat', 'sample_goal_darurat'),
    tx('sample_tx_11', 'saving', 400000, -22, 'sav_tabungan', 'Tabungan liburan', 'sample_goal_liburan'),

    // Current payday cycle (started 12 days ago)
    tx('sample_tx_12', 'income', 9500000, -12, 'inc_gaji', 'Gaji periode aktif'),
    tx('sample_tx_13', 'income', 1200000, -8, 'inc_freelance', 'Proyek desain kecil'),
    tx('sample_tx_14', 'expense', 260000, -11, 'cat_sedekah', 'Sedekah periode ini'),
    tx('sample_tx_15', 'expense', 150000, -10, 'cat_kesehatan', 'BPJS Kesehatan'),
    tx('sample_tx_16', 'expense', 460000, -9, 'cat_konsumsi', 'Belanja mingguan dapur'),
    tx('sample_tx_17', 'expense', 185000, -7, 'cat_transport', 'Isi bensin penuh'),
    tx('sample_tx_18', 'expense', 210000, -6, 'cat_jajan', 'Kopi dan camilan akhir pekan'),
    tx('sample_tx_19', 'expense', 395000, -4, 'cat_konsumsi', 'Makan bersama keluarga'),
    tx('sample_tx_20', 'expense', 245000, -2, 'cat_jajan', 'Jajan sore dan buku'),
    tx('sample_tx_21', 'expense', 145000, -1, 'cat_konsumsi', 'Makan siang dan belanja buah'),
    tx('sample_tx_22', 'expense', 68000, 0, 'cat_konsumsi', 'Makan siang dan kopi'),
    tx('sample_tx_23', 'saving', 1500000, -11, 'sav_tabungan', 'Setoran dana darurat', 'sample_goal_darurat'),
    tx('sample_tx_24', 'saving', 500000, -5, 'sav_tabungan', 'Cicil upgrade perangkat', 'sample_goal_gadget'),
  ];

  return { transactions, savingsGoals, recurringBills };
}
