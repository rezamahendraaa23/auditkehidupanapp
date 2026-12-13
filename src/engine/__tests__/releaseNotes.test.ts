import { describe, expect, it } from 'vitest';
import { parseReleaseNotes } from '../releaseNotes';

describe('parseReleaseNotes', () => {
  const md = [
    '## Audit Kehidupan v1.1.4',
    '',
    '- **Tagihan tidak lagi tercatat dobel**: kalau pembayaran sudah dicatat manual, tombol **Bayar** menandainya.',
    '- **Split Bill lebih ringkas**: ongkir dibagi rata.',
    '- Perbaikan kecil di `Pengaturan`.',
    '',
    '> Tempel ulang `apps-script/Code.gs` lalu Deploy.',
  ].join('\n');

  it('splits bold leads into titles and strips markdown markers', () => {
    const r = parseReleaseNotes(md);
    expect(r.items).toHaveLength(3);
    expect(r.items[0]).toEqual({
      title: 'Tagihan tidak lagi tercatat dobel',
      text: 'kalau pembayaran sudah dicatat manual, tombol Bayar menandainya.',
    });
    expect(r.items[2]).toEqual({ title: null, text: 'Perbaikan kecil di Pengaturan.' });
    expect(JSON.stringify(r)).not.toContain('**');
  });

  it('keeps blockquotes as notes and drops headings', () => {
    const r = parseReleaseNotes(md);
    expect(r.notes).toEqual(['Tempel ulang apps-script/Code.gs lalu Deploy.']);
    expect(r.items.some((i) => i.text.includes('Audit Kehidupan v1.1.4'))).toBe(false);
  });
});
