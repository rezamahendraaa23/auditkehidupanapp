import { describe, expect, it } from 'vitest';
import { computePeriodSummary } from '../budget';
import { computePaydayPeriods } from '../payday';
import { DEFAULT_CATEGORIES, DEFAULT_SETTINGS } from '../../data/defaults';
import type { Category, Transaction } from '../../types/finance';

function makeTx(
  id: string,
  type: Transaction['type'],
  amount: number,
  date: string,
  categoryId: string
): Transaction {
  return {
    id,
    type,
    amount,
    date,
    categoryId,
    goalId: null,
    billId: null,
    billPeriodId: null,
    note: '',
    createdAt: `${date}T09:00:00.000Z`,
    updatedAt: `${date}T09:00:00.000Z`,
    deletedAt: null,
  };
}

describe('budget limits, percentage bases, status indicators, and savings target', () => {
  it('calculates percentage categories from all_income vs salary_only independently', () => {
    const categories: Category[] = DEFAULT_CATEGORIES.map((c) =>
      c.id === 'cat_jajan' ? { ...c, percentageBase: 'salary_only' } : { ...c }
    );

    const txs: Transaction[] = [
      makeTx('g1', 'income', 10000000, '2026-11-27', 'inc_gaji'),
      makeTx('b1', 'income', 2000000, '2026-12-01', 'inc_bonus'),
      // Sedekah: 2.5% of ALL income (12jt) = 300.000 -> spend 250.000 => warning (83.3%)
      makeTx('e1', 'expense', 250000, '2026-12-02', 'cat_sedekah'),
      // Uang Jajan: 5% of SALARY ONLY (10jt) = 500.000 -> spend 550.000 => exceeded
      makeTx('e2', 'expense', 550000, '2026-12-03', 'cat_jajan'),
      // Konsumsi: fixed 1.500.000 -> spend 600.000 => safe (40%)
      makeTx('e3', 'expense', 600000, '2026-12-04', 'cat_konsumsi'),
      // Kesehatan: unlimited -> spend 300.000 => unlimited
      makeTx('e4', 'expense', 300000, '2026-12-05', 'cat_kesehatan'),
      // Tabungan: 2.400.000 => 20% of 12jt
      makeTx('s1', 'saving', 2400000, '2026-12-02', 'sav_tabungan'),
    ];

    const computed = computePaydayPeriods(txs, categories, [], 28, '2026-12-10');
    const period = computed.periods[0];
    const summary = computePeriodSummary(
      period,
      computed.transactionsByPeriod.get(period.id) ?? [],
      [],
      categories,
      DEFAULT_SETTINGS
    );

    const sedekah = summary.categories.find((c) => c.category.id === 'cat_sedekah')!;
    expect(sedekah.limit).toBe(300000);
    expect(sedekah.status).toBe('warning');

    const jajan = summary.categories.find((c) => c.category.id === 'cat_jajan')!;
    expect(jajan.limit).toBe(500000);
    expect(jajan.status).toBe('exceeded');
    expect(jajan.remaining).toBe(-50000);

    const konsumsi = summary.categories.find((c) => c.category.id === 'cat_konsumsi')!;
    expect(konsumsi.limit).toBe(1500000);
    expect(konsumsi.status).toBe('safe');

    const kesehatan = summary.categories.find((c) => c.category.id === 'cat_kesehatan')!;
    expect(kesehatan.limit).toBeNull();
    expect(kesehatan.status).toBe('unlimited');

    expect(summary.savingsRatePercent).toBeCloseTo(20, 2);
    expect(summary.savingsGapAmount).toBe(0);
    expect(summary.remainingBalance).toBe(12000000 - 1700000 - 2400000);
  });

  it('computes dynamic daily budget limit and today remaining allowance for daily-tracked categories', () => {
    const categories = DEFAULT_CATEGORIES.map((c) => ({ ...c }));
    // Period 2026-11-27 -> next estimated payday 2026-12-28 (total 31 days).
    // On 2026-12-13, remainingDays = 15 (Dec 13..Dec 27 inclusive).
    // Konsumsi limit = 1.500.000; spent before today = 750.000 => remainingBeforeToday = 750.000 => 750.000 / 15 = 50.000/day.
    // Spent today = 20.000 => dailyBudgetRemaining = 30.000.
    const txs: Transaction[] = [
      makeTx('g1', 'income', 8000000, '2026-11-27', 'inc_gaji'),
      makeTx('k1', 'expense', 750000, '2026-12-05', 'cat_konsumsi'),
      makeTx('k2', 'expense', 20000, '2026-12-13', 'cat_konsumsi'),
    ];
    const computed = computePaydayPeriods(txs, categories, [], 28, '2026-12-13');
    const period = computed.periods[0];
    const summary = computePeriodSummary(
      period,
      computed.transactionsByPeriod.get(period.id) ?? [],
      [],
      categories,
      DEFAULT_SETTINGS,
      '2026-12-13'
    );
    const konsumsi = summary.categories.find((c) => c.category.id === 'cat_konsumsi')!;
    expect(konsumsi.spentToday).toBe(20000);
    expect(konsumsi.dailyBudgetLimit).toBe(50000);
    expect(konsumsi.dailyBudgetRemaining).toBe(30000);
  });
});
