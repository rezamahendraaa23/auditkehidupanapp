import React, { useEffect, useMemo, useState } from 'react';
import type { Transaction, TransactionType } from '../../types/finance';
import { formatRupiah } from '../../engine/date';
import { useAppStore } from '../../store/useAppStore';
import { AppIcon } from '../icons/Icons';
import { ConfirmDialog } from './ConfirmDialog';

export interface QuickAddInitial {
  type?: TransactionType;
  categoryId?: string;
  goalId?: string | null;
  date?: string;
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

export const QuickAddSheet: React.FC<QuickAddSheetProps> = ({
  open,
  initial,
  onClose,
}) => {
  const {
    state,
    todayIso,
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

  const incomeCategories = useMemo(
    () =>
      state.categories
        .filter((c) => c.kind === 'income' && !c.deletedAt)
        .sort((a, b) => a.sortOrder - b.sortOrder),
    [state.categories]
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

  useEffect(() => {
    if (!open) return;
    setErrorMsg(null);
    setConfirmDeleteOpen(false);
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
    setExpr('');
    setDate(initial?.date ?? todayIso);
    setNote('');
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

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !confirmDeleteOpen) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, confirmDeleteOpen, onClose]);

  if (!open) return null;

  const computedAmount = evaluateSimpleExpression(expr);
  const hasOperator = /[+\-*/]/.test(expr);

  const selectedIncomeCategory = incomeCategories.find((c) => c.id === categoryId);
  const willTriggerNewPeriod =
    txType === 'income' && Boolean(selectedIncomeCategory?.isSalaryTrigger);

  const handleSwitchType = (nextType: TransactionType) => {
    setTxType(nextType);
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

  const handleKeypad = (key: string) => {
    setErrorMsg(null);
    if (key === 'C') {
      setExpr('');
      return;
    }
    if (key === 'BS') {
      setExpr((prev) => prev.slice(0, -1));
      return;
    }
    if (key === '=') {
      const val = evaluateSimpleExpression(expr);
      setExpr(val > 0 ? String(val) : '');
      return;
    }
    if (['+', '-', '*', '/'].includes(key)) {
      if (!expr) return;
      setExpr((prev) =>
        /[+\-*/]$/.test(prev) ? prev.slice(0, -1) + key : prev + key
      );
      return;
    }
    if (expr.length >= 16) return;
    setExpr((prev) => (prev === '0' ? key : prev + key));
  };

  const handlePresetAdd = (delta: number) => {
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

  return (
    <div
      className="animate-fade fixed inset-0 z-40 flex items-end justify-center bg-black/70 sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="quick-add-title"
      onClick={onClose}
    >
      <form
        onSubmit={handleSubmit}
        onClick={(e) => e.stopPropagation()}
        className="animate-sheet flex max-h-[94dvh] w-full max-w-[460px] flex-col overflow-hidden rounded-t-[26px] border sm:rounded-[26px]"
        style={{
          backgroundColor: 'var(--bg-surface)',
          borderColor: 'var(--border-strong)',
          paddingBottom: 'var(--safe-bottom)',
        }}
      >
        {/* Top handle + header */}
        <div className="flex items-center justify-between px-4 pb-2 pt-3">
          <h2 id="quick-add-title" className="font-display text-lg font-bold">
            {editing ? 'Ubah Transaksi' : 'Catat Transaksi'}
          </h2>
          <div className="flex items-center gap-1.5">
            {editing && (
              <button
                type="button"
                onClick={() => setConfirmDeleteOpen(true)}
                aria-label="Hapus transaksi ini"
                className="pressable flex h-11 w-11 items-center justify-center rounded-full"
                style={{
                  backgroundColor: 'var(--danger-bg)',
                  color: 'var(--danger-fg)',
                }}
              >
                <AppIcon name="trash" size={18} />
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Tutup form catat transaksi"
              className="pressable flex h-11 w-11 items-center justify-center rounded-full"
              style={{
                backgroundColor: 'var(--bg-surface-2)',
                color: 'var(--text-primary)',
              }}
            >
              <AppIcon name="close" size={18} />
            </button>
          </div>
        </div>

        {/* Scrollable body */}
        <div className="flex-1 overflow-y-auto px-4 pb-3">
          {/* Type segmented tabs */}
          <div
            className="grid grid-cols-3 gap-1.5 rounded-2xl p-1"
            style={{ backgroundColor: 'var(--bg-surface-2)' }}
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
                  className="pressable min-h-[42px] rounded-xl text-xs font-semibold transition-colors"
                  style={{
                    backgroundColor: active ? 'var(--fab-bg)' : 'transparent',
                    color: active ? 'var(--fab-fg)' : 'var(--text-secondary)',
                  }}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          {/* Giant Rupiah display + keyboard input support */}
          <div
            className="mt-3 rounded-2xl border px-4 py-3"
            style={{
              backgroundColor: 'var(--bg-canvas)',
              borderColor: errorMsg ? 'var(--danger-fg)' : 'var(--border-subtle)',
            }}
          >
            <div className="flex items-center justify-between text-xs" style={{ color: 'var(--text-muted)' }}>
              <span>Nominal (Rp)</span>
              {hasOperator && (
                <span className="num-tabular font-semibold" style={{ color: 'var(--text-secondary)' }}>
                  = {formatRupiah(computedAmount)}
                </span>
              )}
            </div>
            <input
              type="text"
              inputMode="none"
              aria-label="Nominal transaksi dalam Rupiah"
              value={hasOperator ? expr : computedAmount > 0 ? formatRupiah(computedAmount) : ''}
              placeholder="Rp0"
              onChange={(e) => {
                const raw = e.target.value.replace(/[^0-9+\-*/]/g, '');
                setExpr(raw);
                setErrorMsg(null);
              }}
              className="num-tabular mt-1 w-full bg-transparent text-[32px] font-bold leading-tight outline-none"
              style={{ color: 'var(--text-primary)' }}
            />
            {errorMsg && (
              <p className="mt-1 text-xs font-medium" style={{ color: 'var(--danger-fg)' }}>
                {errorMsg}
              </p>
            )}
          </div>

          {/* Preset amount chips for 2-tap speed */}
          <div className="mt-2.5 flex gap-2 overflow-x-auto no-scrollbar pb-0.5">
            {PRESETS.map((p) => (
              <button
                key={p.value}
                type="button"
                onClick={() => handlePresetAdd(p.value)}
                className="pressable num-tabular min-h-[38px] shrink-0 rounded-full border px-3 text-xs font-semibold"
                style={{
                  backgroundColor: 'var(--bg-surface-2)',
                  borderColor: 'var(--border-subtle)',
                  color: 'var(--text-primary)',
                }}
              >
                {p.label}
              </button>
            ))}
          </div>

          {/* Category / Goal selector (Zero bank or cash fields!) */}
          {txType !== 'saving' ? (
            <div className="mt-3">
              <div className="mb-1.5 flex items-center justify-between text-xs">
                <span className="font-semibold" style={{ color: 'var(--text-secondary)' }}>
                  {txType === 'expense' ? 'Kategori Pengeluaran' : 'Sumber Pemasukan'}
                </span>
                {txType === 'expense' && (
                  <span style={{ color: 'var(--text-muted)' }}>
                    Bawaan otomatis terpilih
                  </span>
                )}
              </div>
              <div className="flex gap-2 overflow-x-auto no-scrollbar pb-1">
                {categoriesToShow.map((cat) => {
                  const selected = categoryId === cat.id;
                  return (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => setCategoryId(cat.id)}
                      className="pressable flex min-h-[44px] shrink-0 items-center gap-2 rounded-xl border px-3 text-xs font-semibold transition-colors"
                      style={
                        selected
                          ? {
                              backgroundColor: cat.color,
                              borderColor: cat.color,
                              color: '#FFFFFF',
                            }
                          : {
                              backgroundColor: 'var(--bg-surface-2)',
                              borderColor: 'var(--border-subtle)',
                              color: 'var(--text-primary)',
                            }
                      }
                    >
                      <AppIcon name={cat.icon} size={15} />
                      <span>{cat.name}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          ) : (
            <div className="mt-3">
              <div className="mb-1.5 text-xs font-semibold" style={{ color: 'var(--text-secondary)' }}>
                Pos Tujuan Tabungan
              </div>
              <div className="flex gap-2 overflow-x-auto no-scrollbar pb-1">
                <button
                  type="button"
                  onClick={() => setGoalId(null)}
                  className="pressable flex min-h-[44px] shrink-0 items-center gap-2 rounded-xl border px-3 text-xs font-semibold"
                  style={
                    goalId === null
                      ? {
                          backgroundColor: '#157A4C',
                          borderColor: '#157A4C',
                          color: '#FFFFFF',
                        }
                      : {
                          backgroundColor: 'var(--bg-surface-2)',
                          borderColor: 'var(--border-subtle)',
                          color: 'var(--text-primary)',
                        }
                  }
                >
                  <AppIcon name="saving" size={15} />
                  <span>Tabungan Umum</span>
                </button>
                {activeGoals.map((g) => {
                  const selected = goalId === g.id;
                  return (
                    <button
                      key={g.id}
                      type="button"
                      onClick={() => setGoalId(g.id)}
                      className="pressable flex min-h-[44px] shrink-0 items-center gap-2 rounded-xl border px-3 text-xs font-semibold"
                      style={
                        selected
                          ? {
                              backgroundColor: g.color,
                              borderColor: g.color,
                              color: '#FFFFFF',
                            }
                          : {
                              backgroundColor: 'var(--bg-surface-2)',
                              borderColor: 'var(--border-subtle)',
                              color: 'var(--text-primary)',
                            }
                      }
                    >
                      <AppIcon name={g.icon} size={15} />
                      <span>{g.name}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Explicit Gaji period-trigger notice */}
          {willTriggerNewPeriod && !editing && (
            <div
              className="mt-2.5 rounded-xl px-3 py-2 text-xs font-medium"
              style={{
                backgroundColor: 'var(--safe-bg)',
                color: 'var(--safe-fg)',
              }}
            >
              Mencatat pemasukan berkategori Gaji akan memulai periode gajian baru dari nol mulai tanggal ini.
            </div>
          )}

          {/* Note + Date row */}
          <div className="mt-3 grid grid-cols-12 gap-2">
            <div className="col-span-7">
              <label
                htmlFor="quick-note-input"
                className="sr-only"
              >
                Catatan singkat
              </label>
              <input
                id="quick-note-input"
                type="text"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Catatan singkat (opsional)"
                className="min-h-[44px] w-full rounded-xl border px-3 text-sm"
                style={{
                  backgroundColor: 'var(--bg-canvas)',
                  borderColor: 'var(--border-subtle)',
                  color: 'var(--text-primary)',
                }}
              />
            </div>
            <div className="col-span-5">
              <label htmlFor="quick-date-input" className="sr-only">
                Tanggal transaksi
              </label>
              <input
                id="quick-date-input"
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="min-h-[44px] w-full rounded-xl border px-2.5 text-xs font-medium"
                style={{
                  backgroundColor: 'var(--bg-canvas)',
                  borderColor: 'var(--border-subtle)',
                  color: 'var(--text-primary)',
                }}
              />
            </div>
          </div>

          {/* Quick-tap favorite notes for expenses */}
          {txType === 'expense' && state.settings.quickNotes.length > 0 && (
            <div className="mt-2 flex gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
              {state.settings.quickNotes.map((qn) => (
                <button
                  key={qn}
                  type="button"
                  onClick={() => setNote(qn)}
                  className="pressable min-h-[34px] shrink-0 rounded-full border px-2.5 text-[11px] font-medium"
                  style={{
                    backgroundColor:
                      note === qn ? 'var(--fab-bg)' : 'var(--bg-surface-2)',
                    borderColor: 'var(--border-subtle)',
                    color:
                      note === qn ? 'var(--fab-fg)' : 'var(--text-secondary)',
                  }}
                >
                  {qn}
                </button>
              ))}
            </div>
          )}

          {/* Built-in one-handed mini calculator keypad */}
          <div className="mt-3 grid grid-cols-4 gap-1.5">
            {[
              '7', '8', '9', '/',
              '4', '5', '6', '*',
              '1', '2', '3', '-',
              '000', '0', 'BS', '+',
            ].map((k) => {
              const isOp = ['/', '*', '-', '+'].includes(k);
              const display =
                k === '/' ? '÷' : k === '*' ? '×' : k === 'BS' ? '' : k;
              return (
                <button
                  key={k}
                  type="button"
                  onClick={() => handleKeypad(k)}
                  aria-label={
                    k === 'BS'
                      ? 'Hapus satu digit'
                      : k === '/'
                        ? 'Bagi'
                        : k === '*'
                          ? 'Kali'
                          : k === '-'
                            ? 'Kurang'
                            : k === '+'
                              ? 'Tambah'
                              : `Angka ${k}`
                  }
                  className="pressable num-tabular flex min-h-[46px] items-center justify-center rounded-xl border text-base font-semibold"
                  style={{
                    backgroundColor: isOp
                      ? 'var(--bg-surface-3)'
                      : 'var(--bg-surface-2)',
                    borderColor: 'var(--border-subtle)',
                    color: 'var(--text-primary)',
                  }}
                >
                  {k === 'BS' ? <AppIcon name="backspace" size={18} /> : display}
                </button>
              );
            })}
          </div>
        </div>

        {/* Sticky submit footer */}
        <div
          className="flex gap-2 border-t px-4 py-3"
          style={{ borderColor: 'var(--border-subtle)' }}
        >
          {hasOperator ? (
            <button
              type="button"
              onClick={() => handleKeypad('=')}
              className="pressable min-h-[48px] w-16 rounded-xl border text-lg font-bold"
              style={{
                backgroundColor: 'var(--bg-surface-2)',
                borderColor: 'var(--border-strong)',
                color: 'var(--text-primary)',
              }}
              aria-label="Hitung hasil kalkulator"
            >
              =
            </button>
          ) : (
            <button
              type="button"
              onClick={() => handleKeypad('C')}
              className="pressable min-h-[48px] w-16 rounded-xl border text-sm font-semibold"
              style={{
                backgroundColor: 'var(--bg-surface-2)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-secondary)',
              }}
            >
              Reset
            </button>
          )}

          <button
            type="submit"
            className="pressable min-h-[48px] flex-1 rounded-xl text-sm font-bold"
            style={{
              backgroundColor: 'var(--fab-bg)',
              color: 'var(--fab-fg)',
            }}
          >
            {editing
              ? 'Simpan Perubahan'
              : txType === 'expense'
                ? 'Simpan Pengeluaran'
                : txType === 'income'
                  ? willTriggerNewPeriod
                    ? 'Catat Gaji & Mulai Periode Baru'
                    : 'Simpan Pemasukan'
                  : 'Simpan ke Tabungan'}
          </button>
        </div>
      </form>

      <ConfirmDialog
        open={confirmDeleteOpen}
        title="Hapus transaksi ini?"
        description="Transaksi akan dihapus dari riwayat dan ringkasan periode akan dihitung ulang secara otomatis."
        confirmLabel="Ya, Hapus"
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
