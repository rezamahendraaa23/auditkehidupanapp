import React, { useEffect, useMemo, useRef, useState } from 'react';
import { CategoryGlyph } from '../icons/CategoryGlyph';
import type { Transaction, TransactionType } from '../../types/finance';
import { formatRupiah } from '../../engine/date';
import { triggerActionHaptic, triggerKeyHaptic } from '../../engine/haptics';
import { findCategoryByKeyword, parseIndonesianVoiceInput } from '../../engine/voiceParser';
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

  // Voice Note (VN) + Smart Text-Shortcut state
  const [voiceInput, setVoiceInput] = useState('');
  const [isListening, setIsListening] = useState(false);
  const [voiceFeedback, setVoiceFeedback] = useState<string | null>(null);
  const [vnAutoSelected, setVnAutoSelected] = useState(false);
  // The typed shortcut row is collapsed by default so the numpad always fits on screen
  const [showSmartText, setShowSmartText] = useState(false);
  const recognitionRef = useRef<{ stop: () => void } | null>(null);

  const applySmartTranscript = (rawText: string) => {
    const clean = rawText.trim();
    if (!clean) return;
    const parsed = parseIndonesianVoiceInput(
      clean,
      state.categories,
      state.savingsGoals,
      state.settings.defaultExpenseCategoryId
    );
    setTxType(parsed.type);
    if (parsed.amount > 0) setExpr(String(parsed.amount));
    if (parsed.type === 'saving') {
      setCategoryId('sav_tabungan');
      setGoalId(parsed.goalId);
    } else {
      setCategoryId(parsed.categoryId);
      setGoalId(null);
    }
    setVnAutoSelected(true);
    if (parsed.note) setNote(parsed.note);
    setErrorMsg(null);

    const matchedCatName =
      parsed.type === 'saving'
        ? 'Tabungan'
        : state.categories.find((c) => c.id === parsed.categoryId)?.name ??
          'Kategori';
    setVoiceFeedback(
      parsed.matchedKeyword
        ? `Cocok "${parsed.matchedKeyword}" -> ${matchedCatName}${parsed.amount > 0 ? ` (${formatRupiah(parsed.amount)})` : ''}`
        : `Masuk ke ${matchedCatName}${parsed.amount > 0 ? ` (${formatRupiah(parsed.amount)})` : ''}`
    );
  };

  const handleToggleVoice = () => {
    triggerActionHaptic();
    if (isListening) {
      recognitionRef.current?.stop();
      setIsListening(false);
      return;
    }

    type SpeechRecCtor = new () => {
      lang: string;
      interimResults: boolean;
      maxAlternatives: number;
      onresult: (ev: {
        results: ArrayLike<ArrayLike<{ transcript: string }>>;
      }) => void;
      onerror: (ev: { error?: string }) => void;
      onend: () => void;
      start: () => void;
      stop: () => void;
    };

    const win = window as unknown as {
      SpeechRecognition?: SpeechRecCtor;
      webkitSpeechRecognition?: SpeechRecCtor;
    };
    const SpeechRec = win.SpeechRecognition || win.webkitSpeechRecognition;

    if (!SpeechRec) {
      setVoiceFeedback(
        'Mikrofon VN belum didukung browser ini. Ketik cepat misal "parkir 2rb" lalu tekan OK.'
      );
      return;
    }

    try {
      const rec = new SpeechRec();
      rec.lang = 'id-ID';
      rec.interimResults = false;
      rec.maxAlternatives = 1;
      rec.onresult = (ev) => {
        const transcript = ev.results?.[0]?.[0]?.transcript ?? '';
        if (transcript) {
          setVoiceInput(transcript);
          applySmartTranscript(transcript);
        }
      };
      rec.onerror = (ev) => {
        setIsListening(false);
        setVoiceFeedback(
          ev.error === 'not-allowed'
            ? 'Izin mikrofon ditolak. Aktifkan izin mikrofon atau ketik cepat "parkir 2rb".'
            : 'Suara kurang jelas atau offline. Coba ucapkan lagi atau ketik cepat.'
        );
      };
      rec.onend = () => {
        setIsListening(false);
      };
      recognitionRef.current = rec;
      setIsListening(true);
      setVoiceFeedback('Mendengarkan... ucapkan misal "parkir 2rb" atau "kopi 25 ribu"');
      rec.start();
    } catch {
      setIsListening(false);
      setVoiceFeedback('Gagal memulai mikrofon. Ketik cepat misal "parkir 2rb".');
    }
  };

  useEffect(() => {
    if (!open) {
      recognitionRef.current?.stop();
      setIsListening(false);
      return;
    }
    setErrorMsg(null);
    setConfirmDeleteOpen(false);
    setVoiceInput('');
    setVoiceFeedback(null);
    setVnAutoSelected(false);
    setShowSmartText(false);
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
    triggerKeyHaptic();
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

  const handleKeypad = (key: string) => {
    triggerKeyHaptic();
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
    triggerKeyHaptic();
    setErrorMsg(null);
    const next = computedAmount + delta;
    setExpr(String(next));
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    triggerActionHaptic();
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

  const activeSelectedGoal = activeGoals.find((g) => g.id === goalId) ?? null;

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
        className="animate-sheet flex max-h-[92%] w-full max-w-[460px] flex-col overflow-hidden rounded-t-[26px] border sm:rounded-[26px]"
        style={{
          backgroundColor: 'var(--bg-surface)',
          borderColor: 'var(--border-strong)',
          paddingBottom: 'var(--safe-bottom)',
        }}
      >
        {/* Top handle + header */}
        <div className="flex shrink-0 items-center justify-between px-4 pb-2 pt-3">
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
        <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-1">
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

          {/* Category / Goal Dropdown Selector (Zero bank or cash fields! Auto-selects from VN!) */}
          {txType !== 'saving' ? (
            <div className="mt-3">
              <div className="mb-1.5 flex items-center justify-between text-xs">
                <label
                  htmlFor="quick-category-select"
                  className="font-semibold"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  {txType === 'expense' ? 'Kategori Pengeluaran' : 'Sumber Pemasukan'}
                </label>
                {vnAutoSelected ? (
                  <span
                    className="rounded-full px-2 py-0.5 text-[10.5px] font-bold"
                    style={{
                      backgroundColor: 'var(--safe-bg)',
                      color: 'var(--safe-fg)',
                    }}
                  >
                    Terpilih otomatis
                  </span>
                ) : txType === 'expense' ? (
                  <span style={{ color: 'var(--text-muted)' }}>
                    Bawaan otomatis terpilih
                  </span>
                ) : null}
              </div>

              <div
                className="relative flex min-h-[48px] items-center gap-2.5 rounded-2xl border px-3 transition-colors"
                style={{
                  backgroundColor: 'var(--bg-canvas)',
                  borderColor: vnAutoSelected
                    ? 'var(--safe-fg)'
                    : 'var(--border-subtle)',
                }}
              >
                {activeSelectedCategory && (
                  <span
                    className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl text-white"
                    style={{ backgroundColor: activeSelectedCategory.color }}
                  >
                    <CategoryGlyph icon={activeSelectedCategory.icon} imageUrl={activeSelectedCategory.customIconDataUrl} size={15} />
                  </span>
                )}
                <select
                  id="quick-category-select"
                  value={activeSelectedCategory?.id ?? categoryId}
                  onChange={(e) => {
                    triggerKeyHaptic();
                    setCategoryId(e.target.value);
                    setVnAutoSelected(false);
                  }}
                  className="min-h-[46px] w-full flex-1 appearance-none bg-transparent pr-7 text-sm font-bold outline-none"
                  style={{ color: 'var(--text-primary)' }}
                >
                  {categoriesToShow.map((cat) => (
                    <option
                      key={cat.id}
                      value={cat.id}
                      style={{
                        backgroundColor: 'var(--bg-surface)',
                        color: 'var(--text-primary)',
                      }}
                    >
                      {cat.name}
                    </option>
                  ))}
                </select>
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute right-3"
                  style={{ color: 'var(--text-muted)' }}
                >
                  <AppIcon name="chevron-down" size={16} />
                </span>
              </div>

              {selectedCategoryDailyInfo &&
                selectedCategoryDailyInfo.dailyBudgetRemaining !== null && (
                  <div
                    className="mt-2 flex items-center justify-between gap-2 rounded-xl px-3 py-1.5 text-[11px] font-semibold"
                    style={{
                      backgroundColor:
                        selectedCategoryDailyInfo.dailyBudgetRemaining < 0
                          ? 'var(--danger-bg)'
                          : 'var(--safe-bg)',
                      color:
                        selectedCategoryDailyInfo.dailyBudgetRemaining < 0
                          ? 'var(--danger-fg)'
                          : 'var(--safe-fg)',
                    }}
                  >
                    <span>
                      {selectedCategoryDailyInfo.dailyBudgetRemaining < 0
                        ? `Lewat ${formatRupiah(Math.abs(selectedCategoryDailyInfo.dailyBudgetRemaining))} hari ini`
                        : `Sisa hari ini: ${formatRupiah(selectedCategoryDailyInfo.dailyBudgetRemaining)}`}
                    </span>
                    <span className="num-tabular opacity-85">
                      Jatah {formatRupiah(selectedCategoryDailyInfo.dailyBudgetLimit ?? 0, true)}/hr
                    </span>
                  </div>
                )}
            </div>
          ) : (
            <div className="mt-3">
              <label
                htmlFor="quick-goal-select"
                className="mb-1.5 block text-xs font-semibold"
                style={{ color: 'var(--text-secondary)' }}
              >
                Pos Tujuan Tabungan
              </label>
              <div
                className="relative flex min-h-[48px] items-center gap-2.5 rounded-2xl border px-3"
                style={{
                  backgroundColor: 'var(--bg-canvas)',
                  borderColor: 'var(--border-subtle)',
                }}
              >
                <span
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl text-white"
                  style={{ backgroundColor: activeSelectedGoal?.color ?? '#157A4C' }}
                >
                  <AppIcon name={activeSelectedGoal?.icon ?? 'saving'} size={15} />
                </span>
                <select
                  id="quick-goal-select"
                  value={goalId ?? ''}
                  onChange={(e) => {
                    triggerKeyHaptic();
                    setGoalId(e.target.value || null);
                  }}
                  className="min-h-[46px] w-full flex-1 appearance-none bg-transparent pr-7 text-sm font-bold outline-none"
                  style={{ color: 'var(--text-primary)' }}
                >
                  <option
                    value=""
                    style={{
                      backgroundColor: 'var(--bg-surface)',
                      color: 'var(--text-primary)',
                    }}
                  >
                    Tabungan Umum
                  </option>
                  {activeGoals.map((g) => (
                    <option
                      key={g.id}
                      value={g.id}
                      style={{
                        backgroundColor: 'var(--bg-surface)',
                        color: 'var(--text-primary)',
                      }}
                    >
                      {g.name}
                    </option>
                  ))}
                </select>
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute right-3"
                  style={{ color: 'var(--text-muted)' }}
                >
                  <AppIcon name="chevron-down" size={16} />
                </span>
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
                  onClick={() => {
                    triggerKeyHaptic();
                    setNote(qn);
                    // "bensin" is a Transportasi keyword, so the chip also picks that category
                    const match = findCategoryByKeyword(qn, state.categories, 'expense');
                    if (match) {
                      setCategoryId(match.category.id);
                      setVnAutoSelected(true);
                    }
                  }}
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
        </div>

        {/* Numpad sits outside the scroll area so its last row is never hidden behind the dock */}
        <div className="shrink-0 px-4 pb-2 pt-2">
          <div className="grid grid-cols-3 gap-1.5">
            {[
              '1', '2', '3',
              '4', '5', '6',
              '7', '8', '9',
              '000', '0', 'BS',
            ].map((k) => {
              const isAction = k === 'BS' || k === '000';
              return (
                <button
                  key={k}
                  type="button"
                  onClick={() => handleKeypad(k)}
                  aria-label={
                    k === 'BS'
                      ? 'Hapus satu digit'
                      : k === '000'
                        ? 'Tambah tiga nol ribu'
                        : `Angka ${k}`
                  }
                  className="pressable num-tabular flex min-h-[46px] items-center justify-center rounded-2xl border text-[20px] font-bold"
                  style={{
                    backgroundColor: isAction
                      ? 'var(--bg-surface-3)'
                      : 'var(--bg-surface-2)',
                    borderColor: 'var(--border-subtle)',
                    color: 'var(--text-primary)',
                  }}
                >
                  {k === 'BS' ? (
                    <AppIcon name="backspace" size={21} />
                  ) : k === '000' ? (
                    <span className="text-base font-bold tracking-tight">000</span>
                  ) : (
                    k
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* Sticky one-handed bottom thumb dock: Smart Text + Submit + VN Mic */}
        <div
          className="shrink-0 space-y-2 border-t px-4 py-2.5"
          style={{
            backgroundColor: 'var(--bg-surface)',
            borderColor: 'var(--border-subtle)',
          }}
        >
          {!editing &&
            (showSmartText || isListening || voiceFeedback || voiceInput.trim()) && (
            <div className="space-y-1.5">
              {voiceFeedback && (
                <div
                  role="status"
                  className="rounded-xl px-3 py-1.5 text-[11px] font-semibold"
                  style={{
                    backgroundColor: isListening
                      ? 'var(--danger-bg)'
                      : 'var(--safe-bg)',
                    color: isListening ? 'var(--danger-fg)' : 'var(--safe-fg)',
                  }}
                >
                  {voiceFeedback}
                </div>
              )}
              <div
                className="flex items-center gap-1.5 rounded-xl border px-2.5 py-1"
                style={{
                  backgroundColor: 'var(--bg-canvas)',
                  borderColor: isListening
                    ? 'var(--danger-fg)'
                    : 'var(--border-subtle)',
                }}
              >
                <input
                  type="text"
                  autoFocus={showSmartText && !isListening}
                  value={voiceInput}
                  onChange={(e) => setVoiceInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      applySmartTranscript(voiceInput);
                    }
                  }}
                  placeholder='Ketik cepat atau tekan VN: "parkir 2rb", "kopi 25rb"'
                  aria-label="Input cepat suara atau teks"
                  className="min-h-[34px] flex-1 bg-transparent text-xs outline-none"
                  style={{ color: 'var(--text-primary)' }}
                />
                {voiceInput.trim() && (
                  <button
                    type="button"
                    onClick={() => applySmartTranscript(voiceInput)}
                    className="pressable shrink-0 rounded-lg px-2.5 py-1 text-[11px] font-bold"
                    style={{
                      backgroundColor: 'var(--fab-bg)',
                      color: 'var(--fab-fg)',
                    }}
                  >
                    Terapkan
                  </button>
                )}
              </div>
            </div>
          )}

          <div className="flex gap-2">
            {hasOperator ? (
              <button
                type="button"
                onClick={() => handleKeypad('=')}
                className="pressable min-h-[48px] w-14 shrink-0 rounded-xl border text-lg font-bold"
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
                className="pressable min-h-[48px] w-14 shrink-0 rounded-xl border text-xs font-semibold"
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
              className="pressable min-h-[48px] flex-1 rounded-xl px-3 text-sm font-bold"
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
                      ? 'Catat Gaji & Periode Baru'
                      : 'Simpan Pemasukan'
                    : 'Simpan ke Tabungan'}
            </button>

            {!editing && (
              <button
                type="button"
                onClick={() => setShowSmartText((v) => !v)}
                aria-label={showSmartText ? 'Tutup ketik cepat' : 'Buka ketik cepat'}
                aria-pressed={showSmartText}
                className="pressable flex min-h-[48px] w-12 shrink-0 items-center justify-center rounded-xl border"
                style={{
                  backgroundColor: showSmartText ? 'var(--fab-bg)' : 'var(--bg-surface-2)',
                  borderColor: 'var(--border-subtle)',
                  color: showSmartText ? 'var(--fab-fg)' : 'var(--text-primary)',
                }}
              >
                <AppIcon name="edit" size={17} />
              </button>
            )}

            {!editing && (
              <button
                type="button"
                onClick={handleToggleVoice}
                aria-label={
                  isListening ? 'Hentikan rekam suara' : 'Catat lewat suara VN'
                }
                aria-pressed={isListening}
                className="pressable flex min-h-[48px] shrink-0 items-center justify-center gap-1.5 rounded-xl px-3.5 text-xs font-bold text-white shadow-sm transition-colors"
                style={{
                  backgroundColor: isListening ? '#BE123C' : '#157A4C',
                }}
              >
                <AppIcon name="mic" size={17} />
                <span>{isListening ? 'Stop' : 'VN'}</span>
              </button>
            )}
          </div>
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
