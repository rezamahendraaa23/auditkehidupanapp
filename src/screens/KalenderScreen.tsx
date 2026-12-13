import React, { useMemo, useRef, useState } from 'react';
import type { QuickAddInitial } from '../components/modals/QuickAddSheet';
import {
  buildDailySpendingMap,
  computeSameWindowDelta,
} from '../engine/analytics';
import {
  addDaysIso,
  daysInMonth,
  formatFullDateId,
  formatMonthYearId,
  formatShortMonthId,
  parseIsoDate,
} from '../engine/date';
import { useAppStore } from '../store/useAppStore';
import { AppIcon } from '../components/icons/Icons';
import { PrivacyAmount } from '../components/common/PrivacyAmount';
import { EmptyState } from '../components/common/EmptyState';
import { MonthlyAuditPanel } from '../components/charts/MonthlyAuditPanel';
import { useTabSlideClass } from '../components/common/useTabSlide';
import { CategoryGlyph } from '../components/icons/CategoryGlyph';

const KAL_TAB_ORDER = ['harian', 'bulanan'] as const;

interface KalenderScreenProps {
  onOpenQuickAdd: (initial?: QuickAddInitial) => void;
}

const WEEKDAYS = ['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min'];

export const KalenderScreen: React.FC<KalenderScreenProps> = React.memo(({
  onOpenQuickAdd,
}) => {
  const { state, todayIso, selectedSummary, previousSummary } = useAppStore();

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
  const [viewMode, setViewMode] = useState<'heatmap' | 'monthly'>('heatmap');
  const [viewYear, setViewYear] = useState(initDt.getFullYear());
  const [viewMonth, setViewMonth] = useState(initDt.getMonth());
  const [selectedDate, setSelectedDate] = useState(initialDate);

  // Smooth card-only swipe drag for month switching
  const slideRef = useRef<HTMLDivElement>(null);
  const slideRafRef = useRef(0);
  const dragStartRef = useRef<{
    x: number;
    y: number;
    locked: boolean | null;
    id: number;
    dx: number;
  } | null>(
    null
  );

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

  // Build 12-week contribution-style matrix ending at the end of viewMonth (exact Reference 6!)
  const heatmapData = useMemo(() => {
    const endOfMonth = new Date(viewYear, viewMonth + 1, 0);
    // Align end to Sunday of that week
    const dow = endOfMonth.getDay(); // 0 Sun..6 Sat
    const padToSunday = dow === 0 ? 0 : 7 - dow;
    const gridEndIso = addDaysIso(
      `${viewYear}-${String(viewMonth + 1).padStart(2, '0')}-${String(endOfMonth.getDate()).padStart(2, '0')}`,
      padToSunday
    );
    const totalWeeks = 11;
    const gridStartIso = addDaysIso(gridEndIso, -(totalWeeks * 7 - 1));

    const weeks: Array<{
      monthTag: string | null;
      days: Array<{ iso: string; expense: number }>;
    }> = [];

    let lastMonthSeen = -1;
    const pastAmounts: number[] = [];

    for (let w = 0; w < totalWeeks; w += 1) {
      const days: Array<{ iso: string; expense: number }> = [];
      let monthTag: string | null = null;

      for (let r = 0; r < 7; r += 1) {
        const iso = addDaysIso(gridStartIso, w * 7 + r);
        const exp = dailyMap.get(iso)?.expenseTotal ?? 0;
        if (exp > 0 && iso <= todayIso) pastAmounts.push(exp);
        const m = Number(iso.slice(5, 7)) - 1;
        if (r === 0 && m !== lastMonthSeen) {
          monthTag = formatShortMonthId(m).toUpperCase();
          lastMonthSeen = m;
        }
        days.push({ iso, expense: exp });
      }
      weeks.push({ monthTag, days });
    }

    // Quantile thresholds instead of a ratio to the max: one big day (rent, monthly
    // transfer) would otherwise push every normal day into the same dim shade.
    pastAmounts.sort((a, b) => a - b);
    const q = (p: number) =>
      pastAmounts.length === 0
        ? 0
        : pastAmounts[Math.min(pastAmounts.length - 1, Math.floor(p * pastAmounts.length))];
    const thresholds = [q(0.4), q(0.7), q(0.9)];

    return { weeks, thresholds };
  }, [viewYear, viewMonth, dailyMap, todayIso]);

  const heatLevel = (expense: number): 0 | 1 | 2 | 3 | 4 => {
    if (expense <= 0) return 0;
    const [t1, t2, t3] = heatmapData.thresholds;
    if (expense >= t3) return 4;
    if (expense >= t2) return 3;
    if (expense >= t1) return 2;
    return 1;
  };

  const calendarCells = useMemo(() => {
    const total = daysInMonth(viewYear, viewMonth);
    const firstDow = new Date(viewYear, viewMonth, 1).getDay();
    const mondayOffset = (firstDow + 6) % 7;

    const cells: Array<{ iso: string; day: number } | null> = [];
    for (let i = 0; i < mondayOffset; i += 1) cells.push(null);
    for (let day = 1; day <= total; day += 1) {
      const iso = `${viewYear}-${String(viewMonth + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
      cells.push({ iso, day });
    }
    return cells;
  }, [viewYear, viewMonth]);

  const maxDayExpenseInMonth = useMemo(() => {
    let max = 0;
    for (const cell of calendarCells) {
      if (!cell) continue;
      const exp = dailyMap.get(cell.iso)?.expenseTotal ?? 0;
      if (exp > max) max = exp;
    }
    return max;
  }, [calendarCells, dailyMap]);

  if (!selectedSummary) return null;

  const selectedDayData = dailyMap.get(selectedDate);
  const dayTxs = selectedDayData?.transactions ?? [];
  const windowCmp = computeSameWindowDelta(selectedSummary, previousSummary);

  const shiftMonth = (delta: number) => {
    const dt = new Date(viewYear, viewMonth + delta, 1);
    setViewYear(dt.getFullYear());
    setViewMonth(dt.getMonth());
  };

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('button[data-nav="true"]')) return;
    dragStartRef.current = { x: e.clientX, y: e.clientY, locked: null, id: e.pointerId, dx: 0 };
  };

  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const st = dragStartRef.current;
    if (!st || st.id !== e.pointerId) return;
    const dx = e.clientX - st.x;
    const dy = e.clientY - st.y;
    if (st.locked === null) {
      if (Math.abs(dx) < 10 && Math.abs(dy) < 10) return;
      if (Math.abs(dx) > Math.abs(dy)) {
        st.locked = true;
        if (slideRef.current) slideRef.current.style.transition = 'none';
        e.currentTarget.setPointerCapture(e.pointerId);
      } else {
        st.locked = false;
        return;
      }
    }
    if (!st.locked) return;
    // Follow the finger by writing the transform directly: no calendar re-render per move
    st.dx = Math.max(-90, Math.min(90, dx));
    const x = st.dx;
    cancelAnimationFrame(slideRafRef.current);
    slideRafRef.current = requestAnimationFrame(() => {
      if (slideRef.current) slideRef.current.style.transform = `translate3d(${x}px, 0, 0)`;
    });
  };

  const onPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const st = dragStartRef.current;
    if (!st || st.id !== e.pointerId) return;
    dragStartRef.current = null;
    if (!st.locked) return;
    cancelAnimationFrame(slideRafRef.current);
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    if (st.dx < -48) shiftMonth(1);
    else if (st.dx > 48) shiftMonth(-1);
    const el = slideRef.current;
    if (el) {
      el.style.transition = 'transform 320ms cubic-bezier(0.22, 1, 0.36, 1)';
      el.style.transform = 'translate3d(0, 0, 0)';
    }
  };

  const getHeatSquareStyle = (expense: number, isFuture: boolean): React.CSSProperties => {
    const isDark = state.settings.theme === 'dark';
    if (isFuture) {
      return {
        backgroundColor: 'transparent',
        border: `1px solid ${isDark ? 'rgba(255,255,255,0.12)' : 'rgba(17,19,24,0.14)'}`,
      };
    }
    if (expense <= 0) {
      return {
        backgroundColor: isDark ? '#1D1D22' : '#E7E9EF',
      };
    }
    const level = heatLevel(expense);
    const darkScale = ['#1D1D22', '#3B3B45', '#6E6E7B', '#A9A9B5', '#EDEDF2'];
    const lightScale = ['#E7E9EF', '#C6CCD8', '#8E97A9', '#525A6B', '#111622'];
    return { backgroundColor: (isDark ? darkScale : lightScale)[level] };
  };

  const getMonthCellBg = (expense: number): string => {
    if (expense <= 0) return 'transparent';
    const ratio = maxDayExpenseInMonth > 0 ? expense / maxDayExpenseInMonth : 0;
    if (state.settings.theme === 'dark') {
      if (ratio > 0.72) return '#4B2820';
      if (ratio > 0.4) return '#33221C';
      return '#221D1A';
    }
    if (ratio > 0.72) return '#F5D0C5';
    if (ratio > 0.4) return '#FAE5DC';
    return '#F3EFEA';
  };

  const categoryMap = new Map(state.categories.map((c) => [c.id, c]));

  return (
    <div className="space-y-3.5 px-4 pb-32">
      {/* Top switcher: Kalender Harian vs Audit Periode (per payday period) */}
      <div
        role="tablist"
        aria-label="Mode tampilan kalender"
        className="grid grid-cols-2 gap-1.5 rounded-2xl border p-1"
        style={{
          backgroundColor: 'var(--bg-surface)',
          borderColor: 'var(--border-subtle)',
        }}
      >
        {(
          [
            { id: 'harian', label: 'Kalender Harian' },
            { id: 'bulanan', label: 'Audit Periode' },
          ] as const
        ).map((tab) => {
          const active = kalTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setKalTab(tab.id)}
              className="pressable min-h-[40px] rounded-xl text-xs font-bold transition-colors"
              style={
                active
                  ? { backgroundColor: 'var(--fab-bg)', color: 'var(--fab-fg)' }
                  : { backgroundColor: 'transparent', color: 'var(--text-secondary)' }
              }
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      <div key={kalTab} className={`${kalSlideClass} space-y-3.5`}>
      {kalTab === 'bulanan' ? (
        <MonthlyAuditPanel />
      ) : (
        <>
          {/* Interactive Swipeable Calendar / Heatmap Card */}
      <div
        data-swipe-ignore="true"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        className="overflow-hidden rounded-[24px] border p-4 shadow-md"
        style={{
          backgroundColor: 'var(--bg-surface)',
          borderColor: 'var(--border-subtle)',
          touchAction: 'pan-y',
          boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.06)',
        }}
      >
        <div className="mb-3 flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              data-nav="true"
              onClick={() => shiftMonth(-1)}
              aria-label="Bulan sebelumnya"
              className="pressable flex h-9 w-9 items-center justify-center rounded-xl border"
              style={{
                backgroundColor: 'var(--bg-surface-2)',
                borderColor: 'var(--border-subtle)',
              }}
            >
              <AppIcon name="chevron-left" size={16} />
            </button>
            <h2 className="px-1 font-display text-sm font-bold">
              {formatMonthYearId(viewYear, viewMonth)}
            </h2>
            <button
              type="button"
              data-nav="true"
              onClick={() => shiftMonth(1)}
              aria-label="Bulan berikutnya"
              className="pressable flex h-9 w-9 items-center justify-center rounded-xl border"
              style={{
                backgroundColor: 'var(--bg-surface-2)',
                borderColor: 'var(--border-subtle)',
              }}
            >
              <AppIcon name="chevron-right" size={16} />
            </button>
          </div>

          {/* Toggle between Reference-6 Heatmap Matrix & Full Monthly Rp Grid */}
          <div
            className="flex rounded-full border p-0.5"
            style={{
              backgroundColor: 'var(--bg-surface-2)',
              borderColor: 'var(--border-subtle)',
            }}
          >
            <button
              type="button"
              data-nav="true"
              onClick={() => setViewMode('heatmap')}
              aria-label="Tampilan matriks intensitas"
              aria-pressed={viewMode === 'heatmap'}
              className="flex h-8 w-9 items-center justify-center rounded-full transition-colors"
              style={{
                backgroundColor:
                  viewMode === 'heatmap' ? 'var(--fab-bg)' : 'transparent',
                color:
                  viewMode === 'heatmap' ? 'var(--fab-fg)' : 'var(--text-secondary)',
              }}
            >
              <AppIcon name="grid-heat" size={15} />
            </button>
            <button
              type="button"
              data-nav="true"
              onClick={() => setViewMode('monthly')}
              aria-label="Tampilan kalender nominal bulanan"
              aria-pressed={viewMode === 'monthly'}
              className="flex h-8 w-9 items-center justify-center rounded-full transition-colors"
              style={{
                backgroundColor:
                  viewMode === 'monthly' ? 'var(--fab-bg)' : 'transparent',
                color:
                  viewMode === 'monthly' ? 'var(--fab-fg)' : 'var(--text-secondary)',
              }}
            >
              <AppIcon name="calendar" size={15} />
            </button>
          </div>
        </div>

        {/* Smoothly sliding inner calendar surface */}
        <div ref={slideRef} style={{ willChange: 'transform' }}>
          {viewMode === 'heatmap' ? (
            /* Exact Reference 6 Horizontal Contribution-Style Heatmap Matrix */
            <div>
              <div className="flex items-start gap-2">
                <div className="grid flex-1 grid-cols-11 gap-1.5">
                  {heatmapData.weeks.map((week, wIdx) => (
                    <div key={wIdx} className="flex flex-col gap-1.5">
                      <div
                        className="h-4 text-[10px] font-bold tracking-wide"
                        style={{
                          color:
                            week.monthTag === formatShortMonthId(viewMonth).toUpperCase()
                              ? 'var(--text-primary)'
                              : 'var(--text-muted)',
                        }}
                      >
                        {week.monthTag ?? ''}
                      </div>
                      {week.days.map((d) => {
                        const isSelected = d.iso === selectedDate;
                        const isToday = d.iso === todayIso;
                        const isFuture = d.iso > todayIso;
                        const isSalary = salaryDates.has(d.iso);
                        const sqStyle = getHeatSquareStyle(d.expense, isFuture);

                        const dayNum = Number(d.iso.slice(8, 10));
                        const brightTile = !isFuture && heatLevel(d.expense) >= 3;

                        return (
                          <button
                            key={d.iso}
                            type="button"
                            onClick={() => setSelectedDate(d.iso)}
                            aria-label={
                              state.settings.privacyHidden
                                ? formatFullDateId(d.iso)
                                : `${formatFullDateId(d.iso)}, keluar Rp${d.expense}`
                            }
                            className="pressable relative flex aspect-square w-full items-center justify-center rounded-[6px] transition-transform"
                            style={{
                              ...sqStyle,
                              outline: isSelected
                                ? '2px solid var(--text-primary)'
                                : undefined,
                              outlineOffset: isSelected ? '1px' : undefined,
                            }}
                          >
                            <span
                              className="num-tabular text-[8.5px] font-bold leading-none"
                              style={{
                                color: brightTile
                                  ? state.settings.theme === 'dark'
                                    ? '#09090B'
                                    : '#FFFFFF'
                                  : isToday
                                    ? 'var(--text-primary)'
                                    : 'var(--text-muted)',
                                opacity: isFuture ? 0.4 : 1,
                              }}
                            >
                              {dayNum}
                            </span>
                            {isSalary && (
                              <span className="absolute right-0.5 top-0.5 h-1.5 w-1.5 rounded-full bg-emerald-400" />
                            )}
                          </button>
                        );
                      })}
                    </div>
                  ))}
                </div>

                {/* Weekday labels on right side matching Reference 6 */}
                <div className="flex shrink-0 flex-col gap-1.5 pt-[22px] text-[10px] font-semibold" style={{ color: 'var(--text-muted)' }}>
                  {WEEKDAYS.map((wd) => (
                    <div
                      key={wd}
                      className="flex h-[22px] items-center leading-none"
                    >
                      {wd}
                    </div>
                  ))}
                </div>
              </div>
              <div
                className="mt-3 flex items-center justify-between text-[11px]"
                style={{ color: 'var(--text-muted)' }}
              >
                <span>Ketuk kotak untuk rincian · Geser ganti bulan</span>
                <span className="inline-flex items-center gap-1">
                  <span className="h-2 w-2 rounded-full bg-emerald-400" />
                  Gajian
                </span>
              </div>
            </div>
          ) : (
            /* Monthly Grid with Exact Compact Rp Per Date */
            <div>
              <div
                className="mb-1.5 grid grid-cols-7 text-center text-[11px] font-semibold"
                style={{ color: 'var(--text-muted)' }}
              >
                {WEEKDAYS.map((wd) => (
                  <div key={wd} className="py-1">
                    {wd}
                  </div>
                ))}
              </div>
              <div className="grid grid-cols-7 gap-1">
                {calendarCells.map((cell, idx) => {
                  if (!cell) return <div key={`empty-${idx}`} />;
                  const entry = dailyMap.get(cell.iso);
                  const expense = entry?.expenseTotal ?? 0;
                  const isSelected = cell.iso === selectedDate;
                  const isToday = cell.iso === todayIso;
                  const isSalaryDay = salaryDates.has(cell.iso);
                  const inActivePeriod =
                    cell.iso >= selectedSummary.period.startDate &&
                    cell.iso <= selectedSummary.period.endDate;

                  return (
                    <button
                      key={cell.iso}
                      type="button"
                      onClick={() => setSelectedDate(cell.iso)}
                      aria-label={`${formatFullDateId(cell.iso)}, pengeluaran ${expense} Rupiah`}
                      aria-pressed={isSelected}
                      className="pressable flex min-h-[52px] flex-col items-center justify-between rounded-xl border px-0.5 py-1.5 transition-colors"
                      style={{
                        backgroundColor: isSelected
                          ? 'var(--fab-bg)'
                          : getMonthCellBg(expense),
                        borderColor: isSelected
                          ? 'var(--fab-bg)'
                          : isToday
                            ? 'var(--text-primary)'
                            : 'var(--border-subtle)',
                        color: isSelected ? 'var(--fab-fg)' : 'var(--text-primary)',
                        opacity: inActivePeriod || isSelected || expense > 0 ? 1 : 0.45,
                      }}
                    >
                      <div className="flex items-center gap-0.5 text-xs font-bold leading-none">
                        <span>{cell.day}</span>
                        {isSalaryDay && (
                          <span
                            className="h-1.5 w-1.5 rounded-full"
                            style={{
                              backgroundColor: isSelected ? '#157A4C' : '#34D399',
                            }}
                          />
                        )}
                      </div>
                      <span
                        className="num-tabular max-w-full truncate text-[9px] font-semibold leading-none"
                        style={{
                          color: isSelected
                            ? 'var(--fab-fg)'
                            : expense > 0
                              ? 'var(--text-primary)'
                              : 'var(--text-muted)',
                        }}
                      >
                        {expense > 0 ? (
                          <PrivacyAmount amount={expense} compact hidePrefix />
                        ) : (
                          '-'
                        )}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Signature Σ Total pengeluaran pill bar (exact Reference 6) */}
      <div
        className="flex items-center justify-between rounded-2xl border px-4 py-3.5"
        style={{
          backgroundColor: 'var(--bg-surface)',
          borderColor: 'var(--border-subtle)',
          boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.05)',
        }}
      >
        <div className="flex items-center gap-2.5 text-sm font-semibold">
          <span style={{ color: 'var(--text-muted)' }}>
            <AppIcon name="sigma" size={16} />
          </span>
          <span>Total pengeluaran</span>
        </div>
        <span className="text-base font-bold">
          <PrivacyAmount amount={selectedSummary.totalExpense} />
        </span>
      </div>

      {/* 3-column metrics strip inspired by Reference 6 */}
      <div
        className="grid grid-cols-3 divide-x rounded-[22px] border py-3.5"
        style={{
          backgroundColor: 'var(--bg-surface)',
          borderColor: 'var(--border-subtle)',
        }}
      >
        <div className="px-3">
          <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
            Tanggal dipilih
          </div>
          <div className="mt-1 text-base font-bold">
            <PrivacyAmount amount={selectedDayData?.expenseTotal ?? 0} compact />
          </div>
          <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
            {dayTxs.length} transaksi
          </div>
        </div>

        <div className="px-3" style={{ borderColor: 'var(--border-subtle)' }}>
          <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
            Rata-rata harian
          </div>
          <div className="mt-1 text-base font-bold">
            <PrivacyAmount amount={selectedSummary.dailyAverageSpend} compact />
          </div>
          <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
            dalam {selectedSummary.period.elapsedDays} hari
          </div>
        </div>

        <div className="px-3" style={{ borderColor: 'var(--border-subtle)' }}>
          <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
            vs Periode lalu
          </div>
          <div className="mt-1">
            {windowCmp.deltaPercent !== null ? (
              <span
                className="num-tabular inline-block rounded-full px-2 py-0.5 text-xs font-bold"
                style={{
                  backgroundColor:
                    windowCmp.deltaPercent <= 0
                      ? 'var(--safe-bg)'
                      : 'var(--danger-bg)',
                  color:
                    windowCmp.deltaPercent <= 0
                      ? 'var(--safe-fg)'
                      : 'var(--danger-fg)',
                }}
              >
                {windowCmp.deltaPercent <= 0 ? '↓ ' : '↑ '}
                {Math.abs(windowCmp.deltaPercent).toFixed(1).replace('.', ',')}%
              </span>
            ) : (
              <span className="text-sm font-semibold" style={{ color: 'var(--text-muted)' }}>
                -
              </span>
            )}
          </div>
          <div className="mt-0.5 text-[11px]" style={{ color: 'var(--text-muted)' }}>
            {windowCmp.windowDays} hari sama
          </div>
        </div>
      </div>

      {/* Selected day transaction detail */}
      <section aria-label="Rincian tanggal terpilih">
        <div className="mb-2.5 flex items-center justify-between gap-2">
          <div>
            <h3 className="font-display text-base font-bold">
              {formatFullDateId(selectedDate)}
            </h3>
            <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
              Total keluar:{' '}
              <PrivacyAmount amount={selectedDayData?.expenseTotal ?? 0} />
            </p>
          </div>
          <button
            type="button"
            onClick={() =>
              onOpenQuickAdd({ type: 'expense', date: selectedDate })
            }
            className="pressable flex min-h-[40px] items-center gap-1.5 rounded-full px-3.5 text-xs font-bold"
            style={{ backgroundColor: 'var(--fab-bg)', color: 'var(--fab-fg)' }}
          >
            <AppIcon name="plus" size={14} />
            <span>Catat</span>
          </button>
        </div>

        {dayTxs.length === 0 ? (
          <EmptyState
            icon="calendar"
            title="Tidak ada catatan di tanggal ini"
            description="Belum ada pemasukan, pengeluaran, atau tabungan pada tanggal yang dipilih."
            actionLabel="Catat Pengeluaran di Tanggal Ini"
            onAction={() =>
              onOpenQuickAdd({ type: 'expense', date: selectedDate })
            }
          />
        ) : (
          <div className="space-y-2">
            {dayTxs.map((tx) => {
              const cat = categoryMap.get(tx.categoryId);
              const color =
                tx.type === 'saving' ? '#157A4C' : cat?.color ?? '#2B2E38';
              const icon =
                tx.type === 'saving' ? 'saving' : cat?.icon ?? 'other';
              const label =
                tx.type === 'saving' ? 'Tabungan' : cat?.name ?? 'Lainnya';

              return (
                <button
                  key={tx.id}
                  type="button"
                  onClick={() => onOpenQuickAdd({ editingTransaction: tx })}
                  className="pressable flex min-h-[64px] w-full items-center justify-between gap-3 rounded-[20px] border px-4 py-3 text-left"
                  style={{
                    backgroundColor: 'var(--bg-surface)',
                    borderColor: 'var(--border-subtle)',
                  }}
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <span
                      className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-white shadow-sm"
                      style={{
                        backgroundColor: color,
                      }}
                    >
                      <CategoryGlyph
                        icon={icon}
                        imageUrl={tx.type === 'saving' ? undefined : cat?.customIconDataUrl}
                        size={18}
                      />
                    </span>
                    <div className="min-w-0">
                      <div className="truncate text-sm font-semibold">
                        {tx.note || label}
                      </div>
                      <div className="text-xs" style={{ color: 'var(--text-muted)' }}>
                        {label}
                      </div>
                    </div>
                  </div>

                  <div
                    className="shrink-0 text-sm font-bold"
                    style={{
                      color:
                        tx.type === 'income'
                          ? 'var(--safe-fg)'
                          : tx.type === 'saving'
                            ? 'var(--info-fg)'
                            : 'var(--danger-fg)',
                    }}
                  >
                    <PrivacyAmount
                      amount={tx.type === 'expense' ? -tx.amount : tx.amount}
                      signed
                    />
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </section>
        </>
      )}
      </div>
    </div>
  );
});
