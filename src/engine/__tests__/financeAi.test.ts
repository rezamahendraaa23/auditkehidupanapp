import { describe, expect, it } from 'vitest';
import { DEFAULT_CATEGORIES, DEFAULT_SETTINGS } from '../../data/defaults';
import { normalizeAiTransactions, parseAiJson } from '../financeAi';
import type { SavingsGoal } from '../../types/finance';

const goal: SavingsGoal = {
  id: 'goal_hp',
  name: 'HP baru',
  targetAmount: 5_000_000,
  initialSaved: 0,
  targetDate: null,
  color: '#000',
  icon: 'target',
  createdAt: '',
  updatedAt: '',
  deletedAt: null,
};
const state = { categories: DEFAULT_CATEGORIES, savingsGoals: [goal], settings: DEFAULT_SETTINGS };
const today = '2026-12-15';

describe('Tanya AI answer handling', () => {
  it('reads the JSON answer, also when wrapped in a code fence', () => {
    const parsed = parseAiJson('```json\n{"transcript":"makan siang 20rb","reply":"Oke","transactions":[{"type":"expense"}]}\n```');
    expect(parsed?.transcript).toBe('makan siang 20rb');
    expect(parsed?.transactions).toHaveLength(1);
    expect(parseAiJson('bukan json')).toBeNull();
  });

  it('keeps a valid expense as the model gave it', () => {
    const out = normalizeAiTransactions(
      [{ type: 'expense', amount: 20000, categoryId: 'cat_konsumsi', note: 'Makan siang', date: today }],
      state,
      today
    );
    expect(out).toEqual([
      { type: 'expense', amount: 20000, categoryId: 'cat_konsumsi', goalId: null, note: 'Makan siang', date: today },
    ]);
  });

  it('fixes an unknown or wrong-kind category from the note, then the default', () => {
    const out = normalizeAiTransactions(
      [
        { type: 'expense', amount: 5000, categoryId: 'tidak_ada', note: 'Parkir', date: today },
        { type: 'expense', amount: 15000, categoryId: 'inc_gaji', note: 'xyz', date: today },
      ],
      state,
      today
    );
    expect(out[0].categoryId).toBe('cat_transport');
    expect(out[1].categoryId).toBe('cat_konsumsi');
  });

  it('drops zero amounts, future dates fall back to today, savings keep only real goals', () => {
    const out = normalizeAiTransactions(
      [
        { type: 'expense', amount: 0, categoryId: 'cat_konsumsi', note: 'x', date: today },
        { type: 'income', amount: 9500000, categoryId: 'inc_gaji', note: 'Gaji', date: '2027-01-01' },
        { type: 'saving', amount: 100000, categoryId: 'apa', goalId: 'goal_hp', note: '', date: today },
        { type: 'saving', amount: 100000, categoryId: 'apa', goalId: 'nope', note: 'Nabung', date: today },
      ],
      state,
      today
    );
    expect(out).toHaveLength(3);
    expect(out[0]).toMatchObject({ type: 'income', categoryId: 'inc_gaji', date: today });
    expect(out[1]).toMatchObject({ type: 'saving', categoryId: 'sav_tabungan', goalId: 'goal_hp' });
    expect(out[2].goalId).toBeNull();
  });
});
