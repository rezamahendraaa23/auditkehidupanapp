import React, { useEffect, useState } from 'react';
import {
  getNfcStatus,
  loadSavedNfcCards,
  openAndroidNfcSettings,
  recordNfcScanIntoCards,
  removeSavedNfcCard,
  saveNfcCards,
  startNfcScan,
  stopNfcScan,
  subscribeNfcEvents,
  supportsNativeNfc,
  type NfcStatusResult,
  type SavedNfcCard,
} from '../../engine/nfcReader';
import { formatRupiah } from '../../engine/date';
import { useSheetMotion } from '../common/useSheetMotion';
import { ModalPortal } from '../common/ModalPortal';
import { AppIcon } from '../icons/Icons';

interface NfcReaderModalProps {
  open: boolean;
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

export const NfcReaderModal: React.FC<NfcReaderModalProps> = ({
  open,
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
  const [historyTab, setHistoryTab] = useState<'chip' | 'tap'>('chip');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setCards(loadSavedNfcCards());
    setErrorMsg(null);
    setLastDelta(0);

    let cleanupListeners: (() => void) | null = null;
    let active = true;

    const init = async () => {
      const st = await getNfcStatus();
      if (!active) return;
      setStatus(st);
      if (st.supported && st.enabled) {
        cleanupListeners = await subscribeNfcEvents(
          (ev) => {
            setErrorMsg(null);
            setCards((prev) => {
              const { updatedCards, scannedCard, delta } = recordNfcScanIntoCards(prev, ev);
              saveNfcCards(updatedCards);
              setActiveCardUid(scannedCard.uidHex);
              setLastDelta(delta);
              setHistoryTab(scannedCard.lastChipHistory.length > 0 ? 'chip' : 'tap');
              return updatedCards;
            });
          },
          (msg) => setErrorMsg(msg)
        );
        try {
          await startNfcScan();
          if (active) setStatus((s) => ({ ...s, scanning: true }));
        } catch (err) {
          if (active) {
            setErrorMsg(err instanceof Error ? err.message : 'Gagal memulai scan NFC.');
          }
        }
      }
    };

    init();

    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);

    return () => {
      active = false;
      window.removeEventListener('keydown', onKey);
      cleanupListeners?.();
      stopNfcScan();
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

            {/* Virtual 3D E-Money Card */}
            {activeCard && (
              <div className="space-y-3">
                <div
                  className="relative overflow-hidden rounded-[22px] border border-white/20 p-4 text-white shadow-lg"
                  style={{
                    background: `linear-gradient(135deg, ${activeCard.colorHex} 0%, #0D0F14 100%)`,
                  }}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="text-[10.5px] font-bold uppercase tracking-wider opacity-80">
                        Kartu Elektronik NFC
                      </div>
                      <div className="font-display text-base font-bold">
                        {activeCard.brand}
                      </div>
                    </div>
                    <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-white/15">
                      <AppIcon name="nfc" size={17} />
                    </span>
                  </div>

                  <div className="mt-4">
                    <div className="text-[11px] opacity-80">Saldo Terbaca</div>
                    <div className="num-tabular font-display text-[30px] font-extrabold leading-tight">
                      {formatRupiah(activeCard.lastBalance)}
                    </div>
                  </div>

                  <div className="mt-3 flex items-center justify-between gap-2 text-[11px] opacity-85">
                    <span className="num-tabular font-semibold tracking-wider">
                      {activeCard.cardNumber}
                    </span>
                    <span>{formatTapTime(activeCard.lastScannedAt)}</span>
                  </div>
                </div>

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

                {/* History Tabs: Chip vs Local Tap Logs */}
                <div
                  className="grid grid-cols-2 gap-1 rounded-2xl border p-1"
                  style={{
                    backgroundColor: 'var(--bg-canvas)',
                    borderColor: 'var(--border-subtle)',
                  }}
                >
                  {(
                    [
                      {
                        id: 'chip',
                        label: `Riwayat Chip (${activeCard.lastChipHistory.length})`,
                      },
                      {
                        id: 'tap',
                        label: `Riwayat Tap (${activeCard.tapLogs.length})`,
                      },
                    ] as const
                  ).map((t) => {
                    const active = historyTab === t.id;
                    return (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => setHistoryTab(t.id)}
                        className="min-h-[36px] rounded-xl text-[11.5px] font-bold"
                        style={
                          active
                            ? { backgroundColor: 'var(--fab-bg)', color: 'var(--fab-fg)' }
                            : { backgroundColor: 'transparent', color: 'var(--text-secondary)' }
                        }
                      >
                        {t.label}
                      </button>
                    );
                  })}
                </div>

                {historyTab === 'chip' ? (
                  activeCard.lastChipHistory.length === 0 ? (
                    <div
                      className="rounded-2xl border p-3.5 text-xs"
                      style={{
                        backgroundColor: 'var(--bg-canvas)',
                        borderColor: 'var(--border-subtle)',
                        color: 'var(--text-muted)',
                      }}
                    >
                      {activeCard.historyNote}
                    </div>
                  ) : (
                    <div className="space-y-1.5">
                      {activeCard.lastChipHistory.map((tx, idx) => (
                        <div
                          key={`${tx.dateText}_${idx}`}
                          className="flex items-center justify-between gap-2 rounded-2xl border px-3 py-2.5"
                          style={{
                            backgroundColor: 'var(--bg-canvas)',
                            borderColor: 'var(--border-subtle)',
                          }}
                        >
                          <div className="min-w-0">
                            <div className="truncate text-xs font-bold">{tx.type}</div>
                            <div className="text-[10.5px]" style={{ color: 'var(--text-muted)' }}>
                              {tx.dateText}
                            </div>
                          </div>
                          <div className="text-right">
                            {tx.amount > 0 && (
                              <div
                                className="num-tabular text-xs font-bold"
                                style={{
                                  color: tx.isTopUp ? 'var(--safe-fg)' : 'var(--text-primary)',
                                }}
                              >
                                {tx.isTopUp ? '+' : '-'}
                                {formatRupiah(tx.amount)}
                              </div>
                            )}
                            {typeof tx.balanceAfter === 'number' && (
                              <div className="num-tabular text-[10.5px]" style={{ color: 'var(--text-muted)' }}>
                                Saldo {formatRupiah(tx.balanceAfter)}
                              </div>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  )
                ) : (
                  <div className="space-y-1.5">
                    {activeCard.tapLogs.map((log, idx) => (
                      <div
                        key={`${log.timestampIso}_${idx}`}
                        className="flex items-center justify-between gap-2 rounded-2xl border px-3 py-2.5"
                        style={{
                          backgroundColor: 'var(--bg-canvas)',
                          borderColor: 'var(--border-subtle)',
                        }}
                      >
                        <div>
                          <div className="num-tabular text-xs font-bold">
                            Saldo {formatRupiah(log.balance)}
                          </div>
                          <div className="text-[10.5px]" style={{ color: 'var(--text-muted)' }}>
                            {formatTapTime(log.timestampIso)}
                          </div>
                        </div>
                        {log.delta !== 0 && (
                          <span
                            className="num-tabular rounded-full px-2.5 py-0.5 text-[11px] font-bold"
                            style={{
                              backgroundColor:
                                log.delta < 0 ? 'var(--danger-bg)' : 'var(--safe-bg)',
                              color: log.delta < 0 ? 'var(--danger-fg)' : 'var(--safe-fg)',
                            }}
                          >
                            {log.delta > 0 ? '+' : '-'}
                            {formatRupiah(Math.abs(log.delta))}
                          </span>
                        )}
                      </div>
                    ))}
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
