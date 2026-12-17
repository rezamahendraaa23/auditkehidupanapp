import { describe, expect, it } from 'vitest';
import { buildNoteLookup } from '../financeAi';
import { DEFAULT_CATEGORIES } from '../../data/defaults';
import type { Transaction } from '../../types/finance';

function tx(id: string, date: string, amount: number, note: string): Transaction {
  return {
    id,
    type: 'expense',
    amount,
    date,
    categoryId: 'cat_konsumsi',
    goalId: null,
    billId: null,
    billPeriodId: null,
    note,
    createdAt: `${date}T09:00:00.000Z`,
    updatedAt: `${date}T09:00:00.000Z`,
    deletedAt: null,
  };
}

describe('Réka note lookup', () => {
  const txs = [
    tx('a', '2026-08-02', 150_000, 'Bekam'),
    tx('b', '2026-10-11', 150_000, 'bekam'),
    tx('c', '2026-12-10', 25_000, 'Kopi susu'),
  ];

  it('knows the last time of every note across the whole history', () => {
    const text = buildNoteLookup(txs, DEFAULT_CATEGORIES);
    expect(text).toMatch(/Bekam \| .* \| 2026-10-11 \| 2026-08-02 \| 2x \| /);
  });

  it('lists the records that match the words of the question', () => {
    const text = buildNoteLookup(txs, DEFAULT_CATEGORIES, 'kapan terakhir gua bekam?');
    expect(text).toContain('cocok dengan pertanyaan (bekam)');
    expect(text).toContain('2026-10-11 | expense');
    expect(text.split('cocok dengan pertanyaan')[1]).not.toContain('Kopi');
  });
});
