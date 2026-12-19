import { describe, expect, it } from 'vitest';
import { buildNoteLookup } from '../financeAi';
import { DEFAULT_CATEGORIES } from '../../data/defaults';
import type { Transaction } from '../../types/finance';

function tx(id: string, date: string, amount: number, note: string, categoryId = 'cat_konsumsi'): Transaction {
  return {
    id,
    type: 'expense',
    amount,
    date,
    categoryId,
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
    tx('a', '2026-08-02', 150_000, 'Servis motor'),
    tx('b', '2026-10-11', 150_000, 'servis motor'),
    tx('c', '2026-12-10', 25_000, 'Kopi susu'),
    tx('d', '2026-12-11', 20_000, 'Jajan sore', 'cat_jajan'),
  ];

  it('sends nothing for questions that are not about past records', () => {
    expect(buildNoteLookup(txs, DEFAULT_CATEGORIES, 'sisa uang aku berapa?')).toBe('');
    expect(buildNoteLookup(txs, DEFAULT_CATEGORIES, 'ringkas aja dong')).toBe('');
    expect(buildNoteLookup(txs, DEFAULT_CATEGORIES)).toBe('');
  });

  it('lists the records that match the words of the question', () => {
    const text = buildNoteLookup(txs, DEFAULT_CATEGORIES, 'kapan terakhir gua servis motor?');
    expect(text).toContain('cocok dengan pertanyaan (servis, motor): 2x');
    expect(text).toContain('2026-10-11 | expense');
    expect(text.split('cocok dengan pertanyaan')[1]).not.toContain('Kopi');
  });
});
