import { describe, expect, it } from 'vitest';
import {
  groupOcrLinesIntoRows,
  parseReceiptOcrResponse,
  parseReceiptOcrRows,
  type OcrLineBox,
} from '../receiptOcr';
import { computeItemsAfterDiscount } from '../splitBill';

describe('receiptOcr spatial grouping and Indonesian receipt parser', () => {
  it('merges 2-column ML Kit bounding boxes into logical rows and detects shared fees + final total', () => {
    const boxes: OcrLineBox[] = [
      { text: '14:32', left: 20, top: 10, right: 90, bottom: 34 },
      { text: '5G', left: 320, top: 10, right: 360, bottom: 34 },
      { text: 'Kopi Kenangan - Sudirman', left: 24, top: 70, right: 290, bottom: 98 },
      { text: '2x Kopi Kenangan Mantan', left: 24, top: 140, right: 250, bottom: 164 },
      { text: 'Rp38.000', left: 290, top: 142, right: 380, bottom: 166 },
      { text: '1x Roti Coklat Klasik', left: 24, top: 185, right: 230, bottom: 209 },
      { text: 'Rp18.000', left: 290, top: 186, right: 380, bottom: 210 },
      { text: 'Take Away', left: 24, top: 230, right: 130, bottom: 254 },
      { text: 'Rp2.000', left: 300, top: 231, right: 380, bottom: 255 },
      { text: 'Biaya Pengiriman', left: 24, top: 270, right: 190, bottom: 294 },
      { text: 'Rp12.000', left: 290, top: 272, right: 380, bottom: 296 },
      { text: 'Subtotal', left: 24, top: 315, right: 110, bottom: 339 },
      { text: 'Rp70.000', left: 290, top: 316, right: 380, bottom: 340 },
      { text: 'Diskon Promo', left: 24, top: 355, right: 150, bottom: 379 },
      { text: '-Rp18.500', left: 280, top: 356, right: 380, bottom: 380 },
      { text: 'Total Pembayaran', left: 24, top: 405, right: 195, bottom: 432 },
      { text: 'Rp51.500', left: 285, top: 406, right: 380, bottom: 432 },
    ];

    const rows = groupOcrLinesIntoRows(boxes);
    expect(rows.some((r) => r.includes('2x Kopi Kenangan Mantan') && r.includes('Rp38.000'))).toBe(
      true
    );

    const draft = parseReceiptOcrResponse({
      text: '',
      width: 400,
      height: 500,
      lines: boxes,
    });

    expect(draft.merchant).toBe('Kopi Kenangan - Sudirman');
    expect(draft.finalTotal).toBe(51500);
    expect(draft.items).toHaveLength(4);

    expect(draft.items[0]).toMatchObject({
      name: 'Kopi Kenangan Mantan',
      qty: 2,
      unitPrice: 19000,
      isShared: false,
    });
    expect(draft.items[1]).toMatchObject({
      name: 'Roti Coklat Klasik',
      qty: 1,
      unitPrice: 18000,
      isShared: false,
    });
    expect(draft.items[2]).toMatchObject({
      name: 'Take Away',
      qty: 1,
      unitPrice: 2000,
      isShared: true,
    });
    expect(draft.items[3]).toMatchObject({
      name: 'Biaya Pengiriman',
      qty: 1,
      unitPrice: 12000,
      isShared: true,
    });
  });

  it('handles cashier multi-line qty x unitPrice rows and PB1 tax', () => {
    const draft = parseReceiptOcrRows([
      'Sate Khas Senayan',
      'Sate Ayam Ponorogo',
      '2 x 42.000  84.000',
      'Es Teh Manis  12.000',
      'PB1 10%  9.600',
      'Grand Total  105.600',
      'QRIS  105.600',
    ]);

    expect(draft.merchant).toBe('Sate Khas Senayan');
    expect(draft.finalTotal).toBe(105600);
    expect(draft.items).toHaveLength(3);
    expect(draft.items[0]).toMatchObject({
      name: 'Sate Ayam Ponorogo',
      qty: 2,
      unitPrice: 42000,
      isShared: false,
    });
    expect(draft.items[2]).toMatchObject({
      name: 'PB1 10%',
      qty: 1,
      unitPrice: 9600,
      isShared: true,
    });
  });

  it('ignores strikethrough original prices and picks the discounted rightmost price', () => {
    const draft = parseReceiptOcrRows([
      'Fore Coffee',
      '1x Butterscotch Sea Salt Latte  39.000  29.000',
      'Biaya Layanan  3.000',
      'Total Bayar  32.000',
    ]);

    expect(draft.finalTotal).toBe(32000);
    expect(draft.items[0]).toMatchObject({
      name: 'Butterscotch Sea Salt Latte',
      qty: 1,
      unitPrice: 29000,
    });
    expect(draft.items[1]).toMatchObject({
      name: 'Biaya Layanan',
      isShared: true,
    });
  });

  it('parses Kopi Kenangan multi-line items + "Total" header above payment-method final total and computes discounted prices', () => {
    const draft = parseReceiptOcrRows([
      '10:07',
      'Delivery',
      'Pesanan  Total 8 items',
      'Kopi Kenangan Mantan Ice Regular',
      'Kenangan Blend Milk Less Sugar',
      'Normal Ice',
      'Rp19.000  1 x',
      'Creamy Aren Latte Ice Regular Kenangan',
      'Blend Normal Sugar',
      'Normal Ice',
      'Rp23.000  1 x',
      'Roti Coklat Klasik',
      'Rp9.000  1 x',
      'Bluebericano Ice Regular Kenangan',
      'Blend Normal Sugar',
      'Normal Ice',
      'Rp19.000  1 x',
      'Kopi Kenangan Mantan Ice Regular',
      'Kenangan Blend Milk Normal Sugar',
      'Normal Ice',
      'Rp19.000  1 x',
      'Choco Peanut Butter Panini',
      'Rp19.000  1 x',
      'Roti Susu Manis',
      'Rp10.000  1 x',
      'Take Away 3 - 2000',
      'Rp2.000  1 x',
      'Detail Pembayaran',
      'Transaksi ID 351310348-1796785411  Total',
      'blu by BCA Digital  Rp90.200',
      'Lihat Semua',
      'All Price are inclusive Tax',
    ]);

    expect(draft.finalTotal).toBe(90200);
    expect(draft.items).toHaveLength(8);
    expect(draft.items[0]).toMatchObject({
      name: 'Kopi Kenangan Mantan Ice Regular Kenangan Blend Milk Less Sugar',
      qty: 1,
      unitPrice: 19000,
      isShared: false,
    });
    expect(draft.items[7]).toMatchObject({
      name: 'Take Away 3 - 2000',
      qty: 1,
      unitPrice: 2000,
      isShared: true,
    });

    const calc = computeItemsAfterDiscount(
      draft.items.map((it, idx) => ({
        id: `it_${idx}`,
        name: it.name,
        qty: it.qty,
        unitPrice: it.unitPrice,
        mode: it.isShared ? 'shared_equal' : 'assigned',
        assigneeIds: [],
      })),
      draft.finalTotal
    );

    expect(calc.finalPaidAmount).toBe(90200);
    expect(calc.totalSaving).toBeGreaterThan(20000);
    expect(calc.lines.every((l) => l.finalTotal < l.originalTotal)).toBe(true);
    expect(calc.lines.reduce((s, l) => s + l.finalTotal, 0)).toBe(90200);
  });
});
