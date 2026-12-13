import React, { useMemo, useState } from 'react';
import { computeYearlyMonthlyAudit } from '../../engine/monthlyAudit';
import { formatRupiah } from '../../engine/date';
import { triggerKeyHaptic } from '../../engine/haptics';
import { useAppStore } from '../../store/useAppStore';
import { PrivacyAmount } from '../common/PrivacyAmount';
import { EmptyState } from '../common/EmptyState';
import { AppIcon } from '../icons/Icons';

// Visual Thesis: Editorial private-banking monthly ledger with high-contrast focal spotlight,
// smooth rolling SVG trend canvas, proportional category blocks, and zero nested grey boxes.
export const MonthlyAuditPanel: React.FC = () => {
  const { state, todayIso } = useAppStore();
  const [selectedYear, setSelectedYear] = useState<number>(
    Number(todayIso.slice(0, 4))
  );
  const [focusedMonthKey, setFocusedMonthKey] = useState<string | null>(null);

  const overview = useMemo(
    () =>
      computeYearlyMonthlyAudit(
        state.transactions,
        state.categories,
        selectedYear
      ),
    [state.transactions, state.categories, selectedYear]
  );

  const activeMonth = useMemo(() => {
    if (focusedMonthKey) {
      const found = overview.months.find((m) => m.monthKey === focusedMonthKey);
      if (found) return found;
    }
    return overview.activeMonths[0] ?? null;
  }, [focusedMonthKey, overview]);

  // Show an intentional 6-month window anchored to the latest active month (never 10 blank empty columns!)
  const chartMonths = useMemo(() => {
    const activeIndices = overview.months
      .map((m, idx) => (m.txCount > 0 ? idx : -1))
      .filter((idx) => idx >= 0);
    if (activeIndices.length === 0) return overview.months.slice(0, 6);
    const minIdx = activeIndices[0];
    const maxIdx = activeIndices[activeIndices.length - 1];
    if (maxIdx - minIdx + 1 >= 6) {
      return overview.months.slice(minIdx, maxIdx + 1);
    }
    const end = Math.min(11, Math.max(5, maxIdx));
    const start = Math.max(0, end - 5);
    return overview.months.slice(start, end + 1);
  }, [overview.months]);

  if (overview.activeMonths.length === 0 || !activeMonth) {
    return (
      <EmptyState
        icon="calendar"
        title={`Belum ada catatan di tahun ${selectedYear}`}
        description="Catat transaksi harianmu agar tren pengeluaran bulanan dan kategori paling dominan muncul otomatis di sini."
      />
    );
  }

  const maxExpense = Math.max(1, ...chartMonths.map((m) => m.expense));
  const domCat = activeMonth.topCategories[0] ?? null;

  // Build smooth SVG trend path over chartMonths
  const svgW = 320;
  const svgH = 82;
  const padX = 24;
  const padTop = 14;
  const padBot = 10;
  const usableW = svgW - padX * 2;
  const usableH = svgH - padTop - padBot;

  const points = chartMonths.map((m, idx) => {
    const x =
      chartMonths.length === 1
        ? svgW / 2
        : padX + (idx / (chartMonths.length - 1)) * usableW;
    const ratio = m.expense / maxExpense;
    const y = padTop + usableH - ratio * usableH;
    return { x, y, month: m };
  });

  const linePath = points
    .map((pt, i) => {
      if (i === 0) return `M ${pt.x} ${pt.y}`;
      const prev = points[i - 1];
      const cx = (prev.x + pt.x) / 2;
      return `C ${cx} ${prev.y}, ${cx} ${pt.y}, ${pt.x} ${pt.y}`;
    })
    .join(' ');

  const areaPath =
    points.length > 0
      ? `${linePath} L ${points[points.length - 1].x} ${svgH} L ${points[0].x} ${svgH} Z`
      : '';

  return (
    <div className="animate-fade space-y-3.5">
      {/* 1. HIGH-CONTRAST EDITORIAL SPOTLIGHT HERO (matches HeroBalanceCard & Reference 4/5) */}
      <section
        aria-label="Ringkasan dan tren pengeluaran bulanan"
        className="overflow-hidden rounded-[24px] border text-white"
        style={{
          backgroundColor: '#131620',
          borderColor: 'rgba(255,255,255,0.12)',
          boxShadow: '0 14px 32px rgba(6, 8, 16, 0.28)',
        }}
      >
        <div className="px-4 pb-2 pt-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <div className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                Audit Bulanan · {activeMonth.fullLabel}
              </div>
              <div className="mt-1 flex items-baseline gap-2">
                <span className="num-tabular font-display text-[32px] font-bold leading-none text-white">
                  <PrivacyAmount amount={activeMonth.expense} />
                </span>
              </div>
            </div>

            <div className="flex flex-col items-end gap-1.5">
              <label htmlFor="audit-year-select" className="sr-only">
                Pilih tahun audit bulanan
              </label>
              <select
                id="audit-year-select"
                value={selectedYear}
                onChange={(e) => {
                  triggerKeyHaptic();
                  setSelectedYear(Number(e.target.value));
                  setFocusedMonthKey(null);
                }}
                className="min-h-[32px] rounded-full border border-white/15 bg-white/10 px-3 text-xs font-bold text-white outline-none"
              >
                {overview.availableYears.map((yr) => (
                  <option key={yr} value={yr} className="bg-zinc-900 text-white">
                    {yr}
                  </option>
                ))}
              </select>

              {activeMonth.momExpenseDeltaPercent !== null && (
                <span
                  className="rounded-full px-2 py-0.5 text-[10.5px] font-bold"
                  style={{
                    backgroundColor:
                      activeMonth.momExpenseDeltaPercent <= 0
                        ? 'rgba(52, 211, 153, 0.16)'
                        : 'rgba(251, 113, 133, 0.18)',
                    color:
                      activeMonth.momExpenseDeltaPercent <= 0
                        ? '#34D399'
                        : '#FDA4AF',
                  }}
                >
                  {activeMonth.momExpenseDeltaPercent <= 0 ? '↓ ' : '↑ '}
                  {Math.abs(Math.round(activeMonth.momExpenseDeltaPercent))}% vs bln lalu
                </span>
              )}
            </div>
          </div>

          <div className="mt-1.5 flex items-center gap-2 text-xs text-zinc-300">
            {domCat ? (
              <>
                <span
                  className="h-2 w-2 shrink-0 rounded-full"
                  style={{ backgroundColor: domCat.color }}
                />
                <span className="truncate">
                  Dominan <strong className="text-white">{domCat.name}</strong> ({domCat.sharePercent}% ·{' '}
                  <PrivacyAmount amount={domCat.amount} compact />)
                </span>
              </>
            ) : (
              <span>Belum ada pengeluaran tercatat bulan ini</span>
            )}
          </div>
        </div>

        {/* Smooth SVG Area Trend Canvas + Interactive Month Selector Strip */}
        <div className="relative mt-2 px-1">
          <svg
            viewBox={`0 0 ${svgW} ${svgH}`}
            className="h-[84px] w-full overflow-visible"
            aria-hidden="true"
          >
            <defs>
              <linearGradient id="akMonthlyArea" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#E25B9A" stopOpacity="0.34" />
                <stop offset="100%" stopColor="#E25B9A" stopOpacity="0.02" />
              </linearGradient>
            </defs>

            {/* Subtle horizontal reference hairline */}
            <line
              x1={padX}
              x2={svgW - padX}
              y1={padTop + usableH * 0.5}
              y2={padTop + usableH * 0.5}
              stroke="rgba(255,255,255,0.07)"
              strokeDasharray="3 4"
            />

            {areaPath && <path d={areaPath} fill="url(#akMonthlyArea)" />}
            {linePath && (
              <path
                d={linePath}
                fill="none"
                stroke="#E25B9A"
                strokeWidth="2.4"
                strokeLinecap="round"
              />
            )}

            {points.map((pt) => {
              const selected = pt.month.monthKey === activeMonth.monthKey;
              return (
                <g key={pt.month.monthKey}>
                  {selected && (
                    <circle
                      cx={pt.x}
                      cy={pt.y}
                      r="8"
                      fill="#E25B9A"
                      fillOpacity="0.22"
                    />
                  )}
                  <circle
                    cx={pt.x}
                    cy={pt.y}
                    r={selected ? 4.5 : pt.month.expense > 0 ? 3 : 2}
                    fill={
                      selected
                        ? '#FFFFFF'
                        : pt.month.expense > 0
                          ? '#E25B9A'
                          : 'rgba(255,255,255,0.22)'
                    }
                    stroke={selected ? '#E25B9A' : 'none'}
                    strokeWidth="2"
                  />
                </g>
              );
            })}
          </svg>

          {/* Interactive Month Capsules directly beneath data points */}
          <div
            className="grid gap-1 px-3 pb-3"
            style={{
              gridTemplateColumns: `repeat(${chartMonths.length}, minmax(0, 1fr))`,
            }}
          >
            {chartMonths.map((m) => {
              const selected = m.monthKey === activeMonth.monthKey;
              return (
                <button
                  key={m.monthKey}
                  type="button"
                  onClick={() => {
                    triggerKeyHaptic();
                    setFocusedMonthKey(m.monthKey);
                  }}
                  className="pressable flex min-h-[34px] flex-col items-center justify-center rounded-xl text-center transition-colors"
                  style={
                    selected
                      ? { backgroundColor: '#FFFFFF', color: '#09090B' }
                      : {
                          backgroundColor:
                            m.expense > 0
                              ? 'rgba(255,255,255,0.07)'
                              : 'transparent',
                          color:
                            m.expense > 0
                              ? '#D4D4D8'
                              : 'rgba(255,255,255,0.38)',
                        }
                  }
                >
                  <span className="text-[10.5px] font-bold leading-none">
                    {m.shortLabel.slice(0, 3)}
                  </span>
                  {m.expense > 0 && (
                    <span className="num-tabular mt-0.5 text-[8.5px] font-semibold opacity-80">
                      {formatRupiah(m.expense, true).replace('Rp', '')}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* Flush 3-Column Metric Footer (eliminates 4 separate boring grey boxes!) */}
        <div
          className="grid grid-cols-3 divide-x border-t px-1 py-2.5"
          style={{
            borderColor: 'rgba(255,255,255,0.08)',
            backgroundColor: '#0D1018',
          }}
        >
          <div className="px-2.5">
            <div className="text-[10px] text-zinc-400">Masuk {activeMonth.shortLabel}</div>
            <div className="mt-0.5 text-[13px] font-bold text-sky-300">
              <PrivacyAmount amount={activeMonth.income} compact />
            </div>
          </div>
          <div className="px-2.5" style={{ borderColor: 'rgba(255,255,255,0.08)' }}>
            <div className="text-[10px] text-zinc-400">Tabungan</div>
            <div className="mt-0.5 text-[13px] font-bold text-emerald-300">
              {activeMonth.savingsRatePercent.toFixed(0)}%{' '}
              <span className="text-[10px] font-medium text-zinc-400">
                (<PrivacyAmount amount={activeMonth.savings} compact />)
              </span>
            </div>
          </div>
          <div className="px-2.5" style={{ borderColor: 'rgba(255,255,255,0.08)' }}>
            <div className="text-[10px] text-zinc-400">Rata-rata / Bln</div>
            <div className="mt-0.5 text-[13px] font-bold text-white">
              <PrivacyAmount amount={overview.avgMonthlyExpense} compact />
            </div>
          </div>
        </div>
      </section>

      {/* 2. ASYMMETRIC EDITORIAL BENTO: Dominasi Pos (Ribbon + Blocks) & Audit Tahunan */}
      <div className="grid grid-cols-12 gap-3">
        {/* Left 7 cols: Dominant Category Breakdown */}
        <section
          className="col-span-7 flex flex-col justify-between overflow-hidden rounded-[22px] border p-3.5"
          style={{
            backgroundColor: 'var(--card-cat-bg)',
            borderColor: 'var(--border-subtle)',
          }}
        >
          <div>
            <div className="text-[11px] font-semibold" style={{ color: 'var(--text-secondary)' }}>
              Porsi Pengeluaran {activeMonth.shortLabel}
            </div>

            {/* Segmented proportional ribbon */}
            {activeMonth.topCategories.length > 0 && (
              <div className="mt-2.5 flex h-3 w-full gap-[2px] overflow-hidden rounded-full">
                {activeMonth.topCategories.slice(0, 5).map((c) => (
                  <div
                    key={c.categoryId}
                    style={{
                      width: `${Math.max(5, c.sharePercent)}%`,
                      backgroundColor: c.color,
                    }}
                    title={`${c.name}: ${c.sharePercent}%`}
                  />
                ))}
              </div>
            )}
          </div>

          <div className="mt-3 space-y-2">
            {activeMonth.topCategories.slice(0, 3).map((c) => (
              <div key={c.categoryId} className="flex items-center justify-between gap-2 text-xs">
                <div className="flex min-w-0 items-center gap-1.5">
                  <span
                    className="h-2.5 w-2.5 shrink-0 rounded-[4px]"
                    style={{ backgroundColor: c.color }}
                  />
                  <span className="truncate font-semibold">{c.name}</span>
                </div>
                <span className="num-tabular shrink-0 font-bold">
                  {c.sharePercent}%
                </span>
              </div>
            ))}
          </div>
        </section>

        {/* Right 5 cols: Yearly Rhythm Highlights */}
        <section
          className="col-span-5 flex flex-col justify-between rounded-[22px] border p-3.5"
          style={{
            backgroundColor: 'var(--card-save-bg)',
            borderColor: 'var(--border-subtle)',
          }}
        >
          <div>
            <div className="text-[11px] font-semibold" style={{ color: 'var(--text-secondary)' }}>
              Sorotan {selectedYear}
            </div>
            <div
              className="num-tabular mt-1 font-display text-[22px] font-bold leading-tight"
              style={{ color: 'var(--safe-fg)' }}
            >
              {overview.avgSavingsRatePercent.toFixed(1).replace('.', ',')}%
            </div>
            <div className="text-[10px]" style={{ color: 'var(--text-muted)' }}>
              rata-rata tabungan
            </div>
          </div>

          <div
            className="mt-3 space-y-1.5 border-t pt-2 text-[10.5px]"
            style={{ borderColor: 'var(--border-subtle)' }}
          >
            {overview.mostFrugalMonth && (
              <div className="flex items-center justify-between gap-1">
                <span style={{ color: 'var(--text-muted)' }}>Hemat</span>
                <strong style={{ color: 'var(--safe-fg)' }}>
                  {overview.mostFrugalMonth.shortLabel}
                </strong>
              </div>
            )}
            {overview.highestSpendMonth && (
              <div className="flex items-center justify-between gap-1">
                <span style={{ color: 'var(--text-muted)' }}>Tertinggi</span>
                <strong style={{ color: 'var(--danger-fg)' }}>
                  {overview.highestSpendMonth.shortLabel}
                </strong>
              </div>
            )}
            {overview.dominantCategory && (
              <div className="flex items-center justify-between gap-1">
                <span style={{ color: 'var(--text-muted)' }}>Top Pos</span>
                <strong className="truncate">{overview.dominantCategory.name}</strong>
              </div>
            )}
          </div>
        </section>
      </div>

      {/* 3. NARRATIVE AUDIT KEHIDUPAN CARD (accented left rail, scannable plain Indonesian) */}
      <section
        className="flex items-start gap-3 rounded-[22px] border p-4"
        style={{
          backgroundColor: 'var(--bg-surface)',
          borderColor: 'var(--border-subtle)',
        }}
      >
        <span
          className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl"
          style={{
            backgroundColor: 'var(--info-bg)',
            color: 'var(--info-fg)',
          }}
        >
          <AppIcon name="spark" size={18} />
        </span>
        <div className="min-w-0">
          <div className="font-display text-xs font-bold uppercase tracking-wider" style={{ color: 'var(--text-muted)' }}>
            Catatan Audit {activeMonth.fullLabel}
          </div>
          <p className="mt-1 text-xs leading-relaxed" style={{ color: 'var(--text-primary)' }}>
            {activeMonth.auditNote}
          </p>
        </div>
      </section>

      {/* 4. FULL BREAKDOWN & MONTH SWITCHER LIST */}
      {activeMonth.topCategories.length > 0 && (
        <section
          className="space-y-2.5 rounded-[22px] border p-4"
          style={{
            backgroundColor: 'var(--bg-surface)',
            borderColor: 'var(--border-subtle)',
          }}
        >
          <div className="flex items-center justify-between">
            <h3 className="font-display text-sm font-bold">
              Rincian Pos di {activeMonth.fullLabel}
            </h3>
            <span className="num-tabular text-xs font-semibold" style={{ color: 'var(--text-muted)' }}>
              {activeMonth.txCount} transaksi
            </span>
          </div>

          <div className="space-y-2.5">
            {activeMonth.topCategories.map((c) => (
              <div key={c.categoryId} className="space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold">{c.name}</span>
                  <span className="num-tabular font-bold">
                    <PrivacyAmount amount={c.amount} />{' '}
                    <span style={{ color: 'var(--text-muted)' }}>
                      ({c.sharePercent}%)
                    </span>
                  </span>
                </div>
                <div
                  className="h-2 w-full overflow-hidden rounded-full"
                  style={{ backgroundColor: 'var(--bg-surface-2)' }}
                >
                  <div
                    className="h-full rounded-full transition-[width] duration-300"
                    style={{
                      width: `${Math.max(4, c.sharePercent)}%`,
                      backgroundColor: c.color,
                    }}
                  />
                </div>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
};
