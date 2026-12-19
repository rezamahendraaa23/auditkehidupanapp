// @vitest-environment jsdom
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { SavingsGoal, Transaction } from '../../types/finance';

const saveTransaction = vi.fn();
const goals: SavingsGoal[] = [
  { id: 'g_saham', name: 'Saham', targetAmount: 0, initialSaved: 0, targetDate: null, color: '#157A4C', icon: 'target', assetKind: 'stock', createdAt: '', updatedAt: '', deletedAt: null },
  { id: 'g_emas', name: 'Emas', targetAmount: 0, initialSaved: 0, targetDate: null, color: '#C9B37E', icon: 'target', assetKind: 'gold', createdAt: '', updatedAt: '', deletedAt: null },
];
const held: Transaction = {
  id: 't1', type: 'saving', amount: 1_450_000, date: '2026-12-01', categoryId: 'sav_tabungan', goalId: 'g_saham',
  billId: null, billPeriodId: null, note: '', assetSymbol: 'TLKM', assetQty: 5, assetPrice: 2_900,
  createdAt: '', updatedAt: '', deletedAt: null,
};

vi.mock('../../store/useAppStore', () => ({
  useAppStore: () => ({
    state: { savingsGoals: goals, transactions: [held], settings: { privacyHidden: false } },
    todayIso: '2026-12-19',
    saveTransaction,
    deleteTransaction: vi.fn(),
  }),
}));
vi.mock('../savings/useAssetQuotes', () => ({
  useAssetQuotes: (keys: string[]) => ({
    quotes: Object.fromEntries(
      keys.map((k) => [k, { price: k === 'GOLD' ? 2_187_000 : 9_875, pricedAt: '', fetchedAt: '', source: k === 'GOLD' ? 'antam_buyback' : 'idx', name: 'PT Bank Central Asia Tbk' }])
    ),
    loading: false,
    failed: false,
    refresh: () => {},
  }),
}));

import { AssetBuySheet } from '../savings/AssetBuySheet';

// jsdom has no scrolling; the sheet's scroll lock only calls it
window.scrollTo = (() => {}) as typeof window.scrollTo;

afterEach(() => {
  cleanup();
  saveTransaction.mockClear();
});

const open = async (el: React.ReactElement) => {
  render(el);
  await act(async () => {
    await new Promise((r) => setTimeout(r, 30));
  });
};

describe('Beli emas atau saham', () => {
  it('buys shares by picking a code and stepping lots, at today\'s price', async () => {
    await open(<AssetBuySheet open goalId="g_saham" onClose={() => {}} />);
    // Already owned codes come first
    expect(screen.getByRole('button', { name: /TLKM/ })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'BBCA' }));
    await act(async () => {});
    fireEvent.click(screen.getByRole('button', { name: 'Tambah 1 lot' }));
    expect(screen.getByText('Rp1.975.000')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Beli 2 lot BBCA' }));
    expect(saveTransaction).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'saving', goalId: 'g_saham', amount: 1_975_000, assetSymbol: 'BBCA', assetQty: 2, assetPrice: 9_875 }),
      undefined
    );
  });

  it('does not fill a gold buy price with the lower buyback price', async () => {
    await open(<AssetBuySheet open goalId="g_emas" onClose={() => {}} />);
    fireEvent.click(screen.getByRole('button', { name: '5 g' }));
    expect(screen.getByText('Rp0')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Beli 5 gram emas' }));
    expect(saveTransaction).not.toHaveBeenCalled();
    expect(screen.getByRole('alert').textContent).toMatch(/harga beli per gram/i);
  });

  it('keeps the price and total of a purchase being changed', async () => {
    await open(<AssetBuySheet open goalId="g_saham" editing={held} onClose={() => {}} />);
    expect(screen.getByText('Rp1.450.000')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Simpan perubahan' }));
    expect(saveTransaction).toHaveBeenCalledWith(
      expect.objectContaining({ amount: 1_450_000, assetSymbol: 'TLKM', assetQty: 5, assetPrice: 2_900 }),
      't1'
    );
  });
});
