import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { FamilyInvite, FamilyLink, FamilySyncPayload } from '../../types/family';

vi.mock('../appsScriptClient', () => ({
  postToAppsScript: vi.fn(),
}));

import { postToAppsScript } from '../appsScriptClient';
import {
  buildInviteMessage,
  createFamilyOnServer,
  decodeInvite,
  encodeInvite,
  FAMILY_SCHEMA_VERSION,
  familyPull,
  familyPush,
  normalizeFamilyPayload,
  recoverFamilyOnServer,
} from '../familySync';

const mockedPost = vi.mocked(postToAppsScript);

const invite: FamilyInvite = {
  v: 1,
  familyId: 'fam_123e4567-e89b-12d3-a456-426614174000',
  familyName: 'Keluarga Réza Bahagia',
  endpointUrl: 'https://script.google.com/macros/s/AKfycbxEXAMPLE/exec',
  familyKey: 'ABCD-EFGH-JKMN',
};

const link: FamilyLink = {
  familyId: invite.familyId,
  familyName: invite.familyName,
  endpointUrl: invite.endpointUrl,
  familyKey: invite.familyKey,
  myMemberId: 'mem_a',
  role: 'anggota',
  joinedAt: '2026-12-01T00:00:00.000Z',
};

const payload: FamilySyncPayload = {
  schemaVersion: FAMILY_SCHEMA_VERSION,
  familyId: invite.familyId,
  exportedAt: '2026-12-17T08:00:00.000Z',
  memberId: 'mem_a',
  transactions: [
    {
      id: 'tx_1',
      type: 'expense',
      amount: 25000,
      date: '2026-12-17',
      categoryId: 'cat_konsumsi',
      goalId: null,
      billId: null,
      billPeriodId: null,
      note: 'Makan siang',
      memberId: 'mem_a',
      createdAt: '2026-12-17T08:00:00.000Z',
      updatedAt: '2026-12-17T08:00:00.000Z',
      deletedAt: null,
    },
  ],
  members: [
    {
      id: 'mem_a',
      name: 'Ani',
      role: 'anggota',
      payday: 25,
      paydayHolidayPolicy: 'previous_workday',
      color: '#1958B8',
      joinedAt: '2026-12-01T00:00:00.000Z',
      updatedAt: '2026-12-01T00:00:00.000Z',
      deletedAt: null,
    },
  ],
};

describe('invite code', () => {
  it('round-trips through encode and decode, including non-ASCII names', () => {
    const code = encodeInvite(invite);
    expect(code.startsWith('REKA-KELUARGA:')).toBe(true);
    expect(code).toMatch(/^REKA-KELUARGA:[A-Za-z0-9_-]+$/);
    expect(decodeInvite(code)).toEqual(invite);
  });

  it('finds the code inside a longer WhatsApp message', () => {
    const message = buildInviteMessage(invite);
    expect(message).toContain('Pengaturan');
    expect(message).toContain('Gabung');
    expect(message).not.toContain('—');
    const pasted = `[17/12 08.00] Reza: ${message}\n\nDitunggu ya!`;
    expect(decodeInvite(pasted)).toEqual(invite);
  });

  it('rejects garbage and invites with missing or unsafe fields', () => {
    expect(decodeInvite('')).toBeNull();
    expect(decodeInvite('halo apa kabar')).toBeNull();
    expect(decodeInvite('REKA-KELUARGA:!!!')).toBeNull();
    expect(decodeInvite('REKA-KELUARGA:bm90LWpzb24')).toBeNull();
    expect(decodeInvite(encodeInvite({ ...invite, endpointUrl: 'http://script.google.com/x/exec' }))).toBeNull();
    expect(decodeInvite(encodeInvite({ ...invite, familyKey: '  ' }))).toBeNull();
    expect(decodeInvite(encodeInvite({ ...invite, familyId: '' }))).toBeNull();
  });
});

describe('normalizeFamilyPayload', () => {
  it('returns null for non-objects', () => {
    expect(normalizeFamilyPayload(null)).toBeNull();
    expect(normalizeFamilyPayload('x')).toBeNull();
    expect(normalizeFamilyPayload([])).toBeNull();
  });

  it('defaults missing arrays, drops rows without id and coerces values', () => {
    const out = normalizeFamilyPayload({
      familyId: 'fam_1',
      familyName: 'Keluarga Kita',
      transactions: [
        { id: 'tx_1', amount: '15000', memberId: 'mem_a', goalId: '', deletedAt: '' },
        { amount: 1 },
        { id: '' },
        null,
      ],
      members: [{ id: 'mem_a', name: 'Ani', role: 'admin', payday: 'x' }, { name: 'tanpa id' }],
      settings: { familyName: 'Keluarga Kita', savingsTargetPercent: '20', savingsTargetBase: 'salary_only' },
    });
    expect(out).not.toBeNull();
    expect(out!.schemaVersion).toBe(FAMILY_SCHEMA_VERSION);
    expect(out!.familyName).toBe('Keluarga Kita');
    expect(out!.transactions).toHaveLength(1);
    expect(out!.transactions[0]).toMatchObject({ id: 'tx_1', amount: 15000, goalId: null, deletedAt: null, memberId: 'mem_a' });
    expect(out!.members).toEqual([
      expect.objectContaining({ id: 'mem_a', role: 'anggota', payday: 28, paydayHolidayPolicy: 'previous_workday' }),
    ]);
    expect(out!.categories).toEqual([]);
    expect(out!.savingsGoals).toEqual([]);
    expect(out!.recurringBills).toEqual([]);
    expect(out!.settings).toEqual({
      familyName: 'Keluarga Kita',
      savingsTargetPercent: 20,
      savingsTargetBase: 'salary_only',
      updatedAt: '',
    });
    expect(out!.settings).not.toHaveProperty('payMode');
    expect(out!.settings).not.toHaveProperty('familyPayday');
    expect(out!.settings).not.toHaveProperty('familyPaydayPolicy');
  });

  it('passes earns through; missing or blank means the member earns', () => {
    const out = normalizeFamilyPayload({
      familyId: 'fam_1',
      members: [
        { id: 'm_missing', name: 'A' },
        { id: 'm_blank', name: 'B', earns: '' },
        { id: 'm_true', name: 'C', earns: true },
        { id: 'm_false', name: 'D', earns: false },
        { id: 'm_false_text', name: 'E', earns: 'FALSE' },
        { id: 'm_zero', name: 'F', earns: 0 },
      ],
    });
    expect(out!.members.map((m) => [m.id, m.earns])).toEqual([
      ['m_missing', true],
      ['m_blank', true],
      ['m_true', true],
      ['m_false', false],
      ['m_false_text', false],
      ['m_zero', false],
    ]);
  });

  it('clamps member pay dates to 1 to 28', () => {
    const out = normalizeFamilyPayload({
      familyId: 'fam_1',
      members: [
        { id: 'a', payday: 31 },
        { id: 'b', payday: '0' },
        { id: 'c', payday: '15.4' },
        { id: 'd', payday: '' },
        { id: 'e', payday: 'x' },
      ],
    });
    expect(out!.members.map((m) => m.payday)).toEqual([28, 1, 15, 28, 28]);
  });

  it('passes the family pay settings through, sanitized', () => {
    const good = normalizeFamilyPayload({
      familyId: 'fam_1',
      settings: {
        familyName: 'Keluarga Kita',
        payMode: 'each',
        familyPayday: '25',
        familyPaydayPolicy: 'next_workday',
        savingsTargetPercent: 10,
        savingsTargetBase: 'all_income',
        updatedAt: '2026-12-18T00:00:00.000Z',
      },
    });
    expect(good!.settings).toEqual({
      familyName: 'Keluarga Kita',
      payMode: 'each',
      familyPayday: 25,
      familyPaydayPolicy: 'next_workday',
      savingsTargetPercent: 10,
      savingsTargetBase: 'all_income',
      updatedAt: '2026-12-18T00:00:00.000Z',
    });

    expect(normalizeFamilyPayload({ settings: { payMode: 'single', familyPayday: 31 } })!.settings).toMatchObject({
      payMode: 'single',
      familyPayday: 28,
    });
    expect(normalizeFamilyPayload({ settings: { familyPayday: -3 } })!.settings!.familyPayday).toBe(1);

    const bad = normalizeFamilyPayload({
      settings: { payMode: 'both', familyPayday: 'abc', familyPaydayPolicy: 'whenever' },
    });
    expect(bad!.settings).not.toHaveProperty('payMode');
    expect(bad!.settings).not.toHaveProperty('familyPayday');
    expect(bad!.settings).not.toHaveProperty('familyPaydayPolicy');
    expect(normalizeFamilyPayload({ settings: { familyPayday: true } })!.settings).not.toHaveProperty('familyPayday');
  });
});

describe('familyPush / familyPull', () => {
  beforeEach(() => {
    mockedPost.mockReset();
  });

  it('pushes with the admin key and pulls a normalized payload', async () => {
    mockedPost.mockResolvedValueOnce({ ok: true, message: 'Tersinkron.', syncedAt: '2026-12-17T08:01:00.000Z' });
    const pushed = await familyPush(link, payload, ' ADMINKEY ');
    expect(pushed).toEqual({ ok: true, message: 'Tersinkron.', syncedAt: '2026-12-17T08:01:00.000Z' });
    expect(mockedPost).toHaveBeenLastCalledWith(link.endpointUrl, {
      action: 'familyPush',
      familyKey: link.familyKey,
      payload,
      syncKey: 'ADMINKEY',
    });

    mockedPost.mockResolvedValueOnce({
      ok: true,
      message: 'Diperbarui.',
      syncedAt: '2026-12-17T08:02:00.000Z',
      payload: { ...payload, members: [...payload.members, { name: 'no id' }] },
    });
    const pulled = await familyPull(link);
    expect(mockedPost).toHaveBeenLastCalledWith(link.endpointUrl, {
      action: 'familyPull',
      familyKey: link.familyKey,
      familyId: link.familyId,
      memberId: 'mem_a',
    });
    expect(pulled.ok).toBe(true);
    expect(pulled.syncedAt).toBe('2026-12-17T08:02:00.000Z');
    expect(pulled.payload?.members).toHaveLength(1);
    expect(pulled.payload?.transactions[0].id).toBe('tx_1');
  });

  it('does not send syncKey for a member push', async () => {
    mockedPost.mockResolvedValueOnce({ ok: true, message: 'ok', syncedAt: 'x' });
    await familyPush(link, payload);
    expect(mockedPost.mock.calls[0][1]).not.toHaveProperty('syncKey');
  });

  it('resolves to ok:false instead of throwing when the network fails', async () => {
    mockedPost.mockRejectedValue(new Error('Server Google Sheet membalas HTTP 502.'));
    await expect(familyPush(link, payload)).resolves.toEqual({
      ok: false,
      message: 'Server Google Sheet membalas HTTP 502.',
    });
    const pulled = await familyPull(link);
    expect(pulled.ok).toBe(false);
    expect(pulled.payload).toBeUndefined();
  });

  it('reports offline when the device has no connection', async () => {
    const spy = vi.spyOn(globalThis, 'navigator', 'get').mockReturnValue({ onLine: false } as Navigator);
    try {
      const pulled = await familyPull(link);
      expect(pulled).toEqual({ ok: false, message: expect.stringContaining('offline') });
      expect(mockedPost).not.toHaveBeenCalled();
    } finally {
      spy.mockRestore();
    }
  });

  it('passes the server message through when the server refuses', async () => {
    mockedPost.mockResolvedValueOnce({ ok: false, message: 'Kamu sudah dikeluarkan dari keluarga ini.' });
    await expect(familyPull(link)).resolves.toEqual({
      ok: false,
      message: 'Kamu sudah dikeluarkan dari keluarga ini.',
    });
  });

  it('passes skipped, adminKeyRejected and an upgraded familyKey through on push', async () => {
    mockedPost.mockResolvedValueOnce({
      ok: true,
      message: 'Tersinkron.',
      syncedAt: 'x',
      skipped: 2,
      adminKeyRejected: true,
      familyKey: 'NEWK-EYNE-WKEY',
    });
    await expect(familyPush(link, payload, 'WRONGKEY')).resolves.toEqual({
      ok: true,
      message: 'Tersinkron.',
      syncedAt: 'x',
      skipped: 2,
      adminKeyRejected: true,
      familyKey: 'NEWK-EYNE-WKEY',
    });
    expect((mockedPost.mock.calls[0][1] as { payload: FamilySyncPayload }).payload.memberId).toBe('mem_a');
  });

  it('leaves the optional push fields out when the server does not send them', async () => {
    mockedPost.mockResolvedValueOnce({ ok: true, message: 'ok', syncedAt: 'x', skipped: 0, adminKeyRejected: false });
    const pushed = await familyPush(link, payload);
    expect(pushed.skipped).toBe(0);
    expect(pushed).not.toHaveProperty('adminKeyRejected');
    expect(pushed).not.toHaveProperty('familyKey');
  });

  it('passes an upgraded familyKey through on pull', async () => {
    mockedPost.mockResolvedValueOnce({ ok: true, message: 'ok', payload, familyKey: 'NEWK-EYNE-WKEY' });
    const pulled = await familyPull(link);
    expect(pulled.ok).toBe(true);
    expect(pulled.familyKey).toBe('NEWK-EYNE-WKEY');

    mockedPost.mockResolvedValueOnce({ ok: true, message: 'ok', payload });
    expect(await familyPull(link)).not.toHaveProperty('familyKey');
  });
});

describe('createFamilyOnServer / recoverFamilyOnServer', () => {
  beforeEach(() => {
    mockedPost.mockReset();
  });

  it('flags exists when the Sheet already has a family', async () => {
    mockedPost.mockResolvedValueOnce({ ok: false, exists: true, message: 'Sudah ada keluarga.' });
    const created = await createFamilyOnServer(invite.endpointUrl, 'ADMINKEY', {
      familyName: 'Keluarga Kita',
      member: payload.members[0],
      categories: [],
      settings: { familyName: 'Keluarga Kita', savingsTargetPercent: 20, savingsTargetBase: 'all_income', updatedAt: '' },
    });
    expect(created).toEqual({ ok: false, message: 'Sudah ada keluarga.', exists: true });

    mockedPost.mockResolvedValueOnce({ ok: false, message: 'Hanya pengelola.' });
    const refused = await createFamilyOnServer(invite.endpointUrl, 'ADMINKEY', {
      familyName: 'Keluarga Kita',
      member: payload.members[0],
      categories: [],
      settings: { familyName: 'Keluarga Kita', savingsTargetPercent: 20, savingsTargetBase: 'all_income', updatedAt: '' },
    });
    expect(refused).not.toHaveProperty('exists');
  });

  it('recovers the family link and a normalized payload', async () => {
    mockedPost.mockResolvedValueOnce({
      ok: true,
      message: 'Tersambung lagi.',
      familyId: invite.familyId,
      familyKey: 'ABCD-EFGH-JKMN',
      payload: { ...payload, members: [...payload.members, { name: 'no id' }] },
    });
    const recovered = await recoverFamilyOnServer(` ${invite.endpointUrl} `, ' ADMINKEY ');
    expect(mockedPost).toHaveBeenLastCalledWith(invite.endpointUrl, {
      action: 'familyRecover',
      syncKey: 'ADMINKEY',
    });
    expect(recovered.ok).toBe(true);
    expect(recovered.message).toBe('Tersambung lagi.');
    expect(recovered.familyId).toBe(invite.familyId);
    expect(recovered.familyKey).toBe('ABCD-EFGH-JKMN');
    expect(recovered.payload?.members).toHaveLength(1);
    expect(recovered.payload?.transactions[0].id).toBe('tx_1');
  });

  it('fails cleanly when setup is missing, the server refuses or the reply is broken', async () => {
    const missing = await recoverFamilyOnServer('', 'ADMINKEY');
    expect(missing.ok).toBe(false);
    expect(mockedPost).not.toHaveBeenCalled();

    mockedPost.mockResolvedValueOnce({ ok: false, message: 'Belum ada keluarga di Google Sheet ini.' });
    await expect(recoverFamilyOnServer(invite.endpointUrl, 'ADMINKEY')).resolves.toEqual({
      ok: false,
      message: 'Belum ada keluarga di Google Sheet ini.',
    });

    mockedPost.mockResolvedValueOnce({ ok: true, message: 'ok', familyId: invite.familyId, familyKey: 'K' });
    const broken = await recoverFamilyOnServer(invite.endpointUrl, 'ADMINKEY');
    expect(broken.ok).toBe(false);
    expect(broken.payload).toBeUndefined();
  });
});
