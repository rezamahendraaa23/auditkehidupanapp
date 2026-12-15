import React, { useEffect, useRef } from 'react';
import type { AiVisuals as AiVisualsData } from '../../engine/financeAi';
import { formatRupiah } from '../../engine/date';
import { useAppStore } from '../../store/useAppStore';

const TONE_COLOR = {
  good: 'var(--safe-fg)',
  bad: 'var(--danger-fg)',
  neutral: 'var(--text-primary)',
} as const;

const NUMERIC = /^[-+]?\s*(rp\s?)?[\d.,]+\s*(%|rb|jt|k)?$/i;

/** Kala's answer as cards: key numbers, a bar breakdown, and a small table */
export const AiVisuals: React.FC<{ visuals?: AiVisualsData }> = ({ visuals }) => {
  const { state } = useAppStore();
  if (!visuals) return null;
  const catColor = new Map(state.categories.map((c) => [c.name.toLowerCase(), c.color]));
  const { highlights, breakdown, table } = visuals;
  const total = breakdown ? breakdown.items.reduce((s, i) => s + i.amount, 0) : 0;
  const max = breakdown ? Math.max(...breakdown.items.map((i) => i.amount)) : 0;

  return (
    <div className="space-y-2.5">
      {highlights && (
        <div className={`grid gap-2 ${highlights.length === 1 ? 'grid-cols-1' : 'grid-cols-2'}`}>
          {highlights.map((h, i) => (
            <div
              key={i}
              className="animate-pop rounded-2xl border px-3 py-2.5"
              style={{
                backgroundColor: 'var(--bg-canvas)',
                borderColor: 'var(--border-subtle)',
                animationDelay: `${i * 60}ms`,
                transformOrigin: 'center',
              }}
            >
              <div className="text-[11px] font-semibold" style={{ color: 'var(--text-muted)' }}>
                {h.label}
              </div>
              <div className="num-tabular mt-0.5 font-display text-[18px] font-bold leading-tight" style={{ color: TONE_COLOR[h.tone] }}>
                {h.value}
              </div>
            </div>
          ))}
        </div>
      )}

      {breakdown && (
        <div className="rounded-2xl border px-3 py-3" style={{ backgroundColor: 'var(--bg-canvas)', borderColor: 'var(--border-subtle)' }}>
          {breakdown.title && <div className="mb-2 text-[12.5px] font-bold">{breakdown.title}</div>}
          <ul className="space-y-2.5">
            {breakdown.items.map((it, i) => {
              const color = catColor.get(it.label.toLowerCase()) ?? 'var(--info-fg)';
              const pct = total > 0 ? Math.round((it.amount / total) * 100) : 0;
              return (
                <li key={i}>
                  <div className="flex items-baseline justify-between gap-2 text-[13px]">
                    <span className="flex min-w-0 items-center gap-1.5 font-semibold">
                      <span className="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: color }} />
                      <span className="truncate">{it.label}</span>
                    </span>
                    <span className="num-tabular shrink-0 font-bold">
                      {formatRupiah(it.amount)}
                      <span className="ml-1.5 text-[11px] font-semibold" style={{ color: 'var(--text-muted)' }}>
                        {pct}%
                      </span>
                    </span>
                  </div>
                  <div className="mt-1 h-1.5 overflow-hidden rounded-full" style={{ backgroundColor: 'var(--bg-surface-2)' }}>
                    <div
                      className="ai-bar-grow h-full rounded-full"
                      style={{
                        width: `${Math.max(3, (it.amount / max) * 100)}%`,
                        backgroundColor: color,
                        animationDelay: `${i * 70}ms`,
                      }}
                    />
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      )}

      {table && (
        <div className="overflow-hidden rounded-2xl border" style={{ backgroundColor: 'var(--bg-canvas)', borderColor: 'var(--border-subtle)' }}>
          {table.title && <div className="px-3 pt-2.5 text-[12.5px] font-bold">{table.title}</div>}
          <div className="overflow-x-auto" data-swipe-ignore="true">
            <table className="w-full border-collapse text-[12.5px]">
              <thead>
                <tr>
                  {table.columns.map((c, i) => (
                    <th
                      key={i}
                      scope="col"
                      className={`whitespace-nowrap px-3 py-2 font-semibold ${i === 0 ? 'text-left' : 'text-right'}`}
                      style={{ color: 'var(--text-muted)' }}
                    >
                      {c}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {table.rows.map((r, ri) => (
                  <tr key={ri} style={{ borderTop: '1px solid var(--border-subtle)' }}>
                    {r.map((cell, ci) => {
                      const numeric = ci > 0 && NUMERIC.test(cell);
                      const neg = numeric && cell.trim().startsWith('-');
                      const pos = numeric && cell.trim().startsWith('+');
                      return (
                        <td
                          key={ci}
                          className={`whitespace-nowrap px-3 py-2 ${ci === 0 ? 'text-left font-semibold' : 'num-tabular text-right'}`}
                          style={{ color: neg ? 'var(--danger-fg)' : pos ? 'var(--safe-fg)' : undefined }}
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

/**
 * Bars that move with the voice. Reads the live level every frame and writes heights
 * straight to the bars, so talking never re-renders React.
 */
export const VoiceWave: React.FC<{ levelRef: React.MutableRefObject<number>; bars?: number; className?: string }> = ({
  levelRef,
  bars = 28,
  className = '',
}) => {
  const wrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const wrap = wrapRef.current;
    if (!wrap) return;
    const els = Array.from(wrap.children) as HTMLElement[];
    const history = new Array(els.length).fill(0);
    let raf = 0;
    let t = 0;
    const tick = () => {
      t += 1;
      // A new sample enters in the middle every other frame and spreads outwards
      if (t % 2 === 0) {
        const mid = Math.floor(history.length / 2);
        for (let i = 0; i < mid; i++) history[i] = history[i + 1];
        for (let i = history.length - 1; i > mid; i--) history[i] = history[i - 1];
        const lvl = levelRef.current;
        history[mid] = lvl * (0.75 + Math.random() * 0.5);
      }
      for (let i = 0; i < els.length; i++) {
        const idle = 0.12 + 0.06 * Math.sin(t / 9 + i * 0.7);
        const h = Math.min(1, Math.max(idle, history[i]));
        els[i].style.transform = `scaleY(${h.toFixed(3)})`;
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [levelRef]);

  return (
    <div ref={wrapRef} className={`flex h-9 items-center justify-center gap-[3px] ${className}`} aria-hidden="true">
      {Array.from({ length: bars }, (_, i) => (
        <span
          key={i}
          className="block h-full w-[3px] rounded-full"
          style={{
            background: 'linear-gradient(180deg, #B7BEFF, #D9609C)',
            transform: 'scaleY(0.12)',
            willChange: 'transform',
          }}
        />
      ))}
    </div>
  );
};
