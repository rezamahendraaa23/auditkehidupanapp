import { describe, expect, it } from 'vitest';
import { mapApiIndonesiaHolidays } from '../holidayApi';

describe('mapApiIndonesiaHolidays (apiindonesia.id SKB 3 Menteri)', () => {
  const samplePayload = [
    {
      id: '1',
      date: '2026-01-01',
      name: 'Tahun Baru 2026 Masehi',
      type: 'nasional',
      is_joint_leave: 0,
      source: 'SKB 3 Menteri',
    },
    {
      id: '2',
      date: '2026-03-20',
      name: 'Idul Fitri 1447 H',
      type: 'nasional',
      is_joint_leave: 1,
      source: 'SKB 3 Menteri',
    },
    {
      id: '3',
      date: '2026-01-01',
      name: 'Duplikat Tanggal',
      type: 'nasional',
      is_joint_leave: 0,
    },
    {
      id: '4',
      date: 'bad-date',
      name: 'Tidak Valid',
      is_joint_leave: 0,
    },
  ];

  it('includes joint leave with clear label when includeJointLeave is true', () => {
    const out = mapApiIndonesiaHolidays(samplePayload, true);
    expect(out).toHaveLength(2);
    expect(out[0]).toEqual({
      date: '2026-01-01',
      name: 'Tahun Baru 2026 Masehi',
      isCustom: false,
      deletedAt: null,
    });
    expect(out[1]).toEqual({
      date: '2026-03-20',
      name: 'Idul Fitri 1447 H (Cuti Bersama)',
      isCustom: false,
      deletedAt: null,
    });
  });

  it('filters out joint leave when includeJointLeave is false', () => {
    const out = mapApiIndonesiaHolidays(samplePayload, false);
    expect(out).toHaveLength(1);
    expect(out[0].date).toBe('2026-01-01');
  });
});
