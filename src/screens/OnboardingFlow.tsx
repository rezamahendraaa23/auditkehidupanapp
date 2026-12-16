import { syncKeyHint } from '../engine/syncKey';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import type {
  BackupPreference,
  BudgetType,
  Category,
  PaydayHolidayPolicy,
  PercentageBase,
} from '../types/finance';
import { DEFAULT_CATEGORIES, PASS_COLORS } from '../data/defaults';
import { buildHolidayMap, getAdjustedPaydayForMonth } from '../engine/payday';
import { formatFullDateId, formatShortMonthId, parseIsoDate } from '../engine/date';
import { generateId } from '../storage/db';
import { useAppStore } from '../store/useAppStore';
import { AppIcon } from '../components/icons/Icons';
import { NumberField } from '../components/common/NumberField';
import { AppsScriptGuidePanel } from '../components/common/AppsScriptGuidePanel';
import {
  ChevronLeft,
  DrawnCheck,
  GrainRain,
  GrainSlider,
  MiniMonth,
  PaydayDial,
  RekaEyes,
  Welcome,
  lookAt,
  paydayLine,
  shortRp,
  targetLine,
} from '../components/onboarding/OnboardingParts';

/** Step 0 is the welcome, 1-4 are the settings, 5 is the summary */
const TOTAL_STEPS = 5;
const MAX_PAYDAY = 28;
const MAX_SAVINGS_PERCENT = 100;
/** Only to weigh percentage budgets against fixed ones in the allocation bar */
const ALLOC_REFERENCE_INCOME = 10_000_000;

const POLICY_OPTIONS: Array<{
  id: PaydayHolidayPolicy;
  label: string;
  title: string;
  desc: string;
  say: string;
}> = [
  {
    id: 'previous_workday',
    label: 'Mundur',
    title: 'Mundur ke hari kerja sebelumnya',
    desc: 'Bawaan paling umum. Contoh: jika tgl 28 jatuh Minggu, jadi Jumat tgl 26.',
    say: 'Gajian lebih cepat itu selalu kabar baik.',
  },
  {
    id: 'next_workday',
    label: 'Maju',
    title: 'Maju ke hari kerja berikutnya',
    desc: 'Jika jatuh akhir pekan atau libur nasional, digeser ke Senin atau hari kerja setelahnya.',
    say: 'Oke, nunggu sehari dua hari nggak apa-apa.',
  },
  {
    id: 'exact',
    label: 'Tetap',
    title: 'Tetap di tanggal tersebut',
    desc: 'Tidak digeser meski jatuh di akhir pekan atau hari libur nasional.',
    say: 'Tetap di tanggalnya. Konsisten, aku suka.',
  },
];

const BUDGET_TYPES: Array<{ id: BudgetType; label: string }> = [
  { id: 'fixed', label: 'Tetap' },
  { id: 'percentage', label: 'Persen' },
  { id: 'unlimited', label: 'Bebas' },
];

const budgetFigure = (cat: Category) =>
  cat.budgetType === 'fixed'
    ? shortRp(cat.budgetValue)
    : cat.budgetType === 'percentage'
      ? `${cat.budgetValue.toLocaleString('id-ID')}%`
      : 'Bebas';

const budgetNote = (cat: Category) =>
  cat.budgetType === 'fixed'
    ? 'Jatah tetap per periode'
    : cat.budgetType === 'percentage'
      ? cat.percentageBase === 'salary_only'
        ? 'Persen dari gaji'
        : 'Persen dari semua pemasukan'
      : 'Tanpa batas';

/** A step panel that slides in on a shared axis and out the other way */
const StepPane: React.FC<{ dir: number; leaving: boolean; children: React.ReactNode }> = ({
  dir,
  leaving,
  children,
}) => {
  const [shown, setShown] = useState(dir === 0);
  useEffect(() => {
    if (shown) return;
    let b = 0;
    const a = requestAnimationFrame(() => {
      b = requestAnimationFrame(() => setShown(true));
    });
    return () => {
      cancelAnimationFrame(a);
      cancelAnimationFrame(b);
    };
  }, [shown]);
  const cls = leaving
    ? dir >= 0
      ? 'is-leave-l'
      : 'is-leave-r'
    : shown
      ? ''
      : dir > 0
        ? 'is-enter-r'
        : 'is-enter-l';
  return (
    <section
      className={`ob-step ${cls}`}
      aria-hidden={leaving || undefined}
      inert={leaving || undefined}
    >
      {children}
    </section>
  );
};

export const OnboardingFlow: React.FC = () => {
  const { state, todayIso, completeOnboarding, showToast } = useAppStore();

  const [step, setStep] = useState(0);
  const [dir, setDir] = useState(0);
  const [leaving, setLeaving] = useState<{ step: number; dir: number } | null>(null);
  const [happy, setHappy] = useState(false);
  const [rain, setRain] = useState(false);
  const [said, setSaid] = useState<Record<number, string>>({});
  const rootRef = useRef<HTMLDivElement>(null);
  const swipeRef = useRef<{ x: number; y: number } | null>(null);
  const timers = useRef<number[]>([]);
  const [popped, setPopped] = useState<string | null>(null);

  useEffect(() => {
    const list = timers.current;
    return () => list.forEach((t) => window.clearTimeout(t));
  }, []);
  const later = (fn: () => void, ms: number) => {
    timers.current.push(window.setTimeout(fn, ms));
  };

  // Step 1: Payday & Holiday Policy
  const [defaultPayday, setDefaultPayday] = useState<number>(
    Math.min(MAX_PAYDAY, state.settings.defaultPayday || 28)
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
    say(2, `${clean} dicatat juga. Rezeki jangan dilewatin.`);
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
    say(3, `${clean} masuk. Aku pantau jatahnya.`);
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

    // A key that is clearly too short would never match the sheet: fix it before finishing
    if (backupPreference !== 'local_only' && syncKeyHint(syncKey).level === 'error') {
      showToast(syncKeyHint(syncKey).text, 'danger');
      return;
    }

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

  /* ---------- Navigation ---------- */
  const say = (s: number, line: string) => setSaid((prev) => ({ ...prev, [s]: line }));

  const go = (to: number) => {
    if (to < 0 || to > TOTAL_STEPS || to === step) return;
    const d = to > step ? 1 : -1;
    setLeaving({ step, dir: d });
    setDir(d);
    setStep(to);
    setEditingCatId(null);
    later(() => setLeaving((l) => (l && l.step === step ? null : l)), 560);
    if (to > 0) {
      setHappy(true);
      later(() => setHappy(false), 700);
    }
    if (to === TOTAL_STEPS) setRain(true);
  };

  const onStageDown = (e: React.PointerEvent) => {
    const target = e.target as HTMLElement;
    if (target.closest('.ob-dial, .ob-grain-slider, input, textarea, select')) {
      swipeRef.current = null;
      return;
    }
    swipeRef.current = { x: e.clientX, y: e.clientY };
  };
  const onStageUp = (e: React.PointerEvent) => {
    const s = swipeRef.current;
    swipeRef.current = null;
    if (!s) return;
    const dx = e.clientX - s.x;
    const dy = e.clientY - s.y;
    if (Math.abs(dx) > 70 && Math.abs(dx) > Math.abs(dy) * 1.5) go(step + (dx < 0 ? 1 : -1));
  };

  const pop = (id: string) => {
    setPopped(id);
    later(() => setPopped((p) => (p === id ? null : p)), 250);
  };

  /* ---------- Derived values for the steps ---------- */
  const today = parseIsoDate(todayIso);
  const monthY = today.getFullYear();
  const monthM = today.getMonth();
  const daysThisMonth = new Date(monthY, monthM + 1, 0).getDate();
  const pay0 = parseIsoDate(previewPaydays[0].effectiveDate);
  const pay1 = parseIsoDate(previewPaydays[1].effectiveDate);
  const pay0InMonth = pay0.getFullYear() === monthY && pay0.getMonth() === monthM;
  const pay0Before = pay0 < new Date(monthY, monthM, 1);
  const periodStartDay = pay0InMonth ? pay0.getDate() : pay0Before ? 1 : daysThisMonth + 1;
  const periodEnd = new Date(pay1.getFullYear(), pay1.getMonth(), pay1.getDate() - 1);
  const dm = (d: Date) => `${d.getDate()} ${formatShortMonthId(d.getMonth())}`;
  const policy = POLICY_OPTIONS.find((p) => p.id === holidayPolicy) ?? POLICY_OPTIONS[0];

  const allocItems = activeExpenseItems
    .map(({ cat }) => ({
      cat,
      weight:
        cat.budgetType === 'fixed'
          ? cat.budgetValue
          : cat.budgetType === 'percentage'
            ? (cat.budgetValue / 100) * ALLOC_REFERENCE_INCOME
            : 0,
    }))
    .filter((a) => a.weight > 0);
  const fixedTotal = activeExpenseItems
    .filter((i) => i.cat.budgetType === 'fixed')
    .reduce((a, i) => a + i.cat.budgetValue, 0);
  const pctTotal = activeExpenseItems
    .filter((i) => i.cat.budgetType === 'percentage')
    .reduce((a, i) => a + i.cat.budgetValue, 0);
  const allocCaption =
    fixedTotal > 0 && pctTotal > 0
      ? `Jatah tetap ${shortRp(fixedTotal)} + ${pctTotal.toLocaleString('id-ID')}% pemasukan`
      : fixedTotal > 0
        ? `Total jatah ${shortRp(fixedTotal)}`
        : pctTotal > 0
          ? `Total jatah ${pctTotal.toLocaleString('id-ID')}% pemasukan`
          : 'Belum ada jatah';

  const defaultCatName =
    activeExpenseItems.find((i) => i.cat.id === defaultExpenseId)?.cat.name ??
    activeExpenseItems[0]?.cat.name;

  const sayLine = (s: number, fallback: string) => (
    <div className="ob-say" aria-live="polite">
      <span className="ob-who">Réka</span>
      <span key={said[s] ?? fallback} className="ob-say-line">
        {said[s] ?? fallback}
      </span>
    </div>
  );

  /* ---------- Steps ---------- */
  const renderStep = (s: number): React.ReactNode => {
    if (s === 0) return <Welcome />;

    if (s === 1)
      return (
        <>
          <h1>Gajian biasanya tanggal berapa?</h1>
          <p className="ob-lead">
            Dari sini aku hitung sisa hari dan batas aman harianmu. Periode baru mulai tiap kamu nyatet gaji.
          </p>
          <PaydayDial
            value={defaultPayday}
            max={MAX_PAYDAY}
            onChange={(d) => {
              setDefaultPayday(d);
              say(1, paydayLine(d));
            }}
          />
          <MiniMonth
            year={monthY}
            month={monthM}
            startDay={periodStartDay}
            payDay={pay0InMonth ? pay0.getDate() : null}
          />
          <p className="ob-readout ob-num" style={{ textAlign: 'center' }}>
            Periode: {dm(pay0)} sampai {dm(periodEnd)}
          </p>

          <p className="ob-k" style={{ marginTop: 22 }}>
            Kalau gajian jatuh di akhir pekan atau hari libur
          </p>
          <div className="ob-choice" role="group" aria-label="Kalau gajian jatuh di hari libur">
            {POLICY_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                aria-pressed={holidayPolicy === opt.id}
                aria-label={opt.title}
                onClick={() => {
                  setHolidayPolicy(opt.id);
                  say(1, opt.say);
                }}
              >
                {opt.label}
              </button>
            ))}
          </div>
          <p className="ob-readout">
            <span style={{ color: 'var(--text-secondary)', fontWeight: 600 }}>{policy.title}.</span>{' '}
            {policy.desc}
          </p>
          <p className="ob-readout">
            Gajian terdekat {formatFullDateId(previewPaydays[0].effectiveDate)}
            {previewPaydays[0].adjusted && previewPaydays[0].reason ? ` (${previewPaydays[0].reason})` : ''}.
          </p>
          {sayLine(1, paydayLine(defaultPayday))}
        </>
      );

    if (s === 2)
      return (
        <>
          <h1>Uang masuk dari mana aja?</h1>
          <p className="ob-lead">
            Gaji yang memulai periode baru. Sisanya tetap kehitung sebagai pemasukan.
          </p>
          <div className="ob-chips" role="group" aria-label="Sumber pemasukan">
            {incomeItems.map((item) => {
              const locked = item.cat.isSalaryTrigger;
              return (
                <button
                  key={item.cat.id}
                  type="button"
                  aria-pressed={item.enabled}
                  disabled={locked}
                  title={locked ? 'Gaji selalu aktif, penanda mulai periode baru' : undefined}
                  className={popped === item.cat.id ? 'is-pop' : ''}
                  onClick={() => {
                    const next = !item.enabled;
                    setIncomeItems((prev) =>
                      prev.map((x) => (x.cat.id === item.cat.id ? { ...x, enabled: next } : x))
                    );
                    pop(item.cat.id);
                    say(
                      2,
                      next
                        ? `${item.cat.name} dicatat juga. Rezeki jangan dilewatin.`
                        : `${item.cat.name} nggak dipakai dulu.`
                    );
                  }}
                >
                  {item.cat.name}
                </button>
              );
            })}
          </div>
          <form onSubmit={handleAddIncome} className="ob-add">
            <input
              type="text"
              value={newIncomeName}
              onChange={(e) => setNewIncomeName(e.target.value)}
              placeholder="Tambah sumber, misal Dividen"
              aria-label="Tambah sumber pemasukan baru"
            />
            <button type="submit" disabled={!newIncomeName.trim()}>
              Tambah
            </button>
          </form>

          <p className="ob-k" style={{ marginTop: 34 }}>
            Target tabungan per periode
          </p>
          <div className="ob-target-big ob-num">
            {savingsTargetPercent.toLocaleString('id-ID')}
            <small>%</small>
          </div>
          <GrainSlider
            value={savingsTargetPercent}
            max={MAX_SAVINGS_PERCENT}
            onChange={(v) => {
              setSavingsTargetPercent(v);
              say(2, targetLine(v));
            }}
          />
          <div className="ob-legend">
            <span>0%</span>
            <span>geser di atas butir padi</span>
            <span>{MAX_SAVINGS_PERCENT}%</span>
          </div>
          <p className="ob-readout">
            Dari tiap Rp1jt yang masuk, {shortRp(savingsTargetPercent * 10000)} langsung ditabung.
          </p>
          <div className="ob-seg" role="group" aria-label="Dasar target tabungan" style={{ marginTop: 14 }}>
            {(
              [
                { id: 'all_income', label: 'Dari semua pemasukan' },
                { id: 'salary_only', label: 'Dari gaji saja' },
              ] as const
            ).map((b) => (
              <button
                key={b.id}
                type="button"
                aria-pressed={savingsTargetBase === b.id}
                onClick={() => setSavingsTargetBase(b.id)}
              >
                {b.label}
              </button>
            ))}
          </div>
          {sayLine(2, targetLine(savingsTargetPercent))}
        </>
      );

    if (s === 3)
      return (
        <>
          <h1>Pos pengeluaranmu</h1>
          <p className="ob-lead">
            Nyalain yang kamu pakai, ketuk namanya buat atur jatah. Bisa diubah kapan aja.
          </p>
          <div className="ob-alloc">
            <div className="ob-alloc-bar" aria-hidden="true">
              {allocItems.map(({ cat, weight }) => (
                <i key={cat.id} style={{ flexGrow: weight, background: cat.color }} />
              ))}
            </div>
            <div className="ob-legend">
              <span>{allocCaption}</span>
              <span>per periode</span>
            </div>
          </div>

          <div className="ob-cats">
            {expenseItems.map(({ cat, enabled }) => {
              const isEditing = editingCatId === cat.id;
              const isDefault = defaultExpenseId === cat.id;
              return (
                <div key={cat.id} className={`ob-cat ${enabled ? '' : 'is-off'}`}>
                  <div className="ob-cat-row">
                    <button
                      type="button"
                      className="ob-cat-open"
                      aria-expanded={isEditing}
                      onClick={() => setEditingCatId(isEditing ? null : cat.id)}
                    >
                      <span className="ob-dot" style={{ background: cat.color }} />
                      <span className="ob-cat-t">
                        <b>
                          <span>{cat.name}</span>
                          {isDefault && enabled && <em>Bawaan</em>}
                        </b>
                        <span>{enabled ? budgetNote(cat) : 'Nggak dipakai'}</span>
                      </span>
                      {enabled && <span className="ob-cat-n">{budgetFigure(cat)}</span>}
                    </button>
                    <button
                      type="button"
                      role="switch"
                      className="ob-sw"
                      aria-checked={enabled}
                      aria-label={cat.name}
                      onClick={() => {
                        // Keep at least 1 active expense category
                        if (enabled && activeExpenseItems.length <= 1) return;
                        setExpenseItems((prev) =>
                          prev.map((x) => (x.cat.id === cat.id ? { ...x, enabled: !x.enabled } : x))
                        );
                        say(3, enabled ? `${cat.name} disimpan dulu.` : `${cat.name} masuk. Aku pantau jatahnya.`);
                      }}
                    >
                      <i />
                    </button>
                  </div>

                  {isEditing && (
                    <div className="ob-cat-edit">
                      <div className="ob-seg" role="group" aria-label={`Jenis jatah ${cat.name}`}>
                        {BUDGET_TYPES.map((bt) => (
                          <button
                            key={bt.id}
                            type="button"
                            aria-pressed={cat.budgetType === bt.id}
                            onClick={() => updateExpenseCat(cat.id, { budgetType: bt.id })}
                          >
                            {bt.label}
                          </button>
                        ))}
                      </div>

                      {cat.budgetType !== 'unlimited' && (
                        <NumberField
                          key={cat.budgetType}
                          decimal={cat.budgetType === 'percentage'}
                          emptyWhenZero
                          value={cat.budgetValue}
                          onValueChange={(n) => updateExpenseCat(cat.id, { budgetValue: n })}
                          placeholder={
                            cat.budgetType === 'percentage'
                              ? 'Persentase, contoh 5'
                              : 'Nominal Rp, contoh 1.500.000'
                          }
                          aria-label={cat.budgetType === 'percentage' ? `Persen jatah ${cat.name}` : `Jatah ${cat.name} dalam rupiah`}
                          className="ob-field ob-num"
                        />
                      )}

                      {cat.budgetType === 'percentage' && (
                        <div className="ob-seg" role="group" aria-label="Dasar persen">
                          {(
                            [
                              { id: 'all_income', label: 'Semua pemasukan' },
                              { id: 'salary_only', label: 'Khusus gaji' },
                            ] as const
                          ).map((pb) => (
                            <button
                              key={pb.id}
                              type="button"
                              aria-pressed={cat.percentageBase === pb.id}
                              onClick={() => updateExpenseCat(cat.id, { percentageBase: pb.id })}
                            >
                              {pb.label}
                            </button>
                          ))}
                        </div>
                      )}

                      <button
                        type="button"
                        className="ob-star"
                        aria-pressed={isDefault}
                        onClick={() => {
                          setDefaultExpenseId(cat.id);
                          setExpenseItems((prev) =>
                            prev.map((x) => (x.cat.id === cat.id ? { ...x, enabled: true } : x))
                          );
                          say(3, `${cat.name} jadi pilihan pertama tiap kamu nyatet pengeluaran.`);
                        }}
                      >
                        <AppIcon name="star" size={14} filled={isDefault} />
                        <span>
                          {isDefault
                            ? 'Kategori bawaan saat tambah pengeluaran'
                            : 'Jadikan bawaan saat tambah pengeluaran'}
                        </span>
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          <form onSubmit={handleAddExpenseCategory} className="ob-newcat">
            <p className="ob-k">Tambah pos baru</p>
            <div className="ob-add" style={{ marginTop: 0 }}>
              <input
                type="text"
                value={newCatName}
                onChange={(e) => setNewCatName(e.target.value)}
                placeholder="Nama pos, misal Hobi"
                aria-label="Nama kategori baru"
              />
            </div>
            <div className="ob-seg" role="group" aria-label="Jenis jatah kategori baru">
              {BUDGET_TYPES.map((bt) => (
                <button
                  key={bt.id}
                  type="button"
                  aria-pressed={newCatType === bt.id}
                  onClick={() => setNewCatType(bt.id)}
                >
                  {bt.label}
                </button>
              ))}
            </div>
            <div className="ob-newcat-row">
              {newCatType !== 'unlimited' && (
                <NumberField
                  key={newCatType}
                  decimal={newCatType === 'percentage'}
                  value={newCatValue}
                  onValueChange={(_n, raw) => setNewCatValue(raw)}
                  placeholder={newCatType === 'percentage' ? 'Persen, misal 5' : 'Batas Rp'}
                  aria-label={newCatType === 'percentage' ? 'Persen jatah kategori baru' : 'Batas rupiah kategori baru'}
                  className="ob-field ob-num"
                  style={{ flex: 1 }}
                />
              )}
              <button
                type="submit"
                className="ob-textbtn"
                style={{ color: 'var(--text-primary)', marginLeft: 'auto' }}
                disabled={!newCatName.trim()}
              >
                Tambah
              </button>
            </div>
          </form>
          {sayLine(3, `${activeExpenseItems.length} pos. Cukup buat mulai, nggak bikin pusing.`)}
        </>
      );

    if (s === 4)
      return (
        <>
          <h1>Datamu disimpan di mana?</h1>
          <p className="ob-lead">Semua catatan selalu ada di HP ini, bisa dipakai tanpa internet.</p>
          <button
            type="button"
            className="ob-opt"
            aria-pressed={backupPreference === 'local_only'}
            onClick={() => setBackupPreference('local_only')}
          >
            <DrawnCheck />
            <span className="ob-opt-t">
              <b>Di HP aja</b>
              <span>
                Paling simpel. Tetap bisa ekspor JSON atau CSV, atau sambungkan Google Sheet nanti di Pengaturan.
              </span>
            </span>
          </button>
          <button
            type="button"
            className="ob-opt"
            aria-pressed={backupPreference === 'google_sheets'}
            onClick={() => setBackupPreference('google_sheets')}
          >
            <DrawnCheck />
            <span className="ob-opt-t">
              <b>HP + Google Sheet milikmu</b>
              <span>
                Dicadangkan otomatis tiap online, plus dashboard web di laptop. Salin template, lalu tempel URL dan SYNC_KEY.
              </span>
            </span>
          </button>

          {backupPreference === 'google_sheets' && (
            <div className="ob-sheet">
              <div className="ob-sheet-guide">
                <AppsScriptGuidePanel onNotice={(msg) => showToast(msg, 'success')} />
              </div>
              <p className="ob-k" style={{ marginTop: 6 }}>
                Koneksi web app, opsional. Bisa diisi nanti di Pengaturan.
              </p>
              <input
                type="url"
                value={syncEndpointUrl}
                onChange={(e) => setSyncEndpointUrl(e.target.value)}
                placeholder="https://script.google.com/macros/s/.../exec"
                aria-label="URL Web App Apps Script"
                className="ob-field"
              />
              <input
                type="password"
                value={syncKey}
                onChange={(e) => setSyncKey(e.target.value)}
                placeholder="Kunci sinkronisasi (SYNC_KEY)"
                aria-label="Kunci Sinkronisasi"
                aria-invalid={syncKeyHint(syncKey).level === 'error'}
                aria-describedby="ob-key-hint"
                className="ob-field"
              />
              <p
                id="ob-key-hint"
                className="ob-k"
                style={{ color: syncKeyHint(syncKey).level === 'error' ? 'var(--over)' : undefined }}
              >
                {syncKeyHint(syncKey).text}
              </p>
              <label className="ob-check-row">
                <input
                  type="checkbox"
                  checked={autoSyncEnabled}
                  onChange={(e) => setAutoSyncEnabled(e.target.checked)}
                />
                <span>Sinkron otomatis diam-diam saat ada internet</span>
              </label>
            </div>
          )}
          {sayLine(
            4,
            backupPreference === 'local_only'
              ? 'Aman di HP. HP-nya juga dijaga ya.'
              : 'Nanti aku tuntun nyambunginnya lewat laptop.'
          )}
        </>
      );

    return (
      <>
        <h1>Siap. RÉKA udah dirancang buat kamu.</h1>
        <p className="ob-lead">Semua ini bisa diubah lagi di Pengaturan atau Anggaran.</p>
        <div className="ob-sum">
          <div className="ob-sum-r">
            <b>Gajian</b>
            <span>
              tanggal {defaultPayday}, {policy.label.toLowerCase()}
              {holidayPolicy === 'exact' ? '' : ' ke hari kerja'}
            </span>
          </div>
          <div className="ob-sum-r">
            <b>Sumber pemasukan</b>
            <span>{activeIncomeCount} sumber aktif</span>
          </div>
          <div className="ob-sum-r">
            <b>Target tabungan</b>
            <span>
              {savingsTargetPercent.toLocaleString('id-ID')}%,{' '}
              {savingsTargetBase === 'salary_only' ? 'dari gaji' : 'dari semua pemasukan'}
            </span>
          </div>
          <div className="ob-sum-r">
            <b>Pos pengeluaran</b>
            <span>
              {activeExpenseItems.length} pos, bawaan {defaultCatName}
            </span>
          </div>
          <div className="ob-sum-r">
            <b>Cadangan</b>
            <span>
              {backupPreference === 'google_sheets'
                ? syncEndpointUrl.trim()
                  ? 'Google Sheets, tersambung'
                  : 'Google Sheets, setup nanti'
                : 'di HP, offline'}
            </span>
          </div>
        </div>
        {sayLine(5, 'Tarik layar ke bawah kapan aja kalau mau ngobrol. Aku dengerin.')}
      </>
    );
  };

  const panes = [
    ...(leaving && leaving.step !== step ? [{ step: leaving.step, dir: leaving.dir, leaving: true }] : []),
    { step, dir, leaving: false },
  ];

  return (
    <div
      ref={rootRef}
      className="ob"
      onPointerMove={(e) => lookAt(rootRef.current, e.clientX, e.clientY)}
      onPointerDown={(e) => lookAt(rootRef.current, e.clientX, e.clientY)}
    >
      {step > 0 && (
        <div className="ob-top">
          <button
            type="button"
            className="ob-icon-btn"
            aria-label="Langkah sebelumnya"
            onClick={() => go(step - 1)}
          >
            <ChevronLeft />
          </button>
          <div
            className="ob-progress"
            role="progressbar"
            aria-label="Langkah pengaturan"
            aria-valuemin={1}
            aria-valuemax={TOTAL_STEPS}
            aria-valuenow={step}
          >
            {Array.from({ length: TOTAL_STEPS }, (_, k) => (
              <i key={k} className={k < step ? 'is-done' : ''} />
            ))}
          </div>
          <RekaEyes happy={happy} />
        </div>
      )}

      <div className="ob-stage" onPointerDown={onStageDown} onPointerUp={onStageUp}>
        {panes.map((p) => (
          <StepPane key={p.step} dir={p.dir} leaving={p.leaving}>
            {renderStep(p.step)}
          </StepPane>
        ))}
      </div>

      <div className="ob-foot">
        {step === 0 ? (
          <>
            <button type="button" className="ob-textbtn" onClick={() => finishSetup(true)}>
              Lihat data contoh
            </button>
            <button type="button" className="ob-pill" onClick={() => go(1)}>
              Mulai
            </button>
          </>
        ) : step === TOTAL_STEPS ? (
          <>
            <button type="button" className="ob-textbtn" onClick={() => finishSetup(true)}>
              Pakai data contoh
            </button>
            <button type="button" className="ob-pill" onClick={() => finishSetup(false)}>
              Masuk ke RÉKA
            </button>
          </>
        ) : (
          <>
            <button type="button" className="ob-textbtn" onClick={() => go(TOTAL_STEPS)}>
              Lewati
            </button>
            <button type="button" className="ob-pill" onClick={() => go(step + 1)}>
              Lanjut
            </button>
          </>
        )}
      </div>

      {rain && <GrainRain />}
    </div>
  );
};
