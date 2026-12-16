import React, { useMemo, useState } from 'react';
import { computePeriodAudit } from '../../engine/monthlyAudit';
import { formatRupiah } from '../../engine/date';
import { useAppStore } from '../../store/useAppStore';
import { PrivacyAmount } from '../common/PrivacyAmount';
import { EmptyState } from '../common/EmptyState';
import { Ruas } from '../reka-ui/RekaUi';
import { Dot, ThinAmount } from '../../screens/anggaranKalenderUi';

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

  const activeIdx = overview.periods.findIndex((p) => p.key === active.key);
  const prev = activeIdx > 0 ? overview.periods[activeIdx - 1] : null;
  const prevByCat = new Map((prev?.topCategories ?? []).map((c) => [c.categoryId, c.amount]));
  const catMax = Math.max(
    1,
    ...active.topCategories.map((c) => Math.max(c.amount, prevByCat.get(c.categoryId) ?? 0))
  );
  const domCat = active.topCategories[0] ?? null;

  // Thin trend line over the chart window
  const maxExpense = Math.max(1, ...chartPeriods.map((p) => p.expense));
  const svgW = 320;
  const svgH = 64;
  const padX = 26;
  const padY = 8;
  const points = chartPeriods.map((p, idx) => ({
    x: chartPeriods.length === 1 ? svgW / 2 : padX + (idx / (chartPeriods.length - 1)) * (svgW - padX * 2),
    y: padY + (svgH - padY * 2) * (1 - p.expense / maxExpense),
    period: p,
  }));
  const linePath = points
    .map((pt, i) => {
      if (i === 0) return `M ${pt.x} ${pt.y}`;
      const p0 = points[i - 1];
      const cx = (p0.x + pt.x) / 2;
      return `C ${cx} ${p0.y}, ${cx} ${pt.y}, ${pt.x} ${pt.y}`;
    })
    .join(' ');

  return (
    <div className="animate-fade">
      <section aria-label="Ringkasan dan tren pengeluaran per periode gajian" className="pt-8">
        <div className="ak-k">
          Periode {active.fullLabel}
          {active.isActive ? ', berjalan' : ''}
        </div>
        <ThinAmount value={active.expense} size={46} className="mt-2" />
        <div className="ak-readout num-tabular">
          {active.deltaPercent !== null && (
            <span className={active.deltaPercent > 0 ? 'ak-over' : 'ak-ok'} style={{ fontWeight: 600 }}>
              {active.deltaPercent > 0 ? '+' : active.deltaPercent < 0 ? '-' : ''}
              {Math.abs(Math.round(active.deltaPercent))}% vs periode lalu.{' '}
            </span>
          )}
          {domCat ? (
            <>
              Paling banyak ke {domCat.name}, {domCat.sharePercent}% (
              <PrivacyAmount amount={domCat.amount} compact />)
            </>
          ) : (
            'Belum ada pengeluaran tercatat di periode ini'
          )}
        </div>

        <svg viewBox={`0 0 ${svgW} ${svgH}`} className="ak-trend mt-6 block h-16 w-full overflow-visible" aria-hidden="true">
          {linePath && <path d={linePath} />}
          {points.map((pt) => {
            const selected = pt.period.key === active.key;
            return (
              <circle
                key={pt.period.key}
                cx={pt.x}
                cy={pt.y}
                r={selected ? 4 : 2.2}
                fill={selected ? 'var(--accent)' : 'var(--text-muted)'}
              />
            );
          })}
        </svg>

        <div
          className="ak-periods mt-1"
          style={{ gridTemplateColumns: `repeat(${chartPeriods.length}, minmax(0, 1fr))` }}
        >
          {chartPeriods.map((p) => (
            <button
              key={p.key}
              type="button"
              aria-label={`Periode ${p.fullLabel}`}
              aria-pressed={p.key === active.key}
              onClick={() => setFocusedKey(p.key)}
            >
              {p.shortLabel.slice(0, 3)}
              {p.expense > 0 && (
                <small className={state.settings.privacyHidden ? 'privacy-amount is-hidden' : ''}>
                  {formatRupiah(p.expense, true).replace('Rp', '')}
                </small>
              )}
            </button>
          ))}
        </div>
      </section>

      <div className="ak-stats">
        <div>
          <span>Masuk</span>
          <strong>
            <PrivacyAmount amount={active.income} compact />
          </strong>
        </div>
        <div>
          <span>Tabungan</span>
          <strong className="ak-ok num-tabular">{active.savingsRatePercent.toFixed(0)}%</strong>
          <small>
            <PrivacyAmount amount={active.savings} compact />
          </small>
        </div>
        <div>
          <span>Rata-rata</span>
          <strong>
            <PrivacyAmount amount={overview.avgExpensePerPeriod} compact />
          </strong>
          <small>per periode</small>
        </div>
      </div>

      <div className="ak-sec">
        <h2>Catatan audit</h2>
      </div>
      <p className="text-[13.5px] leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
        {active.auditNote}
      </p>

      <div className="ak-sec">
        <h2>Sorotan {overview.periods.length} periode</h2>
      </div>
      <div className="ak-rows">
        <div className="ak-r" style={{ minHeight: 52, padding: '12px 0' }}>
          <span className="ak-t">
            <b style={{ fontWeight: 500 }}>Rata-rata tabungan</b>
          </span>
          <span className="ak-n ak-ok num-tabular">
            {overview.avgSavingsRatePercent.toFixed(1).replace('.', ',')}%
          </span>
        </div>
        {overview.mostFrugalPeriod && (
          <div className="ak-r" style={{ minHeight: 52, padding: '12px 0' }}>
            <span className="ak-t">
              <b style={{ fontWeight: 500 }}>Paling hemat</b>
            </span>
            <span className="ak-n">{overview.mostFrugalPeriod.shortLabel}</span>
          </div>
        )}
        {overview.highestSpendPeriod && (
          <div className="ak-r" style={{ minHeight: 52, padding: '12px 0' }}>
            <span className="ak-t">
              <b style={{ fontWeight: 500 }}>Paling boros</b>
            </span>
            <span className="ak-n">{overview.highestSpendPeriod.shortLabel}</span>
          </div>
        )}
        {overview.dominantCategory && (
          <div className="ak-r" style={{ minHeight: 52, padding: '12px 0' }}>
            <span className="ak-t">
              <b style={{ fontWeight: 500 }}>Pos terbesar</b>
            </span>
            <span className="ak-n">{overview.dominantCategory.name}</span>
          </div>
        )}
      </div>

      {active.topCategories.length > 0 && (
        <section aria-label={`Rincian pos ${active.fullLabel}`}>
          <div className="ak-sec">
            <h2>Rincian pos</h2>
            <span className="num-tabular text-[12.5px]" style={{ color: 'var(--text-muted)' }}>
              {active.txCount} transaksi
            </span>
          </div>
          <p className="ak-readout" style={{ marginTop: 0, marginBottom: 12 }}>
            Garis tegas periode ini, garis redup {prev ? `periode ${prev.shortLabel}` : 'periode lalu'}.
          </p>
          <div className="ak-rows">
            {active.topCategories.map((c) => {
              const pv = prevByCat.get(c.categoryId) ?? 0;
              const delta = prev ? (pv > 0 ? Math.round(((c.amount - pv) / pv) * 100) : null) : null;
              return (
                <div key={c.categoryId} className="ak-r stack">
                  <Dot color={c.color} />
                  <span className="ak-t">
                    <b>{c.name}</b>
                    <span className="num-tabular">
                      <PrivacyAmount amount={c.amount} compact />, {c.sharePercent}%
                      {prev && (
                        <>
                          , lalu <PrivacyAmount amount={pv} compact />
                        </>
                      )}
                    </span>
                  </span>
                  {prev && (
                    <span className={`ak-n ${delta === null ? '' : delta > 0 ? 'ak-over' : 'ak-ok'}`}>
                      <small style={{ color: 'inherit' }}>
                        {delta === null ? 'baru' : `${delta > 0 ? '+' : ''}${delta}%`}
                      </small>
                    </span>
                  )}
                  <Ruas
                    slim
                    pct={(c.amount / catMax) * 100}
                    label={`${c.name} periode ini`}
                  />
                  {prev && (
                    <Ruas slim color="var(--text-muted)" pct={(pv / catMax) * 100} label={`${c.name} periode lalu`} />
                  )}
                </div>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
};
