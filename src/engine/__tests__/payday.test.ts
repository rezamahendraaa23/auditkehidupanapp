import { describe, expect, it } from 'vitest';
import {
  buildHolidayMap,
  computePaydayPeriods,
  getAdjustedPaydayForMonth,
} from '../payday';
import { DEFAULT_CATEGORIES } from '../../data/defaults';
import type { Holiday, Transaction } from '../../types/finance';

function makeTx(
  id: string,
  type: Transaction['type'],
  amount: number,
  date: string,
  categoryId: string,
  createdAt?: string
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
    createdAt: createdAt ?? `${date}T08:00:00.000Z`,
    updatedAt: `${date}T08:00:00.000Z`,
    deletedAt: null,
  };
}

describe('payday adjustment and dynamic salary cycles', () => {
  it('rolls day 28 backward when falling on Saturday or Sunday', () => {
    const emptyHolidays = buildHolidayMap([]);
    // 2026-02-28 is Saturday -> rolls back to Friday 2026-02-27
    const feb2026 = getAdjustedPaydayForMonth(2026, 1, 28, emptyHolidays);
    expect(feb2026.effectiveDate).toBe('2026-02-27');
    expect(feb2026.adjusted).toBe(true);

    // 2026-03-28 is Saturday -> rolls back to Friday 2026-03-27
    const mar2026 = getAdjustedPaydayForMonth(2026, 2, 28, emptyHolidays);
    expect(mar2026.effectiveDate).toBe('2026-03-27');

    // 2026-06-28 is Sunday -> rolls back to Friday 2026-06-26
    const jun2026 = getAdjustedPaydayForMonth(2026, 5, 28, emptyHolidays);
    expect(jun2026.effectiveDate).toBe('2026-06-26');
    expect(jun2026.adjusted).toBe(true);

    // Policy next_workday: Sunday 2026-06-28 shifts forward to Monday 2026-06-29
    const junNext = getAdjustedPaydayForMonth(
      2026,
      5,
      28,
      emptyHolidays,
      'next_workday'
    );
    expect(junNext.effectiveDate).toBe('2026-06-29');
    expect(junNext.reason).toContain('Dimajukan');

    // Policy exact: Sunday 2026-06-28 remains exact without shifting
    const junExact = getAdjustedPaydayForMonth(2026, 5, 28, emptyHolidays, 'exact');
    expect(junExact.effectiveDate).toBe('2026-06-28');
    expect(junExact.adjusted).toBe(false);
  });

  it('rolls day 28 backward across stacked weekend + national holiday', () => {
    const holidays: Holiday[] = [
      { date: '2026-06-26', name: 'Cuti Bersama Uji', isCustom: true, deletedAt: null },
    ];
    const map = buildHolidayMap(holidays);
    // 2026-06-28 (Sun) -> 27 (Sat) -> 26 (Holiday) -> Thursday 2026-06-25
    const jun2026 = getAdjustedPaydayForMonth(2026, 5, 28, map);
    expect(jun2026.effectiveDate).toBe('2026-06-25');
    expect(jun2026.reason).toContain('Cuti Bersama Uji');
  });

  it('starts a new period ONLY when recording income with Gaji category, ignoring other income', () => {
    const txs: Transaction[] = [
      makeTx('g1', 'income', 8000000, '2026-10-27', 'inc_gaji'),
      makeTx('e1', 'expense', 150000, '2026-10-29', 'cat_konsumsi'),
      makeTx('b1', 'income', 1000000, '2026-11-05', 'inc_bonus'),
      makeTx('e2', 'expense', 200000, '2026-11-10', 'cat_konsumsi'),
      makeTx('g2', 'income', 8000000, '2026-11-27', 'inc_gaji'),
      makeTx('e3', 'expense', 75000, '2026-11-28', 'cat_konsumsi'),
    ];

    const result = computePaydayPeriods(txs, DEFAULT_CATEGORIES, [], 28, '2026-12-05');
    expect(result.periods).toHaveLength(2);
    expect(result.periods[0].startDate).toBe('2026-10-27');
    expect(result.periods[0].endDate).toBe('2026-11-26');
    expect(result.periods[0].isActive).toBe(false);

    expect(result.periods[1].startDate).toBe('2026-11-27');
    expect(result.periods[1].isActive).toBe(true);

    // Bonus stays inside period 1, does NOT split into a 3rd period
    const p1Txs = result.transactionsByPeriod.get(result.periods[0].id) ?? [];
    expect(p1Txs.map((t) => t.id)).toEqual(['g1', 'e1', 'b1', 'e2']);

    const p2Txs = result.transactionsByPeriod.get(result.periods[1].id) ?? [];
    expect(p2Txs.map((t) => t.id)).toEqual(['g2', 'e3']);
  });

  it('recomputes cleanly without breaking when a Gaji transaction is deleted', () => {
    const txs: Transaction[] = [
      makeTx('g1', 'income', 8000000, '2026-10-27', 'inc_gaji'),
      makeTx('e1', 'expense', 150000, '2026-11-02', 'cat_konsumsi'),
      { ...makeTx('g2', 'income', 8000000, '2026-11-27', 'inc_gaji'), deletedAt: '2026-11-28T00:00:00Z' },
      makeTx('e2', 'expense', 75000, '2026-11-28', 'cat_konsumsi'),
    ];

    const result = computePaydayPeriods(txs, DEFAULT_CATEGORIES, [], 28, '2026-12-05');
    expect(result.periods).toHaveLength(1);
    expect(result.periods[0].isActive).toBe(true);
    const activeTxs = result.transactionsByPeriod.get(result.activePeriodId) ?? [];
    expect(activeTxs.map((t) => t.id)).toEqual(['g1', 'e1', 'e2']);
  });
});
