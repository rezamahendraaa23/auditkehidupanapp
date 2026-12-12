import { describe, expect, it } from 'vitest';
import {
  buildGroupWaMessage,
  buildIndividualWaMessage,
  buildWaDeepLink,
  computeSplitBill,
  normalizeWaPhone,
  parseReceiptTextOffline,
} from '../splitBill';
import type { SplitBillItem, SplitParticipant } from '../../types/finance';

describe('Split Bill deterministic engine (Kopi Kenangan real receipt case)', () => {
  const participants: SplitParticipant[] = [
    { id: 'me', name: 'Saya', phoneWa: '', isMe: true },
    { id: 'p_andi', name: 'Andi', phoneWa: '0812-3456-7890' },
    { id: 'p_budi', name: 'Budi', phoneWa: '+62 813 9988 7766' },
    { id: 'p_citra', name: 'Citra', phoneWa: '85711223344' },
  ];

  // Exact items from user's Kopi Kenangan delivery receipt (gross 120.000, Take Away 2.000, Final Paid 90.200)
  const items: SplitBillItem[] = [
    {
      id: 'i1',
      name: 'Kopi Kenangan Mantan Less Sugar',
      unitPrice: 19000,
      qty: 1,
      mode: 'assigned',
      assigneeIds: ['me'],
    },
    {
      id: 'i2',
      name: 'Creamy Aren Latte',
      unitPrice: 23000,
      qty: 1,
      mode: 'assigned',
      assigneeIds: ['p_andi'],
    },
    {
      id: 'i3',
      name: 'Roti Coklat Klasik',
      unitPrice: 9000,
      qty: 1,
      mode: 'assigned',
      assigneeIds: ['me'],
    },
    {
      id: 'i4',
      name: 'Bluebericano',
      unitPrice: 19000,
      qty: 1,
      mode: 'assigned',
      assigneeIds: ['p_budi'],
    },
    {
      id: 'i5',
      name: 'Kopi Kenangan Mantan Normal Sugar',
      unitPrice: 19000,
      qty: 1,
      mode: 'assigned',
      assigneeIds: ['p_citra'],
    },
    {
      id: 'i6',
      name: 'Choco Peanut Butter Panini',
      unitPrice: 19000,
      qty: 1,
      mode: 'assigned',
      assigneeIds: ['p_andi'],
    },
    {
      id: 'i7',
      name: 'Roti Susu Manis',
      unitPrice: 10000,
      qty: 1,
      mode: 'assigned',
      assigneeIds: ['p_budi'],
    },
    {
      id: 'i8',
      name: 'Take Away 3 - 2000',
      unitPrice: 2000,
      qty: 1,
      mode: 'shared_equal',
      assigneeIds: [],
    },
  ];

  it('splits Take Away equally and discount proportionally with Rp0 rounding error to Rp90.200', () => {
    const res = computeSplitBill(participants, items, 90200);
    expect(res.personalSubtotal).toBe(118000);
    expect(res.sharedSubtotal).toBe(2000);
    expect(res.grossSubtotal).toBe(120000);
    expect(res.netAdjustment).toBe(-29800);
    expect(res.exactMatch).toBe(true);
    expect(res.sumOfShares).toBe(90200);

    // Every active participant gets Rp500 equal share of Rp2.000 Take Away
    for (const b of res.breakdowns) {
      expect(b.sharedFeeShare).toBe(500);
      expect(b.personalSubtotal + b.sharedFeeShare + b.discountOrFeeShare).toBe(
        b.finalAmount
      );
    }

    const andi = res.breakdowns.find((b) => b.participant.id === 'p_andi')!;
    const citra = res.breakdowns.find((b) => b.participant.id === 'p_citra')!;
    expect(andi.finalAmount).toBeGreaterThan(citra.finalAmount);
  });

  it('normalizes Indonesian WA phone numbers and builds valid wa.me links and messages', () => {
    expect(normalizeWaPhone('0812-3456-7890')).toBe('6281234567890');
    expect(normalizeWaPhone('+62 813 9988 7766')).toBe('6281399887766');
    expect(normalizeWaPhone('85711223344')).toBe('6285711223344');

    const res = computeSplitBill(participants, items, 90200);
    const andi = res.breakdowns.find((b) => b.participant.id === 'p_andi')!;
    const msg = buildIndividualWaMessage({
      title: 'Kopi Kenangan',
      date: '2026-12-13',
      person: andi,
      calc: res,
      paymentNote: 'Blu BCA 001234 a.n. Reza',
    });
    expect(msg).toContain('Halo Andi');
    expect(msg).toContain('Take Away');
    expect(msg).toContain('Blu BCA 001234');
    expect(msg).not.toContain('—');

    const link = buildWaDeepLink(andi.participant.phoneWa, msg);
    expect(link.startsWith('https://wa.me/6281234567890?text=')).toBe(true);

    const groupMsg = buildGroupWaMessage({
      title: 'Kopi Kenangan',
      date: '2026-12-13',
      calc: res,
    });
    expect(groupMsg).toContain('Pas Rp0 selisih');
    expect(groupMsg).not.toContain('—');
  });

  it('parses offline pasted Indonesian receipt text and auto-detects Take Away as shared', () => {
    const raw = [
      'Kopi Kenangan',
      'Kopi Mantan 19.000',
      'Roti Coklat 9.000',
      'Take Away 3 - 2000 Rp2.000',
      'Total Rp24.500',
    ].join('\n');
    const draft = parseReceiptTextOffline(raw);
    expect(draft.merchant).toBe('Kopi Kenangan');
    expect(draft.finalTotal).toBe(24500);
    expect(draft.items).toHaveLength(3);
    expect(draft.items[2].isShared).toBe(true);
  });
});
