import { describe, expect, it } from 'vitest';
import { computePaydayPeriods } from '../payday';
import { computePeriodSummary } from '../budget';
import { computePeriodAudit } from '../monthlyAudit';
import { buildOptInSampleData, DEFAULT_CATEGORIES, DEFAULT_SETTINGS } from '../../data/defaults';
import type { PeriodSummary } from '../../types/finance';

function summariesFor(today: string) {
  const sample = buildOptInSampleData(today);
  const computed = computePaydayPeriods(
    sample.transactions,
    DEFAULT_CATEGORIES,
    [],
    DEFAULT_SETTINGS.defaultPayday,
    today,
    DEFAULT_SETTINGS.paydayHolidayPolicy
  );
  const summaries: PeriodSummary[] = computed.periods.map((p, i) =>
    computePeriodSummary(
      p,
      computed.transactionsByPeriod.get(p.id) ?? [],
      i > 0 ? computed.transactionsByPeriod.get(computed.periods[i - 1].id) ?? [] : [],
      DEFAULT_CATEGORIES,
      DEFAULT_SETTINGS,
      today
    )
  );
  return { sample, summaries };
}

describe('computePeriodAudit', () => {
  const { sample, summaries } = summariesFor('2026-12-13');
  const audit = computePeriodAudit(summaries, DEFAULT_CATEGORIES);
  const active = sample.transactions.filter((t) => !t.deletedAt);
  const sum = (type: string) => active.filter((t) => t.type === type).reduce((s, t) => s + t.amount, 0);

  it('tallies with every transaction: nothing lost, nothing counted twice', () => {
    expect(audit.totalIncome).toBe(sum('income'));
    expect(audit.totalExpense).toBe(sum('expense'));
    expect(audit.totalSavings).toBe(sum('saving'));
    expect(audit.periods.reduce((s, p) => s + p.txCount, 0)).toBe(active.length);
  });

  it('each bucket matches the period summary Ringkasan shows', () => {
    for (const p of audit.periods) {
      const s = summaries.find((x) => x.period.id === p.key)!;
      expect(p.expense).toBe(s.totalExpense);
      expect(p.income).toBe(s.totalIncome);
      expect(p.fullLabel).toBe(s.period.label);
    }
  });

  it('category shares of a period add up to its expense', () => {
    for (const p of audit.periods) {
      expect(p.topCategories.reduce((s, c) => s + c.amount, 0)).toBe(p.expense);
    }
  });

  it('never picks the running period as the most frugal', () => {
    if (audit.mostFrugalPeriod) expect(audit.mostFrugalPeriod.isActive).toBe(false);
  });
});
