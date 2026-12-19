import { describe, expect, it } from 'vitest';
import {
  activeSummary,
  computeFamilyPeriods,
  computeMemberOwnBooks,
  inMemberBook,
  summarize,
} from '../familyBooks';
import { computePaydayPeriods } from '../payday';
import { normalizeFamilyPayload } from '../familySync';
import { mergeById } from '../sync';
import { DEFAULT_CATEGORIES, createEmptyDatabaseState } from '../../data/defaults';
import type { Transaction } from '../../types/finance';
import type { FamilyMember } from '../../types/family';

const TODAY = '2026-12-16';
const settings = createEmptyDatabaseState().settings;

function tx(
  id: string,
  memberId: string,
  type: Transaction['type'],
  amount: number,
  date: string,
  categoryId: string,
  extra: Partial<Transaction> = {}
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
    memberId,
    createdAt: `${date}T09:00:00.000Z`,
    updatedAt: `${date}T09:00:00.000Z`,
    deletedAt: null,
    ...extra,
  };
}

function member(id: string, role: FamilyMember['role'], payday: number, earns = true): FamilyMember {
  return {
    id,
    name: id,
    role,
    payday,
    paydayHolidayPolicy: 'exact',
    earns,
    color: '#C9B37E',
    joinedAt: '2026-11-01T00:00:00.000Z',
    updatedAt: '2026-11-01T00:00:00.000Z',
    deletedAt: null,
  };
}

const abah = member('abah', 'pengelola', 25);
const ambu = member('ambu', 'anggota', 25, false);

// Abah is paid 10jt and hands Ambu 8jt to run the house; Ambu shops for 1.5jt
const txs = [
  tx('gaji', 'abah', 'income', 10_000_000, '2026-11-25', 'inc_gaji'),
  tx('pindah', 'abah', 'transfer', 8_000_000, '2026-11-25', '', { toMemberId: 'ambu' }),
  tx('belanja', 'ambu', 'expense', 1_500_000, '2026-12-02', 'cat_konsumsi'),
];

function singleBooks(list: Transaction[]) {
  const computed = computeFamilyPeriods(list, DEFAULT_CATEGORIES, [], 25, 'exact', TODAY);
  const all = activeSummary(summarize(computed, DEFAULT_CATEGORIES, settings, TODAY))!;
  const of = (m: FamilyMember) =>
    activeSummary(
      summarize(computed, DEFAULT_CATEGORIES, settings, TODAY, (t) => inMemberBook(t, m.id, 'abah'), m.id)
    )!;
  return { all, abah: of(abah), ambu: of(ambu) };
}

describe('moving money between family members', () => {
  it('gives each member their own balance, adding up to the family one', () => {
    const b = singleBooks(txs);
    expect(b.abah.remainingBalance).toBe(2_000_000);
    expect(b.ambu.remainingBalance).toBe(6_500_000);
    expect(b.all.remainingBalance).toBe(8_500_000);
    expect(b.abah.remainingBalance + b.ambu.remainingBalance).toBe(b.all.remainingBalance);
  });

  it('never counts as income, spending or savings', () => {
    const b = singleBooks(txs);
    expect(b.all.totalIncome).toBe(10_000_000);
    expect(b.all.totalExpense).toBe(1_500_000);
    expect(b.all.totalSavings).toBe(0);
    expect(b.all.transferIn).toBe(0);
    expect(b.all.transferOut).toBe(0);
    expect(b.ambu.totalIncome).toBe(0);
    expect(b.ambu.transferIn).toBe(8_000_000);
    expect(b.abah.transferOut).toBe(8_000_000);
  });

  it('leaves the family totals exactly as they were without it', () => {
    const without = singleBooks(txs.filter((t) => t.type !== 'transfer'));
    const withIt = singleBooks(txs);
    expect(withIt.all).toEqual({ ...without.all, transactions: withIt.all.transactions });
  });

  it('lets money moved in be spent day by day', () => {
    const b = singleBooks(txs);
    expect(b.ambu.dailySafeSpend).toBeGreaterThan(0);
  });

  it('does not hand someone who gave their money away the whole family budget to spend', () => {
    // Ambu passes on all she was given and has no income of her own
    const list = [
      ...txs,
      tx('lagi', 'ambu', 'transfer', 6_500_000, '2026-12-03', '', { toMemberId: 'abah' }),
    ];
    const b = singleBooks(list);
    expect(b.ambu.remainingBalance).toBe(0);
    expect(b.ambu.dailySafeSpend).toBe(0);
  });

  it('is ignored once deleted', () => {
    const b = singleBooks(txs.map((t) => (t.id === 'pindah' ? { ...t, deletedAt: '2026-12-01T00:00:00Z' } : t)));
    expect(b.abah.remainingBalance).toBe(10_000_000);
    expect(b.ambu.remainingBalance).toBe(-1_500_000);
  });

  it('counts in an earner\'s own period too (each their own pay date)', () => {
    const ibu = member('ibu', 'anggota', 1);
    const list = [
      tx('g1', 'abah', 'income', 10_000_000, '2026-11-25', 'inc_gaji'),
      tx('g2', 'ibu', 'income', 4_000_000, '2026-12-01', 'inc_gaji'),
      tx('t1', 'abah', 'transfer', 3_000_000, '2026-12-03', '', { toMemberId: 'ibu' }),
    ];
    const ibuBooks = activeSummary(
      computeMemberOwnBooks(list, ibu, 'abah', DEFAULT_CATEGORIES, [], settings, TODAY)
    )!;
    const abahBooks = activeSummary(
      computeMemberOwnBooks(list, abah, 'abah', DEFAULT_CATEGORIES, [], settings, TODAY)
    )!;
    expect(ibuBooks.remainingBalance).toBe(7_000_000);
    expect(abahBooks.remainingBalance).toBe(7_000_000);
    expect(ibuBooks.totalIncome).toBe(4_000_000);
  });

  it('changes nothing in the personal book', () => {
    const personal = [
      tx('g', '', 'income', 9_000_000, '2026-11-25', 'inc_gaji', { memberId: undefined }),
      tx('e', '', 'expense', 2_000_000, '2026-12-01', 'cat_konsumsi', { memberId: undefined }),
    ];
    // As the personal book is built: no member, so no transfer ever counts
    const computed = computePaydayPeriods(personal, DEFAULT_CATEGORIES, [], 25, TODAY, 'exact');
    const active = activeSummary(summarize(computed, DEFAULT_CATEGORIES, settings, TODAY))!;
    expect(active.remainingBalance).toBe(7_000_000);
    expect(active.transferIn).toBe(0);
    expect(active.transferOut).toBe(0);
  });
});

describe('sync of the new fields', () => {
  it('reads transfer and asset columns from the family sheet', () => {
    const p = normalizeFamilyPayload({
      schemaVersion: 3,
      transactions: [
        { id: 't', type: 'transfer', amount: '8000000', memberId: 'abah', toMemberId: 'ambu' },
        { id: 's', type: 'saving', amount: 1975000, assetSymbol: 'BBCA', assetQty: '2', assetPrice: '9875' },
        { id: 'o', type: 'expense', amount: 1, assetSymbol: '', assetQty: '', assetPrice: '' },
      ],
      members: [],
      savingsGoals: [{ id: 'g', assetKind: 'stock' }, { id: 'h', assetKind: 'weird' }, { id: 'i' }],
    })!;
    expect(p.transactions[0]).toMatchObject({ type: 'transfer', amount: 8_000_000, toMemberId: 'ambu' });
    expect(p.transactions[1]).toMatchObject({ assetSymbol: 'BBCA', assetQty: 2, assetPrice: 9875 });
    expect(p.transactions[2]).toMatchObject({ assetSymbol: null, assetQty: null, assetPrice: null });
    expect(p.savingsGoals?.map((g) => g.assetKind)).toEqual(['stock', 'cash', undefined]);
  });

  it('keeps fields an older Apps Script did not send back for the same version', () => {
    const local = [{ id: 'a', updatedAt: '2026-12-01', assetQty: 2, note: 'x' }];
    const remote = [{ id: 'a', updatedAt: '2026-12-01', note: 'x' }];
    expect(mergeById(local, remote)[0]).toEqual({ id: 'a', updatedAt: '2026-12-01', assetQty: 2, note: 'x' });
  });

  it('still lets a newer remote record win as a whole', () => {
    const local = [{ id: 'a', updatedAt: '2026-12-01', assetQty: 2 }];
    const remote = [{ id: 'a', updatedAt: '2026-12-02', assetQty: 5 }];
    expect(mergeById(local, remote)[0]).toEqual({ id: 'a', updatedAt: '2026-12-02', assetQty: 5 });
  });
});
