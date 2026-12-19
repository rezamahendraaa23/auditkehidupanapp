import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { Transaction } from '../../types/finance';
import { formatRupiah } from '../../engine/date';
import {
  GOLD_SYMBOL,
  assetWorth,
  computeHoldings,
  goalAssetKind,
  normalizeTicker,
  quoteKey,
  quoteSourceLabel,
} from '../../engine/assets';
import { useAppStore } from '../../store/useAppStore';
import { NumberField } from '../common/NumberField';
import { ModalPortal } from '../common/ModalPortal';
import { useSheetMotion } from '../common/useSheetMotion';
import { AppIcon } from '../icons/Icons';
import { ConfirmDialog } from '../modals/ConfirmDialog';
import { useAssetQuotes } from './useAssetQuotes';
import './assetBuy.css';

/** Widely held IDX shares, offered as one-tap codes next to the ones already owned */
const POPULAR_TICKERS = ['BBCA', 'BBRI', 'BMRI', 'TLKM', 'ASII', 'BBNI', 'ANTM', 'ICBP', 'UNVR', 'GOTO'];
const GOLD_GRAMS = [0.5, 1, 2, 5, 10, 25];

interface AssetBuySheetProps {
  open: boolean;
  onClose: () => void;
  goalId: string;
  /** A purchase already recorded, to change or delete */
  editing?: Transaction | null;
}

const fmtGram = (g: number) => g.toLocaleString('id-ID', { maximumFractionDigits: 3 });

/**
 * Beli emas atau saham: what was bought comes first (code, lots or grams), the money
 * follows from today's price. Mounted fresh for each opening (see QuickAddSheet).
 */
export const AssetBuySheet: React.FC<AssetBuySheetProps> = ({ open, onClose, goalId, editing }) => {
  const { state, todayIso, saveTransaction, deleteTransaction } = useAppStore();
  const goal = state.savingsGoals.find((g) => g.id === goalId) ?? null;
  const kind = goalAssetKind(goal);
  const isGold = kind === 'gold';

  const [ticker, setTicker] = useState(editing?.assetSymbol && !isGold ? editing.assetSymbol : '');
  const [typingTicker, setTypingTicker] = useState(false);
  const [qty, setQty] = useState(editing?.assetQty ? String(editing.assetQty) : isGold ? '' : '1');
  const [price, setPrice] = useState(editing?.assetPrice ? String(editing.assetPrice) : '');
  // A typed total (broker fee, a different rounding); empty follows quantity times price
  const [totalOverride, setTotalOverride] = useState(editing ? String(editing.amount) : '');
  const [editingTotal, setEditingTotal] = useState(false);
  const [date, setDate] = useState(editing?.date ?? todayIso);
  const [note, setNote] = useState(editing?.note ?? '');
  const [error, setError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  // A price typed by hand (or saved with the entry) is never replaced by today's price
  const priceTouched = useRef(Boolean(editing?.assetPrice));

  const symbol = isGold ? GOLD_SYMBOL : normalizeTicker(ticker);
  const key = symbol ? quoteKey(kind, symbol) : '';
  const { quotes, loading } = useAssetQuotes(open && key ? [key] : []);
  const quote = key ? quotes[key] : undefined;

  // Shares: today's price is a fair guess at the price paid. Gold is not filled in: the
  // buyback price is well below what buying costs.
  useEffect(() => {
    if (isGold || !quote || priceTouched.current) return;
    setPrice(String(quote.price));
  }, [isGold, quote]);

  const held = useMemo(
    () => (goal && kind === 'stock' ? computeHoldings(goal, state.transactions).holdings.map((h) => h.symbol) : []),
    [goal, kind, state.transactions]
  );
  const tickerChoices = useMemo(() => {
    const out = [...held];
    for (const t of POPULAR_TICKERS) if (!out.includes(t)) out.push(t);
    return out;
  }, [held]);

  const sheet = useSheetMotion(open, onClose);
  if (!sheet.mounted || !goal) return null;

  const qtyNum = Number(qty) || 0;
  const priceNum = Number(price) || 0;
  const computed = qtyNum > 0 && priceNum > 0 ? assetWorth(kind, qtyNum, priceNum) : 0;
  const total = totalOverride ? Number(totalOverride) || 0 : computed;

  // Another code: the old code's price, and a total made from it, no longer apply
  const pickTicker = (t: string) => {
    if (t === symbol && !typingTicker) return;
    setTicker(t);
    setTypingTicker(false);
    priceTouched.current = false;
    setPrice('');
    setTotalOverride('');
    setError(null);
  };

  const stepQty = (delta: number) => {
    const next = Math.max(isGold ? 0 : 1, Math.round((qtyNum + delta) * 1000) / 1000);
    setQty(next > 0 ? String(next) : '');
    setTotalOverride('');
    setError(null);
  };

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!isGold && !symbol) {
      setError('Pilih atau ketik kode sahamnya dulu, misalnya BBCA.');
      return;
    }
    if (!(qtyNum > 0)) {
      setError(isGold ? 'Isi berapa gram emasnya.' : 'Isi berapa lot sahamnya.');
      return;
    }
    if (!(total > 0)) {
      setError(isGold ? 'Isi harga beli per gramnya.' : 'Isi harga beli per lembarnya.');
      return;
    }
    if (!date) {
      setError('Pilih tanggalnya.');
      return;
    }
    saveTransaction(
      {
        type: 'saving',
        amount: Math.round(total),
        date,
        categoryId: 'sav_tabungan',
        goalId: goal.id,
        billId: null,
        billPeriodId: null,
        // Left empty, the lists describe it from the grams or lots, so it never goes stale
        note: note.trim(),
        assetSymbol: symbol,
        assetQty: isGold ? qtyNum : Math.round(qtyNum),
        assetPrice: priceNum > 0 ? priceNum : null,
      },
      editing?.id
    );
    onClose();
  };

  const unit = isGold ? 'gram' : 'lot';
  const hint = quote
    ? isGold
      ? `Buyback hari ini ${formatRupiah(quote.price)}/gram (${quoteSourceLabel(quote)}). Harga beli biasanya lebih tinggi.`
      : `${quote.name ? `${quote.name}. ` : ''}Sekarang ${formatRupiah(quote.price)}/lembar.`
    : loading
      ? 'Mengambil harga terkini...'
      : !isGold && symbol
        ? 'Harga belum bisa diambil. Cek lagi kodenya, atau isi harganya sendiri.'
        : isGold
          ? 'Harga emas hari ini belum bisa diambil. Isi harga yang kamu bayar.'
          : '';

  return (
    <ModalPortal>
      <div
        className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-4"
        role="dialog"
        aria-modal="true"
        aria-labelledby="asset-buy-title"
      >
        <div ref={sheet.overlayRef} aria-hidden="true" className="absolute inset-0 bg-black/60" style={sheet.overlayStyle} onClick={onClose} />
        <form
          onSubmit={submit}
          ref={sheet.panelRef as never}
          className="ab-sheet relative flex max-h-[92%] w-full max-w-[460px] flex-col overflow-hidden rounded-t-[28px] sm:rounded-[28px]"
          style={sheet.panelStyle}
        >
          <div {...sheet.dragHandleProps} className="shrink-0 px-[22px] pb-1 pt-3">
            <div aria-hidden="true" className="mx-auto mb-2 h-1 w-9 rounded-full" style={{ backgroundColor: 'var(--line-2)' }} />
            <div className="relative flex min-h-[44px] items-center justify-center">
              {editing && (
                <button
                  type="button"
                  onClick={() => setConfirmDelete(true)}
                  aria-label="Hapus pembelian ini"
                  className="pressable absolute left-0 top-0 -ml-3 flex h-11 w-11 items-center justify-center rounded-full"
                  style={{ color: 'var(--over)' }}
                >
                  <AppIcon name="trash" size={18} />
                </button>
              )}
              <h2 id="asset-buy-title" className="min-w-0 px-10 text-center font-display text-[17px] font-medium">
                {editing ? 'Ubah pembelian' : isGold ? 'Beli emas' : 'Beli saham'}
                <span className="ab-goal">{goal.name}</span>
              </h2>
              <button
                type="button"
                onClick={onClose}
                aria-label="Tutup"
                className="pressable absolute right-0 top-0 -mr-3 flex h-11 w-11 items-center justify-center rounded-full"
                style={{ color: 'var(--text-secondary)' }}
              >
                <AppIcon name="close" size={18} />
              </button>
            </div>
          </div>

          <div className="min-h-0 flex-1 overflow-y-auto px-[22px] pb-2">
            {!isGold && (
              <div className="ab-block">
                <div className="ab-k" id="ab-ticker-label">Kode saham</div>
                <div className="ab-chips" role="group" aria-labelledby="ab-ticker-label">
                  {tickerChoices.map((t) => (
                    <button
                      key={t}
                      type="button"
                      aria-pressed={symbol === t && !typingTicker}
                      onClick={() => pickTicker(t)}
                    >
                      {t}
                      {held.includes(t) && <small>punya</small>}
                    </button>
                  ))}
                  <button
                    type="button"
                    aria-pressed={typingTicker}
                    onClick={() => {
                      setTypingTicker(true);
                      setTicker('');
                      setPrice('');
                      setTotalOverride('');
                      priceTouched.current = false;
                    }}
                  >
                    Lainnya
                  </button>
                </div>
                {typingTicker && (
                  <input
                    type="text"
                    value={ticker}
                    onChange={(e) => {
                      setTicker(e.target.value.toUpperCase().slice(0, 4));
                      priceTouched.current = false;
                      setPrice('');
                      setTotalOverride('');
                      setError(null);
                    }}
                    placeholder="Ketik 4 huruf, misalnya ADRO"
                    aria-label="Kode saham lainnya"
                    autoCapitalize="characters"
                    autoComplete="off"
                    autoFocus
                    className="ab-input mt-2"
                  />
                )}
              </div>
            )}

            <div className="ab-block">
              <div className="ab-k">{isGold ? 'Berapa gram' : 'Berapa lot'}</div>
              <div className="ab-stepper">
                <button type="button" aria-label={`Kurangi 1 ${unit}`} onClick={() => stepQty(-1)} disabled={qtyNum <= (isGold ? 0 : 1)}>
                  −
                </button>
                <label className="ab-qty">
                  <span className="sr-only">Jumlah {unit}</span>
                  <NumberField
                    decimal={isGold}
                    value={qty}
                    onValueChange={(_n, raw) => {
                      setQty(raw);
                      setTotalOverride('');
                      setError(null);
                    }}
                    placeholder="0"
                    className="num-tabular"
                  />
                  <small>{unit}</small>
                </label>
                <button type="button" aria-label={`Tambah 1 ${unit}`} onClick={() => stepQty(1)}>
                  +
                </button>
              </div>
              {isGold ? (
                <div className="ab-chips ab-chips-center" role="group" aria-label="Berat cepat">
                  {GOLD_GRAMS.map((g) => (
                    <button
                      key={g}
                      type="button"
                      aria-pressed={qtyNum === g}
                      onClick={() => {
                        setQty(String(g));
                        setTotalOverride('');
                        setError(null);
                      }}
                    >
                      {fmtGram(g)} g
                    </button>
                  ))}
                </div>
              ) : (
                <p className="ab-sub">1 lot = 100 lembar</p>
              )}
            </div>

            <div className="ab-row">
              <label htmlFor="ab-price">{isGold ? 'Harga beli per gram' : 'Harga beli per lembar'}</label>
              <NumberField
                id="ab-price"
                value={price}
                onValueChange={(_n, raw) => {
                  priceTouched.current = true;
                  setPrice(raw);
                  setTotalOverride('');
                  setError(null);
                }}
                placeholder={isGold ? 'Rp per gram' : 'Rp per lembar'}
                className="num-tabular ab-num"
              />
            </div>
            {hint && <p className="ab-sub ab-left">{hint}</p>}

            <div className="ab-total">
              <span className="ab-k">Total</span>
              {editingTotal ? (
                <NumberField
                  value={totalOverride || (computed ? String(computed) : '')}
                  onValueChange={(_n, raw) => setTotalOverride(raw)}
                  aria-label="Total yang dibayar"
                  autoFocus
                  className="num-tabular ab-total-input"
                />
              ) : (
                <b className="num-tabular">{total > 0 ? formatRupiah(total) : 'Rp0'}</b>
              )}
              <button type="button" className="ab-link" onClick={() => setEditingTotal((v) => !v)}>
                {editingTotal ? 'Selesai' : 'Ubah total (ada biaya?)'}
              </button>
            </div>

            <div className="ab-row">
              <label htmlFor="ab-date">Tanggal beli</label>
              <input id="ab-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} className="ab-date" />
            </div>
            <input
              type="text"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Catatan (boleh kosong)"
              aria-label="Catatan"
              autoComplete="off"
              className="ab-note"
            />
            {error && (
              <p className="ab-error" role="alert">
                {error}
              </p>
            )}
          </div>

          <div className="shrink-0 px-[22px] pb-4 pt-2">
            <button type="submit" className="ab-submit pressable">
              {editing
                ? 'Simpan perubahan'
                : qtyNum > 0 && (isGold || symbol)
                ? isGold
                  ? `Beli ${fmtGram(qtyNum)} gram emas`
                  : `Beli ${qtyNum} lot ${symbol}`
                : isGold
                  ? 'Beli emas'
                  : 'Beli saham'}
            </button>
          </div>
        </form>

        <ConfirmDialog
          open={confirmDelete}
          title="Hapus pembelian ini?"
          description="Catatan pembeliannya hilang dan nilai tabungan dihitung ulang."
          confirmLabel="Ya, hapus"
          danger
          onCancel={() => setConfirmDelete(false)}
          onConfirm={() => {
            if (editing) deleteTransaction(editing.id);
            setConfirmDelete(false);
            onClose();
          }}
        />
      </div>
    </ModalPortal>
  );
};
