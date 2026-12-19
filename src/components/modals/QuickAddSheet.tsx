import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Ruas } from '../reka-ui/RekaUi';
import { editGroupedInteger, formatNumberInputValue } from '../../engine/numberInput';
import type { Transaction, TransactionType } from '../../types/finance';
import { formatRupiah } from '../../engine/date';
import { findCategoryByKeyword } from '../../engine/voiceParser';
import { useAppStore } from '../../store/useAppStore';
import { useSheetMotion } from '../common/useSheetMotion';
import { AppIcon } from '../icons/Icons';
import { ConfirmDialog } from './ConfirmDialog';
import { NumberField } from '../common/NumberField';
import {
  GOLD_SYMBOL,
  assetWorth,
  computeHoldings,
  goalAssetKind,
  normalizeTicker,
  quoteKey,
  quoteSourceLabel,
} from '../../engine/assets';
import { useAssetQuotes } from '../savings/useAssetQuotes';
import { TransferSheet } from '../family/TransferSheet';

export interface QuickAddInitial {
  type?: TransactionType;
  amount?: number;
  categoryId?: string;
  goalId?: string | null;
  date?: string;
  note?: string;
  editingTransaction?: Transaction | null;
}

interface QuickAddSheetProps {
  open: boolean;
  initial?: QuickAddInitial;
  onClose: () => void;
}

function evaluateSimpleExpression(expr: string): number {
  const clean = expr.replace(/[^0-9+\-*/.]/g, '');
  if (!clean) return 0;
  // Tokenize numbers and + - * / operators safely without eval
  const tokens = clean.match(/\d+(?:\.\d+)?|[+\-*/]/g);
  if (!tokens || tokens.length === 0) return 0;

  // Pass 1: * and /
  const pass1: Array<number | string> = [];
  let i = 0;
  while (i < tokens.length) {
    const t = tokens[i];
    if ((t === '*' || t === '/') && pass1.length > 0 && i + 1 < tokens.length) {
      const prev = Number(pass1.pop());
      const next = Number(tokens[i + 1]);
      if (t === '*') pass1.push(prev * next);
      else pass1.push(next === 0 ? prev : prev / next);
      i += 2;
    } else if (t === '+' || t === '-') {
      pass1.push(t);
      i += 1;
    } else if (!Number.isNaN(Number(t))) {
      pass1.push(Number(t));
      i += 1;
    } else {
      i += 1;
    }
  }

  // Pass 2: + and -
  let total = typeof pass1[0] === 'number' ? pass1[0] : 0;
  for (let j = 1; j < pass1.length; j += 2) {
    const op = pass1[j];
    const rhs = typeof pass1[j + 1] === 'number' ? (pass1[j + 1] as number) : 0;
    if (op === '+') total += rhs;
    else if (op === '-') total -= rhs;
  }

  return Math.max(0, Math.round(total));
}

const PRESETS = [
  { label: '+10rb', value: 10000 },
  { label: '+25rb', value: 25000 },
  { label: '+50rb', value: 50000 },
  { label: '+100rb', value: 100000 },
];

/** A family transfer opened from any list goes to its own form */
export const QuickAddSheet: React.FC<QuickAddSheetProps> = (props) => {
  const editing = props.initial?.editingTransaction ?? null;
  // Remembered so the transfer form keeps showing while it slides away
  const [transfer, setTransfer] = useState<Transaction | null>(null);
  useEffect(() => {
    if (props.open) setTransfer(editing?.type === 'transfer' ? editing : null);
  }, [props.open, editing]);
  const showTransfer = props.open ? editing?.type === 'transfer' : transfer !== null;
  return (
    <>
      <TransferSheet
        open={props.open && editing?.type === 'transfer'}
        editing={editing?.type === 'transfer' ? editing : transfer}
        onClose={props.onClose}
      />
      <QuickAddForm {...props} open={props.open && !showTransfer} />
    </>
  );
};

const QuickAddForm: React.FC<QuickAddSheetProps> = ({
  open,
  initial,
  onClose,
}) => {
  const {
    state,
    todayIso,
    selectedSummary,
    saveTransaction,
    deleteTransaction,
  } = useAppStore();

  const expenseCategories = useMemo(
    () =>
      state.categories
        .filter((c) => c.kind === 'expense' && !c.deletedAt)
        .sort((a, b) => a.sortOrder - b.sortOrder),
    [state.categories]
  );

  const editingCategoryId = initial?.editingTransaction?.categoryId ?? null;
  // Carry-over and balance corrections are made by "Tutup periode"/"Sesuaikan saldo",
  // not picked by hand; they only show when editing such an entry
  const incomeCategories = useMemo(
    () =>
      state.categories
        .filter(
          (c) =>
            c.kind === 'income' &&
            !c.deletedAt &&
            (!c.excludeFromIncomeBase || c.id === editingCategoryId)
        )
        .sort((a, b) => a.sortOrder - b.sortOrder),
    [state.categories, editingCategoryId]
  );

  const activeGoals = useMemo(
    () => state.savingsGoals.filter((g) => !g.deletedAt),
    [state.savingsGoals]
  );

  const editing = initial?.editingTransaction ?? null;

  const [txType, setTxType] = useState<TransactionType>('expense');
  const [expr, setExpr] = useState<string>('');
  const [categoryId, setCategoryId] = useState<string>(
    state.settings.defaultExpenseCategoryId
  );
  const [goalId, setGoalId] = useState<string | null>(null);
  const [date, setDate] = useState<string>(todayIso);
  const [note, setNote] = useState<string>('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  // A saving into a gold or stock goal: ticker, grams or lots, and price per gram or share
  const [assetSymbol, setAssetSymbol] = useState('');
  const [assetQty, setAssetQty] = useState('');
  const [assetPrice, setAssetPrice] = useState('');
  // The price was typed by hand (or belongs to a saved entry): a fetched price no longer
  // replaces it
  const priceTouchedRef = useRef(false);
  // The amount was typed by hand or belongs to a saved entry: a fetched price leaves it be
  const amountTouchedRef = useRef(false);
  // Grams or lots as of now. The fetched-price effect reads this, not the state: on the
  // render a sheet opens, the state still holds the previous entry's values.
  const assetQtyRef = useRef('');
  // A stock code was typed or picked in this entry: only then may its price fill in (the
  // code left over from the previous entry must not)
  const tickerChosenRef = useRef(false);

  // A quick-note chip picked the category from its keyword
  const [vnAutoSelected, setVnAutoSelected] = useState(false);
  const amountInputRef = useRef<HTMLInputElement | null>(null);
  // Caret to restore after the thousands dots are re-added; null when nothing is pending
  const pendingCaretRef = useRef<number | null>(null);

  useLayoutEffect(() => {
    const el = amountInputRef.current;
    const caret = pendingCaretRef.current;
    if (!el || caret === null) return;
    pendingCaretRef.current = null;
    if (document.activeElement === el) el.setSelectionRange(caret, caret);
  });

  useEffect(() => {
    if (!open) return;
    setErrorMsg(null);
    setConfirmDeleteOpen(false);
    setVnAutoSelected(false);
    setAssetSymbol(editing?.assetSymbol ?? '');
    assetQtyRef.current = editing?.assetQty ? String(editing.assetQty) : '';
    setAssetQty(assetQtyRef.current);
    setAssetPrice(editing?.assetPrice ? String(editing.assetPrice) : '');
    // A saved entry keeps its own price and amount whatever today's price is
    priceTouchedRef.current = Boolean(editing);
    tickerChosenRef.current = false;
    amountTouchedRef.current = Boolean(editing) || Boolean(initial?.amount);
    if (editing) {
      setTxType(editing.type);
      setExpr(String(editing.amount));
      setCategoryId(editing.categoryId);
      setGoalId(editing.goalId);
      setDate(editing.date);
      setNote(editing.note);
      return;
    }

    const startType = initial?.type ?? 'expense';
    setTxType(startType);
    setExpr(initial?.amount && initial.amount > 0 ? String(Math.round(initial.amount)) : '');
    setDate(initial?.date ?? todayIso);
    setNote(initial?.note ?? '');
    setGoalId(initial?.goalId ?? null);

    if (startType === 'expense') {
      const defExists = expenseCategories.some(
        (c) => c.id === state.settings.defaultExpenseCategoryId
      );
      setCategoryId(
        initial?.categoryId ??
          (defExists
            ? state.settings.defaultExpenseCategoryId
            : expenseCategories[0]?.id ?? 'cat_konsumsi')
      );
    } else if (startType === 'income') {
      setCategoryId(initial?.categoryId ?? incomeCategories[0]?.id ?? 'inc_gaji');
    } else {
      setCategoryId('sav_tabungan');
    }
  }, [
    open,
    editing,
    initial,
    todayIso,
    expenseCategories,
    incomeCategories,
    state.settings.defaultExpenseCategoryId,
  ]);

  // New entries start in the amount field so the phone's number keyboard comes up right away
  useEffect(() => {
    if (!open || editing) return;
    const t = window.setTimeout(() => amountInputRef.current?.focus(), 280);
    return () => window.clearTimeout(t);
  }, [open, editing]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !confirmDeleteOpen) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, confirmDeleteOpen, onClose]);

  const selectedGoal = txType === 'saving' && goalId ? activeGoals.find((g) => g.id === goalId) ?? null : null;
  const assetKind = goalAssetKind(selectedGoal);
  const isAssetSaving = assetKind !== 'cash';
  const cleanSymbol = assetKind === 'gold' ? GOLD_SYMBOL : assetKind === 'stock' ? normalizeTicker(assetSymbol) : '';
  const heldSymbols = useMemo(
    () =>
      selectedGoal && assetKind === 'stock'
        ? computeHoldings(selectedGoal, state.transactions).holdings.map((h) => h.symbol)
        : [],
    [selectedGoal, assetKind, state.transactions]
  );
  const liveKey = open && cleanSymbol ? quoteKey(assetKind, cleanSymbol) : '';
  const { quotes: liveQuotes, loading: quoteLoading } = useAssetQuotes(liveKey ? [liveKey] : []);
  const liveQuote = liveKey ? liveQuotes[liveKey] : undefined;

  // Grams or lots times the price is the amount, which can still be changed after (fees)
  const applyAsset = (qtyRaw: string, priceRaw: string) => {
    const qty = Number(qtyRaw);
    const price = Number(priceRaw);
    if (qty > 0 && price > 0) {
      setExpr(String(assetWorth(assetKind, qty, price)));
      amountTouchedRef.current = false;
    }
  };

  // Another code: the old code's price and the amount made from it no longer apply
  const switchTicker = () => {
    tickerChosenRef.current = true;
    priceTouchedRef.current = false;
    setAssetPrice('');
    if (!amountTouchedRef.current) setExpr('');
  };

  // A share's price today is a fair first guess at the price paid, so it fills in until one
  // is typed. Gold is not filled in: Antam's buyback price is well below what buying costs.
  const livePrice = liveKey.startsWith('STOCK:') ? liveQuote?.price ?? 0 : 0;
  useEffect(() => {
    if (!open || !livePrice || priceTouchedRef.current || !tickerChosenRef.current) return;
    setAssetPrice(String(livePrice));
    const qty = Number(assetQtyRef.current);
    if (qty > 0 && !amountTouchedRef.current) {
      setExpr(String(assetWorth('stock', qty, livePrice)));
    }
    // Only a newly fetched price fills in; typing lots or a price is handled where it is typed
  }, [open, livePrice]);

  const sheet = useSheetMotion(open, onClose);
  if (!sheet.mounted) return null;

  const computedAmount = evaluateSimpleExpression(expr);

  const selectedIncomeCategory = incomeCategories.find((c) => c.id === categoryId);
  const willTriggerNewPeriod =
    txType === 'income' &&
    Boolean(selectedIncomeCategory?.isSalaryTrigger) &&
    !selectedIncomeCategory?.excludeFromIncomeBase;

  const handleSwitchType = (nextType: TransactionType) => {
    setTxType(nextType);
    setVnAutoSelected(false);
    setErrorMsg(null);
    if (nextType === 'expense') {
      const def = expenseCategories.some(
        (c) => c.id === state.settings.defaultExpenseCategoryId
      )
        ? state.settings.defaultExpenseCategoryId
        : expenseCategories[0]?.id ?? 'cat_konsumsi';
      setCategoryId(def);
      setGoalId(null);
    } else if (nextType === 'income') {
      setCategoryId(incomeCategories[0]?.id ?? 'inc_gaji');
      setGoalId(null);
    } else {
      setCategoryId('sav_tabungan');
    }
  };

  // Typed on the phone's own number keyboard; dots are regrouped on every keystroke
  const handleAmountChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const el = e.target;
    const prevDigits = computedAmount > 0 ? String(computedAmount) : '';
    const next = editGroupedInteger(prevDigits, el.value, el.selectionStart ?? el.value.length);
    pendingCaretRef.current = next.caret;
    setExpr(next.digits);
    amountTouchedRef.current = true;
    setErrorMsg(null);
  };

  const handlePresetAdd = (delta: number) => {
    amountTouchedRef.current = true;
    setErrorMsg(null);
    const next = computedAmount + delta;
    setExpr(String(next));
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const finalAmount = evaluateSimpleExpression(expr);
    if (finalAmount <= 0) {
      setErrorMsg('Masukkan nominal lebih dari Rp0 terlebih dahulu.');
      return;
    }
    if (!date) {
      setErrorMsg('Pilih tanggal transaksi terlebih dahulu.');
      return;
    }
    const qty = Number(assetQty);
    if (isAssetSaving) {
      if (assetKind === 'stock' && !cleanSymbol) {
        setErrorMsg('Isi kode saham 4 huruf, misalnya BBCA.');
        return;
      }
      if (!(qty > 0)) {
        setErrorMsg(assetKind === 'gold' ? 'Isi berat emasnya dalam gram.' : 'Isi jumlah lot sahamnya.');
        return;
      }
    }
    const price = Number(assetPrice);
    // Moving a saving to a plain money goal (or another type) drops the grams or lots it had
    const assetFields =
      txType === 'saving' && isAssetSaving
        ? {
            assetSymbol: cleanSymbol,
            assetQty: assetKind === 'stock' ? Math.round(qty) : qty,
            assetPrice: price > 0 ? price : null,
          }
        : editing?.assetSymbol || editing?.assetQty
          ? { assetSymbol: null, assetQty: null, assetPrice: null }
          : {};

    saveTransaction(
      {
        type: txType,
        amount: finalAmount,
        date,
        categoryId: txType === 'saving' ? 'sav_tabungan' : categoryId,
        goalId: txType === 'saving' ? goalId : null,
        billId: editing?.billId ?? null,
        billPeriodId: editing?.billPeriodId ?? null,
        note: note.trim(),
        ...assetFields,
      },
      editing?.id
    );
    onClose();
  };

  const categoriesToShow =
    txType === 'expense'
      ? expenseCategories
      : txType === 'income'
        ? incomeCategories
        : [];

  const activeSelectedCategory =
    categoriesToShow.find((c) => c.id === categoryId) ?? categoriesToShow[0] ?? null;

  const selectedCategoryDailyInfo = (() => {
    if (txType !== 'expense' || !selectedSummary || !selectedSummary.period.isActive) {
      return null;
    }
    const found = selectedSummary.categories.find(
      (c) => c.category.id === (activeSelectedCategory?.id ?? categoryId)
    );
    if (!found || !found.category.showDailyAllowance || found.dailyBudgetLimit === null) {
      return null;
    }
    return found;
  })();

  // Live: what is left of today's allowance once this amount is saved (new entries for today only)
  const dailyLive =
    selectedCategoryDailyInfo &&
    selectedCategoryDailyInfo.dailyBudgetRemaining !== null &&
    !editing &&
    date === todayIso
      ? {
          name: selectedCategoryDailyInfo.category.name,
          limit: selectedCategoryDailyInfo.dailyBudgetLimit ?? 0,
          remaining: selectedCategoryDailyInfo.dailyBudgetRemaining,
          after: selectedCategoryDailyInfo.dailyBudgetRemaining - computedAmount,
        }
      : null;

  return (
    <div
      className="fixed inset-0 z-40 flex items-end justify-center sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="quick-add-title"
    >
      <div ref={sheet.overlayRef} aria-hidden="true" className="absolute inset-0 bg-black/50" style={sheet.overlayStyle} onClick={onClose} />
      <form
        ref={sheet.panelRef as React.Ref<HTMLFormElement>}
        onSubmit={handleSubmit}
        className="relative flex max-h-[92%] w-full max-w-[460px] flex-col overflow-hidden rounded-t-[28px] sm:rounded-[28px]"
        style={{
          backgroundColor: 'var(--bg-surface)',
          paddingBottom: 'var(--safe-bottom)',
          boxShadow: '0 -20px 50px -24px rgba(0,0,0,0.5)',
          ...sheet.panelStyle,
        }}
      >
        {/* Drag handle + header: pull down to close */}
        <div {...sheet.dragHandleProps} className="shrink-0 px-[22px] pb-1 pt-3">
          <div aria-hidden="true" className="mx-auto mb-2 h-1 w-9 rounded-full" style={{ backgroundColor: 'var(--line-2)' }} />
          <div className="relative flex min-h-[44px] items-center justify-center">
            <div className="absolute left-0 top-0 flex -ml-3">
              {editing && (
                <button
                  type="button"
                  onClick={() => setConfirmDeleteOpen(true)}
                  aria-label="Hapus transaksi ini"
                  className="pressable flex h-11 w-11 items-center justify-center rounded-full"
                  style={{ color: 'var(--over)' }}
                >
                  <AppIcon name="trash" size={18} />
                </button>
              )}
            </div>
            <h2 id="quick-add-title" className="font-display text-[17px] font-medium">
              {editing ? 'Ubah transaksi' : 'Catat transaksi'}
            </h2>
            <button
              type="button"
              onClick={onClose}
              aria-label="Tutup form catat transaksi"
              className="pressable absolute right-0 top-0 -mr-3 flex h-11 w-11 items-center justify-center rounded-full"
              style={{ color: 'var(--text-secondary)' }}
            >
              <AppIcon name="close" size={18} />
            </button>
          </div>
        </div>

        {/* Scrollable body */}
        <div className="min-h-0 flex-1 overflow-y-auto px-[22px] pb-1">
          {/* Type: three words, the active one underlined in the accent */}
          <div
            className="flex justify-center gap-6 border-b"
            style={{ borderColor: 'var(--line)' }}
            role="tablist"
            aria-label="Jenis transaksi"
          >
            {(
              [
                { id: 'expense', label: 'Pengeluaran' },
                { id: 'income', label: 'Pemasukan' },
                { id: 'saving', label: 'Tabungan' },
              ] as const
            ).map((tab) => {
              const active = txType === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => handleSwitchType(tab.id)}
                  className="-mb-px min-h-[44px] border-b-2 text-[13.5px] font-semibold transition-colors"
                  style={{
                    borderColor: active ? 'var(--accent)' : 'transparent',
                    color: active ? 'var(--text-primary)' : 'var(--text-muted)',
                  }}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          {/* Giant Rupiah display + keyboard input support */}
          {/* Big thin numerals, typed with the phone's own number keyboard */}
          <div className="mt-5">
            <label htmlFor="quick-amount-input" className="sr-only">
              Nominal (Rp)
            </label>
            <div
              className="flex min-h-[64px] items-baseline justify-center gap-1.5 font-display"
              onClick={() => amountInputRef.current?.focus()}
            >
              <span
                aria-hidden="true"
                className="text-[20px]"
                style={{ color: 'var(--text-muted)', fontWeight: 400, transform: 'translateY(-0.55em)' }}
              >
                Rp
              </span>
              <input
                ref={amountInputRef}
                id="quick-amount-input"
                type="text"
                inputMode="numeric"
                pattern="[0-9.]*"
                enterKeyHint="done"
                autoComplete="off"
                value={computedAmount > 0 ? formatNumberInputValue(computedAmount) : ''}
                placeholder="0"
                onChange={handleAmountChange}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    e.currentTarget.blur();
                  }
                }}
                className="num-tabular min-w-[1ch] max-w-[290px] bg-transparent text-center text-[56px] leading-none outline-none placeholder:text-[color:var(--text-muted)]"
                style={
                  {
                    color: 'var(--text-primary)',
                    caretColor: 'var(--accent)',
                    fontWeight: 250,
                    letterSpacing: '-0.035em',
                    fieldSizing: 'content',
                  } as React.CSSProperties
                }
              />
            </div>
            {errorMsg && (
              <p className="mt-1 text-center text-[12.5px] font-medium" style={{ color: 'var(--over)' }} role="alert">
                {errorMsg}
              </p>
            )}
          </div>

          {/* Today's allowance for this category, updated while typing. Going over is allowed. */}
          {dailyLive && (
            <div className="mx-auto mt-2 w-full max-w-[320px]">
              <Ruas
                slim
                pct={dailyLive.limit > 0 ? ((dailyLive.limit - dailyLive.after) / dailyLive.limit) * 100 : 100}
                tone={dailyLive.after < 0 ? 'over' : 'ok'}
                label="Jatah hari ini"
              />
              <div className="mt-1 flex items-start justify-between gap-3 text-[12px] leading-snug">
                <span style={{ color: dailyLive.after < 0 ? 'var(--over)' : 'var(--text-secondary)', fontWeight: 600 }}>
                  {computedAmount > 0
                    ? dailyLive.after >= 0
                      ? `Setelah ini sisa ${formatRupiah(dailyLive.after)} buat hari ini`
                      : `Lewat ${formatRupiah(-dailyLive.after)} dari jatah hari ini. Nggak apa-apa, tetap bisa disimpan.`
                    : dailyLive.remaining >= 0
                      ? `${dailyLive.name}: bisa dipakai hari ini ${formatRupiah(dailyLive.remaining)}`
                      : `${dailyLive.name}: udah lewat ${formatRupiah(-dailyLive.remaining)} hari ini`}
                </span>
                <span className="num-tabular shrink-0" style={{ color: 'var(--text-muted)' }}>
                  Jatah {formatRupiah(dailyLive.limit, true)}/hr
                </span>
              </div>
            </div>
          )}

          {/* Quick amounts, added onto what was typed */}
          <div className="mt-1 flex justify-center gap-5">
            {PRESETS.map((p) => (
              <button
                key={p.value}
                type="button"
                onClick={() => handlePresetAdd(p.value)}
                className="pressable num-tabular min-h-[40px] shrink-0 text-[13.5px]"
                style={{ color: 'var(--text-muted)', fontWeight: 400 }}
              >
                {p.label}
              </button>
            ))}
          </div>

          {/* Note: one underline, centred under the amount */}
          <label htmlFor="quick-note-input" className="sr-only">
            Catatan singkat
          </label>
          <input
            id="quick-note-input"
            type="text"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Buat apa? (boleh kosong)"
            autoComplete="off"
            className="mt-2 h-[46px] w-full border-b bg-transparent text-center text-[15px] outline-none placeholder:text-[color:var(--text-muted)] focus:border-[color:var(--accent)]"
            style={{ borderColor: 'var(--line-2)', color: 'var(--text-primary)', caretColor: 'var(--accent)' }}
          />

          {/* Quick-tap favorite notes for expenses */}
          {txType === 'expense' && state.settings.quickNotes.length > 0 && (
            <div className="no-scrollbar -mx-[22px] mt-1 flex gap-4 overflow-x-auto px-[22px]">
              {state.settings.quickNotes.map((qn) => (
                <button
                  key={qn}
                  type="button"
                  onClick={() => {
                    setNote(qn);
                    // "bensin" is a Transportasi keyword, so the chip also picks that category
                    const match = findCategoryByKeyword(qn, state.categories, 'expense');
                    if (match) {
                      setCategoryId(match.category.id);
                      setVnAutoSelected(true);
                    }
                  }}
                  className="pressable min-h-[40px] shrink-0 text-[12.5px] font-semibold"
                  style={{ color: note === qn ? 'var(--text-primary)' : 'var(--text-muted)' }}
                  aria-pressed={note === qn}
                >
                  {qn}
                </button>
              ))}
            </div>
          )}

          {/* Category or savings goal: a row of dot + name words */}
          <div className="mt-3 flex items-center justify-between text-[12px]" style={{ color: 'var(--text-muted)' }}>
            <span id="quick-category-label">
              {txType === 'expense' ? 'Kategori' : txType === 'income' ? 'Sumber pemasukan' : 'Pos tabungan'}
            </span>
            {vnAutoSelected && (
              <span className="font-semibold" style={{ color: 'var(--ok)' }}>
                Terpilih otomatis
              </span>
            )}
          </div>
          <div
            role="group"
            aria-labelledby="quick-category-label"
            className="no-scrollbar -mx-[22px] flex gap-[22px] overflow-x-auto px-[22px]"
          >
            {txType !== 'saving'
              ? categoriesToShow.map((cat) => {
                  const on = (activeSelectedCategory?.id ?? categoryId) === cat.id;
                  return (
                    <button
                      key={cat.id}
                      type="button"
                      aria-pressed={on}
                      onClick={() => {
                        setCategoryId(cat.id);
                        setVnAutoSelected(false);
                      }}
                      className="flex min-h-[44px] shrink-0 items-center gap-2 text-[13.5px] font-semibold"
                      style={{ color: on ? 'var(--text-primary)' : 'var(--text-muted)' }}
                    >
                      <span
                        aria-hidden="true"
                        className="h-2 w-2 shrink-0 rounded-full"
                        style={{
                          backgroundColor: `color-mix(in srgb, ${cat.color} 72%, var(--text-muted))`,
                          boxShadow: on ? '0 0 0 3px var(--bg-surface), 0 0 0 4px var(--text-primary)' : 'none',
                        }}
                      />
                      {cat.name}
                    </button>
                  );
                })
              : [{ id: '', name: 'Tabungan umum', color: '#82A98E' }, ...activeGoals].map((g) => {
                  const on = (goalId ?? '') === g.id;
                  return (
                    <button
                      key={g.id || 'umum'}
                      type="button"
                      aria-pressed={on}
                      onClick={() => setGoalId(g.id || null)}
                      className="flex min-h-[44px] shrink-0 items-center gap-2 text-[13.5px] font-semibold"
                      style={{ color: on ? 'var(--text-primary)' : 'var(--text-muted)' }}
                    >
                      <span
                        aria-hidden="true"
                        className="h-2 w-2 shrink-0 rounded-full"
                        style={{
                          backgroundColor: `color-mix(in srgb, ${g.color} 72%, var(--text-muted))`,
                          boxShadow: on ? '0 0 0 3px var(--bg-surface), 0 0 0 4px var(--text-primary)' : 'none',
                        }}
                      />
                      {g.name}
                    </button>
                  );
                })}
          </div>

          {/* Gold or shares: what was bought and at what price; the amount follows */}
          {isAssetSaving && (
            <div className="mt-2 space-y-2 border-t pt-3" style={{ borderColor: 'var(--line)' }}>
              {assetKind === 'stock' && (
                <div className="flex items-center justify-between gap-3">
                  <label htmlFor="quick-asset-symbol" className="text-[13px]" style={{ color: 'var(--text-muted)' }}>
                    Kode saham
                  </label>
                  <input
                    id="quick-asset-symbol"
                    type="text"
                    value={assetSymbol}
                    onChange={(e) => {
                      setAssetSymbol(e.target.value.toUpperCase().slice(0, 7));
                      switchTicker();
                      setErrorMsg(null);
                    }}
                    placeholder="BBCA"
                    autoCapitalize="characters"
                    autoComplete="off"
                    className="min-h-[44px] w-28 border-b bg-transparent text-right text-[14px] font-semibold uppercase outline-none"
                    style={{ borderColor: 'var(--line-2)', color: 'var(--text-primary)' }}
                  />
                </div>
              )}
              {assetKind === 'stock' && heldSymbols.length > 0 && (
                <div className="no-scrollbar flex justify-end gap-4 overflow-x-auto" role="group" aria-label="Saham yang sudah ada">
                  {heldSymbols.map((s) => (
                    <button
                      key={s}
                      type="button"
                      aria-pressed={cleanSymbol === s}
                      onClick={() => {
                        if (s === cleanSymbol) return;
                        setAssetSymbol(s);
                        switchTicker();
                      }}
                      className="min-h-[36px] shrink-0 text-[12.5px] font-semibold"
                      style={{ color: cleanSymbol === s ? 'var(--text-primary)' : 'var(--text-muted)' }}
                    >
                      {s}
                    </button>
                  ))}
                </div>
              )}
              <div className="flex items-center justify-between gap-3">
                <label htmlFor="quick-asset-qty" className="text-[13px]" style={{ color: 'var(--text-muted)' }}>
                  {assetKind === 'gold' ? 'Berat (gram)' : 'Jumlah lot'}
                </label>
                <NumberField
                  id="quick-asset-qty"
                  decimal={assetKind === 'gold'}
                  value={assetQty}
                  onValueChange={(_n, raw) => {
                    assetQtyRef.current = raw;
                    setAssetQty(raw);
                    applyAsset(raw, assetPrice);
                    setErrorMsg(null);
                  }}
                  placeholder={assetKind === 'gold' ? '5' : '1'}
                  className="num-tabular min-h-[44px] w-28 border-b bg-transparent text-right text-[14px] font-semibold outline-none"
                  style={{ borderColor: 'var(--line-2)', color: 'var(--text-primary)' }}
                />
              </div>
              <div className="flex items-center justify-between gap-3">
                <label htmlFor="quick-asset-price" className="text-[13px]" style={{ color: 'var(--text-muted)' }}>
                  {assetKind === 'gold' ? 'Harga beli per gram' : 'Harga beli per lembar'}
                </label>
                <NumberField
                  id="quick-asset-price"
                  value={assetPrice}
                  onValueChange={(_n, raw) => {
                    priceTouchedRef.current = true;
                    setAssetPrice(raw);
                    applyAsset(assetQty, raw);
                  }}
                  placeholder="0"
                  className="num-tabular min-h-[44px] w-36 border-b bg-transparent text-right text-[14px] font-semibold outline-none"
                  style={{ borderColor: 'var(--line-2)', color: 'var(--text-primary)' }}
                />
              </div>
              <p className="text-[12px] leading-relaxed" style={{ color: 'var(--text-muted)' }}>
                {liveQuote
                  ? assetKind === 'gold'
                    ? `Hari ini ${formatRupiah(liveQuote.price)}/gram (${quoteSourceLabel(liveQuote)}). Isi harga yang kamu bayar, biasanya lebih tinggi dari itu.`
                    : `Sekarang ${formatRupiah(liveQuote.price)}/lembar (${quoteSourceLabel(liveQuote)}). Ganti kalau kamu beli di harga lain.`
                  : quoteLoading
                    ? 'Mengambil harga terkini...'
                    : assetKind === 'gold'
                      ? 'Harga emas hari ini belum bisa diambil. Isi harga yang kamu bayar per gram.'
                      : cleanSymbol
                        ? 'Harga belum bisa diambil. Cek lagi kodenya, atau isi harganya sendiri.'
                        : 'Isi kode saham, harga terkininya diisikan otomatis.'}
                {assetKind === 'stock' && ' 1 lot = 100 lembar.'}
              </p>
            </div>
          )}

          {/* Editing an older entry or another day: keep the plain allowance line */}
          {!dailyLive && txType !== 'saving' &&
            selectedCategoryDailyInfo &&
            selectedCategoryDailyInfo.dailyBudgetRemaining !== null && (
              <div className="mt-1 flex items-center justify-between gap-2 text-[12px] font-semibold">
                <span style={{ color: selectedCategoryDailyInfo.dailyBudgetRemaining < 0 ? 'var(--over)' : 'var(--ok)' }}>
                  {selectedCategoryDailyInfo.dailyBudgetRemaining < 0
                    ? `Lewat ${formatRupiah(Math.abs(selectedCategoryDailyInfo.dailyBudgetRemaining))} hari ini`
                    : `Sisa hari ini ${formatRupiah(selectedCategoryDailyInfo.dailyBudgetRemaining)}`}
                </span>
                <span className="num-tabular" style={{ color: 'var(--text-muted)', fontWeight: 400 }}>
                  Jatah {formatRupiah(selectedCategoryDailyInfo.dailyBudgetLimit ?? 0, true)}/hr
                </span>
              </div>
            )}

          {/* Explicit Gaji period-trigger notice */}
          {willTriggerNewPeriod && !editing && (
            <p className="mt-2 text-[12.5px] font-medium leading-relaxed" style={{ color: 'var(--ok)' }}>
              Mencatat pemasukan berkategori Gaji akan memulai periode gajian baru dari nol mulai tanggal ini.
              Habis ini kamu bisa cocokkan saldo dan atur sisa uang periode lalu.
            </p>
          )}

          {/* Date: a quiet hairline row */}
          <div
            className="mt-2 flex min-h-[48px] items-center justify-between border-t"
            style={{ borderColor: 'var(--line)' }}
          >
            <label htmlFor="quick-date-input" className="text-[13px]" style={{ color: 'var(--text-muted)' }}>
              Tanggal transaksi
            </label>
            <input
              id="quick-date-input"
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="min-h-[44px] bg-transparent text-right text-[13.5px] font-semibold outline-none"
              style={{ color: 'var(--text-primary)' }}
            />
          </div>
        </div>

        {/* Save: one full-width ink pill within thumb reach */}
        <div className="shrink-0 px-[22px] pb-4 pt-2" style={{ backgroundColor: 'var(--bg-surface)' }}>
          <div className="flex">
            <button
              type="submit"
              className="pressable min-h-[54px] flex-1 rounded-full px-3 text-[14.5px] font-bold"
              style={{
                backgroundColor: 'var(--ink)',
                color: 'var(--on-ink)',
              }}
            >
              {editing
                ? 'Simpan perubahan'
                : txType === 'expense'
                  ? 'Simpan pengeluaran'
                  : txType === 'income'
                    ? willTriggerNewPeriod
                      ? 'Catat gaji & periode baru'
                      : 'Simpan pemasukan'
                    : 'Simpan ke tabungan'}
            </button>

          </div>
        </div>
      </form>

      <ConfirmDialog
        open={confirmDeleteOpen}
        title="Hapus transaksi ini?"
        description="Transaksi akan dihapus dari riwayat dan ringkasan periode akan dihitung ulang secara otomatis."
        confirmLabel="Ya, hapus"
        danger
        onCancel={() => setConfirmDeleteOpen(false)}
        onConfirm={() => {
          if (editing) {
            deleteTransaction(editing.id);
          }
          setConfirmDeleteOpen(false);
          onClose();
        }}
      />
    </div>
  );
};
