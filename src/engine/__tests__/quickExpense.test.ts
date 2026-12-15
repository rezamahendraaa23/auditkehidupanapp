import { describe, expect, it } from 'vitest';
import { DEFAULT_CATEGORIES, DEFAULT_SETTINGS } from '../../data/defaults';
import { parseQuickExpenses } from '../quickExpense';

const today = '2026-12-15';
const parse = (t: string) =>
  parseQuickExpenses(t, DEFAULT_CATEGORIES, [], DEFAULT_SETTINGS.defaultExpenseCategoryId, today);

describe('Réka instant expenses (no AI)', () => {
  it('turns a spoken list into transactions right away', () => {
    const out = parse('tadi makan siang 20rb sama parkir 5rb');
    expect(out?.map((d) => [d.amount, d.categoryId, d.date])).toEqual([
      [20000, 'cat_konsumsi', today],
      [5000, 'cat_transport', today],
    ]);
  });

  it('understands "kemarin"', () => {
    expect(parse('kemarin bensin 50 ribu')?.[0].date).toBe('2026-12-14');
  });

  it('leaves questions and unclear sentences to the AI', () => {
    expect(parse('rekap pengeluaranku minggu ini')).toBeNull();
    expect(parse('berapa sisa uangku?')).toBeNull();
    expect(parse('makan sama teman 50rb')).toBeNull();
    expect(parse('beli kopi')).toBeNull();
  });

  it('does not turn plans, budgets, corrections or loans into spending', () => {
    for (const t of [
      'mau beli sepatu 500rb',
      'kalau beli hp 3jt aman nggak',
      'batas jajan 300rb',
      'set budget makan 1jt',
      'ganti jadi 30rb',
      'hapus kopi 25rb',
      'utang ke budi 100rb',
      'transfer 1jt ke mama',
      'nggak jadi beli 200rb',
    ]) {
      expect(parse(t), t).toBeNull();
    }
  });

  it('leaves other days and two amounts in one part to the AI', () => {
    expect(parse('makan 20rb 2 hari lalu')).toBeNull();
    expect(parse('tanggal 25 bayar listrik 300rb')).toBeNull();
    expect(parse('senin makan 20rb')).toBeNull();
    expect(parse('makan 20rb parkir 5rb')).toBeNull();
    expect(parse('kemarin makan 20rb hari ini parkir 5rb')).toBeNull();
  });

  it('keeps decimal commas and tidies the note', () => {
    expect(parse('gaji 9,5 juta')?.[0]).toMatchObject({ amount: 9500000, type: 'income' });
    expect(parse('makan 20rb.')?.[0].note).toBe('Makan');
  });
});
