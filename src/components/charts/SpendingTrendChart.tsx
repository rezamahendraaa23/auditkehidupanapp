import React from 'react';
import type { PeriodSummary } from '../../types/finance';
import {
  buildCumulativeComparisonCurve,
  computeSameWindowDelta,
} from '../../engine/analytics';
import { formatShortDateId } from '../../engine/date';
import { PrivacyAmount } from '../common/PrivacyAmount';
import { AppIcon } from '../icons/Icons';

interface SpendingTrendChartProps {
  current: PeriodSummary;
  previous: PeriodSummary | null;
}

export const SpendingTrendChart: React.FC<SpendingTrendChartProps> = ({
  current,
  previous,
}) => {
  const points = buildCumulativeComparisonCurve(current, previous);
  const cmp = computeSameWindowDelta(current, previous);

  const maxY = Math.max(
    1,
    ...points.map((p) => Math.max(p.currentCumulative ?? 0, p.previousCumulative ?? 0))
  );

  const width = 340;
  const height = 112;
  const padTop = 14;
  const usableH = height - padTop;

  const toX = (idx: number) =>
    points.length <= 1 ? 0 : (idx / (points.length - 1)) * width;
  const toY = (val: number) => padTop + usableH - (val / maxY) * usableH;

  const currentPts = points
    .map((p, idx) =>
      p.currentCumulative !== null ? { x: toX(idx), y: toY(p.currentCumulative) } : null
    )
    .filter((v): v is { x: number; y: number } => v !== null);

  const prevPts = points
    .map((p, idx) =>
      p.previousCumulative !== null ? { x: toX(idx), y: toY(p.previousCumulative) } : null
    )
    .filter((v): v is { x: number; y: number } => v !== null);

  const buildLinePath = (pts: Array<{ x: number; y: number }>) => {
    if (pts.length === 0) return '';
    return pts
      .map((pt, i) => `${i === 0 ? 'M' : 'L'}${pt.x.toFixed(1)},${pt.y.toFixed(1)}`)
      .join(' ');
  };

  const buildAreaPath = (pts: Array<{ x: number; y: number }>) => {
    if (pts.length === 0) return '';
    const line = buildLinePath(pts);
    const last = pts[pts.length - 1];
    const first = pts[0];
    return `${line} L${last.x.toFixed(1)},${height} L${first.x.toFixed(1)},${height} Z`;
  };

  const isDown = cmp.deltaPercent !== null && cmp.deltaPercent <= 0;
  const currMonthTag = formatShortDateId(current.period.startDate).split(' ')[1] ?? 'Kini';
  const prevMonthTag = previous
    ? formatShortDateId(previous.period.startDate).split(' ')[1] ?? 'Lalu'
    : '';

  return (
    <article
      className="overflow-hidden rounded-[24px] border shadow-md"
      style={{
        background: 'var(--card-trend-bg)',
        borderColor: 'var(--border-subtle)',
        boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.07)',
      }}
    >
      <div className="px-4 pt-4">
        <div className="flex items-center gap-2.5">
          <h2 className="text-[13px] font-semibold" style={{ color: 'var(--text-secondary)' }}>
            Tren
          </h2>
          {cmp.deltaPercent !== null && previous ? (
            <span
              className="inline-flex items-center gap-1 text-xs font-semibold"
              style={{
                color: isDown ? 'var(--safe-fg)' : 'var(--danger-fg)',
              }}
            >
              <AppIcon name={isDown ? 'trend-down' : 'trend-up'} size={13} />
              <span className="num-tabular">
                {Math.abs(cmp.deltaPercent).toFixed(1).replace('.', ',')}% vs {prevMonthTag}
              </span>
            </span>
          ) : (
            <span className="text-xs" style={{ color: 'var(--text-muted)' }}>
              Periode pertama
            </span>
          )}
        </div>

        <div className="mt-1 text-[30px] font-bold leading-tight">
          <PrivacyAmount amount={current.totalExpense} compact />
        </div>
      </div>

      {/* Edge-to-edge full-bleed area chart flush with bottom rounded corners (Reference 4) */}
      <div className="relative mt-2">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          preserveAspectRatio="none"
          className="block h-[112px] w-full"
          role="img"
          aria-label="Grafik tren kumulatif pengeluaran periode ini dibanding periode lalu"
        >
          <defs>
            <linearGradient id="trendPrevFill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--card-trend-prev)" stopOpacity="0.88" />
              <stop offset="100%" stopColor="var(--card-trend-prev)" stopOpacity="0.35" />
            </linearGradient>
            <linearGradient id="trendCurrFill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--card-trend-accent)" stopOpacity="0.95" />
              <stop offset="100%" stopColor="var(--card-trend-accent)" stopOpacity="0.52" />
            </linearGradient>
          </defs>

          {prevPts.length > 0 && (
            <>
              <path d={buildAreaPath(prevPts)} fill="url(#trendPrevFill)" />
              <path
                d={buildLinePath(prevPts)}
                fill="none"
                stroke="var(--card-trend-accent)"
                strokeOpacity="0.7"
                strokeWidth="1.6"
                strokeDasharray="4 4"
              />
            </>
          )}

          {currentPts.length > 0 && (
            <>
              <path d={buildAreaPath(currentPts)} fill="url(#trendCurrFill)" />
              <path
                d={buildLinePath(currentPts)}
                fill="none"
                stroke="#F7A8CD"
                strokeWidth="2.4"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </>
          )}
        </svg>

        {/* Inline chart labels matching Reference 4 */}
        <div className="pointer-events-none absolute inset-x-4 bottom-2.5 flex items-center justify-between text-[11px] font-bold">
          <span className="rounded-md bg-black/35 px-2 py-0.5 text-white backdrop-blur-xs">
            {currMonthTag} (kini)
          </span>
          {previous && (
            <span className="rounded-md bg-black/35 px-2 py-0.5 text-white/90">
              {prevMonthTag}
            </span>
          )}
        </div>
      </div>
    </article>
  );
};
