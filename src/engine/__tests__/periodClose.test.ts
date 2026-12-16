import { describe, expect, it } from 'vitest';
import { computePeriodSummary } from '../budget';
import { computePaydayPeriods } from '../payday';
import { computeGoalsProgress } from '../analytics';
import {
  SYS_CARRY_ID,
  SYS_SURPLUS_ID,
  SYS_UNTRACKED_ID,
  buildLeftoverDrafts,
  cascadeTriggerDeletion,
  computeCloseReconcile,
  computeReconcile,
  createdAtBefore,
  ensureSystemCategories,
  undoCloseRecords,
  pickSuggestedGoal,
  recommendLeftoverSplit,
  salaryTriggerCategoryIds,
} from '../periodClose';
import { DEFAULT_CATEGORIES, DEFAULT_SETTINGS } from '../../data/defaults';
import type { Category, SavingsGoal, Transaction } from '../../types/finance';

const NOW = '2026-12-16T08:00:00.000Z';

function makeTx(
  id: string,
  type: Transaction['type'],
  amount: number,
  date: string,
  categoryId: string,
  createdAt = `${date}T09:00:00.000Z`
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
    createdAt,
    updatedAt: createdAt,
    deletedAt: null,
  };
}

function goal(id: string, name: string, target: number, saved: number, extra: Partial<SavingsGoal> = {}): SavingsGoal {
  return {
    id,
    name,
    targetAmount: target,
    initialSaved: saved,
    targetDate: null,
    color: '#157A4C',
    icon: 'target',
    createdAt: NOW,
    updatedAt: NOW,
    deletedAt: null,
    ...extra,
  };
}

const withSystem = (): Category[] =>
  ensureSystemCategories(
    DEFAULT_CATEGORIES.map((c) => ({ ...c })),
    [SYS_UNTRACKED_ID, SYS_SURPLUS_ID, SYS_CARRY_ID],
    NOW
  );

describe('computeReconcile: gap sign, date and category', () => {
  it('actual below recorded records the gap as a "Tidak tercatat" expense on the given date', () => {
    const r = computeReconcile(1_230_000, 1_000_000, '2026-11-27');
    expect(r.kind).toBe('untracked');
    expect(r.gap).toBe(230_000);
    expect(r.draft).toMatchObject({
      type: 'expense',
      amount: 230_000,
      categoryId: SYS_UNTRACKED_ID,
      date: '2026-11-27',
      goalId: null,
    });
  });

  it('actual above recorded records the gap as "Selisih lebih" income', () => {
    const r = computeReconcile(500_000, 650_000, '2026-12-16');
    expect(r.kind).toBe('surplus');
    expect(r.draft).toMatchObject({
      type: 'income',
      amount: 150_000,
      categoryId: SYS_SURPLUS_ID,
      date: '2026-12-16',
    });
  });

  it('equal balances record nothing', () => {
    expect(computeReconcile(800_000, 800_000, '2026-12-16')).toEqual({ kind: 'match', gap: 0, diff: 0, draft: null });
  });

  it('a negative recorded balance with an empty wallet is a surplus, never a negative amount', () => {
    const r = computeReconcile(-200_000, 0, '2026-12-16');
    expect(r.kind).toBe('surplus');
    expect(r.draft?.amount).toBe(200_000);
  });
});

describe('recommendLeftoverSplit', () => {
  it('tops up the savings shortfall first, then half the rest to the goal, carries the remainder', () => {
    const s = recommendLeftoverSplit({ leftover: 2_000_000, savingsShortfall: 300_000, goalRemaining: 5_000_000 });
    expect(s).toEqual({ topUp: 300_000, toGoal: 850_000, carry: 850_000 });
  });

  it('never puts more into a goal than it still needs', () => {
    const s = recommendLeftoverSplit({ leftover: 2_000_000, savingsShortfall: 0, goalRemaining: 120_000 });
    expect(s).toEqual({ topUp: 0, toGoal: 120_000, carry: 1_880_000 });
  });

  it('a shortfall larger than the leftover takes everything', () => {
    expect(recommendLeftoverSplit({ leftover: 200_000, savingsShortfall: 900_000, goalRemaining: 1_000_000 }))
      .toEqual({ topUp: 200_000, toGoal: 0, carry: 0 });
  });

  it('without a goal or shortfall everything is carried', () => {
    expect(recommendLeftoverSplit({ leftover: 750_000, savingsShortfall: 0, goalRemaining: null }))
      .toEqual({ topUp: 0, toGoal: 0, carry: 750_000 });
  });

  it('parts always add up to the leftover', () => {
    for (const leftover of [0, 999, 45_500, 1_234_567]) {
      const s = recommendLeftoverSplit({ leftover, savingsShortfall: 12_345, goalRemaining: 10_000_000 });
      expect(s.topUp + s.toGoal + s.carry).toBe(leftover);
    }
  });
});

describe('pickSuggestedGoal', () => {
  it('prefers an unfinished emergency fund, then the nearest target date, then the closest to done', () => {
    const goals = [
      goal('a', 'Liburan', 8_000_000, 7_000_000, { targetDate: '2027-06-01' }),
      goal('b', 'Dana Darurat', 30_000_000, 1_000_000),
      goal('c', 'Laptop', 10_000_000, 9_500_000),
    ];
    const progress = (gs: SavingsGoal[]) => computeGoalsProgress(gs, [], []);
    expect(pickSuggestedGoal(progress(goals))?.goal.id).toBe('b');
    expect(pickSuggestedGoal(progress(goals.filter((g) => g.id !== 'b')))?.goal.id).toBe('a');
    expect(pickSuggestedGoal(progress([goals[2], goal('d', 'Motor', 20_000_000, 1_000)]))?.goal.id).toBe('c');
    expect(pickSuggestedGoal(progress([goal('e', 'Lunas', 100, 100)]))).toBeNull();
  });
});

describe('buildLeftoverDrafts', () => {
  const dates = { date: '2026-12-27', previousDate: '2026-12-26' };

  it('saves the shortfall top-up in the previous period; carry-over and the rest stay in the new one', () => {
    const d = buildLeftoverDrafts({ leftover: 1_000_000, savings: 400_000, shortfall: 150_000, goalId: 'g1', ...dates });
    expect(d.previous).toEqual([
      expect.objectContaining({ type: 'saving', amount: 150_000, goalId: 'g1', date: '2026-12-26' }),
    ]);
    expect(d.current).toEqual([
      expect.objectContaining({ type: 'income', amount: 850_000, categoryId: SYS_CARRY_ID, date: '2026-12-27' }),
      expect.objectContaining({ type: 'saving', amount: 250_000, categoryId: 'sav_tabungan', goalId: 'g1', date: '2026-12-27' }),
    ]);
    // New period grows by exactly leftover - savings
    const net = d.current.reduce((s, t) => s + (t.type === 'income' ? t.amount : -t.amount), 0);
    expect(net).toBe(600_000);
  });

  it('records nothing for an empty leftover and caps savings at the leftover', () => {
    expect(buildLeftoverDrafts({ leftover: 0, savings: 10, shortfall: 0, goalId: null, ...dates })).toEqual({
      previous: [],
      current: [],
    });
    const d = buildLeftoverDrafts({ leftover: 100_000, savings: 900_000, shortfall: 0, goalId: null, ...dates });
    expect(d.current[1].amount).toBe(100_000);
  });

  it('a top-up that takes the whole leftover leaves no carry-over', () => {
    const d = buildLeftoverDrafts({ leftover: 200_000, savings: 200_000, shortfall: 900_000, goalId: null, ...dates });
    expect(d.previous.map((t) => t.amount)).toEqual([200_000]);
    expect(d.current).toEqual([]);
  });
});

describe('computeCloseReconcile: the new salary is never counted twice', () => {
  it('expects last period remaining plus this period net, salary included', () => {
    // Prev left 2jt; new period so far: salary 10jt, nothing else. User has 11,7jt.
    const r = computeCloseReconcile({
      previousRemaining: 2_000_000,
      currentRemaining: 10_000_000,
      actualBalance: 11_700_000,
      date: '2026-11-26',
    });
    expect(r.expected).toBe(12_000_000);
    expect(r.kind).toBe('untracked');
    expect(r.draft).toMatchObject({ type: 'expense', amount: 300_000, date: '2026-11-26' });
    expect(r.leftover).toBe(1_700_000);
  });

  it('a matching balance records nothing and the leftover is last period remaining', () => {
    const r = computeCloseReconcile({ previousRemaining: 2_000_000, currentRemaining: 10_000_000, actualBalance: 12_000_000, date: 'x' });
    expect(r.kind).toBe('match');
    expect(r.leftover).toBe(2_000_000);
  });

  it('more than expected is a surplus that adds to the leftover, never the salary itself', () => {
    const r = computeCloseReconcile({ previousRemaining: 2_000_000, currentRemaining: 10_000_000, actualBalance: 12_500_000, date: 'x' });
    expect(r.kind).toBe('surplus');
    expect(r.gap).toBe(500_000);
    expect(r.leftover).toBe(2_500_000);
  });

  it('leftover never goes below 0, and a negative actual balance is allowed', () => {
    const r = computeCloseReconcile({ previousRemaining: 300_000, currentRemaining: 10_000_000, actualBalance: -50_000, date: 'x' });
    expect(r.diff).toBe(-10_350_000);
    expect(r.leftover).toBe(0);
  });
});

describe('records dated in the previous period stay there even with same-day salaries', () => {
  it('createdAt just before the trigger keeps the gap and top-up in the old period', () => {
    const cats = withSystem();
    const g1 = makeTx('g1', 'income', 5_000_000, '2026-11-27', 'inc_gaji', '2026-11-27T08:00:00.000Z');
    const g2 = makeTx('g2', 'income', 6_000_000, '2026-11-27', 'inc_gaji', '2026-11-27T10:00:00.000Z');
    // Made later (11:00) but ordered just before g2
    const gap = makeTx('u1', 'expense', 100_000, '2026-11-27', SYS_UNTRACKED_ID, createdAtBefore(g2.createdAt));
    const topUp = { ...makeTx('t1', 'saving', 50_000, '2026-11-27', 'sav_tabungan', createdAtBefore(g2.createdAt)) };
    expect(gap.createdAt).toBe('2026-11-27T09:59:59.999Z');

    const computed = computePaydayPeriods([g1, g2, gap, topUp], cats, [], 28, '2026-12-10');
    const [first, second] = computed.periods;
    expect(first.triggerTransactionId).toBe('g1');
    expect(computed.transactionsByPeriod.get(first.id)?.map((t) => t.id).sort()).toEqual(['g1', 't1', 'u1']);
    expect(computed.transactionsByPeriod.get(second.id)?.map((t) => t.id)).toEqual(['g2']);
  });
});

describe('undo of a close and of its salary', () => {
  const base = [
    makeTx('g2', 'income', 10_000_000, '2026-11-27', 'inc_gaji'),
    { ...makeTx('u1', 'expense', 300_000, '2026-11-26', SYS_UNTRACKED_ID), periodCloseOf: 'g2' },
    { ...makeTx('c1', 'income', 1_700_000, '2026-11-27', SYS_CARRY_ID), periodCloseOf: 'g2' },
    { ...makeTx('s1', 'saving', 200_000, '2026-11-26', 'sav_tabungan'), periodCloseOf: 'g2' },
    makeTx('e1', 'expense', 50_000, '2026-11-28', 'cat_konsumsi'),
  ];
  const live = (txs: Transaction[]) => txs.filter((t) => !t.deletedAt).map((t) => t.id);

  it('one undo removes every record of the close (both steps), nothing else', () => {
    expect(live(undoCloseRecords(base, 'g2', NOW))).toEqual(['g2', 'e1']);
  });

  it('deleting the salary removes its close records; restoring brings back only those deleted with it', () => {
    const stamp = '2026-12-16T09:00:00.000Z';
    // u1 was undone earlier on its own and must stay gone after the salary comes back
    const earlier = base.map((t) => (t.id === 'u1' ? { ...t, deletedAt: '2026-12-16T08:30:00.000Z' } : t));
    const deleted = cascadeTriggerDeletion(earlier, 'g2', stamp, stamp);
    expect(live(deleted)).toEqual(['e1']);
    const restored = cascadeTriggerDeletion(deleted, 'g2', null, '2026-12-16T09:01:00.000Z');
    expect(live(restored)).toEqual(['g2', 'c1', 's1', 'e1']);
  });
});

describe('system categories', () => {
  it('are created once, unlimited, never salary triggers, and revived if archived', () => {
    const cats = withSystem();
    const untracked = cats.find((c) => c.id === SYS_UNTRACKED_ID)!;
    expect(untracked).toMatchObject({ kind: 'expense', budgetType: 'unlimited', isSalaryTrigger: false });
    expect(untracked.excludeFromIncomeBase).toBeUndefined();
    expect(cats.find((c) => c.id === SYS_CARRY_ID)).toMatchObject({ kind: 'income', excludeFromIncomeBase: true });
    expect(cats.find((c) => c.id === SYS_SURPLUS_ID)).toMatchObject({ kind: 'income', excludeFromIncomeBase: true });

    // Idempotent: same array back when nothing needs fixing
    expect(ensureSystemCategories(cats, [SYS_CARRY_ID], NOW)).toBe(cats);

    const archived = cats.map((c) => (c.id === SYS_CARRY_ID ? { ...c, deletedAt: NOW, isSalaryTrigger: true } : c));
    const revived = ensureSystemCategories(archived, [SYS_CARRY_ID], NOW).find((c) => c.id === SYS_CARRY_ID)!;
    expect(revived.deletedAt).toBeNull();
    expect(revived.isSalaryTrigger).toBe(false);
  });

  it('a flagged category can never be a salary trigger', () => {
    const cats = withSystem().map((c) => (c.id === SYS_CARRY_ID ? { ...c, isSalaryTrigger: true } : c));
    expect(salaryTriggerCategoryIds(cats).has(SYS_CARRY_ID)).toBe(false);
    expect(salaryTriggerCategoryIds(cats).has('inc_gaji')).toBe(true);
  });
});

describe('"Sisa periode lalu" and "Selisih lebih" stay out of income bases', () => {
  const cats = withSystem().map((c) =>
    c.id === 'cat_sedekah' ? { ...c, budgetType: 'percentage' as const, budgetValue: 10, percentageBase: 'all_income' as const } : c
  );
  const settings = { ...DEFAULT_SETTINGS, savingsTargetPercent: 20, savingsTargetBase: 'all_income' as const };

  const txs: Transaction[] = [
    makeTx('g1', 'income', 5_000_000, '2026-10-28', 'inc_gaji'),
    makeTx('e1', 'expense', 3_000_000, '2026-11-10', 'cat_konsumsi'),
    // Closing: actual 1.700.000 vs recorded 2.000.000 -> 300.000 untracked on the last day
    makeTx('u1', 'expense', 300_000, '2026-11-26', SYS_UNTRACKED_ID),
    makeTx('g2', 'income', 10_000_000, '2026-11-27', 'inc_gaji', '2026-11-27T08:00:00.000Z'),
    // Carry-over and a surplus correction, both in the new period
    makeTx('c1', 'income', 1_700_000, '2026-11-27', SYS_CARRY_ID, '2026-11-27T08:05:00.000Z'),
    makeTx('s1', 'income', 50_000, '2026-12-05', SYS_SURPLUS_ID),
    makeTx('e2', 'expense', 1_000_000, '2026-12-06', 'cat_sedekah'),
  ];

  const computed = computePaydayPeriods(txs, cats, [], 28, '2026-12-10');

  it('never start a period', () => {
    expect(computed.periods.map((p) => p.triggerTransactionId)).toEqual(['g1', 'g2']);
  });

  it('the untracked gap lands in the previous period, which then ends at the actual balance', () => {
    const prev = computed.periods[0];
    expect(computed.transactionsByPeriod.get(prev.id)?.map((t) => t.id)).toContain('u1');
    const s = computePeriodSummary(prev, computed.transactionsByPeriod.get(prev.id) ?? [], [], cats, settings);
    expect(s.remainingBalance).toBe(1_700_000);
  });

  it('are excluded from income, salary, ratios, savings target and percentage budgets but still spendable', () => {
    const cur = computed.periods[1];
    const s = computePeriodSummary(cur, computed.transactionsByPeriod.get(cur.id) ?? [], [], cats, settings, '2026-12-10');
    expect(s.totalIncome).toBe(10_000_000);
    expect(s.salaryIncome).toBe(10_000_000);
    expect(s.extraIncome).toBe(0);
    expect(s.adjustmentIncome).toBe(1_750_000);
    expect(s.savingsTargetAmount).toBe(2_000_000);
    expect(s.expenseRatioPercent).toBe(10);
    expect(s.categories.find((c) => c.category.id === 'cat_sedekah')?.limit).toBe(1_000_000);
    expect(s.remainingBalance).toBe(10_000_000 + 1_750_000 - 1_000_000);
  });

  it('are excluded by id even before the category row exists on this device', () => {
    const cur = computed.periods[1];
    const bare = DEFAULT_CATEGORIES.map((c) => ({ ...c }));
    const s = computePeriodSummary(cur, computed.transactionsByPeriod.get(cur.id) ?? [], [], bare, settings, '2026-12-10');
    expect(s.totalIncome).toBe(10_000_000);
    expect(s.adjustmentIncome).toBe(1_750_000);
  });
});
