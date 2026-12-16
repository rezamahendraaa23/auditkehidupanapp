import React, { useRef } from 'react';
import type { PeriodSummary } from '../../types/finance';
import {
  buildCumulativeComparisonCurve,
  computeSameWindowDelta,
} from '../../engine/analytics';
import { formatRupiah, formatShortDateId } from '../../engine/date';
import { PrivacyAmount } from '../common/PrivacyAmount';
import { useAppStore } from '../../store/useAppStore';

interface SpendingTrendChartProps {
  current: PeriodSummary;
  previous: PeriodSummary | null;
}

const W = 346;
const H = 150;

/**
 * Cumulative spending as one thin ink line, the last period dashed behind it.
 * Press and slide on the chart to read a day; the readout is written straight to the DOM.
 */
export const SpendingTrendChart: React.FC<SpendingTrendChartProps> = ({ current, previous }) => {
  const { state } = useAppStore();
  const hidden = state.settings.privacyHidden;
  const points = buildCumulativeComparisonCurve(current, previous);
  const cmp = computeSameWindowDelta(current, previous);

  const scrubRef = useRef<SVGGElement>(null);
  const readoutRef = useRef<HTMLDivElement>(null);
  const restText = 'Geser di grafik buat lihat per hari';

  const n = Math.max(2, points.length);
  const maxY =
    Math.max(1, ...points.map((p) => Math.max(p.currentCumulative ?? 0, p.previousCumulative ?? 0))) * 1.1;
  const x = (i: number) => (i / (n - 1)) * W;
  const y = (v: number) => H - 4 - (v / maxY) * (H - 12);

  const cur = points
    .map((p, i) => (p.currentCumulative !== null ? { i, v: p.currentCumulative } : null))
    .filter((v): v is { i: number; v: number } => v !== null);
  const prev = points
    .map((p, i) => (p.previousCumulative !== null ? { i, v: p.previousCumulative } : null))
    .filter((v): v is { i: number; v: number } => v !== null);
  const path = (pts: Array<{ i: number; v: number }>) =>
    pts.map((p, k) => `${k ? 'L' : 'M'}${x(p.i).toFixed(1)} ${y(p.v).toFixed(1)}`).join(' ');
  const curD = path(cur);
  const last = cur[cur.length - 1];

  const isUp = cmp.deltaPercent !== null && cmp.deltaPercent > 0;

  const move = (clientX: number, svg: SVGSVGElement) => {
    if (cur.length === 0) return;
    const r = svg.getBoundingClientRect();
    const raw = Math.round(((clientX - r.left) / Math.max(1, r.width)) * (n - 1));
    const i = Math.max(0, Math.min(last.i, raw));
    const p = points[i];
    const g = scrubRef.current;
    if (g) {
      g.style.opacity = '1';
      g.style.transform = `translate(${x(i).toFixed(1)}px, 0)`;
      const dot = g.lastElementChild as SVGCircleElement | null;
      dot?.setAttribute('cy', y(p.currentCumulative ?? 0).toFixed(1));
    }
    const out = readoutRef.current;
    if (out) {
      const blur = hidden ? ' class="privacy-amount is-hidden"' : '';
      const prevPart =
        p.previousCumulative !== null
          ? `, periode lalu <span${blur}>${formatRupiah(p.previousCumulative, true)}</span>`
          : '';
      out.innerHTML = `Sampai ${formatShortDateId(p.date)} <b><span${blur}>${formatRupiah(
        p.currentCumulative ?? 0,
        true
      )}</span></b>${prevPart}`;
    }
  };
  const leave = () => {
    if (scrubRef.current) scrubRef.current.style.opacity = '0';
    if (readoutRef.current) readoutRef.current.textContent = restText;
  };

  return (
    <section aria-label="Tren pengeluaran">
      <div className="rk-sec">
        <h2>Tren keluar</h2>
        <span className="rk-k">{previous ? 'vs periode lalu' : 'Periode pertama'}</span>
      </div>
      <div className="rk-big2">
        <PrivacyAmount amount={current.totalExpense} compact />
        {cmp.deltaPercent !== null && previous && (
          <span className={`rk-delta ${isUp ? 'st-over' : 'st-ok'}`}>
            {isUp ? '+' : ''}
            {cmp.deltaPercent.toFixed(0)}%
          </span>
        )}
      </div>
      <div ref={readoutRef} className="rk-readout">
        {restText}
      </div>
      <svg
        className="rk-chart"
        viewBox={`0 0 ${W} ${H}`}
        preserveAspectRatio="none"
        role="img"
        aria-label="Grafik tren kumulatif pengeluaran periode ini dibanding periode lalu"
        data-swipe-ignore="true"
        data-pull-ignore="true"
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          move(e.clientX, e.currentTarget);
        }}
        onPointerMove={(e) => {
          if (e.pointerType === 'mouse' || e.buttons) move(e.clientX, e.currentTarget);
        }}
        onPointerLeave={leave}
        onPointerCancel={leave}
      >
        <defs>
          <linearGradient id="rkTrendFade" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="var(--ink)" stopOpacity="0.1" />
            <stop offset="1" stopColor="var(--ink)" stopOpacity="0" />
          </linearGradient>
        </defs>
        <line x1="0" x2={W} y1={H - 4} y2={H - 4} stroke="var(--line)" />
        {prev.length > 0 && (
          <path
            d={path(prev)}
            fill="none"
            stroke="var(--text-muted)"
            strokeWidth="1.2"
            strokeDasharray="2 4"
            strokeLinecap="round"
            vectorEffect="non-scaling-stroke"
          />
        )}
        {cur.length > 0 && (
          <g className="rk-cur">
            <path
              d={`${curD} L${x(last.i).toFixed(1)} ${H - 4} L0 ${H - 4} Z`}
              fill="url(#rkTrendFade)"
            />
            <path
              d={curD}
              fill="none"
              stroke="var(--ink)"
              strokeWidth="1.6"
              strokeLinejoin="round"
              strokeLinecap="round"
              vectorEffect="non-scaling-stroke"
            />
            <circle cx={x(last.i)} cy={y(last.v)} r="3.5" fill="var(--accent)" />
          </g>
        )}
        <g ref={scrubRef} style={{ opacity: 0 }}>
          <line x1="0" x2="0" y1="0" y2={H - 4} stroke="var(--line-2)" vectorEffect="non-scaling-stroke" />
          <circle cx="0" r="4" fill="var(--bg-canvas)" stroke="var(--ink)" strokeWidth="1.6" />
        </g>
      </svg>
      <div className="rk-axis">
        <span>{formatShortDateId(current.period.startDate)}</span>
        <span>{formatShortDateId(current.period.endDate)}</span>
      </div>
    </section>
  );
};
