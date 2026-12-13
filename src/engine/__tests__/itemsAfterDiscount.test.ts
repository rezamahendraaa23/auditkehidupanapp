import { describe, expect, it } from 'vitest';
import { buildReceiptShareMessage, computeItemsAfterDiscount } from '../splitBill';
import type { SplitBillItem } from '../../types/finance';

const item = (
  id: string,
  name: string,
  unitPrice: number,
  qty = 1,
  shared = false
): SplitBillItem => ({
  id,
  name,
  unitPrice,
  qty,
  mode: shared ? 'shared_equal' : 'assigned',
  assigneeIds: [],
});

const sum = (ns: number[]) => ns.reduce((s, n) => s + n, 0);

describe('computeItemsAfterDiscount', () => {
  const items = [
    item('a', 'Kopi Mantan', 19000, 2),
    item('b', 'Roti Coklat', 27000),
    item('c', 'Matcha', 33000),
    item('d', 'Take Away', 2000, 1, true),
    item('e', 'Biaya Layanan', 2000, 1, true),
  ];

  it('hides fee lines and folds them into the menu, adding up to the paid total', () => {
    const r = computeItemsAfterDiscount(items, 90200);
    expect(r.lines.map((l) => l.item.id)).toEqual(['a', 'b', 'c']);
    expect(r.sharedSubtotal).toBe(4000);
    expect(r.sharedNames).toEqual(['Take Away', 'Biaya Layanan']);
    expect(sum(r.lines.map((l) => l.finalTotal))).toBe(90200);
  });

  it('splits fees evenly per portion and the discount by price', () => {
    const r = computeItemsAfterDiscount(items, 90200);
    // menu paid = 90200 - 4000 = 86200 out of 98000; 4 portions -> fee 1000 each
    const ratio = 86200 / 98000;
    const kopi = r.lines.find((l) => l.item.id === 'a')!;
    const roti = r.lines.find((l) => l.item.id === 'b')!;
    expect(Math.abs(kopi.finalTotal - (38000 * ratio + 2000))).toBeLessThanOrEqual(1);
    expect(Math.abs(roti.finalTotal - (27000 * ratio + 1000))).toBeLessThanOrEqual(1);
    expect(r.totalSaving).toBe(98000 - 86200);
  });

  it('gives a unit price for lines bought more than once', () => {
    const r = computeItemsAfterDiscount(items, 90200);
    const kopi = r.lines.find((l) => l.item.id === 'a')!;
    expect(kopi.unitFinal).toBe(Math.round(kopi.finalTotal / 2));
  });

  it('uses the full price when no paid total is given', () => {
    const r = computeItemsAfterDiscount(items, 0);
    expect(r.finalPaidAmount).toBe(102000);
    expect(r.totalSaving).toBe(0);
    expect(sum(r.lines.map((l) => l.finalTotal))).toBe(102000);
  });

  it('handles tax that makes the paid total higher than the menu', () => {
    const r = computeItemsAfterDiscount(items, 112000);
    expect(r.totalSaving).toBeLessThan(0);
    expect(sum(r.lines.map((l) => l.finalTotal))).toBe(112000);
  });

  it('share message is a clean per-unit list without fee clutter', () => {
    const r = computeItemsAfterDiscount(items, 90200);
    const msg = buildReceiptShareMessage({
      title: 'Kopi Kenangan',
      date: '2026-12-13',
      receipt: r,
      paymentNote: 'BCA 123',
    });
    expect(msg).toContain('Harga satuan setelah diskon:');
    expect(msg).toContain('- Kopi Mantan:');
    expect(msg).toContain('/pcs');
    expect(msg).toContain('- Roti Coklat:');
    expect(msg).not.toContain('- Take Away');
    expect(msg).not.toContain('Total dibayar');
    expect(msg).toContain('Transfer ke: BCA 123');
  });
});
