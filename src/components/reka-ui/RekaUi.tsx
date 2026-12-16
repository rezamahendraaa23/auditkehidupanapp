import React, { useEffect, useLayoutEffect, useRef } from 'react';

/**
 * Shared pieces of the "mewah minimal" look (v2.0). Every screen uses these so the app speaks
 * one visual language: grain separators, hairline "ruas" progress, rows of rice grains.
 * Styles live in index.css under "RÉKA UI".
 */

const DIGITS = '0123456789';
const fmt = (n: number) => Math.round(Math.abs(Number.isFinite(n) ? n : 0)).toLocaleString('id-ID');

/**
 * A rupiah amount whose thousands separators are small gold grains of rice.
 * With `roll`, digits that change roll like an odometer. With `rollOnMount` the digits also
 * roll up from 0 when the screen opens, one column after another (the hero balance only).
 * It moves columns with transform alone, so it stays cheap on slow phones.
 */
export const GrainAmount: React.FC<{
  value: number;
  prefix?: string;
  roll?: boolean;
  rollOnMount?: boolean;
  className?: string;
  style?: React.CSSProperties;
}> = ({ value, prefix = 'Rp', roll = false, rollOnMount = false, className = '', style }) => {
  const text = fmt(value);
  const sign = value < 0 ? '-' : '';
  const prevRef = useRef<string | null>(null);
  const boxRef = useRef<HTMLSpanElement>(null);

  // Before paint: put changed columns at their old digit, then let them roll to the new one
  useLayoutEffect(() => {
    const prev = prevRef.current;
    prevRef.current = text;
    const box = boxRef.current;
    const first = prev === null;
    if (!(roll || rollOnMount) || !box || prev === text) return;
    if (first && !rollOnMount) return;
    if (!first && !roll) return;
    const cols = Array.from(box.querySelectorAll<HTMLSpanElement>('[data-to]'));
    const prevDigits = first ? '0'.repeat(cols.length) : prev.replace(/\D/g, '');
    if (prevDigits.length !== cols.length) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    cols.forEach((c, i) => {
      const from = Number(prevDigits[i]);
      if (from === Number(c.dataset.to)) return;
      c.style.transition = 'none';
      c.style.transform = `translateY(${-from}em)`;
    });
    void box.offsetHeight;
    requestAnimationFrame(() => {
      cols.forEach((c, i) => {
        c.style.transition = '';
        c.style.transitionDelay = first ? `${i * 70}ms` : '';
        c.style.transform = `translateY(${-Number(c.dataset.to)}em)`;
      });
    });
  }, [text, roll, rollOnMount]);

  return (
    <span className={`reka-amount ${className}`} style={style}>
      <span className="sr-only">{`${sign}${prefix}${text}`}</span>
      <span aria-hidden="true" className="reka-amount-in">
        {prefix && <small className="reka-amount-prefix">{sign}{prefix}</small>}
        <span ref={boxRef} className="reka-odo">
          {Array.from(text).map((ch, i) =>
            /\d/.test(ch) ? (
              roll || rollOnMount ? (
                <span key={i} className="reka-odo-d">
                  <span data-to={ch} style={{ transform: `translateY(${-Number(ch)}em)` }}>
                    {Array.from(DIGITS).map((d) => (
                      <i key={d}>{d}</i>
                    ))}
                  </span>
                </span>
              ) : (
                <span key={i}>{ch}</span>
              )
            ) : (
              <span key={i} className="reka-grain-sep" />
            )
          )}
        </span>
      </span>
    </span>
  );
};

export type RuasTone = 'ink' | 'ok' | 'warn' | 'over' | 'muted';

/**
 * Hairline progress with bamboo "ruas" breaks every quarter. `tick` marks a point on the line
 * (for example today) in the accent colour. `color` overrides the tone (category colours).
 */
export const Ruas: React.FC<{
  pct: number;
  tone?: RuasTone;
  color?: string;
  tick?: number | null;
  slim?: boolean;
  label?: string;
  className?: string;
}> = ({ pct, tone = 'ink', color, tick = null, slim = false, label, className = '' }) => {
  const fillRef = useRef<HTMLElement>(null);
  const w = Math.max(0, Math.min(100, pct));
  // Grows in once on mount; later changes follow with the CSS transition
  useEffect(() => {
    const el = fillRef.current;
    if (!el) return;
    const id = requestAnimationFrame(() => (el.style.width = `${w}%`));
    return () => cancelAnimationFrame(id);
  }, [w]);
  return (
    <div
      className={`reka-ruas reka-ruas-${tone} ${slim ? 'is-slim' : ''} ${className}`}
      role="img"
      aria-label={label ?? `${Math.round(pct)}%`}
    >
      <b ref={fillRef} style={color ? { background: color } : undefined} />
      <i style={{ left: '25%' }} />
      <i style={{ left: '50%' }} />
      <i style={{ left: '75%' }} />
      {tick != null && <em style={{ left: `${Math.max(0, Math.min(100, tick))}%` }} />}
    </div>
  );
};

/** A row of rice grains: `filled` of `total` are gold. Used for savings (one grain = 5%). */
export const GrainRow: React.FC<{ filled: number; total?: number; label?: string; className?: string }> = ({
  filled,
  total = 20,
  label,
  className = '',
}) => (
  <div className={`reka-grains ${className}`} role="img" aria-label={label ?? `${filled} dari ${total}`}>
    {Array.from({ length: total }, (_, i) => (
      <i key={i} className={i < filled ? 'on' : ''} style={{ ['--i' as string]: i } as React.CSSProperties} />
    ))}
  </div>
);
