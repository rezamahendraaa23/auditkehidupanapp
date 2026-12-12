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

describe('computeItemsAfterDiscount', () => {
  const items = [
    item('a', 'Kopi Mantan', 19000, 2),
    item('b', 'Roti Coklat', 27000),
    item('c', 'Matcha', 33000),
    item('d', 'Take Away', 2000, 1, true),
  ];

  it('spreads the discount over menu items and sums exactly to the paid total', () => {
    const r = computeItemsAfterDiscount(items, 90200);
    expect(r.grossSubtotal).toBe(100000);
    expect(r.totalSaving).toBe(9800);
    expect(r.lines.reduce((s, l) => s + l.finalTotal, 0)).toBe(90200);
    // shared fee keeps its price
    expect(r.lines.find((l) => l.item.id === 'd')?.finalTotal).toBe(2000);
    // menu items all get the same ~10% cut
    const kopi = r.lines.find((l) => l.item.id === 'a')!;
    expect(kopi.finalTotal).toBeLessThan(kopi.originalTotal);
    expect(Math.abs(kopi.finalTotal - 38000 * (88200 / 98000))).toBeLessThan(1);
  });

  it('uses the menu subtotal when no paid total is given', () => {
    const r = computeItemsAfterDiscount(items, 0);
    expect(r.finalPaidAmount).toBe(100000);
    expect(r.lines.every((l) => l.finalTotal === l.originalTotal)).toBe(true);
  });

  it('handles tax or fees that make the paid total higher', () => {
    const r = computeItemsAfterDiscount(items, 110000);
    expect(r.totalSaving).toBe(-10000);
    expect(r.lines.reduce((s, l) => s + l.finalTotal, 0)).toBe(110000);
  });

  it('share message lists after-discount prices and the paid total', () => {
    const r = computeItemsAfterDiscount(items, 90200);
    const msg = buildReceiptShareMessage({
      title: 'Kopi Kenangan',
      date: '2026-12-13',
      receipt: r,
      paymentNote: 'BCA 123',
    });
    expect(msg).toContain('Kopi Kenangan');
    expect(msg).toContain('2x Kopi Mantan');
    expect(msg).toContain('Take Away (bagi rata)');
    expect(msg).toContain('Rp90.200');
    expect(msg).toContain('Transfer ke: BCA 123');
  });
});
