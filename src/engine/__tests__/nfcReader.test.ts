import { describe, expect, it } from 'vitest';
import {
  recordNfcScanIntoCards,
  removeSavedNfcCard,
  type NfcCardReadEvent,
} from '../nfcReader';

describe('nfcReader card snapshot & delta tracking', () => {
  const baseScan: NfcCardReadEvent = {
    ok: true,
    brand: 'Mandiri e-Money',
    cardNumber: '6032 9810 1234 5678',
    uidHex: '04A1B2C3D4',
    balance: 120000,
    colorHex: '#143A6B',
    chipHistory: [],
    historyNote: 'Chip note',
  };

  it('records first tap with delta 0 and computes negative spend delta on second tap', () => {
    const first = recordNfcScanIntoCards([], baseScan, '2026-12-15T08:00:00.000Z');
    expect(first.delta).toBe(0);
    expect(first.scannedCard.tapLogs).toHaveLength(1);
    expect(first.scannedCard.lastBalance).toBe(120000);

    const second = recordNfcScanIntoCards(
      first.updatedCards,
      { ...baseScan, balance: 102500 },
      '2026-12-15T09:15:00.000Z'
    );
    expect(second.delta).toBe(-17500);
    expect(second.scannedCard.tapLogs).toHaveLength(2);
    expect(second.scannedCard.tapLogs[0].delta).toBe(-17500);
  });

  it('detects positive top-up delta and deduplicates rapid identical taps', () => {
    const first = recordNfcScanIntoCards([], baseScan, '2026-12-15T08:00:00.000Z');
    const dup = recordNfcScanIntoCards(first.updatedCards, baseScan, '2026-12-15T08:00:05.000Z');
    expect(dup.scannedCard.tapLogs).toHaveLength(1);

    const topUp = recordNfcScanIntoCards(
      dup.updatedCards,
      { ...baseScan, balance: 220000 },
      '2026-12-15T10:00:00.000Z'
    );
    expect(topUp.delta).toBe(100000);
    expect(topUp.scannedCard.tapLogs).toHaveLength(2);

    const removed = removeSavedNfcCard(topUp.updatedCards, baseScan.uidHex);
    expect(removed).toHaveLength(0);
  });
});
