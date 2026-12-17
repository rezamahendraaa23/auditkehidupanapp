import { describe, expect, it } from 'vitest';
import {
  activeSummary,
  computeDateWindows,
  computeFamilyPeriods,
  computeMemberOwnBooks,
  familyTriggerIds,
  summarize,
} from '../familyBooks';
import { composeFamilyState, splitFamilyState } from '../familyWorkspace';
import { DEFAULT_CATEGORIES, createEmptyDatabaseState } from '../../data/defaults';
import type { Transaction } from '../../types/finance';
import type { FamilyMember, FamilyStore } from '../../types/family';

const TODAY = '2026-12-16';

function tx(
  id: string,
  memberId: string,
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
    memberId,
    createdAt: `${date}T09:00:00.000Z`,
    updatedAt: `${date}T09:00:00.000Z`,
    deletedAt: null,
  };
}

function member(id: string, role: FamilyMember['role'], payday: number): FamilyMember {
  return {
    id,
    name: id,
    role,
    payday,
    paydayHolidayPolicy: 'exact',
    color: '#C9B37E',
    joinedAt: '2026-11-01T00:00:00.000Z',
    updatedAt: '2026-11-01T00:00:00.000Z',
    deletedAt: null,
  };
}

const ayah = member('ayah', 'pengelola', 25);
const ibu = member('ibu', 'anggota', 1);

const transactions = [
  tx('g1', 'ayah', 'income', 8_000_000, '2026-11-25', 'inc_gaji'),
  tx('e1', 'ayah', 'expense', 500_000, '2026-12-02', 'cat_konsumsi'),
  tx('g2', 'ibu', 'income', 5_000_000, '2026-12-01', 'inc_gaji'),
  tx('e2', 'ibu', 'expense', 300_000, '2026-12-05', 'cat_konsumsi'),
];

const settings = createEmptyDatabaseState().settings;

describe('family books, one pay date (single)', () => {
  it('opens one period a month: the second salary is just income', () => {
    expect(familyTriggerIds(transactions, DEFAULT_CATEGORIES, [], 25, 'exact')).toEqual(new Set(['g1']));
    const computed = computeFamilyPeriods(transactions, DEFAULT_CATEGORIES, [], 25, 'exact', TODAY);
    const books = summarize(computed, DEFAULT_CATEGORIES, settings, TODAY);
    const active = activeSummary(books)!;
    expect(active.period.startDate).toBe('2026-11-25');
    expect(active.totalIncome).toBe(13_000_000);
    expect(active.totalExpense).toBe(800_000);
  });

  it('shows one member their share of the family period', () => {
    const computed = computeFamilyPeriods(transactions, DEFAULT_CATEGORIES, [], 25, 'exact', TODAY);
    const ibuShare = activeSummary(
      summarize(computed, DEFAULT_CATEGORIES, settings, TODAY, (t) => t.memberId === 'ibu')
    )!;
    expect(ibuShare.totalIncome).toBe(5_000_000);
    expect(ibuShare.totalExpense).toBe(300_000);
  });
});

describe('family books, which salary opens the period', () => {
  it('keeps the family date when the other salary comes 20 days or more apart', () => {
    const txs = [
      tx('a1', 'ayah', 'income', 8_000_000, '2026-10-25', 'inc_gaji'),
      tx('b1', 'ibu', 'income', 4_000_000, '2026-11-15', 'inc_gaji'),
      tx('a2', 'ayah', 'income', 8_000_000, '2026-11-25', 'inc_gaji'),
      tx('b2', 'ibu', 'income', 4_000_000, '2026-12-15', 'inc_gaji'),
    ];
    expect(familyTriggerIds(txs, DEFAULT_CATEGORIES, [], 25, 'exact')).toEqual(new Set(['a1', 'a2']));
  });

  it('lets a salary a few days early still open its period', () => {
    const txs = [
      tx('a1', 'ayah', 'income', 8_000_000, '2026-10-25', 'inc_gaji'),
      tx('a2', 'ayah', 'income', 8_000_000, '2026-11-22', 'inc_gaji'),
    ];
    expect(familyTriggerIds(txs, DEFAULT_CATEGORIES, [], 25, 'exact')).toEqual(new Set(['a1', 'a2']));
  });

  it('opens on the only earner even when they are paid away from the family date', () => {
    const txs = [
      tx('b1', 'ibu', 'income', 4_000_000, '2026-11-01', 'inc_gaji'),
      tx('b2', 'ibu', 'income', 4_000_000, '2026-12-01', 'inc_gaji'),
    ];
    expect(familyTriggerIds(txs, DEFAULT_CATEGORIES, [], 25, 'exact')).toEqual(new Set(['b1', 'b2']));
  });
});

describe('family books, each their own (each)', () => {
  it('gives an earner their own period from their own salary', () => {
    const b = computeMemberOwnBooks(transactions, ibu, 'ayah', DEFAULT_CATEGORIES, [], settings, TODAY);
    const active = activeSummary(b)!;
    expect(active.period.startDate).toBe('2026-12-01');
    expect(active.totalIncome).toBe(5_000_000);
  });

  it('runs the family view on plain date windows of the family date', () => {
    const computed = computeDateWindows(transactions, [], 25, 'exact', TODAY);
    const active = activeSummary(summarize(computed, DEFAULT_CATEGORIES, settings, TODAY))!;
    expect(active.period.startDate).toBe('2026-11-25');
    expect(active.period.endDate).toBe('2026-12-24');
    expect(active.totalIncome).toBe(13_000_000);
  });
});

function familyStore(role: FamilyMember['role'], myId: string): FamilyStore {
  return {
    link: {
      familyId: 'fam_1',
      familyName: 'Keluarga Uji',
      endpointUrl: 'https://script.google.com/macros/s/x/exec',
      familyKey: 'ABCDEF',
      myMemberId: myId,
      role,
      joinedAt: '2026-11-01T00:00:00.000Z',
    },
    members: [ayah, ibu],
    transactions,
    categories: DEFAULT_CATEGORIES,
    savingsGoals: [],
    recurringBills: [],
    shared: {
      familyName: 'Keluarga Uji',
      savingsTargetPercent: 10,
      savingsTargetBase: 'all_income',
      updatedAt: '',
    },
    defaultExpenseCategoryId: '',
    periodClosePendingTriggerId: null,
    dirtySince: null,
    lastSyncedAt: null,
  };
}

describe('family workspace', () => {
  const personal = createEmptyDatabaseState();

  it('stamps new records with the member who made them', () => {
    const fam = familyStore('anggota', 'ibu');
    const view = composeFamilyState(personal, fam);
    const added = tx('n1', '', 'expense', 20_000, TODAY, 'cat_jajan');
    delete added.memberId;
    const { family } = splitFamilyState(
      { ...view, transactions: [...view.transactions, added] },
      personal,
      fam
    );
    expect(family.transactions.find((t) => t.id === 'n1')?.memberId).toBe('ibu');
  });

  it('keeps an anggota away from budgets and other people records', () => {
    const fam = familyStore('anggota', 'ibu');
    const view = composeFamilyState(personal, fam);
    const next = {
      ...view,
      categories: view.categories.map((c) => ({ ...c, budgetValue: 1 })),
      transactions: view.transactions.map((t) => ({ ...t, amount: 1 })),
    };
    const { family } = splitFamilyState(next, personal, fam);
    expect(family.categories).toBe(fam.categories);
    expect(family.transactions.find((t) => t.id === 'e1')?.amount).toBe(500_000);
    expect(family.transactions.find((t) => t.id === 'e2')?.amount).toBe(1);
  });

  it('each their own: the payday goes to my member row, the theme to this device', () => {
    const base = familyStore('anggota', 'ibu');
    const fam = { ...base, shared: { ...base.shared, payMode: 'each' as const } };
    const view = composeFamilyState(personal, fam);
    expect(view.settings.defaultPayday).toBe(1);
    const { family, personal: p } = splitFamilyState(
      { ...view, settings: { ...view.settings, defaultPayday: 5, theme: 'light' } },
      personal,
      fam
    );
    expect(family.members.find((m) => m.id === 'ibu')?.payday).toBe(5);
    expect(p.settings.theme).toBe('light');
    expect(p.settings.defaultPayday).toBe(personal.settings.defaultPayday);
  });

  it('one pay date: only the pengelola moves the family date', () => {
    const base = familyStore('pengelola', 'ayah');
    const fam = { ...base, shared: { ...base.shared, familyPayday: 25 } };
    const view = composeFamilyState(personal, fam);
    expect(view.settings.defaultPayday).toBe(25);
    const moved = splitFamilyState(
      { ...view, settings: { ...view.settings, defaultPayday: 27 } },
      personal,
      fam
    );
    expect(moved.family.shared.familyPayday).toBe(27);
    expect(moved.family.members).toBe(fam.members);

    const asAnggota = { ...fam, link: { ...fam.link, role: 'anggota' as const, myMemberId: 'ibu' } };
    const ignored = splitFamilyState(
      { ...composeFamilyState(personal, asAnggota), settings: { ...view.settings, defaultPayday: 3 } },
      personal,
      asAnggota
    );
    expect(ignored.family.shared.familyPayday).toBe(25);
  });
});
