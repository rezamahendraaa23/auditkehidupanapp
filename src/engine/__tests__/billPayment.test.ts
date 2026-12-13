import { describe, expect, it } from 'vitest';
import { findExistingBillPayment } from '../analytics';
import type { RecurringBill, Transaction } from '../../types/finance';

const bill: RecurringBill = {
  id: 'bill_wifi',
  name: 'WiFi',
  amount: 350000,
  dueDay: 10,
  categoryId: 'cat_tagihan',
  color: '#1958B8',
  icon: 'bill',
  active: true,
  createdAt: '2026-12-01T00:00:00.000Z',
  updatedAt: '2026-12-01T00:00:00.000Z',
  deletedAt: null,
};

const tx = (over: Partial<Transaction>): Transaction => ({
  id: 'tx1',
  type: 'expense',
  amount: 350000,
  date: '2026-12-05',
  categoryId: 'cat_tagihan',
  goalId: null,
  billId: null,
  billPeriodId: null,
  note: '',
  createdAt: '2026-12-05T01:00:00.000Z',
  updatedAt: '2026-12-05T01:00:00.000Z',
  deletedAt: null,
  ...over,
});

describe('findExistingBillPayment', () => {
  it('finds a hand-logged expense with the same amount and category', () => {
    expect(findExistingBillPayment(bill, [tx({ id: 'a' })])?.id).toBe('a');
  });

  it('matches by note mentioning the bill when the category differs', () => {
    const found = findExistingBillPayment(bill, [
      tx({ id: 'b', categoryId: 'cat_lain', note: 'bayar wifi rumah' }),
    ]);
    expect(found?.id).toBe('b');
  });

  it('ignores different amounts, deleted rows, and expenses already tied to a bill', () => {
    expect(
      findExistingBillPayment(bill, [
        tx({ id: 'c', amount: 300000 }),
        tx({ id: 'd', deletedAt: '2026-12-06T00:00:00.000Z' }),
        tx({ id: 'e', billId: 'bill_other' }),
        tx({ id: 'f', type: 'income' }),
      ])
    ).toBeNull();
  });

  it('prefers a note match over a category-only match', () => {
    const found = findExistingBillPayment(bill, [
      tx({ id: 'cat-only', createdAt: '2026-12-07T00:00:00.000Z' }),
      tx({ id: 'note', note: 'WiFi Desember', createdAt: '2026-12-02T00:00:00.000Z' }),
    ]);
    expect(found?.id).toBe('note');
  });
});
