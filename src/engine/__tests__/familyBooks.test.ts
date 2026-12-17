import { describe, expect, it } from 'vitest';
import { combineFamilyBooks, computeMemberBooks } from '../familyBooks';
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

describe('family books', () => {
  it('gives each member their own period from their own salary', () => {
    const a = computeMemberBooks(transactions, ayah, 'ayah', DEFAULT_CATEGORIES, [], settings, TODAY);
    const b = computeMemberBooks(transactions, ibu, 'ayah', DEFAULT_CATEGORIES, [], settings, TODAY);
    const aActive = a.summaries[a.activeIndex];
    const bActive = b.summaries[b.activeIndex];
    expect(aActive.period.startDate).toBe('2026-11-25');
    expect(bActive.period.startDate).toBe('2026-12-01');
    expect(aActive.totalIncome).toBe(8_000_000);
    expect(bActive.totalExpense).toBe(300_000);
  });

  it('adds the running periods together for the whole family', () => {
    const books = [ayah, ibu].map((m) =>
      computeMemberBooks(transactions, m, 'ayah', DEFAULT_CATEGORIES, [], settings, TODAY)
    );
    const combined = combineFamilyBooks(books, DEFAULT_CATEGORIES, settings, TODAY);
    const active = combined[combined.length - 1];
    expect(active.period.isActive).toBe(true);
    expect(active.totalIncome).toBe(13_000_000);
    expect(active.totalExpense).toBe(800_000);
    expect(active.period.startDate).toBe('2026-11-25');
    const konsumsi = active.categories.find((c) => c.category.id === 'cat_konsumsi');
    expect(konsumsi?.spent).toBe(800_000);
    const daily = books.reduce((s, b) => s + b.summaries[b.activeIndex].dailySafeSpend, 0);
    expect(active.dailySafeSpend).toBe(daily);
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

  it('sends the payday to my member row and the theme to this device', () => {
    const fam = familyStore('anggota', 'ibu');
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
});
