import { describe, expect, it } from 'vitest';
import { computePaydayPeriods } from '../payday';
import { computePeriodSummary } from '../budget';
import { generateAuditRecommendations } from '../recommendations';
import { mergeById } from '../sync';
import { buildPeriodCsv } from '../csv';
import { isNewerVersion } from '../../version';
import {
  buildOptInSampleData,
  DEFAULT_CATEGORIES,
  DEFAULT_SETTINGS,
} from '../../data/defaults';

describe('recommendations, CSV export, and idempotent sync merge', () => {
  it('generates clear narrative audit recommendations comparing two periods', () => {
    const sample = buildOptInSampleData('2026-12-12');
    const computed = computePaydayPeriods(
      sample.transactions,
      DEFAULT_CATEGORIES,
      [],
      28,
      '2026-12-12'
    );
    expect(computed.periods.length).toBeGreaterThanOrEqual(2);

    const prevPeriod = computed.periods[computed.periods.length - 2];
    const currPeriod = computed.periods[computed.periods.length - 1];

    const prevSummary = computePeriodSummary(
      prevPeriod,
      computed.transactionsByPeriod.get(prevPeriod.id) ?? [],
      [],
      DEFAULT_CATEGORIES,
      DEFAULT_SETTINGS
    );
    const currSummary = computePeriodSummary(
      currPeriod,
      computed.transactionsByPeriod.get(currPeriod.id) ?? [],
      computed.transactionsByPeriod.get(prevPeriod.id) ?? [],
      DEFAULT_CATEGORIES,
      DEFAULT_SETTINGS
    );

    const recs = generateAuditRecommendations(
      currSummary,
      prevSummary,
      [],
      DEFAULT_SETTINGS
    );
    expect(recs.length).toBeGreaterThan(0);
    // Recommendations must never contain em dashes (R-02)
    for (const r of recs) {
      expect(r.title).not.toContain('—');
      expect(r.detail).not.toContain('—');
    }

    const csv = buildPeriodCsv(
      currPeriod,
      currSummary.transactions,
      DEFAULT_CATEGORIES,
      sample.savingsGoals
    );
    expect(csv).toContain('Tanggal,Jenis,Kategori');
    expect(csv).toContain('Gaji periode aktif');
  });

  it('merges repeated backup syncs idempotently without duplicates', () => {
    const local = [
      { id: 'tx_1', updatedAt: '2026-12-10T10:00:00Z', amount: 50000 },
      { id: 'tx_2', updatedAt: '2026-12-11T10:00:00Z', amount: 75000 },
    ];
    const remote = [
      { id: 'tx_1', updatedAt: '2026-12-10T10:00:00Z', amount: 50000 },
      { id: 'tx_2', updatedAt: '2026-12-12T08:00:00Z', amount: 85000 },
      { id: 'tx_3', updatedAt: '2026-12-12T09:00:00Z', amount: 30000 },
    ];

    const mergedOnce = mergeById(local, remote);
    const mergedTwice = mergeById(mergedOnce, remote);

    expect(mergedOnce).toHaveLength(3);
    expect(mergedTwice).toHaveLength(3);
    expect(mergedTwice.find((i) => i.id === 'tx_2')?.amount).toBe(85000);
  });

  it('compares GitHub Release semver tags accurately for in-app updates', () => {
    expect(isNewerVersion('v1.0.1', '1.0.0')).toBe(true);
    expect(isNewerVersion('v1.1.0', '1.0.9')).toBe(true);
    expect(isNewerVersion('v2.0.0', '1.9.9')).toBe(true);
    expect(isNewerVersion('v1.0.0', '1.0.0')).toBe(false);
    expect(isNewerVersion('v0.9.9', '1.0.0')).toBe(false);
  });
});
