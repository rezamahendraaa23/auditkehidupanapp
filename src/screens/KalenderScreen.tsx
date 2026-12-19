import React, { useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { QuickAddInitial } from '../components/modals/QuickAddSheet';
import type { Transaction } from '../types/finance';
import {
  buildDailySpendingMap,
  computeSameWindowDelta,
} from '../engine/analytics';
import {
  daysInMonth,
  formatFullDateId,
  formatMonthYearId,
  parseIsoDate,
} from '../engine/date';
import { useAppStore } from '../store/useAppStore';
import { AppIcon } from '../components/icons/Icons';
import { PrivacyAmount } from '../components/common/PrivacyAmount';
import { MonthlyAuditPanel } from '../components/charts/MonthlyAuditPanel';
import { useTabSlideClass } from '../components/common/useTabSlide';
import { Dot, TextTabs, ThinAmount } from './anggaranKalenderUi';
import { MemberFilter } from '../components/family/MemberFilter';
import { useFamilyTx } from '../components/family/useFamilyTx';

const KAL_TAB_ORDER = ['harian', 'bulanan'] as const;

interface KalenderScreenProps {
  onOpenQuickAdd: (initial?: QuickAddInitial) => void;
}

const WEEKDAYS = ['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min'];
const BUBBLE = 46;

const isoOf = (y: number, m: number, d: number) =>
  `${y}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;

const reducedMotion = () =>
  typeof window !== 'undefined' &&
  window.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true;

export const KalenderScreen: React.FC<KalenderScreenProps> = ({
  onOpenQuickAdd,
}) => {
  const { state, todayIso, selectedSummary, previousSummary } = useAppStore();
  const familyTx = useFamilyTx();

  const initialDate = useMemo(() => {
    if (!selectedSummary) return todayIso;
    if (
      todayIso >= selectedSummary.period.startDate &&
      todayIso <= selectedSummary.period.endDate
    ) {
      return todayIso;
    }
    return selectedSummary.period.startDate;
  }, [selectedSummary, todayIso]);

  const initDt = parseIsoDate(initialDate);
  const [kalTab, setKalTab] = useState<'harian' | 'bulanan'>('harian');
  const kalSlideClass = useTabSlideClass(kalTab, KAL_TAB_ORDER);
  const [viewYear, setViewYear] = useState(initDt.getFullYear());
  const [viewMonth, setViewMonth] = useState(initDt.getMonth());
  const [selectedDate, setSelectedDate] = useState(initialDate);
  const [drawerOpen, setDrawerOpen] = useState(true);

  const gridRef = useRef<HTMLDivElement>(null);
  const slideDirRef = useRef(0);
  const suppressClickRef = useRef(false);
  const gestureRef = useRef<{
    x: number;
    y: number;
    t: number;
    id: number;
    slidIso: string | null;
  } | null>(null);

  const dailyMap = useMemo(
    () => buildDailySpendingMap(state.transactions),
    [state.transactions]
  );

  const salaryDates = useMemo(() => {
    const salCats = new Set(
      state.categories
        .filter((c) => c.kind === 'income' && c.isSalaryTrigger && !c.deletedAt)
        .map((c) => c.id)
    );
    const set = new Set<string>();
    for (const tx of state.transactions) {
      if (!tx.deletedAt && tx.type === 'income' && salCats.has(tx.categoryId)) {
        set.add(tx.date);
      }
    }
    return set;
  }, [state.transactions, state.categories]);

  // Weeks of the viewed month, Monday first; null pads the edges
  const weeks = useMemo(() => {
    const total = daysInMonth(viewYear, viewMonth);
    const lead = (new Date(viewYear, viewMonth, 1).getDay() + 6) % 7;
    const out: Array<Array<{ iso: string; day: number } | null>> = [];
    let week: Array<{ iso: string; day: number } | null> = Array(lead).fill(null);
    for (let d = 1; d <= total; d += 1) {
      week.push({ iso: isoOf(viewYear, viewMonth, d), day: d });
      if (week.length === 7 || d === total) {
        while (week.length < 7) week.push(null);
        out.push(week);
        week = [];
      }
    }
    return out;
  }, [viewYear, viewMonth]);

  const maxDayExpense = useMemo(() => {
    let max = 0;
    for (const w of weeks)
      for (const c of w) {
        const exp = c ? dailyMap.get(c.iso)?.expenseTotal ?? 0 : 0;
        if (exp > max) max = exp;
      }
    return max;
  }, [weeks, dailyMap]);

  // The month slides in from the side it was swiped to (transform + opacity only)
  useLayoutEffect(() => {
    const dir = slideDirRef.current;
    slideDirRef.current = 0;
    const el = gridRef.current;
    if (!dir || !el || reducedMotion() || typeof el.animate !== 'function') return;
    el.animate(
      [
        { opacity: 0, transform: `translate3d(${dir * 24}px, 0, 0)` },
        { opacity: 1, transform: 'translate3d(0, 0, 0)' },
      ],
      { duration: 380, easing: 'cubic-bezier(0.16, 1, 0.3, 1)' }
    );
  }, [viewYear, viewMonth]);

  if (!selectedSummary) return null;

  const windowCmp = computeSameWindowDelta(selectedSummary, previousSummary);
  // "Laju aman": the steady daily pace that fits this period's spendable money
  const safeDaily =
    selectedSummary.idealDailySpend > 0
      ? selectedSummary.idealDailySpend
      : selectedSummary.dailySafeSpend;
  const categoryMap = new Map(state.categories.map((c) => [c.id, c]));
  const hidden = state.settings.privacyHidden;

  const shiftMonth = (delta: number) => {
    const dt = new Date(viewYear, viewMonth + delta, 1);
    slideDirRef.current = delta > 0 ? 1 : -1;
    setViewYear(dt.getFullYear());
    setViewMonth(dt.getMonth());
  };

  const pickDate = (iso: string) => {
    if (iso === selectedDate) {
      setDrawerOpen((o) => !o);
    } else {
      setSelectedDate(iso);
      setDrawerOpen(true);
    }
  };

  // Press and hold, then slide across dates to pick one; a quick sideways swipe changes month.
  // While sliding only classes change on the DOM; React state is set once on release.
  const cellAt = (x: number, y: number) =>
    document.elementFromPoint(x, y)?.closest<HTMLElement>('[data-iso]') ?? null;

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    gestureRef.current = { x: e.clientX, y: e.clientY, t: Date.now(), id: e.pointerId, slidIso: null };
  };

  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const g = gestureRef.current;
    if (!g || g.id !== e.pointerId) return;
    if (e.pointerType === 'mouse' && !e.buttons) return;
    if (Date.now() - g.t < 180 || Math.abs(e.clientX - g.x) > 160) return;
    const cell = cellAt(e.clientX, e.clientY);
    const iso = cell?.dataset.iso;
    if (!cell || !iso || iso === g.slidIso) return;
    g.slidIso = iso;
    const grid = gridRef.current;
    grid?.classList.add('is-sliding');
    grid?.querySelectorAll('.ak-cell.is-hover').forEach((c) => c.classList.remove('is-hover'));
    cell.classList.add('is-hover');
  };

  const endGesture = (e: React.PointerEvent<HTMLDivElement>, cancelled: boolean) => {
    const g = gestureRef.current;
    if (!g || g.id !== e.pointerId) return;
    gestureRef.current = null;
    const grid = gridRef.current;
    grid?.classList.remove('is-sliding');
    grid?.querySelectorAll('.ak-cell.is-hover').forEach((c) => c.classList.remove('is-hover'));
    if (cancelled) return;
    const dx = e.clientX - g.x;
    const dy = e.clientY - g.y;
    const quick = Date.now() - g.t < 350;
    if (quick && Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.5) {
      suppressClickRef.current = true;
      shiftMonth(dx < 0 ? 1 : -1);
    } else if (g.slidIso) {
      suppressClickRef.current = true;
      setSelectedDate(g.slidIso);
      setDrawerOpen(true);
    }
    if (suppressClickRef.current) {
      window.setTimeout(() => {
        suppressClickRef.current = false;
      }, 0);
    }
  };

  const txLabel = (tx: Transaction) => {
    const cat = categoryMap.get(tx.categoryId);
    const label =
      tx.type === 'saving' ? 'Tabungan' : tx.type === 'transfer' ? 'Pindah uang' : cat?.name ?? 'Lainnya';
    const color = tx.type === 'saving' ? 'var(--ok)' : cat?.color ?? 'var(--text-muted)';
    return { label, color };
  };

  let bubbleIdx = 0;

  return (
    <div className="px-5 pb-32">
      <MemberFilter />
      <TextTabs
        label="Mode tampilan kalender"
        active={kalTab}
        onChange={setKalTab}
        tabs={[
          { id: 'harian', label: 'Harian' },
          { id: 'bulanan', label: 'Audit periode' },
        ]}
      />

      <div key={kalTab} className={kalSlideClass}>
        {kalTab === 'bulanan' ? (
          <MonthlyAuditPanel />
        ) : (
          <>
            <div className="ak-cal-nav">
              <h2>{formatMonthYearId(viewYear, viewMonth)}</h2>
              <div className="-mr-3 flex">
                <button type="button" className="ak-tool" onClick={() => shiftMonth(-1)} aria-label="Bulan sebelumnya">
                  <AppIcon name="chevron-left" size={20} />
                </button>
                <button type="button" className="ak-tool" onClick={() => shiftMonth(1)} aria-label="Bulan berikutnya">
                  <AppIcon name="chevron-right" size={20} />
                </button>
              </div>
            </div>

            <div className="ak-week-h" aria-hidden="true">
              {WEEKDAYS.map((wd) => (
                <span key={wd}>{wd}</span>
              ))}
              <span>Pekan</span>
            </div>

            <div
              ref={gridRef}
              className="ak-month"
              data-swipe-ignore="true"
              onPointerDown={onPointerDown}
              onPointerMove={onPointerMove}
              onPointerUp={(e) => endGesture(e, false)}
              onPointerCancel={(e) => endGesture(e, true)}
              onClickCapture={(e) => {
                if (suppressClickRef.current) {
                  e.stopPropagation();
                  e.preventDefault();
                }
              }}
            >
              {weeks.map((week, wIdx) => {
                const weekTotal = week.reduce(
                  (s, c) => s + (c ? dailyMap.get(c.iso)?.expenseTotal ?? 0 : 0),
                  0
                );
                const drawerHere =
                  drawerOpen && week.some((c) => c?.iso === selectedDate);
                const weekHasSel = week.some((c) => c?.iso === selectedDate);
                return (
                  <React.Fragment key={wIdx}>
                    {week.map((cell, cIdx) => {
                      if (!cell) return <span key={`pad-${wIdx}-${cIdx}`} />;
                      const expense = dailyMap.get(cell.iso)?.expenseTotal ?? 0;
                      const future = cell.iso > todayIso;
                      const over = !future && safeDaily > 0 && expense > safeDaily;
                      const sel = cell.iso === selectedDate;
                      const today = cell.iso === todayIso;
                      const pay = salaryDates.has(cell.iso);
                      const k = expense > 0 && maxDayExpense > 0 ? (10 + (expense / maxDayExpense) * 36) / BUBBLE : 0;
                      const op = over ? 0.5 : 0.12 + (maxDayExpense > 0 ? expense / maxDayExpense : 0) * 0.2;
                      const label = [
                        formatFullDateId(cell.iso),
                        hidden ? null : `keluar Rp${expense.toLocaleString('id-ID')}`,
                        over ? 'lewat batas aman' : null,
                        pay ? 'gajian' : null,
                        today ? 'hari ini' : null,
                      ]
                        .filter(Boolean)
                        .join(', ');
                      return (
                        <button
                          key={cell.iso}
                          type="button"
                          data-iso={cell.iso}
                          className={`ak-cell ${future ? 'is-future' : ''} ${sel ? 'is-sel' : ''} ${over ? 'is-over' : ''} ${today ? 'is-today' : ''} ${pay ? 'is-pay' : ''}`}
                          aria-label={label}
                          aria-pressed={sel}
                          aria-expanded={sel ? drawerOpen : undefined}
                          onClick={() => pickDate(cell.iso)}
                        >
                          {k > 0 && (
                            <span
                              className="ak-bub"
                              style={
                                {
                                  '--k': k.toFixed(3),
                                  '--o': op.toFixed(2),
                                  '--i': bubbleIdx++,
                                } as React.CSSProperties
                              }
                            />
                          )}
                          <span className="ak-selc" aria-hidden="true" />
                          <span className="ak-dn">{cell.day}</span>
                          {over && <span className="ak-cal-grain" />}
                        </button>
                      );
                    })}
                    <span className="ak-wk num-tabular">
                      {weekTotal > 0 && <PrivacyAmount amount={weekTotal} compact />}
                    </span>
                    {weekHasSel ? (
                      <DayDrawer
                        open={drawerHere}
                        iso={selectedDate}
                        expense={dailyMap.get(selectedDate)?.expenseTotal ?? 0}
                        txs={dailyMap.get(selectedDate)?.transactions ?? []}
                        txLabel={txLabel}
                        onAdd={() => onOpenQuickAdd({ type: 'expense', date: selectedDate })}
                        onEditTx={(tx) =>
                          familyTx.editOrExplain(tx, () => onOpenQuickAdd({ editingTransaction: tx }))
                        }
                        recorderName={familyTx.recorderName}
                      />
                    ) : (
                      <DayDrawer open={false} iso={null} expense={0} txs={[]} txLabel={txLabel} onAdd={() => {}} onEditTx={() => {}} />
                    )}
                  </React.Fragment>
                );
              })}
            </div>

            <div className="ak-legend">
              <span>Makin besar bulatannya, makin banyak keluar</span>
              <span className="shrink-0">
                <span className="ak-cal-grain" aria-hidden="true" />
                lewat batas aman
              </span>
            </div>

            <div className="ak-stats">
              <div>
                <span>Periode ini</span>
                <strong>
                  <PrivacyAmount amount={selectedSummary.totalExpense} compact />
                </strong>
                <small>total keluar</small>
              </div>
              <div>
                <span>Rata-rata harian</span>
                <strong>
                  <PrivacyAmount amount={selectedSummary.dailyAverageSpend} compact />
                </strong>
                <small>dalam {selectedSummary.period.elapsedDays} hari</small>
              </div>
              <div>
                <span>Vs periode lalu</span>
                {windowCmp.deltaPercent !== null ? (
                  <strong className={`num-tabular ${windowCmp.deltaPercent > 0 ? 'ak-over' : 'ak-ok'}`}>
                    {windowCmp.deltaPercent > 0 ? '+' : windowCmp.deltaPercent < 0 ? '-' : ''}
                    {Math.abs(windowCmp.deltaPercent).toFixed(0)}%
                  </strong>
                ) : (
                  <strong style={{ color: 'var(--text-muted)' }}>-</strong>
                )}
                <small>{windowCmp.windowDays} hari sama</small>
              </div>
            </div>
            <p className="mt-3 text-[12px]" style={{ color: 'var(--text-muted)' }}>
              Batas aman <PrivacyAmount amount={safeDaily} compact /> per hari. Ketuk tanggal untuk rinciannya, tahan lalu geser buat pindah tanggal, geser cepat ke samping buat ganti bulan.
            </p>
          </>
        )}
      </div>
    </div>
  );
};

// The day's records, opened right under the week that holds the chosen date
const DayDrawer: React.FC<{
  open: boolean;
  iso: string | null;
  expense: number;
  txs: Transaction[];
  txLabel: (tx: Transaction) => { label: string; color: string };
  onAdd: () => void;
  onEditTx: (tx: Transaction) => void;
  /** Family mode: who recorded each row */
  recorderName?: (tx: Transaction) => string | null;
}> = ({ open, iso, expense, txs, txLabel, onAdd, onEditTx, recorderName }) => {
  // Keep the last day's content while the drawer folds shut
  const lastRef = useRef<{ iso: string; expense: number; txs: Transaction[] } | null>(null);
  if (iso) lastRef.current = { iso, expense, txs };
  const shown = iso ? { iso, expense, txs } : lastRef.current;
  return (
    <div className={`ak-drawer ${open ? 'is-open' : ''}`} aria-hidden={!open} inert={!open}>
      <div className="ak-drawer-in">
        {shown && (
          <section aria-label="Rincian tanggal terpilih">
            <div className="ak-drawer-head">
              <div className="min-w-0">
                <span className="ak-k">{formatFullDateId(shown.iso)}</span>
                <ThinAmount value={shown.expense} size={34} className="mt-1.5" />
              </div>
              <button type="button" className="ak-ghost shrink-0" onClick={onAdd}>
                Catat
              </button>
            </div>
            {shown.txs.length === 0 ? (
              <p className="pb-5 pt-3 text-center text-[13px]" style={{ color: 'var(--text-muted)' }}>
                <b className="mb-1 block text-[14px]" style={{ color: 'var(--text-primary)' }}>
                  Belum ada catatan
                </b>
                Kalau ada yang kelewat, ketuk Catat.
              </p>
            ) : (
              <div className="ak-rows">
                {shown.txs.map((tx) => {
                  const { label, color } = txLabel(tx);
                  const by = recorderName?.(tx);
                  return (
                    <button key={tx.id} type="button" className="ak-r" onClick={() => onEditTx(tx)}>
                      <Dot color={color} />
                      <span className="ak-t">
                        <b>{tx.note || label}</b>
                        <span>
                          {label}
                          {by && <span className="fm-by">, oleh {by}</span>}
                        </span>
                      </span>
                      <span
                        className={`ak-n ${tx.type === 'income' ? 'ak-ok' : ''}`}
                        style={tx.type === 'saving' || tx.type === 'transfer' ? { color: 'var(--text-secondary)' } : undefined}
                      >
                        {tx.type === 'transfer' ? (
                          <PrivacyAmount amount={tx.amount} />
                        ) : (
                          <PrivacyAmount amount={tx.type === 'expense' ? -tx.amount : tx.amount} signed />
                        )}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </section>
        )}
      </div>
    </div>
  );
};
