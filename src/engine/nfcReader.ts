import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core';

export interface NfcChipHistoryEntry {
  type: string;
  amount: number;
  balanceAfter?: number;
  isTopUp?: boolean;
  dateText: string;
  dateHeader?: string;
  timeText?: string;
  location?: string;
  terminalId?: string;
}

export interface NfcHistoryDateGroup {
  dateHeader: string;
  items: NfcChipHistoryEntry[];
}

export interface NfcCardReadEvent {
  ok: boolean;
  brand: string;
  cardNumber: string;
  uidHex: string;
  balance: number;
  colorHex: string;
  chipHistory: NfcChipHistoryEntry[];
  historyNote: string;
}

export interface NfcStatusResult {
  supported: boolean;
  enabled: boolean;
  scanning: boolean;
}

export interface NfcTapLog {
  timestampIso: string;
  balance: number;
  delta: number; // negative = spent, positive = top up, 0 = first scan or unchanged
}

export interface SavedNfcCard {
  uidHex: string;
  brand: string;
  cardNumber: string;
  colorHex: string;
  lastBalance: number;
  lastScannedAt: string;
  lastChipHistory: NfcChipHistoryEntry[];
  historyNote: string;
  tapLogs: NfcTapLog[];
}

interface NfcEmoneyPluginApi {
  getStatus(): Promise<NfcStatusResult>;
  openNfcSettings(): Promise<void>;
  startScan(): Promise<{ scanning: boolean }>;
  stopScan(): Promise<{ scanning: boolean }>;
  consumePendingRead(): Promise<{ card?: NfcCardReadEvent; error?: string }>;
  addListener(
    eventName: 'nfcCardRead',
    listenerFunc: (event: NfcCardReadEvent) => void
  ): Promise<PluginListenerHandle>;
  addListener(
    eventName: 'nfcCardError',
    listenerFunc: (event: { message: string }) => void
  ): Promise<PluginListenerHandle>;
}

const NfcEmoneyNative = registerPlugin<NfcEmoneyPluginApi>('NfcEmoney');
const STORAGE_KEY = 'ak_nfc_cards_v1';
const TERMINAL_ALIAS_KEY = 'ak_nfc_terminal_aliases_v1';
const TX_NOTE_KEY = 'ak_nfc_tx_notes_v1';

export function loadTerminalAliases(): Record<string, string> {
  try {
    if (typeof localStorage === 'undefined') return {};
    const raw = localStorage.getItem(TERMINAL_ALIAS_KEY);
    return raw ? (JSON.parse(raw) as Record<string, string>) : {};
  } catch {
    return {};
  }
}

export function saveTerminalAlias(terminalId: string, label: string): Record<string, string> {
  const current = loadTerminalAliases();
  const trimmed = label.trim();
  if (!trimmed) {
    delete current[terminalId];
  } else {
    current[terminalId] = trimmed;
  }
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(TERMINAL_ALIAS_KEY, JSON.stringify(current));
    }
  } catch {
    // Ignore quota errors
  }
  return current;
}

export function makeNfcTxKey(uidHex: string, tx: NfcChipHistoryEntry): string {
  return `${uidHex}_${tx.dateText}_${tx.amount}_${tx.isTopUp ? '1' : '0'}`;
}

export function loadNfcTxNotes(): Record<string, string> {
  try {
    if (typeof localStorage === 'undefined') return {};
    const raw = localStorage.getItem(TX_NOTE_KEY);
    return raw ? (JSON.parse(raw) as Record<string, string>) : {};
  } catch {
    return {};
  }
}

export function saveNfcTxNote(txKey: string, note: string): Record<string, string> {
  const current = loadNfcTxNotes();
  const trimmed = note.trim();
  if (!trimmed) {
    delete current[txKey];
  } else {
    current[txKey] = trimmed;
  }
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(TX_NOTE_KEY, JSON.stringify(current));
    }
  } catch {
    // Ignore quota errors
  }
  return current;
}

export function resolveNfcLocation(
  tx: NfcChipHistoryEntry,
  aliases: Record<string, string>
): string {
  if (tx.terminalId && aliases[tx.terminalId]) {
    return aliases[tx.terminalId];
  }
  if (tx.location && tx.location.trim().length > 0) {
    return tx.location.trim();
  }
  if (tx.terminalId && tx.terminalId.replace(/0/g, '').length > 0) {
    return `Terminal ${tx.terminalId}`;
  }
  return '';
}

export function groupChipHistoryByDate(items: NfcChipHistoryEntry[]): NfcHistoryDateGroup[] {
  const groups: NfcHistoryDateGroup[] = [];
  const map = new Map<string, NfcChipHistoryEntry[]>();
  for (const item of items) {
    const header =
      item.dateHeader && item.dateHeader.trim().length > 0
        ? item.dateHeader.trim()
        : item.dateText.split(',')[0]?.trim() || 'Riwayat Kartu';
    let list = map.get(header);
    if (!list) {
      list = [];
      map.set(header, list);
      groups.push({ dateHeader: header, items: list });
    }
    list.push(item);
  }
  return groups;
}

export function supportsNativeNfc(): boolean {
  return Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';
}

export async function getNfcStatus(): Promise<NfcStatusResult> {
  if (!supportsNativeNfc()) {
    return { supported: false, enabled: false, scanning: false };
  }
  try {
    return await NfcEmoneyNative.getStatus();
  } catch {
    return { supported: false, enabled: false, scanning: false };
  }
}

export async function openAndroidNfcSettings(): Promise<void> {
  if (!supportsNativeNfc()) return;
  await NfcEmoneyNative.openNfcSettings();
}

export async function startNfcScan(): Promise<{ scanning: boolean }> {
  if (!supportsNativeNfc()) return { scanning: false };
  return NfcEmoneyNative.startScan();
}

export async function stopNfcScan(): Promise<void> {
  if (!supportsNativeNfc()) return;
  try {
    await NfcEmoneyNative.stopScan();
  } catch {
    // Ignore teardown errors
  }
}

export async function consumePendingNfcRead(): Promise<{
  card?: NfcCardReadEvent;
  error?: string;
}> {
  if (!supportsNativeNfc()) return {};
  try {
    return await NfcEmoneyNative.consumePendingRead();
  } catch {
    return {};
  }
}

export async function subscribeNfcEvents(
  onRead: (ev: NfcCardReadEvent) => void,
  onError: (msg: string) => void
): Promise<() => void> {
  if (!supportsNativeNfc()) return () => {};
  const hRead = await NfcEmoneyNative.addListener('nfcCardRead', onRead);
  const hErr = await NfcEmoneyNative.addListener('nfcCardError', (e) =>
    onError(e?.message || 'Gagal membaca kartu NFC.')
  );
  return () => {
    hRead.remove().catch(() => {});
    hErr.remove().catch(() => {});
  };
}

export function loadSavedNfcCards(): SavedNfcCard[] {
  try {
    if (typeof localStorage === 'undefined') return [];
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as SavedNfcCard[]) : [];
  } catch {
    return [];
  }
}

export function saveNfcCards(cards: SavedNfcCard[]): void {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(cards));
    }
  } catch {
    // Ignore storage quota errors
  }
}

/**
 * Merges a freshly scanned NFC card into the saved local list, calculating the
 * exact balance delta since the previous tap and appending a local tap log.
 */
export function recordNfcScanIntoCards(
  existing: SavedNfcCard[],
  scan: NfcCardReadEvent,
  nowIso: string = new Date().toISOString()
): { updatedCards: SavedNfcCard[]; scannedCard: SavedNfcCard; delta: number } {
  const prev = existing.find((c) => c.uidHex === scan.uidHex);
  const delta = prev ? scan.balance - prev.lastBalance : 0;

  // Avoid duplicate log if tapped twice within 15 seconds with the exact same balance
  const lastLog = prev?.tapLogs[0];
  const sameRecentTap =
    lastLog &&
    lastLog.balance === scan.balance &&
    Math.abs(new Date(nowIso).getTime() - new Date(lastLog.timestampIso).getTime()) < 15_000;

  const nextLogs: NfcTapLog[] = sameRecentTap
    ? prev!.tapLogs
    : [{ timestampIso: nowIso, balance: scan.balance, delta }, ...(prev?.tapLogs ?? [])].slice(0, 40);

  const scannedCard: SavedNfcCard = {
    uidHex: scan.uidHex,
    brand: scan.brand,
    cardNumber: scan.cardNumber,
    colorHex: scan.colorHex || '#1958B8',
    lastBalance: scan.balance,
    lastScannedAt: nowIso,
    lastChipHistory:
      Array.isArray(scan.chipHistory) && scan.chipHistory.length > 0
        ? scan.chipHistory
        : prev?.lastChipHistory ?? [],
    historyNote: scan.historyNote,
    tapLogs: nextLogs,
  };

  const updatedCards = [scannedCard, ...existing.filter((c) => c.uidHex !== scan.uidHex)];
  return { updatedCards, scannedCard, delta };
}

export function removeSavedNfcCard(existing: SavedNfcCard[], uidHex: string): SavedNfcCard[] {
  return existing.filter((c) => c.uidHex !== uidHex);
}
