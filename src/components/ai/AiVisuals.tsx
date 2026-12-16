import React from 'react';
import type { AiVisuals as AiVisualsData } from '../../engine/financeAi';
import { formatRupiah } from '../../engine/date';
import { useAppStore } from '../../store/useAppStore';
import { Ruas } from '../reka-ui/RekaUi';

const TONE_COLOR = {
  good: 'var(--ok)',
  bad: 'var(--over)',
  neutral: 'var(--text-primary)',
} as const;

const NUMERIC = /^[-+]?\s*(rp\s?)?[\d.,]+\s*(%|rb|jt|k)?$/i;

/**
 * Réka's answer as plain figures and hairline rows: key numbers in big thin numerals,
 * a breakdown with slim "ruas" bars, and a small table. No filled cards.
 */
export const AiVisuals: React.FC<{ visuals?: AiVisualsData }> = ({ visuals }) => {
  const { state } = useAppStore();
  if (!visuals) return null;
  const catColor = new Map(state.categories.map((c) => [c.name.toLowerCase(), c.color]));
  const { highlights, breakdown, table } = visuals;
  const total = breakdown ? breakdown.items.reduce((s, i) => s + i.amount, 0) : 0;
  const max = breakdown ? Math.max(...breakdown.items.map((i) => i.amount)) : 0;

  return (
    <div className="space-y-5">
      {highlights && (
        <div className="flex flex-wrap gap-x-8 gap-y-4">
          {highlights.map((h, i) => (
            <div key={i} className="animate-fade min-w-0" style={{ animationDelay: `${i * 60}ms` }}>
              <div className="text-[12px]" style={{ color: 'var(--text-muted)' }}>
                {h.label}
              </div>
              <div
                className="num-tabular mt-0.5 font-display text-[30px] leading-none"
                style={{ color: TONE_COLOR[h.tone], fontWeight: 300, letterSpacing: '-0.02em' }}
              >
                {h.value}
              </div>
            </div>
          ))}
        </div>
      )}

      {breakdown && (
        <div>
          {breakdown.title && (
            <div className="mb-1 text-[12.5px] font-semibold" style={{ color: 'var(--text-muted)' }}>
              {breakdown.title}
            </div>
          )}
          <ul className="border-t" style={{ borderColor: 'var(--line)' }}>
            {breakdown.items.map((it, i) => {
              const color = catColor.get(it.label.toLowerCase()) ?? 'var(--text-muted)';
              const pct = total > 0 ? Math.round((it.amount / total) * 100) : 0;
              return (
                <li key={i} className="border-b py-3" style={{ borderColor: 'var(--line)' }}>
                  <div className="flex items-baseline justify-between gap-3 text-[14px]">
                    <span className="flex min-w-0 items-center gap-2.5 font-semibold">
                      <span
                        className="h-2 w-2 shrink-0 self-center rounded-full"
                        style={{ backgroundColor: `color-mix(in srgb, ${color} 75%, var(--text-muted))` }}
                      />
                      <span className="truncate">{it.label}</span>
                    </span>
                    <span className="num-tabular shrink-0 font-display text-[16px]" style={{ fontWeight: 400 }}>
                      {formatRupiah(it.amount)}
                      <span
                        className="ml-1.5 text-[11.5px] font-semibold"
                        style={{ color: 'var(--text-muted)', fontFamily: 'var(--font-body)' }}
                      >
                        {pct}%
                      </span>
                    </span>
                  </div>
                  <Ruas
                    slim
                    pct={max > 0 ? Math.max(2, (it.amount / max) * 100) : 0}
                    label={`${it.label} ${pct}%`}
                    className="ml-[18px] mt-1.5"
                  />
                </li>
              );
            })}
          </ul>
        </div>
      )}

      {table && (
        <div>
          {table.title && (
            <div className="mb-1 text-[12.5px] font-semibold" style={{ color: 'var(--text-muted)' }}>
              {table.title}
            </div>
          )}
          <div className="overflow-x-auto" data-swipe-ignore="true">
            <table className="w-full border-collapse text-[12.5px]">
              <thead>
                <tr style={{ borderBottom: '1px solid var(--line-2)' }}>
                  {table.columns.map((c, i) => (
                    <th
                      key={i}
                      scope="col"
                      className={`whitespace-nowrap py-2 font-semibold ${i === 0 ? 'pr-3 text-left' : 'pl-3 text-right'}`}
                      style={{ color: 'var(--text-muted)' }}
                    >
                      {c}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {table.rows.map((r, ri) => (
                  <tr key={ri} style={{ borderBottom: '1px solid var(--line)' }}>
                    {r.map((cell, ci) => {
                      const numeric = ci > 0 && NUMERIC.test(cell);
                      const neg = numeric && cell.trim().startsWith('-');
                      const pos = numeric && cell.trim().startsWith('+');
                      return (
                        <td
                          key={ci}
                          className={`whitespace-nowrap py-2.5 ${ci === 0 ? 'pr-3 text-left font-semibold' : 'num-tabular pl-3 text-right'}`}
                          style={{ color: neg ? 'var(--over)' : pos ? 'var(--ok)' : undefined }}
                        >
                          {cell}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
