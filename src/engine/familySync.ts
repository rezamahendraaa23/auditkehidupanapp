import type {
  Category,
  PaydayHolidayPolicy,
  RecurringBill,
  SavingsGoal,
  Transaction,
} from '../types/finance';
import type {
  FamilyInvite,
  FamilyLink,
  FamilyMember,
  FamilySharedSettings,
  FamilySyncPayload,
} from '../types/family';
import { postToAppsScript } from './appsScriptClient';

export const FAMILY_SCHEMA_VERSION = 1;

/**
 * The Apps Script data version (sent back on pull and join) from which the family tabs
 * keep transfers between members and the gold/stock details of a saving (v2.4.0).
 * An older script drops those columns, so the app does not offer them until it is updated.
 */
export const FAMILY_SCHEMA_NEW_RECORDS = 3;

const INVITE_PREFIX = 'REKA-KELUARGA:';
const INVITE_PATTERN = /REKA-KELUARGA:\s*([A-Za-z0-9_-]+)/i;

const MSG_OFFLINE = 'Kamu sedang offline. Sambungkan internet dulu, lalu coba lagi.';
const MSG_NETWORK = 'Gagal menghubungi Google Sheet keluarga. Coba lagi sebentar lagi ya.';
const MSG_BAD_REPLY = 'Balasan Google Sheet keluarga tidak bisa dibaca. Pastikan Code.gs terbaru sudah di-deploy.';
const MSG_NEED_ADMIN_SETUP =
  'URL Apps Script dan Kunci Sinkronisasi harus diisi dulu di Pengaturan, Cadangan.';
const MSG_BAD_LINK = 'Data keluarga di HP ini tidak lengkap. Coba gabung lagi lewat undangan ya.';

// ---------------------------------------------------------------------------
// Invite code
// ---------------------------------------------------------------------------

function toBase64Url(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) binary += String.fromCharCode(bytes[i]);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(code: string): string | null {
  try {
    const b64 = code.replace(/-/g, '+').replace(/_/g, '/');
    const padded = b64 + '='.repeat((4 - (b64.length % 4)) % 4);
    const binary = atob(padded);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return null;
  }
}

function isHttpsUrl(value: string): boolean {
  try {
    return new URL(value).protocol === 'https:';
  } catch {
    return false;
  }
}

export function encodeInvite(inv: FamilyInvite): string {
  const body: FamilyInvite = {
    v: 1,
    familyId: inv.familyId,
    familyName: inv.familyName,
    endpointUrl: inv.endpointUrl,
    familyKey: inv.familyKey,
  };
  return INVITE_PREFIX + toBase64Url(JSON.stringify(body));
}

/** Finds and checks an invite code, also inside a longer pasted WhatsApp message. */
export function decodeInvite(text: string): FamilyInvite | null {
  if (typeof text !== 'string') return null;
  const match = INVITE_PATTERN.exec(text);
  if (!match) return null;
  const json = fromBase64Url(match[1]);
  if (!json) return null;

  let raw: unknown;
  try {
    raw = JSON.parse(json);
  } catch {
    return null;
  }
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  if (r.v !== 1) return null;

  const familyId = typeof r.familyId === 'string' ? r.familyId.trim() : '';
  const familyKey = typeof r.familyKey === 'string' ? r.familyKey.trim() : '';
  const endpointUrl = typeof r.endpointUrl === 'string' ? r.endpointUrl.trim() : '';
  const familyName = typeof r.familyName === 'string' ? r.familyName.trim() : '';
  if (!familyId || !familyKey || !isHttpsUrl(endpointUrl)) return null;

  return { v: 1, familyId, familyName: familyName || 'Keluarga', endpointUrl, familyKey };
}

/** A short WhatsApp-ready message carrying the invite code. */
export function buildInviteMessage(inv: FamilyInvite): string {
  const name = inv.familyName.trim() || 'keluarga kita';
  return [
    `Yuk gabung ke buku keuangan "${name}" di RÉKA, biar catatan uang kita rapi bareng.`,
    '',
    'Cara gabung:',
    '1. Buka RÉKA',
    '2. Masuk Pengaturan, lalu Keluarga',
    '3. Ketuk Gabung, lalu tempel pesan ini',
    '',
    'Kode undangan (jangan dibagikan ke orang lain):',
    encodeInvite(inv),
  ].join('\n');
}

// ---------------------------------------------------------------------------
// Payload parsing
// ---------------------------------------------------------------------------

type Row = Record<string, unknown>;

function isRow(v: unknown): v is Row {
  return Boolean(v) && typeof v === 'object' && !Array.isArray(v);
}

function hasId(v: unknown): v is Row & { id: string } {
  return isRow(v) && typeof v.id === 'string' && v.id.trim() !== '';
}

function str(v: unknown, fallback = ''): string {
  return typeof v === 'string' ? v : v === null || v === undefined ? fallback : String(v);
}

function optStr(v: unknown): string | null {
  const s = str(v);
  return s ? s : null;
}

function num(v: unknown, fallback = 0): number {
  const n = typeof v === 'number' ? v : Number(v);
  return Number.isFinite(n) ? n : fallback;
}

const PAYDAY_POLICIES: PaydayHolidayPolicy[] = ['previous_workday', 'next_workday', 'exact'];

function isPolicy(v: unknown): v is PaydayHolidayPolicy {
  return PAYDAY_POLICIES.includes(v as PaydayHolidayPolicy);
}

/** Pay dates run 1 to 28 so every month has one; anything that is not a number gives 28 */
function clampPayday(v: unknown): number {
  if (v === null || v === undefined || v === '' || typeof v === 'boolean') return 28;
  const n = Math.round(num(v, NaN));
  return Number.isFinite(n) ? Math.min(28, Math.max(1, n)) : 28;
}

/** Missing or blank means true (members from before the field existed) */
function earnsFlag(v: unknown): boolean {
  if (v === null || v === undefined || v === '') return true;
  return !(v === false || v === 0 || v === '0' || String(v).toLowerCase() === 'false');
}

function normalizeMember(r: Row & { id: string }): FamilyMember {
  return {
    id: r.id,
    name: str(r.name),
    role: r.role === 'pengelola' ? 'pengelola' : 'anggota',
    payday: clampPayday(r.payday),
    paydayHolidayPolicy: isPolicy(r.paydayHolidayPolicy) ? r.paydayHolidayPolicy : 'previous_workday',
    earns: earnsFlag(r.earns),
    color: str(r.color) || '#1958B8',
    joinedAt: str(r.joinedAt),
    updatedAt: str(r.updatedAt),
    deletedAt: optStr(r.deletedAt),
  };
}

/** A blank sheet cell or a broken value is no number at all */
function optNum(v: unknown): number | null {
  if (v === null || v === undefined || v === '' || typeof v === 'boolean') return null;
  const n = num(v, NaN);
  return Number.isFinite(n) ? n : null;
}

function normalizeTransaction(r: Row & { id: string }): Transaction {
  const tx = {
    ...r,
    amount: num(r.amount),
    goalId: optStr(r.goalId),
    billId: optStr(r.billId),
    billPeriodId: optStr(r.billPeriodId),
    note: str(r.note),
    memberId: optStr(r.memberId),
    createdAt: str(r.createdAt),
    updatedAt: str(r.updatedAt),
    deletedAt: optStr(r.deletedAt),
  } as Record<string, unknown>;
  // Newer columns: only set when the server sent them, so an older server's rows stay as they were
  if ('toMemberId' in r) tx.toMemberId = optStr(r.toMemberId);
  if ('assetSymbol' in r) tx.assetSymbol = optStr(r.assetSymbol);
  if ('assetQty' in r) tx.assetQty = optNum(r.assetQty);
  if ('assetPrice' in r) tx.assetPrice = optNum(r.assetPrice);
  return tx as unknown as Transaction;
}

function normalizeGoal(r: Row & { id: string }): SavingsGoal {
  const goal = { ...r } as Record<string, unknown>;
  if ('assetKind' in r) {
    goal.assetKind = r.assetKind === 'gold' || r.assetKind === 'stock' ? r.assetKind : 'cash';
  }
  return goal as unknown as SavingsGoal;
}

function rowsWithId<T>(value: unknown, map: (r: Row & { id: string }) => T): T[] {
  return Array.isArray(value) ? value.filter(hasId).map(map) : [];
}

function normalizeSettings(v: unknown): FamilySharedSettings | undefined {
  if (!isRow(v)) return undefined;
  const out: FamilySharedSettings = {
    familyName: str(v.familyName),
    savingsTargetPercent: num(v.savingsTargetPercent),
    savingsTargetBase: v.savingsTargetBase === 'salary_only' ? 'salary_only' : 'all_income',
    updatedAt: str(v.updatedAt),
  };
  // Optional fields stay out when unset or broken, so the app's own defaults apply
  if (v.payMode === 'single' || v.payMode === 'each') out.payMode = v.payMode;
  if (
    v.familyPayday !== null &&
    v.familyPayday !== undefined &&
    v.familyPayday !== '' &&
    typeof v.familyPayday !== 'boolean' &&
    Number.isFinite(num(v.familyPayday, NaN))
  ) {
    out.familyPayday = clampPayday(v.familyPayday);
  }
  if (isPolicy(v.familyPaydayPolicy)) out.familyPaydayPolicy = v.familyPaydayPolicy;
  return out;
}

/** Defensive parse of a payload from the server: arrays default to [], rows without id are dropped. */
export function normalizeFamilyPayload(raw: unknown): FamilySyncPayload | null {
  if (!isRow(raw)) return null;
  const payload: FamilySyncPayload = {
    // An Apps Script from before v2.3.0 sends 1 or nothing: the app then knows to warn
    schemaVersion: num(raw.schemaVersion, 1),
    familyId: str(raw.familyId),
    exportedAt: str(raw.exportedAt),
    memberId: str(raw.memberId),
    transactions: rowsWithId(raw.transactions, normalizeTransaction),
    members: rowsWithId(raw.members, normalizeMember),
    categories: rowsWithId(raw.categories, (r) => r as unknown as Category),
    savingsGoals: rowsWithId(raw.savingsGoals, normalizeGoal),
    recurringBills: rowsWithId(raw.recurringBills, (r) => r as unknown as RecurringBill),
  };
  if (typeof raw.familyName === 'string') payload.familyName = raw.familyName;
  const settings = normalizeSettings(raw.settings);
  if (settings) payload.settings = settings;
  return payload;
}

// ---------------------------------------------------------------------------
// Server calls. Every call resolves; failures come back as { ok: false, message }.
// ---------------------------------------------------------------------------

interface ServerReply {
  ok?: unknown;
  message?: unknown;
  [key: string]: unknown;
}

type Failure = { ok: false; message: string };

function isOffline(): boolean {
  return typeof navigator !== 'undefined' && navigator.onLine === false;
}

async function callFamily(endpointUrl: string, body: Record<string, unknown>): Promise<ServerReply> {
  if (isOffline()) return { ok: false, message: MSG_OFFLINE };
  try {
    const reply = await postToAppsScript<unknown>(endpointUrl, body);
    if (!isRow(reply)) return { ok: false, message: MSG_BAD_REPLY };
    return reply;
  } catch (err) {
    if (isOffline()) return { ok: false, message: MSG_OFFLINE };
    const message = err instanceof Error && err.message ? err.message : MSG_NETWORK;
    return { ok: false, message };
  }
}

function replyFailed(reply: ServerReply, fallback: string): Failure | null {
  if (reply.ok === true) return null;
  return { ok: false, message: typeof reply.message === 'string' && reply.message ? reply.message : fallback };
}

function replyMessage(reply: ServerReply, fallback: string): string {
  return typeof reply.message === 'string' && reply.message ? reply.message : fallback;
}

function linkUsable(link: FamilyLink): boolean {
  return Boolean(link && link.endpointUrl?.trim() && link.familyKey?.trim() && link.familyId);
}

export async function createFamilyOnServer(
  endpointUrl: string,
  syncKey: string,
  input: {
    familyName: string;
    member: FamilyMember;
    categories: Category[];
    settings: FamilySharedSettings;
    /** Start over: wipes the old family's tabs and invalidates old invites */
    replace?: boolean;
  }
): Promise<{
  ok: boolean;
  message: string;
  familyId?: string;
  familyKey?: string;
  /** The server refused because this Sheet already has a family (offer recover or replace) */
  exists?: boolean;
}> {
  const cleanUrl = endpointUrl.trim();
  const cleanKey = syncKey.trim();
  if (!cleanUrl || !cleanKey) return { ok: false, message: MSG_NEED_ADMIN_SETUP };

  const reply = await callFamily(cleanUrl, {
    action: 'familyCreate',
    syncKey: cleanKey,
    familyName: input.familyName,
    member: input.member,
    categories: input.categories,
    settings: input.settings,
    replace: input.replace === true,
  });
  const failed = replyFailed(reply, 'Keluarga belum bisa dibuat. Coba lagi ya.');
  if (failed) return reply.exists === true ? { ...failed, exists: true } : failed;
  if (typeof reply.familyId !== 'string' || typeof reply.familyKey !== 'string') {
    return { ok: false, message: MSG_BAD_REPLY };
  }
  return {
    ok: true,
    message: replyMessage(reply, 'Keluarga sudah jadi.'),
    familyId: reply.familyId,
    familyKey: reply.familyKey,
  };
}

export async function joinFamilyOnServer(
  invite: FamilyInvite,
  member: FamilyMember
): Promise<{ ok: boolean; message: string; payload?: FamilySyncPayload }> {
  const reply = await callFamily(invite.endpointUrl, {
    action: 'familyJoin',
    familyKey: invite.familyKey,
    familyId: invite.familyId,
    member,
  });
  const failed = replyFailed(reply, 'Belum bisa gabung ke keluarga. Coba lagi ya.');
  if (failed) return failed;
  const payload = normalizeFamilyPayload(reply.payload);
  if (!payload) return { ok: false, message: MSG_BAD_REPLY };
  return { ok: true, message: replyMessage(reply, 'Kamu sudah bergabung.'), payload };
}

export interface FamilyPushResult {
  ok: boolean;
  message: string;
  syncedAt?: string;
  /** Records the server left out because they belong to another member */
  skipped?: number;
  /** A syncKey was sent but did not verify; the push was handled as a plain member */
  adminKeyRejected?: boolean;
  /** Present when the device used the key from before a rotation: save it as the new key */
  familyKey?: string;
}

export async function familyPush(
  link: FamilyLink,
  payload: FamilySyncPayload,
  adminSyncKey?: string
): Promise<FamilyPushResult> {
  if (!linkUsable(link)) return { ok: false, message: MSG_BAD_LINK };
  const body: Record<string, unknown> = {
    action: 'familyPush',
    familyKey: link.familyKey,
    payload,
  };
  const cleanAdminKey = adminSyncKey?.trim();
  if (cleanAdminKey) body.syncKey = cleanAdminKey;

  const reply = await callFamily(link.endpointUrl, body);
  const failed = replyFailed(reply, 'Buku keluarga belum tersinkron. Coba lagi ya.');
  if (failed) return failed;
  const result: FamilyPushResult = {
    ok: true,
    message: replyMessage(reply, 'Buku keluarga sudah tersinkron.'),
    syncedAt: typeof reply.syncedAt === 'string' ? reply.syncedAt : undefined,
  };
  if (typeof reply.skipped === 'number' && Number.isFinite(reply.skipped)) result.skipped = reply.skipped;
  if (reply.adminKeyRejected === true) result.adminKeyRejected = true;
  const newKey = upgradedFamilyKey(reply);
  if (newKey) result.familyKey = newKey;
  return result;
}

function upgradedFamilyKey(reply: ServerReply): string | undefined {
  return typeof reply.familyKey === 'string' && reply.familyKey.trim() ? reply.familyKey.trim() : undefined;
}

export async function familyPull(link: FamilyLink): Promise<{
  ok: boolean;
  message: string;
  syncedAt?: string;
  payload?: FamilySyncPayload;
  /** Present when the device used the key from before a rotation: save it as the new key */
  familyKey?: string;
}> {
  if (!linkUsable(link)) return { ok: false, message: MSG_BAD_LINK };
  const reply = await callFamily(link.endpointUrl, {
    action: 'familyPull',
    familyKey: link.familyKey,
    familyId: link.familyId,
    memberId: link.myMemberId,
  });
  const failed = replyFailed(reply, 'Buku keluarga belum bisa diambil. Coba lagi ya.');
  if (failed) return failed;
  const payload = normalizeFamilyPayload(reply.payload);
  if (!payload) return { ok: false, message: MSG_BAD_REPLY };
  const newKey = upgradedFamilyKey(reply);
  return {
    ok: true,
    message: replyMessage(reply, 'Buku keluarga sudah diperbarui.'),
    syncedAt: typeof reply.syncedAt === 'string' ? reply.syncedAt : undefined,
    payload,
    ...(newKey ? { familyKey: newKey } : {}),
  };
}

/** Pengelola only: reconnects this device to the Sheet's family after a reinstall or leaving. */
export async function recoverFamilyOnServer(
  endpointUrl: string,
  syncKey: string
): Promise<{
  ok: boolean;
  message: string;
  familyId?: string;
  familyKey?: string;
  payload?: FamilySyncPayload;
}> {
  const cleanUrl = endpointUrl.trim();
  const cleanKey = syncKey.trim();
  if (!cleanUrl || !cleanKey) return { ok: false, message: MSG_NEED_ADMIN_SETUP };

  const reply = await callFamily(cleanUrl, { action: 'familyRecover', syncKey: cleanKey });
  const failed = replyFailed(reply, 'Keluarga belum bisa disambungkan lagi. Coba lagi ya.');
  if (failed) return failed;
  const payload = normalizeFamilyPayload(reply.payload);
  if (typeof reply.familyId !== 'string' || !reply.familyId || typeof reply.familyKey !== 'string' || !payload) {
    return { ok: false, message: MSG_BAD_REPLY };
  }
  return {
    ok: true,
    message: replyMessage(reply, 'Keluarga tersambung lagi di HP ini.'),
    familyId: reply.familyId,
    familyKey: reply.familyKey,
    payload,
  };
}

export async function rotateFamilyKeyOnServer(
  endpointUrl: string,
  syncKey: string
): Promise<{ ok: boolean; message: string; familyKey?: string }> {
  const cleanUrl = endpointUrl.trim();
  const cleanKey = syncKey.trim();
  if (!cleanUrl || !cleanKey) return { ok: false, message: MSG_NEED_ADMIN_SETUP };

  const reply = await callFamily(cleanUrl, { action: 'familyRotateKey', syncKey: cleanKey });
  const failed = replyFailed(reply, 'Kunci keluarga belum bisa diganti. Coba lagi ya.');
  if (failed) return failed;
  if (typeof reply.familyKey !== 'string') return { ok: false, message: MSG_BAD_REPLY };
  return {
    ok: true,
    message: replyMessage(reply, 'Kunci keluarga sudah diganti.'),
    familyKey: reply.familyKey,
  };
}

export async function checkFamilyInvite(
  invite: FamilyInvite
): Promise<{ ok: boolean; message: string; familyName?: string; memberCount?: number }> {
  const reply = await callFamily(invite.endpointUrl, {
    action: 'familyInfo',
    familyKey: invite.familyKey,
    familyId: invite.familyId,
  });
  const failed = replyFailed(reply, 'Undangan belum bisa dicek. Coba lagi ya.');
  if (failed) return failed;
  return {
    ok: true,
    message: replyMessage(reply, 'Undangan masih berlaku.'),
    familyName: typeof reply.familyName === 'string' ? reply.familyName : undefined,
    memberCount: typeof reply.memberCount === 'number' ? reply.memberCount : undefined,
  };
}
