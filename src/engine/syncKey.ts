/**
 * SYNC_KEY rules, mirrored from apps-script/Code.gs (the server is the authority):
 * - a key the user picks is 6 to 32 letters (A-Z) and/or digits (0-9);
 * - letter case, spaces and dashes do not count, so "abcd-1234" equals "ABCD1234";
 * - auto-generated keys are 12 characters, shown as XXXX-XXXX-XXXX.
 * Keys from older versions ("ak_" + hex, or custom keys with symbols) still work on the
 * server, so the app only blocks keys that are clearly too short.
 */

export function normalizeSyncKey(value: string): string {
  return value.replace(/[\s-]/g, '').toUpperCase();
}

export interface SyncKeyHint {
  level: 'none' | 'ok' | 'error';
  text: string;
}

export function syncKeyHint(value: string): SyncKeyHint {
  const n = normalizeSyncKey(value);
  if (!n) {
    return {
      level: 'none',
      text: 'Salin dari dashboard web. Kunci dibuat atau diganti di sana, lewat tombol Kunci dan API.',
    };
  }
  if (n.length < 6) {
    return { level: 'error', text: `Minimal 6 huruf atau angka (sekarang ${n.length}).` };
  }
  if (/[^A-Z0-9]/.test(n) || n.length > 32) {
    return { level: 'ok', text: 'Kunci format lama, tetap berlaku selama sama dengan di sheet.' };
  }
  return {
    level: 'ok',
    text: `${n.length} huruf atau angka. Huruf besar/kecil, spasi, dan tanda hubung tidak berpengaruh.`,
  };
}
