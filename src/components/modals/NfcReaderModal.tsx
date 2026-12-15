import React, { useEffect, useState } from 'react';
import {
  getNfcStatus,
  groupChipHistoryByDate,
  loadNfcTxNotes,
  loadSavedNfcCards,
  loadTerminalAliases,
  makeNfcTxKey,
  openAndroidNfcSettings,
  recordNfcScanIntoCards,
  removeSavedNfcCard,
  resolveNfcLocation,
  saveNfcCards,
  saveNfcTxNote,
  saveTerminalAlias,
  startNfcScan,
  supportsNativeNfc,
  type NfcCardReadEvent,
  type NfcChipHistoryEntry,
  type NfcStatusResult,
  type SavedNfcCard,
} from '../../engine/nfcReader';
import { formatRupiah } from '../../engine/date';
import { useSheetMotion } from '../common/useSheetMotion';
import { ModalPortal } from '../common/ModalPortal';
import { AppIcon } from '../icons/Icons';

interface NfcReaderModalProps {
  open: boolean;
  latestScan?: NfcCardReadEvent | null;
  latestError?: string | null;
  onClose: () => void;
  onRecordExpense: (amount: number, note: string) => void;
}

function formatTapTime(iso: string): string {
  try {
    const d = new Date(iso);
    return d.toLocaleString('id-ID', {
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return iso;
  }
}

interface CardTheme {
  bg: string;
  accent: string;
  issuer: string;
  product: string;
  sublabel: string;
  pattern: 'mandiri' | 'flazz' | 'tapcash' | 'brizzi' | 'kmt';
}

function getCardTheme(brand: string, fallbackHex: string): CardTheme {
  const b = brand.toLowerCase();
  if (b.includes('mandiri')) {
    return {
      bg: 'linear-gradient(135deg, #0A2552 0%, #123978 58%, #091D40 100%)',
      accent: '#E5A93B',
      issuer: 'mandiri',
      product: 'e-money',
      sublabel: 'PRABAYAR',
      pattern: 'mandiri',
    };
  }
  if (b.includes('flazz')) {
    return {
      bg: 'linear-gradient(135deg, #0A4696 0%, #1563C2 55%, #083473 100%)',
      accent: '#4FB3FF',
      issuer: 'BCA',
      product: b.includes('gen 2') ? 'Flazz Gen 2' : 'Flazz',
      sublabel: 'KARTU UANG ELEKTRONIK',
      pattern: 'flazz',
    };
  }
  if (b.includes('tapcash') || b.includes('bni')) {
    return {
      bg: 'linear-gradient(135deg, #9C3812 0%, #C8501F 56%, #75270B 100%)',
      accent: '#28A9B0',
      issuer: 'BNI',
      product: 'TapCash',
      sublabel: 'PREPAID CARD',
      pattern: 'tapcash',
    };
  }
  if (b.includes('brizzi') || b.includes('bri')) {
    return {
      bg: 'linear-gradient(135deg, #083D73 0%, #0E647A 58%, #062C54 100%)',
      accent: '#F08A24',
      issuer: 'BRI',
      product: 'BRIZZI',
      sublabel: 'PREPAID CARD',
      pattern: 'brizzi',
    };
  }
  if (b.includes('kmt') || b.includes('commuter')) {
    return {
      bg: 'linear-gradient(135deg, #8F1826 0%, #B82535 55%, #66101B 100%)',
      accent: '#F4C44E',
      issuer: 'KAI COMMUTER',
      product: 'KMT',
      sublabel: 'KARTU MULTI TRIP',
      pattern: 'kmt',
    };
  }
  return {
    bg: `linear-gradient(135deg, ${fallbackHex || '#1958B8'} 0%, #101520 100%)`,
    accent: '#94A3B8',
    issuer: 'NFC',
    product: brand,
    sublabel: 'KARTU ELEKTRONIK',
    pattern: 'flazz',
  };
}

const PhysicalEmoneyCard: React.FC<{ card: SavedNfcCard }> = ({ card }) => {
  const theme = getCardTheme(card.brand, card.colorHex);

  return (
    <div
      className="relative aspect-[1.586/1] w-full overflow-hidden rounded-[20px] p-4 text-white shadow-[0_14px_30px_-10px_rgba(0,0,0,0.45)] ring-1 ring-inset ring-white/20"
      style={{ background: theme.bg }}
    >
      {/* Subtle physical card surface artwork (pure inline SVG, lightweight) */}
      <svg
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 h-full w-full"
        viewBox="0 0 340 214"
        preserveAspectRatio="none"
      >
        {theme.pattern === 'mandiri' && (
          <>
            <path d="M-20 165 Q 110 115 240 155 T 360 120 L 360 220 L -20 220 Z" fill="#FFFFFF" fillOpacity="0.045" />
            <path d="M180 -10 L 350 -10 L 265 220 L 145 220 Z" fill="#FFFFFF" fillOpacity="0.035" />
            <path d="M0 198 Q 165 184 340 194 L 340 201 Q 165 191 0 205 Z" fill={theme.accent} fillOpacity="0.88" />
          </>
        )}
        {theme.pattern === 'flazz' && (
          <>
            <path d="M-10 140 C 80 70, 175 185, 355 85 L 355 225 L -10 225 Z" fill="#FFFFFF" fillOpacity="0.07" />
            <path d="M-10 165 C 95 100, 195 205, 355 115 L 355 225 L -10 225 Z" fill={theme.accent} fillOpacity="0.16" />
            <circle cx="292" cy="42" r="76" fill="#FFFFFF" fillOpacity="0.05" />
          </>
        )}
        {theme.pattern === 'tapcash' && (
          <>
            <path d="M210 -15 L 355 -15 L 355 160 L 155 160 Z" fill="#FFFFFF" fillOpacity="0.05" />
            <rect x="0" y="196" width="340" height="7" fill={theme.accent} fillOpacity="0.85" />
          </>
        )}
        {theme.pattern === 'brizzi' && (
          <>
            <path d="M-10 175 L 350 90 L 350 225 L -10 225 Z" fill="#FFFFFF" fillOpacity="0.055" />
            <path d="M230 -10 L 252 -10 L 185 225 L 163 225 Z" fill={theme.accent} fillOpacity="0.22" />
          </>
        )}
        {theme.pattern === 'kmt' && (
          <>
            <path d="M0 155 L 340 120 L 340 132 L 0 167 Z" fill={theme.accent} fillOpacity="0.22" />
            <path d="M0 175 L 340 140 L 340 225 L 0 225 Z" fill="#000000" fillOpacity="0.16" />
          </>
        )}
      </svg>

      <div className="relative flex h-full flex-col justify-between">
        {/* Top Row: Product Name + Issuer Brand */}
        <div className="flex items-start justify-between gap-2">
          <div>
            <div className="font-display text-[17px] font-extrabold leading-none tracking-tight">
              {theme.product}
            </div>
            <div className="mt-1 text-[9px] font-semibold tracking-[0.14em] text-white/70">
              {theme.sublabel}
            </div>
          </div>
          <div className="flex items-center gap-2">
            <span className="rounded-md bg-white/12 px-2 py-0.5 text-[11px] font-extrabold tracking-wide text-white">
              {theme.issuer}
            </span>
          </div>
        </div>

        {/* Middle Row: Realistic Matte Chip + Contactless Waves + Balance */}
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            {/* Matte Metallic Smart Card Chip */}
            <svg
              aria-hidden="true"
              width="38"
              height="28"
              viewBox="0 0 38 28"
              className="shrink-0 drop-shadow-sm"
            >
              <defs>
                <linearGradient id="ak-emv-chip" x1="0%" y1="0%" x2="100%" y2="100%">
                  <stop offset="0%" stopColor="#E6D5A7" />
                  <stop offset="50%" stopColor="#C9B077" />
                  <stop offset="100%" stopColor="#B3965B" />
                </linearGradient>
              </defs>
              <rect x="0.5" y="0.5" width="37" height="27" rx="5" fill="url(#ak-emv-chip)" stroke="rgba(255,255,255,0.45)" />
              <line x1="13" y1="1" x2="13" y2="27" stroke="rgba(68,52,20,0.42)" strokeWidth="1" />
              <line x1="25" y1="1" x2="25" y2="27" stroke="rgba(68,52,20,0.42)" strokeWidth="1" />
              <line x1="1" y1="10" x2="13" y2="10" stroke="rgba(68,52,20,0.42)" strokeWidth="1" />
              <line x1="1" y1="18" x2="13" y2="18" stroke="rgba(68,52,20,0.42)" strokeWidth="1" />
              <line x1="25" y1="10" x2="37" y2="10" stroke="rgba(68,52,20,0.42)" strokeWidth="1" />
              <line x1="25" y1="18" x2="37" y2="18" stroke="rgba(68,52,20,0.42)" strokeWidth="1" />
              <rect x="13" y="9" width="12" height="10" rx="2" fill="none" stroke="rgba(68,52,20,0.42)" strokeWidth="1" />
            </svg>
            {/* Contactless NFC Waves */}
            <svg
              aria-hidden="true"
              width="18"
              height="18"
              viewBox="0 0 24 24"
              fill="none"
              className="text-white/75"
            >
              <path d="M8.5 16.5a5.5 5.5 0 0 0 0-9" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
              <path d="M12 19a9 9 0 0 0 0-14" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
              <path d="M15.5 21.5a12.5 12.5 0 0 0 0-19" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
            </svg>
          </div>

          <div className="min-w-0 text-right">
            <div className="text-[10px] font-medium uppercase tracking-wider text-white/70">
              Saldo Kartu
            </div>
            <div className="num-tabular font-display text-[26px] font-extrabold leading-tight tracking-tight drop-shadow-sm">
              {formatRupiah(card.lastBalance)}
            </div>
          </div>
        </div>

        {/* Bottom Row: Embossed 16-Digit Card Number + Last Tap Timestamp */}
        <div className="flex items-end justify-between gap-2">
          <div className="min-w-0">
            <div className="truncate font-mono text-[13px] font-semibold tracking-[0.14em] text-white/95 drop-shadow-sm">
              {card.cardNumber}
            </div>
          </div>
          <div className="shrink-0 text-right">
            <div className="text-[8.5px] uppercase tracking-widest text-white/60">
              Update
            </div>
            <div className="text-[10.5px] font-semibold text-white/90">
              {formatTapTime(card.lastScannedAt)}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export const NfcReaderModal: React.FC<NfcReaderModalProps> = ({
  open,
  latestScan = null,
  latestError = null,
  onClose,
  onRecordExpense,
}) => {
  const sheet = useSheetMotion(open, onClose);
  const nativeNfc = supportsNativeNfc();

  const [status, setStatus] = useState<NfcStatusResult>({
    supported: nativeNfc,
    enabled: false,
    scanning: false,
  });
  const [cards, setCards] = useState<SavedNfcCard[]>(() => loadSavedNfcCards());
  const [activeCardUid, setActiveCardUid] = useState<string | null>(null);
  const [lastDelta, setLastDelta] = useState<number>(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [terminalAliases, setTerminalAliases] = useState<Record<string, string>>(() =>
    loadTerminalAliases()
  );
  const [txNotes, setTxNotes] = useState<Record<string, string>>(() => loadNfcTxNotes());
  const [editingTxKey, setEditingTxKey] = useState<string | null>(null);
  const [draftLocation, setDraftLocation] = useState('');
  const [draftNote, setDraftNote] = useState('');

  // Sync incoming card scan delivered from global App NFC listener
  useEffect(() => {
    if (!latestScan) return;
    setErrorMsg(null);
    setCards((prev) => {
      const { updatedCards, scannedCard, delta } = recordNfcScanIntoCards(prev, latestScan);
      saveNfcCards(updatedCards);
      setActiveCardUid(scannedCard.uidHex);
      setLastDelta(delta);
      return updatedCards;
    });
  }, [latestScan]);

  useEffect(() => {
    if (latestError) setErrorMsg(latestError);
  }, [latestError]);

  useEffect(() => {
    if (!open) return;
    setCards(loadSavedNfcCards());
    let active = true;

    getNfcStatus().then((st) => {
      if (active) setStatus(st);
    });

    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);

    return () => {
      active = false;
      window.removeEventListener('keydown', onKey);
    };
  }, [open, onClose]);

  if (!sheet.mounted) return null;

  const activeCard =
    cards.find((c) => c.uidHex === activeCardUid) ?? cards[0] ?? null;

  const handleRefreshNfc = async () => {
    setErrorMsg(null);
    const st = await getNfcStatus();
    setStatus(st);
    if (st.supported && st.enabled) {
      try {
        await startNfcScan();
        setStatus((s) => ({ ...s, scanning: true }));
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : 'Gagal memulai scan NFC.');
      }
    }
  };

  return (
    <ModalPortal>
      <div
        className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-4"
        role="dialog"
        aria-modal="true"
        aria-labelledby="nfc-modal-title"
      >
        <div
          ref={sheet.overlayRef}
          aria-hidden="true"
          className="absolute inset-0 bg-black/70"
          style={sheet.overlayStyle}
          onClick={onClose}
        />
        <div
          ref={sheet.panelRef as React.Ref<HTMLDivElement>}
          className="relative flex max-h-[88dvh] w-full max-w-[440px] flex-col overflow-hidden rounded-t-[26px] border sm:rounded-[26px]"
          style={{
            backgroundColor: 'var(--bg-surface)',
            borderColor: 'var(--border-strong)',
            paddingBottom: 'calc(var(--safe-bottom) + 10px)',
            ...sheet.panelStyle,
          }}
        >
          <div
            aria-hidden="true"
            className="mx-auto mt-2 h-[5px] w-10 shrink-0 rounded-full"
            style={{ backgroundColor: 'var(--border-strong)' }}
          />
          <div
            {...sheet.dragHandleProps}
            className="flex items-center justify-between px-4 pb-2 pt-2"
          >
            <div>
              <h2 id="nfc-modal-title" className="font-display text-lg font-bold">
                Cek Saldo Kartu NFC
              </h2>
              <p className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                Mandiri e-Money, BCA Flazz, BNI TapCash, BRI BRIZZI, KMT
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Tutup pembaca NFC"
              className="pressable flex h-10 w-10 items-center justify-center rounded-full"
              style={{
                backgroundColor: 'var(--bg-surface-2)',
                color: 'var(--text-primary)',
              }}
            >
              <AppIcon name="close" size={17} />
            </button>
          </div>

          <div className="flex-1 space-y-3.5 overflow-y-auto px-4 pb-4 pt-1">
            {/* Scanner Status Banner */}
            {!nativeNfc ? (
              <div
                className="rounded-2xl border p-3.5 text-xs"
                style={{
                  backgroundColor: 'var(--bg-canvas)',
                  borderColor: 'var(--border-subtle)',
                  color: 'var(--text-secondary)',
                }}
              >
                Pembaca NFC bekerja langsung di aplikasi Android pada HP yang mendukung NFC (seperti Xiaomi 15T).
              </div>
            ) : !status.supported ? (
              <div
                className="rounded-2xl border p-3.5 text-xs font-medium"
                style={{
                  backgroundColor: 'var(--danger-bg)',
                  borderColor: 'var(--danger-fg)',
                  color: 'var(--danger-fg)',
                }}
              >
                Perangkat ini tidak memiliki sensor NFC.
              </div>
            ) : !status.enabled ? (
              <div
                className="space-y-2.5 rounded-2xl border p-3.5"
                style={{
                  backgroundColor: 'var(--warn-bg)',
                  borderColor: 'var(--warn-fg)',
                }}
              >
                <div className="text-xs font-bold" style={{ color: 'var(--warn-fg)' }}>
                  NFC di HP belum aktif
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => openAndroidNfcSettings()}
                    className="pressable flex-1 rounded-xl px-3 py-2 text-xs font-bold"
                    style={{ backgroundColor: 'var(--fab-bg)', color: 'var(--fab-fg)' }}
                  >
                    Buka Pengaturan NFC
                  </button>
                  <button
                    type="button"
                    onClick={handleRefreshNfc}
                    className="pressable rounded-xl border px-3 py-2 text-xs font-bold"
                    style={{ borderColor: 'var(--warn-fg)', color: 'var(--warn-fg)' }}
                  >
                    Cek Lagi
                  </button>
                </div>
              </div>
            ) : (
              <div
                className="flex items-center gap-3 rounded-2xl border px-3.5 py-3"
                style={{
                  backgroundColor: 'var(--safe-bg)',
                  borderColor: 'var(--safe-fg)',
                }}
              >
                <span
                  className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl"
                  style={{ backgroundColor: 'var(--safe-fg)', color: '#09090B' }}
                >
                  <AppIcon name="nfc" size={20} />
                </span>
                <div className="min-w-0">
                  <div className="text-xs font-bold" style={{ color: 'var(--safe-fg)' }}>
                    Siap Membaca · Tempelkan Kartu
                  </div>
                  <div className="text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                    Tahan kartu di belakang HP selama 1-2 detik hingga saldo muncul.
                  </div>
                </div>
              </div>
            )}

            {errorMsg && (
              <div
                role="status"
                className="rounded-xl px-3 py-2 text-xs font-medium"
                style={{ backgroundColor: 'var(--danger-bg)', color: 'var(--danger-fg)' }}
              >
                {errorMsg}
              </div>
            )}

            {/* Saved Card Switcher Chips (if user has multiple cards) */}
            {cards.length > 1 && (
              <div className="no-scrollbar flex gap-1.5 overflow-x-auto pb-0.5">
                {cards.map((c) => {
                  const selected = activeCard?.uidHex === c.uidHex;
                  return (
                    <button
                      key={c.uidHex}
                      type="button"
                      onClick={() => {
                        setActiveCardUid(c.uidHex);
                        setLastDelta(c.tapLogs[0]?.delta ?? 0);
                      }}
                      className="pressable shrink-0 rounded-full border px-3 py-1.5 text-[11px] font-bold"
                      style={
                        selected
                          ? {
                              backgroundColor: 'var(--fab-bg)',
                              borderColor: 'var(--fab-bg)',
                              color: 'var(--fab-fg)',
                            }
                          : {
                              backgroundColor: 'var(--bg-canvas)',
                              borderColor: 'var(--border-subtle)',
                              color: 'var(--text-secondary)',
                            }
                      }
                    >
                      {c.brand}
                    </button>
                  );
                })}
              </div>
            )}

            {/* Realistic Physical E-Money Card (ISO/IEC 7810 ID-1 ratio 1.586:1) */}
            {activeCard && (
              <div className="space-y-3">
                <PhysicalEmoneyCard card={activeCard} />

                {/* Delta + 1-Tap Catat Pengeluaran */}
                {lastDelta !== 0 && (
                  <div
                    className="flex items-center justify-between gap-2 rounded-2xl border px-3.5 py-2.5"
                    style={{
                      backgroundColor: 'var(--bg-canvas)',
                      borderColor: 'var(--border-subtle)',
                    }}
                  >
                    <div className="min-w-0">
                      <div
                        className="text-xs font-bold"
                        style={{
                          color: lastDelta < 0 ? 'var(--danger-fg)' : 'var(--safe-fg)',
                        }}
                      >
                        {lastDelta < 0
                          ? `Terpakai ${formatRupiah(Math.abs(lastDelta))} sejak tap lalu`
                          : `Top Up +${formatRupiah(lastDelta)}`}
                      </div>
                      <div className="text-[10.5px]" style={{ color: 'var(--text-muted)' }}>
                        Selisih otomatis dari saldo tap sebelumnya
                      </div>
                    </div>
                    {lastDelta < 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          onRecordExpense(
                            Math.abs(lastDelta),
                            `Tap ${activeCard.brand}`
                          );
                        }}
                        className="pressable shrink-0 rounded-xl px-3 py-2 text-xs font-bold"
                        style={{ backgroundColor: 'var(--fab-bg)', color: 'var(--fab-fg)' }}
                      >
                        + Catat
                      </button>
                    )}
                  </div>
                )}

                {/* On-Chip Transaction History grouped by date with Lokasi, Catatan & Running Saldo */}
                {activeCard.lastChipHistory.length > 0 ? (
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between">
                      <div
                        className="text-[11px] font-bold uppercase tracking-wider"
                        style={{ color: 'var(--text-muted)' }}
                      >
                        Riwayat Transaksi Kartu ({activeCard.lastChipHistory.length})
                      </div>
                      <span className="text-[10px]" style={{ color: 'var(--text-muted)' }}>
                        Ketuk ikon catatan untuk namai lokasi
                      </span>
                    </div>

                    {groupChipHistoryByDate(activeCard.lastChipHistory).map((group) => (
                      <div
                        key={group.dateHeader}
                        className="overflow-hidden rounded-2xl border"
                        style={{
                          backgroundColor: 'var(--bg-canvas)',
                          borderColor: 'var(--border-subtle)',
                        }}
                      >
                        <div
                          className="border-b px-3.5 py-2 text-xs font-bold"
                          style={{
                            borderColor: 'var(--border-subtle)',
                            color: 'var(--accent-fg, #3B82F6)',
                          }}
                        >
                          {group.dateHeader}
                        </div>

                        <div className="divide-y divide-dashed" style={{ borderColor: 'var(--border-subtle)' }}>
                          {group.items.map((tx: NfcChipHistoryEntry, idx: number) => {
                            const txKey = makeNfcTxKey(activeCard.uidHex, tx);
                            const resolvedLoc = resolveNfcLocation(tx, terminalAliases);
                            const savedNote = txNotes[txKey] ?? '';
                            const isEditing = editingTxKey === txKey;
                            const timeLabel =
                              tx.timeText ||
                              tx.dateText.split(',')[1]?.trim() ||
                              tx.dateText;

                            const openInlineEditor = () => {
                              if (isEditing) {
                                setEditingTxKey(null);
                                return;
                              }
                              setEditingTxKey(txKey);
                              setDraftLocation(
                                (tx.terminalId && terminalAliases[tx.terminalId]) ||
                                  tx.location ||
                                  ''
                              );
                              setDraftNote(savedNote);
                            };

                            const saveInlineEditor = () => {
                              if (tx.terminalId) {
                                setTerminalAliases(saveTerminalAlias(tx.terminalId, draftLocation));
                              }
                              setTxNotes(saveNfcTxNote(txKey, draftNote));
                              setEditingTxKey(null);
                            };

                            return (
                              <div key={`${txKey}_${idx}`} className="px-3.5 py-3">
                                <div className="flex items-start justify-between gap-2.5">
                                  <div className="flex min-w-0 flex-1 items-start gap-2.5">
                                    <span
                                      className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-xs font-extrabold"
                                      style={{
                                        backgroundColor: tx.isTopUp
                                          ? 'var(--safe-bg)'
                                          : 'var(--danger-bg)',
                                        color: tx.isTopUp
                                          ? 'var(--safe-fg)'
                                          : 'var(--danger-fg)',
                                      }}
                                    >
                                      {tx.isTopUp ? '+' : '−'}
                                    </span>

                                    <div className="min-w-0 flex-1">
                                      <div
                                        className="text-[13px] font-bold leading-tight"
                                        style={{
                                          color: tx.isTopUp
                                            ? 'var(--safe-fg)'
                                            : 'var(--danger-fg)',
                                        }}
                                      >
                                        {tx.type}
                                      </div>
                                      <div
                                        className="mt-0.5 text-[11px]"
                                        style={{ color: 'var(--text-muted)' }}
                                      >
                                        {timeLabel}
                                      </div>

                                      <div className="mt-2">
                                        <div
                                          className="text-[10.5px] font-bold"
                                          style={{ color: 'var(--text-primary)' }}
                                        >
                                          Lokasi
                                        </div>
                                        <div
                                          className="truncate text-[11.5px]"
                                          style={{ color: 'var(--text-secondary)' }}
                                        >
                                          {resolvedLoc || 'Belum dinamai (ketuk ikon catatan)'}
                                        </div>
                                      </div>

                                      {savedNote && (
                                        <div
                                          className="mt-1.5 rounded-lg px-2 py-1 text-[11px]"
                                          style={{
                                            backgroundColor: 'var(--bg-surface)',
                                            color: 'var(--text-secondary)',
                                          }}
                                        >
                                          Catatan: {savedNote}
                                        </div>
                                      )}
                                    </div>
                                  </div>

                                  <div className="flex shrink-0 flex-col items-end justify-between gap-2 text-right">
                                    <div>
                                      {tx.amount > 0 && (
                                        <div
                                          className="num-tabular text-[13.5px] font-extrabold leading-tight"
                                          style={{
                                            color: tx.isTopUp
                                              ? 'var(--safe-fg)'
                                              : 'var(--danger-fg)',
                                          }}
                                        >
                                          {formatRupiah(tx.amount)}
                                        </div>
                                      )}
                                      {typeof tx.balanceAfter === 'number' && (
                                        <div
                                          className="num-tabular mt-0.5 text-[11px]"
                                          style={{ color: 'var(--text-muted)' }}
                                        >
                                          Saldo: {formatRupiah(tx.balanceAfter)}
                                        </div>
                                      )}
                                    </div>

                                    <div className="flex items-center gap-1.5">
                                      <button
                                        type="button"
                                        onClick={openInlineEditor}
                                        aria-label="Edit lokasi dan catatan"
                                        className="pressable flex h-8 w-8 items-center justify-center rounded-xl border"
                                        style={{
                                          borderColor: isEditing
                                            ? 'var(--fab-bg)'
                                            : 'var(--border-subtle)',
                                          backgroundColor: 'var(--bg-surface)',
                                          color: 'var(--text-primary)',
                                        }}
                                      >
                                        <AppIcon name="edit" size={14} />
                                      </button>

                                      {tx.amount > 0 && !tx.isTopUp && (
                                        <button
                                          type="button"
                                          onClick={() => {
                                            const noteParts = [
                                              resolvedLoc || `Tap ${activeCard.brand}`,
                                              savedNote,
                                            ].filter(Boolean);
                                            onClose();
                                            onRecordExpense(tx.amount, noteParts.join(' · '));
                                          }}
                                          className="pressable rounded-xl px-2.5 py-1.5 text-[11px] font-bold"
                                          style={{
                                            backgroundColor: 'var(--fab-bg)',
                                            color: 'var(--fab-fg)',
                                          }}
                                        >
                                          + Catat
                                        </button>
                                      )}
                                    </div>
                                  </div>
                                </div>

                                {isEditing && (
                                  <div
                                    className="mt-3 space-y-2 rounded-xl border p-2.5"
                                    style={{
                                      backgroundColor: 'var(--bg-surface)',
                                      borderColor: 'var(--border-strong)',
                                    }}
                                  >
                                    {tx.terminalId && (
                                      <div>
                                        <label
                                          className="mb-1 block text-[10.5px] font-bold"
                                          style={{ color: 'var(--text-secondary)' }}
                                        >
                                          Nama Lokasi (otomatis berlaku untuk terminal {tx.terminalId})
                                        </label>
                                        <input
                                          type="text"
                                          value={draftLocation}
                                          onChange={(e) => setDraftLocation(e.target.value)}
                                          placeholder="Contoh: ITC Fatmawati, GT Meruya Selatan 1"
                                          className="w-full rounded-xl border px-3 py-2 text-xs outline-none"
                                          style={{
                                            backgroundColor: 'var(--bg-canvas)',
                                            borderColor: 'var(--border-subtle)',
                                            color: 'var(--text-primary)',
                                          }}
                                        />
                                      </div>
                                    )}
                                    <div>
                                      <label
                                        className="mb-1 block text-[10.5px] font-bold"
                                        style={{ color: 'var(--text-secondary)' }}
                                      >
                                        Catatan Transaksi (opsional)
                                      </label>
                                      <input
                                        type="text"
                                        value={draftNote}
                                        onChange={(e) => setDraftNote(e.target.value)}
                                        placeholder="Contoh: Parkir motor, Tol berangkat kantor"
                                        className="w-full rounded-xl border px-3 py-2 text-xs outline-none"
                                        style={{
                                          backgroundColor: 'var(--bg-canvas)',
                                          borderColor: 'var(--border-subtle)',
                                          color: 'var(--text-primary)',
                                        }}
                                      />
                                    </div>
                                    <div className="flex justify-end gap-2 pt-0.5">
                                      <button
                                        type="button"
                                        onClick={() => setEditingTxKey(null)}
                                        className="rounded-xl px-3 py-1.5 text-[11px] font-semibold"
                                        style={{ color: 'var(--text-muted)' }}
                                      >
                                        Batal
                                      </button>
                                      <button
                                        type="button"
                                        onClick={saveInlineEditor}
                                        className="pressable rounded-xl px-3 py-1.5 text-[11px] font-bold"
                                        style={{
                                          backgroundColor: 'var(--fab-bg)',
                                          color: 'var(--fab-fg)',
                                        }}
                                      >
                                        Simpan
                                      </button>
                                    </div>
                                  </div>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div
                    className="rounded-2xl border p-3 text-[11.5px]"
                    style={{
                      backgroundColor: 'var(--bg-canvas)',
                      borderColor: 'var(--border-subtle)',
                      color: 'var(--text-muted)',
                    }}
                  >
                    {activeCard.historyNote}
                  </div>
                )}

                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={() => {
                      const next = removeSavedNfcCard(cards, activeCard.uidHex);
                      saveNfcCards(next);
                      setCards(next);
                      setActiveCardUid(next[0]?.uidHex ?? null);
                    }}
                    className="text-[11px] font-semibold"
                    style={{ color: 'var(--danger-fg)' }}
                  >
                    Hapus kartu dari daftar HP
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </ModalPortal>
  );
};
