import { describe, expect, it } from 'vitest';
import { normalizeSyncKey, syncKeyHint } from '../syncKey';

describe('SYNC_KEY rules', () => {
  it('ignores case, spaces and dashes', () => {
    expect(normalizeSyncKey('abcd-1234')).toBe('ABCD1234');
    expect(normalizeSyncKey(' k7qm 3vxp-9hdt ')).toBe('K7QM3VXP9HDT');
  });

  it('flags keys shorter than 6 letters or digits', () => {
    expect(syncKeyHint('ab-12').level).toBe('error');
    expect(syncKeyHint('ab-12').text).toContain('Minimal 6 huruf atau angka');
    expect(syncKeyHint('abc123').level).toBe('ok');
  });

  it('accepts generated and legacy keys', () => {
    expect(syncKeyHint('K7QM-3VXP-9HDT').level).toBe('ok');
    expect(syncKeyHint('ak_0123456789abcdef0123456789abcdef4821').level).toBe('ok');
    expect(syncKeyHint('').level).toBe('none');
  });
});
