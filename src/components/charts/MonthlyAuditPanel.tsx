import React, { useMemo, useState } from 'react';
import { computePeriodAudit } from '../../engine/monthlyAudit';
import { formatRupiah } from '../../engine/date';
import { triggerKeyHaptic } from '../../engine/haptics';
import { useAppStore } from '../../store/useAppStore';
import { PrivacyAmount } from '../common/PrivacyAmount';
import { EmptyState } from '../common/EmptyState';
import { AppIcon } from '../icons/Icons';

// How many periods the trend strip shows at once (the latest ones)
const CHART_WINDOW = 6;

// Audit per payday period (salary to salary): the same windows as Ringkasan and
// Anggaran, so every figure here tallies with the budget.
export const MonthlyAuditPanel: React.FC = () => {
  const { state, periods } = useAppStore();
  const [focusedKey, setFocusedKey] = useState<string | null>(null);

  const overview = useMemo(
    () => computePeriodAudit(periods, state.categories),
    [periods, state.categories]
  );

  const active = useMemo(() => {
    if (focusedKey) {
      const found = overview.periods.find((p) => p.key === focusedKey);
      if (found) return found;
    }
    return overview.periods[overview.periods.length - 1] ?? null;
  }, [focusedKey, overview]);

  const chartPeriods = useMemo(
    () => overview.periods.slice(-CHART_WINDOW),
    [overview.periods]
  );

  if (!active) {
    return (
      <EmptyState
        icon="calendar"
        title="Belum ada catatan"
        description="Catat transaksi harianmu agar tren pengeluaran per periode gajian dan kategori paling dominan muncul otomatis di sini."
      />
    );
  }

  const maxExpense = Math.max(1, ...chartPeriods.map((p) => p.expense));
  const domCat = active.topCategories[0] ?? null;

  // Smooth SVG trend path over the chart window
  const svgW = 320;
  const svgH = 82;
  const padX = 24;
  const padTop = 14;
  const padBot = 10;
  const usableW = svgW - padX * 2;
  const usableH = svgH - padTop - padBot;

  const points = chartPeriods.map((p, idx) => {
    const x =
      chartPeriods.length === 1
        ? svgW / 2
        : padX + (idx / (chartPeriods.length - 1)) * usableW;
    const y = padTop + usableH - (p.expense / maxExpense) * usableH;
    return { x, y, period: p };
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
      {/* 1. Spotlight: selected period, trend strip, metrics */}
      <section
        aria-label="Ringkasan dan tren pengeluaran per periode gajian"
        className="overflow-hidden rounded-[24px] border text-white"
        style={{
          backgroundColor: '#131620',
          borderColor: 'rgba(255,255,255,0.12)',
          boxShadow: '0 14px 32px rgba(6, 8, 16, 0.28)',
        }}
      >
        <div className="px-4 pb-2 pt-4">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <div className="truncate text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                Periode {active.fullLabel}
                {active.isActive ? ' · berjalan' : ''}
              </div>
              <div className="mt-1 flex items-baseline gap-2">
                <span className="num-tabular font-display text-[32px] font-bold leading-none text-white">
                  <PrivacyAmount amount={active.expense} />
                </span>
              </div>
            </div>

            {active.deltaPercent !== null && (
              <span
                className="shrink-0 rounded-full px-2 py-0.5 text-[10.5px] font-bold"
                style={{
                  backgroundColor:
                    active.deltaPercent <= 0 ? 'rgba(52, 211, 153, 0.16)' : 'rgba(251, 113, 133, 0.18)',
                  color: active.deltaPercent <= 0 ? '#34D399' : '#FDA4AF',
                }}
              >
                {active.deltaPercent <= 0 ? '↓ ' : '↑ '}
                {Math.abs(Math.round(active.deltaPercent))}% vs periode lalu
              </span>
            )}
          </div>

          <div className="mt-1.5 flex items-center gap-2 text-xs text-zinc-300">
            {domCat ? (
              <>
                <span className="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: domCat.color }} />
                <span className="truncate">
                  Dominan <strong className="text-white">{domCat.name}</strong> ({domCat.sharePercent}% ·{' '}
                  <PrivacyAmount amount={domCat.amount} compact />)
                </span>
              </>
            ) : (
              <span>Belum ada pengeluaran tercatat di periode ini</span>
            )}
          </div>
        </div>

        <div className="relative mt-2 px-1">
          <svg viewBox={`0 0 ${svgW} ${svgH}`} className="h-[84px] w-full overflow-visible" aria-hidden="true">
            <defs>
              <linearGradient id="akPeriodArea" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#E25B9A" stopOpacity="0.34" />
                <stop offset="100%" stopColor="#E25B9A" stopOpacity="0.02" />
              </linearGradient>
            </defs>
            <line
              x1={padX}
              x2={svgW - padX}
              y1={padTop + usableH * 0.5}
              y2={padTop + usableH * 0.5}
              stroke="rgba(255,255,255,0.07)"
              strokeDasharray="3 4"
            />
            {areaPath && <path d={areaPath} fill="url(#akPeriodArea)" />}
            {linePath && (
              <path d={linePath} fill="none" stroke="#E25B9A" strokeWidth="2.4" strokeLinecap="round" />
            )}
            {points.map((pt) => {
              const selected = pt.period.key === active.key;
              return (
                <g key={pt.period.key}>
                  {selected && <circle cx={pt.x} cy={pt.y} r="8" fill="#E25B9A" fillOpacity="0.22" />}
                  <circle
                    cx={pt.x}
                    cy={pt.y}
                    r={selected ? 4.5 : pt.period.expense > 0 ? 3 : 2}
                    fill={selected ? '#FFFFFF' : pt.period.expense > 0 ? '#E25B9A' : 'rgba(255,255,255,0.22)'}
                    stroke={selected ? '#E25B9A' : 'none'}
                    strokeWidth="2"
                  />
                </g>
              );
            })}
          </svg>

          {/* One capsule per period, under its point */}
          <div
            className="grid gap-1 px-3 pb-3"
            style={{ gridTemplateColumns: `repeat(${chartPeriods.length}, minmax(0, 1fr))` }}
          >
            {chartPeriods.map((p) => {
              const selected = p.key === active.key;
              return (
                <button
                  key={p.key}
                  type="button"
                  aria-label={`Periode ${p.fullLabel}`}
                  aria-pressed={selected}
                  onClick={() => {
                    triggerKeyHaptic();
                    setFocusedKey(p.key);
                  }}
                  className="pressable flex min-h-[34px] flex-col items-center justify-center rounded-xl text-center transition-colors"
                  style={
                    selected
                      ? { backgroundColor: '#FFFFFF', color: '#09090B' }
                      : {
                          backgroundColor: p.expense > 0 ? 'rgba(255,255,255,0.07)' : 'transparent',
                          color: p.expense > 0 ? '#D4D4D8' : 'rgba(255,255,255,0.38)',
                        }
                  }
                >
                  <span className="text-[10.5px] font-bold leading-none">{p.shortLabel.slice(0, 3)}</span>
                  {p.expense > 0 && (
                    <span className="num-tabular mt-0.5 text-[8.5px] font-semibold opacity-80">
                      {formatRupiah(p.expense, true).replace('Rp', '')}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        <div
          className="grid grid-cols-3 border-t px-1 py-2.5"
          style={{ borderColor: 'rgba(255,255,255,0.08)', backgroundColor: '#0D1018' }}
        >
          <div className="px-2.5">
            <div className="text-[10px] text-zinc-400">Masuk</div>
            <div className="mt-0.5 text-[13px] font-bold text-sky-300">
              <PrivacyAmount amount={active.income} compact />
            </div>
          </div>
          <div className="px-2.5" style={{ borderLeft: '1px solid rgba(255,255,255,0.08)' }}>
            <div className="text-[10px] text-zinc-400">Tabungan</div>
            <div className="mt-0.5 text-[13px] font-bold text-emerald-300">
              {active.savingsRatePercent.toFixed(0)}%{' '}
              <span className="text-[10px] font-medium text-zinc-400">
                (<PrivacyAmount amount={active.savings} compact />)
              </span>
            </div>
          </div>
          <div className="px-2.5" style={{ borderLeft: '1px solid rgba(255,255,255,0.08)' }}>
            <div className="text-[10px] text-zinc-400">Rata-rata / periode</div>
            <div className="mt-0.5 text-[13px] font-bold text-white">
              <PrivacyAmount amount={overview.avgExpensePerPeriod} compact />
            </div>
          </div>
        </div>
      </section>

      {/* 2. Category share of the selected period, and highlights across all periods */}
      <div className="grid grid-cols-12 gap-3">
        <section
          className="col-span-7 flex flex-col justify-between overflow-hidden rounded-[22px] border p-3.5"
          style={{ backgroundColor: 'var(--card-cat-bg)', borderColor: 'var(--border-subtle)' }}
        >
          <div>
            <div className="text-[11px] font-semibold" style={{ color: 'var(--text-secondary)' }}>
              Porsi pengeluaran periode ini
            </div>
            {active.topCategories.length > 0 && (
              <div className="mt-2.5 flex h-3 w-full gap-[2px] overflow-hidden rounded-full">
                {active.topCategories.slice(0, 5).map((c) => (
                  <div
                    key={c.categoryId}
                    style={{ width: `${Math.max(5, c.sharePercent)}%`, backgroundColor: c.color }}
                    title={`${c.name}: ${c.sharePercent}%`}
                  />
                ))}
              </div>
            )}
          </div>
          <div className="mt-3 space-y-2">
            {active.topCategories.slice(0, 3).map((c) => (
              <div key={c.categoryId} className="flex items-center justify-between gap-2 text-xs">
                <div className="flex min-w-0 items-center gap-1.5">
                  <span className="h-2.5 w-2.5 shrink-0 rounded-[4px]" style={{ backgroundColor: c.color }} />
                  <span className="truncate font-semibold">{c.name}</span>
                </div>
                <span className="num-tabular shrink-0 font-bold">{c.sharePercent}%</span>
              </div>
            ))}
          </div>
        </section>

        <section
          className="col-span-5 flex flex-col justify-between rounded-[22px] border p-3.5"
          style={{ backgroundColor: 'var(--card-save-bg)', borderColor: 'var(--border-subtle)' }}
        >
          <div>
            <div className="text-[11px] font-semibold" style={{ color: 'var(--text-secondary)' }}>
              Sorotan {overview.periods.length} periode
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
          <div className="mt-3 space-y-1.5 border-t pt-2 text-[10.5px]" style={{ borderColor: 'var(--border-subtle)' }}>
            {overview.mostFrugalPeriod && (
              <div className="flex items-center justify-between gap-1">
                <span style={{ color: 'var(--text-muted)' }}>Hemat</span>
                <strong className="truncate" style={{ color: 'var(--safe-fg)' }}>
                  {overview.mostFrugalPeriod.shortLabel}
                </strong>
              </div>
            )}
            {overview.highestSpendPeriod && (
              <div className="flex items-center justify-between gap-1">
                <span style={{ color: 'var(--text-muted)' }}>Tertinggi</span>
                <strong className="truncate" style={{ color: 'var(--danger-fg)' }}>
                  {overview.highestSpendPeriod.shortLabel}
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

      {/* 3. Narrative audit note */}
      <section
        className="flex items-start gap-3 rounded-[22px] border p-4"
        style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}
      >
        <span
          className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl"
          style={{ backgroundColor: 'var(--info-bg)', color: 'var(--info-fg)' }}
        >
          <AppIcon name="spark" size={18} />
        </span>
        <div className="min-w-0">
          <div className="font-display text-xs font-bold uppercase tracking-wider" style={{ color: 'var(--text-muted)' }}>
            Catatan audit periode {active.fullLabel}
          </div>
          <p className="mt-1 text-xs leading-relaxed" style={{ color: 'var(--text-primary)' }}>
            {active.auditNote}
          </p>
        </div>
      </section>

      {/* 4. Full category breakdown of the selected period */}
      {active.topCategories.length > 0 && (
        <section
          className="space-y-2.5 rounded-[22px] border p-4"
          style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}
        >
          <div className="flex items-center justify-between gap-2">
            <h3 className="min-w-0 truncate font-display text-sm font-bold">Rincian pos {active.fullLabel}</h3>
            <span className="num-tabular shrink-0 text-xs font-semibold" style={{ color: 'var(--text-muted)' }}>
              {active.txCount} transaksi
            </span>
          </div>
          <div className="space-y-2.5">
            {active.topCategories.map((c) => (
              <div key={c.categoryId} className="space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold">{c.name}</span>
                  <span className="num-tabular font-bold">
                    <PrivacyAmount amount={c.amount} />{' '}
                    <span style={{ color: 'var(--text-muted)' }}>({c.sharePercent}%)</span>
                  </span>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full" style={{ backgroundColor: 'var(--bg-surface-2)' }}>
                  <div
                    className="h-full rounded-full transition-[width] duration-300"
                    style={{ width: `${Math.max(4, c.sharePercent)}%`, backgroundColor: c.color }}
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
