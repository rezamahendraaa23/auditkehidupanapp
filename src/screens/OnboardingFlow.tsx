import React, { useMemo, useState } from 'react';
import type {
  BackupPreference,
  BudgetType,
  Category,
  PaydayHolidayPolicy,
  PercentageBase,
} from '../types/finance';
import { DEFAULT_CATEGORIES, PASS_COLORS } from '../data/defaults';
import { buildHolidayMap, getAdjustedPaydayForMonth } from '../engine/payday';
import { formatFullDateId, formatRupiah, parseIsoDate } from '../engine/date';
import { generateId } from '../storage/db';
import { useAppStore } from '../store/useAppStore';
import { AppIcon, BrandMark } from '../components/icons/Icons';
import { AppsScriptGuidePanel } from '../components/common/AppsScriptGuidePanel';

const TOTAL_STEPS = 5;

const POLICY_OPTIONS: Array<{
  id: PaydayHolidayPolicy;
  title: string;
  desc: string;
}> = [
  {
    id: 'previous_workday',
    title: 'Mundur ke hari kerja sebelumnya',
    desc: 'Bawaan paling umum. Contoh: jika tgl 28 jatuh Minggu, jadi Jumat tgl 26.',
  },
  {
    id: 'next_workday',
    title: 'Maju ke hari kerja berikutnya',
    desc: 'Jika jatuh akhir pekan atau libur nasional, digeser ke Senin/hari kerja setelahnya.',
  },
  {
    id: 'exact',
    title: 'Tetap di tanggal tersebut',
    desc: 'Tidak digeser meski jatuh di akhir pekan atau hari libur nasional.',
  },
];

export const OnboardingFlow: React.FC = () => {
  const { state, todayIso, completeOnboarding, showToast } = useAppStore();

  const [step, setStep] = useState(1);

  // Step 1: Payday & Holiday Policy
  const [defaultPayday, setDefaultPayday] = useState<number>(
    state.settings.defaultPayday || 28
  );
  const [holidayPolicy, setHolidayPolicy] = useState<PaydayHolidayPolicy>(
    state.settings.paydayHolidayPolicy || 'previous_workday'
  );

  // Step 2: Income Sources & Savings Target
  const [incomeItems, setIncomeItems] = useState<
    Array<{ cat: Category; enabled: boolean }>
  >(() => {
    const existing = state.categories.filter(
      (c) => c.kind === 'income' && !c.deletedAt
    );
    const base =
      existing.length > 0
        ? existing
        : DEFAULT_CATEGORIES.filter((c) => c.kind === 'income');
    return base
      .slice()
      .sort((a, b) => a.sortOrder - b.sortOrder)
      .map((cat) => ({ cat: { ...cat }, enabled: true }));
  });
  const [newIncomeName, setNewIncomeName] = useState('');
  const [savingsTargetPercent, setSavingsTargetPercent] = useState<number>(
    state.settings.savingsTargetPercent ?? 20
  );
  const [savingsTargetBase, setSavingsTargetBase] = useState<PercentageBase>(
    state.settings.savingsTargetBase || 'all_income'
  );

  // Step 3: Expense Categories & Default Quick-Log Category
  const [expenseItems, setExpenseItems] = useState<
    Array<{ cat: Category; enabled: boolean }>
  >(() => {
    const existing = state.categories.filter(
      (c) => c.kind === 'expense' && !c.deletedAt
    );
    const base =
      existing.length > 0
        ? existing
        : DEFAULT_CATEGORIES.filter((c) => c.kind === 'expense');
    return base
      .slice()
      .sort((a, b) => a.sortOrder - b.sortOrder)
      .map((cat) => ({ cat: { ...cat }, enabled: true }));
  });
  const [defaultExpenseId, setDefaultExpenseId] = useState<string>(
    state.settings.defaultExpenseCategoryId || 'cat_konsumsi'
  );
  const [editingCatId, setEditingCatId] = useState<string | null>(null);
  const [newCatName, setNewCatName] = useState('');
  const [newCatType, setNewCatType] = useState<BudgetType>('fixed');
  const [newCatValue, setNewCatValue] = useState('');

  // Step 4: Backup Preference
  const [backupPreference, setBackupPreference] = useState<BackupPreference>(
    state.settings.backupPreference || 'local_only'
  );
  const [syncEndpointUrl, setSyncEndpointUrl] = useState(
    state.settings.syncEndpointUrl || ''
  );
  const [syncKey, setSyncKey] = useState(state.settings.syncKey || '');
  const [autoSyncEnabled, setAutoSyncEnabled] = useState(
    state.settings.autoSyncEnabled
  );

  const previewPaydays = useMemo(() => {
    const map = buildHolidayMap(state.holidays);
    const dt = parseIsoDate(todayIso);
    const list = [];
    for (let i = 0; i < 2; i += 1) {
      const m = new Date(dt.getFullYear(), dt.getMonth() + i, 1);
      list.push(
        getAdjustedPaydayForMonth(
          m.getFullYear(),
          m.getMonth(),
          defaultPayday,
          map,
          holidayPolicy
        )
      );
    }
    return list;
  }, [state.holidays, todayIso, defaultPayday, holidayPolicy]);

  const activeIncomeCount = incomeItems.filter((i) => i.enabled).length;
  const activeExpenseItems = expenseItems.filter((i) => i.enabled);

  const handleAddIncome = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = newIncomeName.trim();
    if (!clean) return;
    const now = new Date().toISOString();
    const color = PASS_COLORS[incomeItems.length % PASS_COLORS.length].hex;
    const cat: Category = {
      id: generateId('inc'),
      kind: 'income',
      name: clean,
      icon: 'bonus',
      color,
      budgetType: 'unlimited',
      budgetValue: 0,
      percentageBase: 'all_income',
      isSalaryTrigger: false,
      sortOrder: incomeItems.length + 1,
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
    };
    setIncomeItems((prev) => [...prev, { cat, enabled: true }]);
    setNewIncomeName('');
  };

  const handleAddExpenseCategory = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = newCatName.trim();
    if (!clean) return;
    const now = new Date().toISOString();
    const color = PASS_COLORS[expenseItems.length % PASS_COLORS.length].hex;
    const parsedVal =
      newCatType === 'unlimited'
        ? 0
        : Math.max(0, Number(newCatValue.replace(',', '.')) || 0);
    const cat: Category = {
      id: generateId('cat'),
      kind: 'expense',
      name: clean,
      icon: 'other',
      color,
      budgetType: newCatType,
      budgetValue: parsedVal,
      percentageBase: 'all_income',
      isSalaryTrigger: false,
      sortOrder: expenseItems.length + 1,
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
    };
    setExpenseItems((prev) => [...prev, { cat, enabled: true }]);
    setNewCatName('');
    setNewCatValue('');
  };

  const updateExpenseCat = (id: string, patch: Partial<Category>) => {
    setExpenseItems((prev) =>
      prev.map((item) =>
        item.cat.id === id ? { ...item, cat: { ...item.cat, ...patch } } : item
      )
    );
  };

  const finishSetup = (loadSampleAfter = false) => {
    const now = new Date().toISOString();
    const finalCategories: Category[] = [
      ...expenseItems.map((item, idx) => ({
        ...item.cat,
        sortOrder: idx + 1,
        deletedAt: item.enabled ? null : now,
        updatedAt: now,
      })),
      ...incomeItems.map((item, idx) => ({
        ...item.cat,
        sortOrder: idx + 1,
        deletedAt: item.enabled || item.cat.isSalaryTrigger ? null : now,
        updatedAt: now,
      })),
    ];

    const validDefault =
      activeExpenseItems.find((i) => i.cat.id === defaultExpenseId)?.cat.id ??
      activeExpenseItems[0]?.cat.id ??
      expenseItems[0].cat.id;

    completeOnboarding({
      defaultPayday,
      paydayHolidayPolicy: holidayPolicy,
      savingsTargetPercent,
      savingsTargetBase,
      categories: finalCategories,
      defaultExpenseCategoryId: validDefault,
      backupPreference,
      syncEndpointUrl,
      syncKey,
      autoSyncEnabled,
      loadSampleAfter,
    });
  };

  return (
    <div
      className="app-canvas-bg flex min-h-dvh flex-col"
      style={{
        paddingTop: 'calc(var(--safe-top) + 14px)',
        paddingBottom: 'calc(var(--safe-bottom) + 18px)',
      }}
    >
      <div className="relative z-10 mx-auto flex w-full max-w-[480px] flex-1 flex-col px-4">
        {/* Top Progress Header */}
        <header className="mb-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <BrandMark size={34} />
              <div>
                <div className="font-display text-sm font-bold leading-tight">
                  Audit Kehidupan
                </div>
                <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                  Langkah {step} dari {TOTAL_STEPS}
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={() => finishSetup(false)}
              className="pressable min-h-[38px] rounded-full border px-3 text-xs font-semibold"
              style={{
                backgroundColor: 'var(--bg-surface)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-secondary)',
              }}
            >
              Pakai Default
            </button>
          </div>

          {/* 5 animated progress pills */}
          <div className="mt-3.5 grid grid-cols-5 gap-1.5" aria-hidden="true">
            {[1, 2, 3, 4, 5].map((idx) => (
              <div
                key={idx}
                className="h-1.5 rounded-full transition-all duration-300"
                style={{
                  backgroundColor:
                    idx <= step ? 'var(--text-primary)' : 'var(--bg-surface-3)',
                }}
              />
            ))}
          </div>
        </header>

        {/* Scrollable Step Card Content */}
        <main className="flex-1 overflow-y-auto pb-4">
          {/* STEP 1: TANGGAL GAJIAN & KEBIJAKAN LIBUR */}
          {step === 1 && (
            <section className="animate-sheet space-y-4">
              <div
                className="rounded-[26px] border p-5 shadow-lg"
                style={{
                  background:
                    state.settings.theme === 'dark'
                      ? 'linear-gradient(145deg, #171F1D 0%, #111116 62%, #0C0C10 100%)'
                      : 'linear-gradient(145deg, #13223D 0%, #0C1322 100%)',
                  borderColor: 'var(--border-strong)',
                  color: '#FFFFFF',
                  boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.14)',
                }}
              >
                <span className="inline-block rounded-full bg-emerald-500/20 px-2.5 py-0.5 text-[11px] font-bold text-emerald-300">
                  Siklus Berbasis Gajian
                </span>
                <h1 className="mt-2.5 font-display text-2xl font-bold leading-tight">
                  Atur patokan tanggal gajianmu
                </h1>
                <p className="mt-1.5 text-xs leading-relaxed text-zinc-300">
                  Setiap kali kamu mencatat pemasukan <strong>Gaji</strong>, periode baru langsung dimulai dari nol. Tanggal bawaan ini dipakai untuk menghitung estimasi sisa hari dan batas aman harian.
                </p>
              </div>

              <div
                className="space-y-4 rounded-[24px] border p-4"
                style={{
                  backgroundColor: 'var(--bg-surface)',
                  borderColor: 'var(--border-subtle)',
                }}
              >
                <div>
                  <label
                    htmlFor="onb-payday"
                    className="mb-2 block text-xs font-bold"
                    style={{ color: 'var(--text-secondary)' }}
                  >
                    Tanggal Gajian Bawaan (1-28)
                  </label>
                  <div className="flex items-center gap-2">
                    {[25, 27, 28, 1].map((day) => (
                      <button
                        key={day}
                        type="button"
                        onClick={() => setDefaultPayday(day)}
                        className="pressable num-tabular min-h-[44px] flex-1 rounded-xl border text-sm font-bold"
                        style={
                          defaultPayday === day
                            ? {
                                backgroundColor: 'var(--fab-bg)',
                                borderColor: 'var(--fab-bg)',
                                color: 'var(--fab-fg)',
                              }
                            : {
                                backgroundColor: 'var(--bg-surface-2)',
                                borderColor: 'var(--border-subtle)',
                                color: 'var(--text-primary)',
                              }
                        }
                      >
                        Tgl {day}
                      </button>
                    ))}
                    <input
                      id="onb-payday"
                      type="number"
                      min="1"
                      max="28"
                      value={defaultPayday}
                      onChange={(e) =>
                        setDefaultPayday(
                          Math.min(28, Math.max(1, Number(e.target.value) || 28))
                        )
                      }
                      aria-label="Tanggal gajian kustom"
                      className="num-tabular min-h-[44px] w-16 rounded-xl border text-center text-sm font-bold"
                      style={{
                        backgroundColor: 'var(--bg-canvas)',
                        borderColor: 'var(--border-strong)',
                        color: 'var(--text-primary)',
                      }}
                    />
                  </div>
                </div>

                <div>
                  <div
                    className="mb-2 text-xs font-bold"
                    style={{ color: 'var(--text-secondary)' }}
                  >
                    Jika jatuh di Sabtu, Minggu, atau Hari Libur Nasional:
                  </div>
                  <div className="space-y-2">
                    {POLICY_OPTIONS.map((opt) => {
                      const active = holidayPolicy === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => setHolidayPolicy(opt.id)}
                          aria-pressed={active}
                          className="pressable flex w-full items-start gap-3 rounded-2xl border p-3.5 text-left transition-colors"
                          style={{
                            backgroundColor: active
                              ? 'var(--bg-surface-2)'
                              : 'var(--bg-canvas)',
                            borderColor: active
                              ? 'var(--text-primary)'
                              : 'var(--border-subtle)',
                          }}
                        >
                          <span
                            className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border-2"
                            style={{
                              borderColor: active
                                ? 'var(--text-primary)'
                                : 'var(--border-strong)',
                              backgroundColor: active
                                ? 'var(--text-primary)'
                                : 'transparent',
                              color: 'var(--bg-canvas)',
                            }}
                          >
                            {active && <AppIcon name="check" size={12} />}
                          </span>
                          <div>
                            <div className="text-xs font-bold">{opt.title}</div>
                            <div
                              className="mt-0.5 text-[11px] leading-snug"
                              style={{ color: 'var(--text-muted)' }}
                            >
                              {opt.desc}
                            </div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Live Holiday Rollback Preview */}
                <div
                  className="rounded-2xl border p-3 text-xs"
                  style={{
                    backgroundColor: 'var(--bg-canvas)',
                    borderColor: 'var(--border-subtle)',
                  }}
                >
                  <div
                    className="mb-1.5 text-[11px] font-bold"
                    style={{ color: 'var(--text-secondary)' }}
                  >
                    Pratinjau Jadwal Gajian Terdekat
                  </div>
                  <div className="space-y-1">
                    {previewPaydays.map((p) => (
                      <div
                        key={p.nominalDate}
                        className="flex flex-wrap items-center justify-between gap-1"
                      >
                        <span className="font-semibold">
                          {formatFullDateId(p.effectiveDate)}
                        </span>
                        <span
                          className="text-[11px]"
                          style={{
                            color: p.adjusted ? 'var(--warn-fg)' : 'var(--safe-fg)',
                          }}
                        >
                          {p.adjusted ? p.reason : 'Hari kerja normal'}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </section>
          )}

          {/* STEP 2: SUMBER PEMASUKAN & TARGET TABUNGAN */}
          {step === 2 && (
            <section className="animate-sheet space-y-4">
              <div>
                <h1 className="font-display text-2xl font-bold leading-tight">
                  Sumber pemasukan & target tabungan
                </h1>
                <p className="mt-1 text-xs" style={{ color: 'var(--text-secondary)' }}>
                  Hanya pemasukan berkategori <strong>Gaji</strong> yang mereset periode baru. Kamu bisa mengaktifkan atau menambah sumber pemasukan lainnya.
                </p>
              </div>

              <div
                className="space-y-3 rounded-[24px] border p-4"
                style={{
                  backgroundColor: 'var(--bg-surface)',
                  borderColor: 'var(--border-subtle)',
                }}
              >
                <div className="text-xs font-bold" style={{ color: 'var(--text-secondary)' }}>
                  Sumber Pemasukan Aktif ({activeIncomeCount})
                </div>

                <div className="space-y-2">
                  {incomeItems.map((item) => {
                    const locked = item.cat.isSalaryTrigger;
                    return (
                      <button
                        key={item.cat.id}
                        type="button"
                        disabled={locked}
                        onClick={() =>
                          setIncomeItems((prev) =>
                            prev.map((x) =>
                              x.cat.id === item.cat.id
                                ? { ...x, enabled: !x.enabled }
                                : x
                            )
                          )
                        }
                        className="pressable flex min-h-[54px] w-full items-center justify-between gap-3 rounded-2xl border px-3.5 py-2.5 text-left"
                        style={{
                          backgroundColor: item.enabled
                            ? 'var(--bg-surface-2)'
                            : 'var(--bg-canvas)',
                          borderColor: item.enabled
                            ? 'var(--border-strong)'
                            : 'var(--border-subtle)',
                          opacity: item.enabled ? 1 : 0.6,
                        }}
                      >
                        <div className="flex items-center gap-3">
                          <span
                            className="flex h-9 w-9 items-center justify-center rounded-xl text-white"
                            style={{ backgroundColor: item.cat.color }}
                          >
                            <AppIcon name={item.cat.icon} size={17} />
                          </span>
                          <div>
                            <div className="text-sm font-bold">{item.cat.name}</div>
                            {locked && (
                              <div
                                className="text-[11px] font-semibold"
                                style={{ color: 'var(--safe-fg)' }}
                              >
                                Wajib · Penanda mulai periode baru
                              </div>
                            )}
                          </div>
                        </div>

                        <span
                          className="flex h-6 w-6 items-center justify-center rounded-full border"
                          style={{
                            backgroundColor: item.enabled
                              ? 'var(--fab-bg)'
                              : 'transparent',
                            borderColor: item.enabled
                              ? 'var(--fab-bg)'
                              : 'var(--border-strong)',
                            color: 'var(--fab-fg)',
                          }}
                        >
                          {item.enabled && <AppIcon name="check" size={13} />}
                        </span>
                      </button>
                    );
                  })}
                </div>

                <form onSubmit={handleAddIncome} className="flex gap-2 pt-1">
                  <input
                    type="text"
                    value={newIncomeName}
                    onChange={(e) => setNewIncomeName(e.target.value)}
                    placeholder="Tambah sumber (misal: Dividen, Komisi)"
                    aria-label="Tambah sumber pemasukan baru"
                    className="min-h-[44px] flex-1 rounded-xl border px-3 text-xs"
                    style={{
                      backgroundColor: 'var(--bg-canvas)',
                      borderColor: 'var(--border-subtle)',
                      color: 'var(--text-primary)',
                    }}
                  />
                  <button
                    type="submit"
                    className="pressable min-h-[44px] rounded-xl px-4 text-xs font-bold"
                    style={{ backgroundColor: 'var(--fab-bg)', color: 'var(--fab-fg)' }}
                  >
                    + Tambah
                  </button>
                </form>
              </div>

              {/* Savings Target Setup */}
              <div
                className="space-y-3 rounded-[24px] border p-4"
                style={{
                  backgroundColor: 'var(--bg-surface)',
                  borderColor: 'var(--border-subtle)',
                }}
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold" style={{ color: 'var(--text-secondary)' }}>
                    Target Tabungan per Periode
                  </span>
                  <span
                    className="num-tabular rounded-full px-2.5 py-0.5 text-xs font-bold"
                    style={{ backgroundColor: 'var(--safe-bg)', color: 'var(--safe-fg)' }}
                  >
                    {savingsTargetPercent}%
                  </span>
                </div>

                <div className="flex items-center gap-1.5">
                  {[10, 20, 30, 50].map((pct) => (
                    <button
                      key={pct}
                      type="button"
                      onClick={() => setSavingsTargetPercent(pct)}
                      className="pressable num-tabular min-h-[42px] flex-1 rounded-xl border text-xs font-bold"
                      style={
                        savingsTargetPercent === pct
                          ? {
                              backgroundColor: 'var(--fab-bg)',
                              borderColor: 'var(--fab-bg)',
                              color: 'var(--fab-fg)',
                            }
                          : {
                              backgroundColor: 'var(--bg-surface-2)',
                              borderColor: 'var(--border-subtle)',
                              color: 'var(--text-primary)',
                            }
                      }
                    >
                      {pct}%
                    </button>
                  ))}
                  <div className="relative w-[78px] shrink-0">
                    <input
                      type="number"
                      inputMode="decimal"
                      min="0"
                      max="100"
                      step="any"
                      value={savingsTargetPercent}
                      onChange={(e) => {
                        const raw = e.target.value;
                        if (raw === '') {
                          setSavingsTargetPercent(0);
                          return;
                        }
                        const num = Number(raw);
                        if (!Number.isNaN(num)) {
                          setSavingsTargetPercent(Math.min(100, Math.max(0, num)));
                        }
                      }}
                      aria-label="Target tabungan kustom persen"
                      placeholder="%"
                      className="num-tabular min-h-[42px] w-full rounded-xl border pl-2.5 pr-6 text-center text-xs font-bold"
                      style={{
                        backgroundColor: 'var(--bg-canvas)',
                        borderColor: 'var(--border-strong)',
                        color: 'var(--text-primary)',
                      }}
                    />
                    <span
                      className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-xs font-bold"
                      style={{ color: 'var(--text-muted)' }}
                    >
                      %
                    </span>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  {(
                    [
                      { id: 'all_income', label: 'Dari Semua Pemasukan' },
                      { id: 'salary_only', label: 'Dari Gaji Saja' },
                    ] as const
                  ).map((b) => (
                    <button
                      key={b.id}
                      type="button"
                      onClick={() => setSavingsTargetBase(b.id)}
                      className="pressable min-h-[42px] rounded-xl border px-2 text-xs font-semibold"
                      style={
                        savingsTargetBase === b.id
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
                      {b.label}
                    </button>
                  ))}
                </div>
              </div>
            </section>
          )}

          {/* STEP 3: KATEGORI PENGELUARAN & KATEGORI BAWAAN */}
          {step === 3 && (
            <section className="animate-sheet space-y-4">
              <div>
                <h1 className="font-display text-2xl font-bold leading-tight">
                  Atur kategori & jatah pengeluaran
                </h1>
                <p className="mt-1 text-xs" style={{ color: 'var(--text-secondary)' }}>
                  Pilihan bawaan siap pakai, atau ketuk kategori mana saja untuk mengubah jatah (Tetap, Persen, Bebas) dan kategori bawaan input cepat. Tanpa pilihan rekening atau cash.
                </p>
              </div>

              <div className="space-y-2">
                {expenseItems.map(({ cat, enabled }) => {
                  const isEditing = editingCatId === cat.id;
                  const isDefault = defaultExpenseId === cat.id;
                  const budgetSummary =
                    cat.budgetType === 'percentage'
                      ? `${cat.budgetValue}% · ${cat.percentageBase === 'salary_only' ? 'Gaji' : 'Semua masuk'}`
                      : cat.budgetType === 'fixed'
                        ? `Tetap ${formatRupiah(cat.budgetValue, true)}`
                        : 'Bebas tanpa batas';

                  return (
                    <div
                      key={cat.id}
                      className="overflow-hidden rounded-[20px] border transition-colors"
                      style={{
                        backgroundColor: 'var(--bg-surface)',
                        borderColor: isEditing
                          ? 'var(--text-primary)'
                          : 'var(--border-subtle)',
                        opacity: enabled ? 1 : 0.55,
                      }}
                    >
                      <div className="flex items-center justify-between gap-2 p-3">
                        <button
                          type="button"
                          onClick={() =>
                            setExpenseItems((prev) =>
                              prev.map((x) => {
                                if (x.cat.id !== cat.id) return x;
                                // Keep at least 1 active expense category
                                if (x.enabled && activeExpenseItems.length <= 1) return x;
                                return { ...x, enabled: !x.enabled };
                              })
                            )
                          }
                          className="flex min-w-0 flex-1 items-center gap-3 text-left"
                        >
                          <span
                            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-white"
                            style={{ backgroundColor: cat.color }}
                          >
                            <AppIcon name={cat.icon} size={18} />
                          </span>
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <span className="truncate text-sm font-bold">
                                {cat.name}
                              </span>
                              {isDefault && enabled && (
                                <span
                                  className="inline-flex items-center gap-0.5 rounded-full px-2 py-0.5 text-[10px] font-bold"
                                  style={{
                                    backgroundColor: 'var(--safe-bg)',
                                    color: 'var(--safe-fg)',
                                  }}
                                >
                                  <AppIcon name="star" size={9} filled />
                                  Bawaan
                                </span>
                              )}
                            </div>
                            <div className="text-xs" style={{ color: 'var(--text-muted)' }}>
                              {budgetSummary}
                            </div>
                          </div>
                        </button>

                        <button
                          type="button"
                          onClick={() =>
                            setEditingCatId(isEditing ? null : cat.id)
                          }
                          className="pressable min-h-[38px] rounded-xl border px-3 text-xs font-semibold"
                          style={{
                            backgroundColor: 'var(--bg-surface-2)',
                            borderColor: 'var(--border-subtle)',
                            color: 'var(--text-primary)',
                          }}
                        >
                          {isEditing ? 'Tutup' : 'Atur'}
                        </button>
                      </div>

                      {isEditing && (
                        <div
                          className="space-y-2.5 border-t p-3 text-xs"
                          style={{
                            borderColor: 'var(--border-subtle)',
                            backgroundColor: 'var(--bg-canvas)',
                          }}
                        >
                          <div className="grid grid-cols-3 gap-1.5">
                            {(
                              [
                                { id: 'fixed', label: 'Tetap (Rp)' },
                                { id: 'percentage', label: 'Persen (%)' },
                                { id: 'unlimited', label: 'Bebas' },
                              ] as const
                            ).map((bt) => (
                              <button
                                key={bt.id}
                                type="button"
                                onClick={() =>
                                  updateExpenseCat(cat.id, { budgetType: bt.id })
                                }
                                className="min-h-[38px] rounded-xl border font-semibold"
                                style={
                                  cat.budgetType === bt.id
                                    ? {
                                        backgroundColor: 'var(--fab-bg)',
                                        borderColor: 'var(--fab-bg)',
                                        color: 'var(--fab-fg)',
                                      }
                                    : {
                                        backgroundColor: 'var(--bg-surface)',
                                        borderColor: 'var(--border-subtle)',
                                        color: 'var(--text-primary)',
                                      }
                                }
                              >
                                {bt.label}
                              </button>
                            ))}
                          </div>

                          {cat.budgetType !== 'unlimited' && (
                            <input
                              type="number"
                              inputMode={cat.budgetType === 'percentage' ? 'decimal' : 'numeric'}
                              step={cat.budgetType === 'percentage' ? 'any' : '1'}
                              min="0"
                              value={cat.budgetValue || ''}
                              onChange={(e) =>
                                updateExpenseCat(cat.id, {
                                  budgetValue: Number(e.target.value) || 0,
                                })
                              }
                              placeholder={
                                cat.budgetType === 'percentage'
                                  ? 'Persentase (contoh: 5)'
                                  : 'Nominal Rp (contoh: 1500000)'
                              }
                              className="num-tabular min-h-[42px] w-full rounded-xl border px-3 text-xs font-bold"
                              style={{
                                backgroundColor: 'var(--bg-surface)',
                                borderColor: 'var(--border-subtle)',
                                color: 'var(--text-primary)',
                              }}
                            />
                          )}

                          {cat.budgetType === 'percentage' && (
                            <div className="grid grid-cols-2 gap-1.5">
                              {(
                                [
                                  { id: 'all_income', label: 'Semua Pemasukan' },
                                  { id: 'salary_only', label: 'Khusus Gaji' },
                                ] as const
                              ).map((pb) => (
                                <button
                                  key={pb.id}
                                  type="button"
                                  onClick={() =>
                                    updateExpenseCat(cat.id, {
                                      percentageBase: pb.id,
                                    })
                                  }
                                  className="min-h-[36px] rounded-xl border font-semibold"
                                  style={
                                    cat.percentageBase === pb.id
                                      ? {
                                          backgroundColor: 'var(--fab-bg)',
                                          borderColor: 'var(--fab-bg)',
                                          color: 'var(--fab-fg)',
                                        }
                                      : {
                                          backgroundColor: 'var(--bg-surface)',
                                          borderColor: 'var(--border-subtle)',
                                          color: 'var(--text-secondary)',
                                        }
                                  }
                                >
                                  {pb.label}
                                </button>
                              ))}
                            </div>
                          )}

                          <button
                            type="button"
                            onClick={() => {
                              setDefaultExpenseId(cat.id);
                              setExpenseItems((prev) =>
                                prev.map((x) =>
                                  x.cat.id === cat.id ? { ...x, enabled: true } : x
                                )
                              );
                            }}
                            className="pressable flex min-h-[38px] w-full items-center justify-center gap-1.5 rounded-xl border font-semibold"
                            style={{
                              backgroundColor: isDefault
                                ? 'var(--safe-bg)'
                                : 'var(--bg-surface)',
                              borderColor: 'var(--border-subtle)',
                              color: isDefault
                                ? 'var(--safe-fg)'
                                : 'var(--text-primary)',
                            }}
                          >
                            <AppIcon name="star" size={13} filled={isDefault} />
                            <span>
                              {isDefault
                                ? 'Terpilih sebagai kategori bawaan input cepat'
                                : 'Jadikan kategori bawaan saat tambah pengeluaran'}
                            </span>
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              {/* Inline Add Custom Expense Category */}
              <form
                onSubmit={handleAddExpenseCategory}
                className="space-y-2.5 rounded-[22px] border p-3.5"
                style={{
                  backgroundColor: 'var(--bg-surface)',
                  borderColor: 'var(--border-subtle)',
                }}
              >
                <div className="text-xs font-bold" style={{ color: 'var(--text-secondary)' }}>
                  + Tambah Kategori Pengeluaran Baru
                </div>
                <div className="grid grid-cols-12 gap-2">
                  <input
                    type="text"
                    value={newCatName}
                    onChange={(e) => setNewCatName(e.target.value)}
                    placeholder="Nama kategori (misal: Hobi)"
                    aria-label="Nama kategori baru"
                    className="col-span-7 min-h-[42px] rounded-xl border px-3 text-xs"
                    style={{
                      backgroundColor: 'var(--bg-canvas)',
                      borderColor: 'var(--border-subtle)',
                      color: 'var(--text-primary)',
                    }}
                  />
                  <select
                    value={newCatType}
                    onChange={(e) => setNewCatType(e.target.value as BudgetType)}
                    aria-label="Jenis jatah kategori baru"
                    className="col-span-5 min-h-[42px] rounded-xl border px-2 text-xs font-semibold"
                    style={{
                      backgroundColor: 'var(--bg-canvas)',
                      borderColor: 'var(--border-subtle)',
                      color: 'var(--text-primary)',
                    }}
                  >
                    <option value="fixed">Tetap (Rp)</option>
                    <option value="percentage">Persen (%)</option>
                    <option value="unlimited">Bebas</option>
                  </select>
                </div>
                <div className="flex gap-2">
                  {newCatType !== 'unlimited' && (
                    <input
                      type="number"
                      inputMode={newCatType === 'percentage' ? 'decimal' : 'numeric'}
                      min="0"
                      step={newCatType === 'percentage' ? 'any' : '1'}
                      value={newCatValue}
                      onChange={(e) => setNewCatValue(e.target.value)}
                      placeholder={
                        newCatType === 'percentage' ? 'Persen (misal 5)' : 'Batas Rp'
                      }
                      className="num-tabular min-h-[42px] flex-1 rounded-xl border px-3 text-xs font-bold"
                      style={{
                        backgroundColor: 'var(--bg-canvas)',
                        borderColor: 'var(--border-subtle)',
                        color: 'var(--text-primary)',
                      }}
                    />
                  )}
                  <button
                    type="submit"
                    className="pressable min-h-[42px] rounded-xl px-4 text-xs font-bold"
                    style={{ backgroundColor: 'var(--fab-bg)', color: 'var(--fab-fg)' }}
                  >
                    Tambah
                  </button>
                </div>
              </form>
            </section>
          )}

          {/* STEP 4: PREFERENSI BACKUP & DOWNLOAD APPS SCRIPT + TUTORIAL */}
          {step === 4 && (
            <section className="animate-sheet space-y-4">
              <div>
                <h1 className="font-display text-2xl font-bold leading-tight">
                  Preferensi cadangan data
                </h1>
                <p className="mt-1 text-xs" style={{ color: 'var(--text-secondary)' }}>
                  Semua data selalu tersimpan lokal di HP (100% offline). Pilih apakah kamu ingin langsung menyiapkan cadangan Google Sheets + Dashboard Web sekarang.
                </p>
              </div>

              <div className="grid grid-cols-1 gap-2.5">
                <button
                  type="button"
                  onClick={() => setBackupPreference('local_only')}
                  aria-pressed={backupPreference === 'local_only'}
                  className="pressable flex items-start gap-3 rounded-[22px] border p-4 text-left"
                  style={{
                    backgroundColor: 'var(--bg-surface)',
                    borderColor:
                      backupPreference === 'local_only'
                        ? 'var(--text-primary)'
                        : 'var(--border-subtle)',
                  }}
                >
                  <span
                    className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl"
                    style={{
                      backgroundColor: 'var(--bg-surface-2)',
                      color: 'var(--text-primary)',
                    }}
                  >
                    <AppIcon name="shield" size={20} />
                  </span>
                  <div className="flex-1">
                    <div className="text-sm font-bold">
                      Simpan Lokal di HP Saja (Offline)
                    </div>
                    <div className="mt-0.5 text-xs" style={{ color: 'var(--text-muted)' }}>
                      Langsung pakai tanpa setup. Tetap bisa ekspor JSON/CSV offline atau aktifkan Google Sheet nanti di Pengaturan.
                    </div>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => setBackupPreference('google_sheets')}
                  aria-pressed={backupPreference === 'google_sheets'}
                  className="pressable flex items-start gap-3 rounded-[22px] border p-4 text-left"
                  style={{
                    backgroundColor: 'var(--bg-surface)',
                    borderColor:
                      backupPreference === 'google_sheets'
                        ? 'var(--safe-fg)'
                        : 'var(--border-subtle)',
                  }}
                >
                  <span
                    className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl"
                    style={{
                      backgroundColor: 'var(--safe-bg)',
                      color: 'var(--safe-fg)',
                    }}
                  >
                    <AppIcon name="sync" size={20} />
                  </span>
                  <div className="flex-1">
                    <div className="text-sm font-bold">
                      Cadangkan ke Google Sheets + Dashboard Web
                    </div>
                    <div className="mt-0.5 text-xs" style={{ color: 'var(--text-muted)' }}>
                      Unduh paket Google Apps Script, ikuti panduan 5 langkah, dan cadangkan otomatis tanpa data ganda.
                    </div>
                  </div>
                </button>
              </div>

              {backupPreference === 'google_sheets' && (
                <div
                  className="animate-fade space-y-3.5 rounded-[24px] border p-4"
                  style={{
                    backgroundColor: 'var(--bg-surface)',
                    borderColor: 'var(--border-subtle)',
                  }}
                >
                  <AppsScriptGuidePanel
                    onNotice={(msg) => showToast(msg, 'success')}
                  />

                  <div
                    className="space-y-2.5 border-t pt-3"
                    style={{ borderColor: 'var(--border-subtle)' }}
                  >
                    <div className="text-xs font-bold">
                      Koneksi Web App (Opsional, bisa diisi nanti di Pengaturan)
                    </div>
                    <input
                      type="url"
                      value={syncEndpointUrl}
                      onChange={(e) => setSyncEndpointUrl(e.target.value)}
                      placeholder="https://script.google.com/macros/s/.../exec"
                      aria-label="URL Web App Apps Script"
                      className="min-h-[44px] w-full rounded-xl border px-3 text-xs"
                      style={{
                        backgroundColor: 'var(--bg-canvas)',
                        borderColor: 'var(--border-subtle)',
                        color: 'var(--text-primary)',
                      }}
                    />
                    <input
                      type="password"
                      value={syncKey}
                      onChange={(e) => setSyncKey(e.target.value)}
                      placeholder="Kunci Sinkronisasi (SYNC_KEY)"
                      aria-label="Kunci Sinkronisasi"
                      className="min-h-[44px] w-full rounded-xl border px-3 text-xs"
                      style={{
                        backgroundColor: 'var(--bg-canvas)',
                        borderColor: 'var(--border-subtle)',
                        color: 'var(--text-primary)',
                      }}
                    />
                    <label className="flex cursor-pointer items-center gap-2 text-xs font-medium">
                      <input
                        type="checkbox"
                        checked={autoSyncEnabled}
                        onChange={(e) => setAutoSyncEnabled(e.target.checked)}
                        className="h-4 w-4 accent-emerald-600"
                      />
                      <span>Auto-Sync diam-diam saat ada internet</span>
                    </label>
                  </div>
                </div>
              )}
            </section>
          )}

          {/* STEP 5: RINGKASAN KONFIRMASI */}
          {step === 5 && (
            <section className="animate-sheet space-y-4">
              <div
                className="rounded-[26px] border p-5 text-white shadow-xl"
                style={{
                  background:
                    'linear-gradient(145deg, #1B935C 0%, #10603B 55%, #0A3722 100%)',
                  borderColor: 'rgba(255,255,255,0.22)',
                  boxShadow:
                    '0 18px 36px rgba(0,0,0,0.38), inset 0 1.5px 0 rgba(255,255,255,0.34)',
                }}
              >
                <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-white/18">
                  <AppIcon name="check" size={22} />
                </div>
                <h1 className="mt-3 font-display text-2xl font-bold leading-tight">
                  Semua siap dipakai
                </h1>
                <p className="mt-1 text-xs leading-relaxed text-white/85">
                  Ringkasan pengaturan awalmu sudah tersusun. Kamu tetap bisa mengubah semua aturan ini kapan saja di menu Pengaturan atau Anggaran.
                </p>
              </div>

              <div
                className="divide-y rounded-[24px] border px-4"
                style={{
                  backgroundColor: 'var(--bg-surface)',
                  borderColor: 'var(--border-subtle)',
                }}
              >
                <div className="flex items-center justify-between gap-2 py-3.5 text-xs">
                  <span style={{ color: 'var(--text-muted)' }}>Patokan Gajian</span>
                  <span className="font-bold">
                    Tgl {defaultPayday} (
                    {holidayPolicy === 'previous_workday'
                      ? 'Mundur hari kerja'
                      : holidayPolicy === 'next_workday'
                        ? 'Maju hari kerja'
                        : 'Tetap tanggalnya'}
                    )
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2 py-3.5 text-xs" style={{ borderColor: 'var(--border-subtle)' }}>
                  <span style={{ color: 'var(--text-muted)' }}>Sumber Pemasukan</span>
                  <span className="font-bold">{activeIncomeCount} sumber aktif</span>
                </div>
                <div className="flex items-center justify-between gap-2 py-3.5 text-xs" style={{ borderColor: 'var(--border-subtle)' }}>
                  <span style={{ color: 'var(--text-muted)' }}>Kategori Pengeluaran</span>
                  <span className="font-bold">
                    {activeExpenseItems.length} pos (Bawaan:{' '}
                    {activeExpenseItems.find((i) => i.cat.id === defaultExpenseId)?.cat
                      .name ?? activeExpenseItems[0]?.cat.name}
                    )
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2 py-3.5 text-xs" style={{ borderColor: 'var(--border-subtle)' }}>
                  <span style={{ color: 'var(--text-muted)' }}>Target Tabungan</span>
                  <span className="font-bold">
                    {savingsTargetPercent}% (
                    {savingsTargetBase === 'salary_only' ? 'Gaji saja' : 'Semua pemasukan'})
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2 py-3.5 text-xs" style={{ borderColor: 'var(--border-subtle)' }}>
                  <span style={{ color: 'var(--text-muted)' }}>Cadangan Data</span>
                  <span className="font-bold">
                    {backupPreference === 'google_sheets'
                      ? syncEndpointUrl.trim()
                        ? 'Google Sheets (Tersambung)'
                        : 'Google Sheets (Setup nanti)'
                      : 'Lokal Offline di HP'}
                  </span>
                </div>
              </div>

              <button
                type="button"
                onClick={() => finishSetup(true)}
                className="pressable min-h-[46px] w-full rounded-2xl border text-xs font-semibold"
                style={{
                  backgroundColor: 'var(--bg-surface)',
                  borderColor: 'var(--border-subtle)',
                  color: 'var(--text-secondary)',
                }}
              >
                Atau muat 2 periode Data Contoh dulu untuk pratinjau
              </button>
            </section>
          )}
        </main>

        {/* Bottom Sticky Step Navigation Footer */}
        <footer className="flex items-center gap-2.5 pt-2">
          {step > 1 && (
            <button
              type="button"
              onClick={() => setStep((s) => Math.max(1, s - 1))}
              className="pressable min-h-[50px] rounded-2xl border px-5 text-sm font-semibold"
              style={{
                backgroundColor: 'var(--bg-surface)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-primary)',
              }}
            >
              Kembali
            </button>
          )}

          {step < TOTAL_STEPS ? (
            <button
              type="button"
              onClick={() => setStep((s) => Math.min(TOTAL_STEPS, s + 1))}
              className="pressable min-h-[50px] flex-1 rounded-2xl text-sm font-bold shadow-lg"
              style={{ backgroundColor: 'var(--fab-bg)', color: 'var(--fab-fg)' }}
            >
              Lanjut
            </button>
          ) : (
            <button
              type="button"
              onClick={() => finishSetup(false)}
              className="pressable min-h-[50px] flex-1 rounded-2xl text-sm font-bold shadow-lg"
              style={{ backgroundColor: 'var(--fab-bg)', color: 'var(--fab-fg)' }}
            >
              Mulai Audit Kehidupan
            </button>
          )}
        </footer>
      </div>
    </div>
  );
};
