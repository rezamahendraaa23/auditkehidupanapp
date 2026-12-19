import { describe, expect, it } from 'vitest';
import {
  assetWorth,
  computeHoldings,
  normalizeTicker,
  parseAntamBuyback,
  parseYahooChart,
  valueGoal,
} from '../assets';
import type { SavingsGoal, Transaction } from '../../types/finance';

function goal(kind: SavingsGoal['assetKind'], initialSaved = 0): SavingsGoal {
  return {
    id: 'g',
    name: 'Saham',
    targetAmount: 10_000_000,
    initialSaved,
    targetDate: null,
    color: '#157A4C',
    icon: 'target',
    assetKind: kind,
    createdAt: '',
    updatedAt: '',
    deletedAt: null,
  };
}

function saving(id: string, amount: number, extra: Partial<Transaction> = {}): Transaction {
  return {
    id,
    type: 'saving',
    amount,
    date: '2026-12-01',
    categoryId: 'sav_tabungan',
    goalId: 'g',
    billId: null,
    billPeriodId: null,
    note: '',
    createdAt: '',
    updatedAt: '',
    deletedAt: null,
    ...extra,
  };
}

describe('gold and stock holdings', () => {
  it('normalizes IDX codes', () => {
    expect(normalizeTicker(' bbca ')).toBe('BBCA');
    expect(normalizeTicker('TLKM.JK')).toBe('TLKM');
    expect(normalizeTicker('BB')).toBe('');
    expect(normalizeTicker('12AB')).toBe('');
  });

  it('prices lots at 100 shares and gold per gram', () => {
    expect(assetWorth('stock', 2, 9_875)).toBe(1_975_000);
    expect(assetWorth('gold', 2.5, 2_187_000)).toBe(5_467_500);
  });

  it('adds up several stocks, each with its own cost', () => {
    const list = [
      saving('a', 1_975_000, { assetSymbol: 'BBCA', assetQty: 2, assetPrice: 9_875 }),
      saving('b', 1_000_000, { assetSymbol: 'bbca', assetQty: 1, assetPrice: 10_000 }),
      saving('c', 1_450_000, { assetSymbol: 'TLKM', assetQty: 5, assetPrice: 2_900 }),
      saving('d', 500_000), // before the goal held shares: money only
      saving('e', 9_999, { assetSymbol: 'BBCA', assetQty: 1, deletedAt: 'x' }),
      saving('f', 9_999, { goalId: 'other', assetSymbol: 'BBCA', assetQty: 1 }),
    ];
    const { holdings, cashOnly } = computeHoldings(goal('stock', 100_000), list);
    expect(holdings).toEqual([
      { symbol: 'BBCA', qty: 3, cost: 2_975_000 },
      { symbol: 'TLKM', qty: 5, cost: 1_450_000 },
    ]);
    expect(cashOnly).toBe(600_000);
  });

  it('values a goal at today\'s prices, falling back to cost without one', () => {
    const list = [
      saving('a', 1_975_000, { assetSymbol: 'BBCA', assetQty: 2 }),
      saving('b', 1_450_000, { assetSymbol: 'TLKM', assetQty: 5 }),
    ];
    const v = valueGoal(goal('stock'), list, (k) => (k === 'STOCK:BBCA' ? 10_050 : null));
    expect(v.rows.find((r) => r.symbol === 'BBCA')).toMatchObject({ value: 2_010_000, gain: 35_000 });
    expect(v.rows.find((r) => r.symbol === 'TLKM')).toMatchObject({ value: 1_450_000, gain: null, price: null });
    expect(v.value).toBe(3_460_000);
    expect(v.cost).toBe(3_425_000);
    expect(v.fullyPriced).toBe(false);
  });

  it('holds gold under one symbol whatever was typed', () => {
    const list = [
      saving('a', 11_000_000, { assetSymbol: 'EMAS', assetQty: 5 }),
      saving('b', 2_300_000, { assetSymbol: 'x', assetQty: 1 }),
    ];
    const v = valueGoal(goal('gold'), list, () => 2_187_000);
    expect(v.rows).toHaveLength(1);
    expect(v.rows[0]).toMatchObject({ symbol: 'EMAS', qty: 6, value: 13_122_000, gain: -178_000 });
  });

  it('treats a plain money goal as money only', () => {
    const { holdings, cashOnly } = computeHoldings(goal('cash', 1_000), [
      saving('a', 5_000, { assetSymbol: 'BBCA', assetQty: 1 }),
    ]);
    expect(holdings).toEqual([]);
    expect(cashOnly).toBe(6_000);
  });
});

describe('price replies', () => {
  it('reads the Antam buyback reply', () => {
    const q = parseAntamBuyback({
      data: { date: '2026-12-19', last_update: '2026-12-19 06:32:20', current_price: 2187000 },
    });
    expect(q).toEqual({ price: 2_187_000, pricedAt: '2026-12-18T23:32:20.000Z' });
    expect(parseAntamBuyback({ data: { current_price: 0 } })).toBeNull();
    expect(parseAntamBuyback('<html>')).toBeNull();
  });

  it('reads the Yahoo chart reply', () => {
    const q = parseYahooChart({
      chart: {
        result: [
          { meta: { regularMarketPrice: 5975, regularMarketTime: 1797585295, longName: 'PT Bank Central Asia Tbk' } },
        ],
      },
    });
    expect(q).toMatchObject({ price: 5975, name: 'PT Bank Central Asia Tbk' });
    expect(parseYahooChart({ chart: { result: null, error: { code: 'Not Found' } } })).toBeNull();
  });
});
