import React, { useEffect, useLayoutEffect, useRef } from 'react';
import { GrainRow } from '../reka-ui/RekaUi';
import './onboarding.css';

/** Pieces of the onboarding screen; the state and the finish paths live in OnboardingFlow. */

const prefersReducedMotion = () =>
  typeof window !== 'undefined' &&
  typeof window.matchMedia === 'function' &&
  window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/* ---------- Réka's lines, picked by what you chose ---------- */
export const paydayLine = (d: number) =>
  d <= 5
    ? 'Awal bulan. Rapi, kayak kalender kantor.'
    : d <= 15
      ? 'Pertengahan bulan. Jarang, tapi elegan.'
      : d <= 24
        ? 'Tanggal tua datang duluan? Tenang, aku bikin nggak kerasa tua.'
        : d <= 28
          ? 'Tanggal 25-an, klasik. Aku jagain sampai gajian berikutnya.'
          : 'Akhir bulan. Kalau bulannya pendek, aku majuin otomatis.';

export const targetLine = (t: number) =>
  t <= 0
    ? 'Nol dulu juga boleh. Nanti kita naikin pelan-pelan.'
    : t <= 10
      ? 'Mulai kecil juga oke, yang penting rutin.'
      : t <= 20
        ? 'Pas. Kayak sambal, nggak kurang nggak kebanyakan.'
        : t <= 35
          ? 'Wah, serius nabung. Aku dukung penuh.'
          : 'Ini mah calon juragan.';

/** "Rp1,5jt" / "Rp500rb" */
export const shortRp = (n: number) =>
  n >= 1e6
    ? `Rp${(n / 1e6).toLocaleString('id-ID', { maximumFractionDigits: 1 })}jt`
    : n >= 1e3
      ? `Rp${Math.round(n / 1e3)}rb`
      : `Rp${Math.round(n).toLocaleString('id-ID')}`;

/* ---------- Réka's two capsule eyes ---------- */
export const RekaEyes: React.FC<{ happy?: boolean; blink?: boolean; className?: string }> = ({
  happy = false,
  blink = false,
  className = '',
}) => (
  <div
    className={`ob-eyes ${happy ? 'is-happy' : ''} ${blink ? 'is-blink' : ''} ${className}`}
    aria-hidden="true"
  >
    <svg viewBox="0 0 100 100">
      <g data-ob-look="" fill="currentColor">
        <rect className="ob-eye" x="27" y="24" width="14" height="38" rx="7" />
        <rect className="ob-eye" x="59" y="24" width="14" height="38" rx="7" />
      </g>
    </svg>
  </div>
);

/** The eyes inside `root` look towards the pointer or finger */
export function lookAt(root: HTMLElement | null, x: number, y: number) {
  if (!root || prefersReducedMotion()) return;
  root.querySelectorAll<SVGGElement>('[data-ob-look]').forEach((g) => {
    const box = g.closest('.ob-eyes');
    if (!box) return;
    const r = box.getBoundingClientRect();
    if (r.width === 0) return;
    const dx = x - (r.left + r.width / 2);
    const dy = y - (r.top + r.height / 2);
    const len = Math.hypot(dx, dy) || 1;
    g.style.transform = `translate(${((dx / len) * 7).toFixed(1)}px, ${((dy / len) * 6).toFixed(1)}px)`;
  });
}

/* ---------- Welcome: the wordmark draws itself, a grain drops onto the É ---------- */
export const Welcome: React.FC = () => (
  <div className="ob-welcome">
    <svg className="ob-wordmark" viewBox="-2 -26 182 80" role="img" aria-label="RÉKA">
      <path className="ob-stroke" pathLength={1} d="M4 48V4H26L34 12V18L26 26H8M22 26L36 48" />
      <path
        className="ob-stroke"
        pathLength={1}
        d="M50 0V48 M60 4H80 M60 24H76 M60 44H80"
        style={{ animationDelay: '0.18s' }}
      />
      <path className="ob-stroke" pathLength={1} d="M94 0V48M128 0L100 24L128 48" style={{ animationDelay: '0.36s' }} />
      <path className="ob-stroke" pathLength={1} d="M136 48L156 2L176 48" style={{ animationDelay: '0.54s' }} />
      <g transform="translate(66 -15)">
        <path className="ob-grain" d="M0 -7 C4 -4 4 4 0 7 C-4 4 -4 -4 0 -7 Z" />
      </g>
    </svg>
    <p className="ob-tagline">Merancang keuangan, mengendalikan kehidupan.</p>
    <div className="ob-hello">
      <RekaEyes blink />
      <p>Halo, aku Réka.</p>
    </div>
  </div>
);

/* ---------- Payday dial: horizontal scroll-snap, the centre one is chosen ---------- */
export const PaydayDial: React.FC<{ value: number; max: number; onChange: (d: number) => void }> = ({
  value,
  max,
  onChange,
}) => {
  const ref = useRef<HTMLDivElement>(null);
  const valueRef = useRef(value);
  valueRef.current = value;

  const centreOf = (b: HTMLElement) => b.offsetLeft + b.offsetWidth / 2;

  // Size and opacity follow the distance from the centre; returns the closest button
  const mark = () => {
    const dl = ref.current;
    if (!dl) return null;
    const mid = dl.scrollLeft + dl.clientWidth / 2;
    let best: HTMLButtonElement | null = null;
    let bd = Infinity;
    dl.querySelectorAll<HTMLButtonElement>('button').forEach((b) => {
      const dd = Math.abs(centreOf(b) - mid);
      b.style.setProperty('--d', Math.min(1, dd / 120).toFixed(2));
      if (dd < bd) {
        bd = dd;
        best = b;
      }
    });
    return best as HTMLButtonElement | null;
  };

  useLayoutEffect(() => {
    const dl = ref.current;
    if (!dl) return;
    const sel = dl.querySelector<HTMLButtonElement>(`[data-day="${valueRef.current}"]`);
    if (sel) dl.scrollLeft = centreOf(sel) - dl.clientWidth / 2;
    mark();
  }, []);

  const onScroll = () => {
    const best = mark();
    const v = Number(best?.dataset.day);
    if (v && v !== valueRef.current) onChange(v);
  };

  return (
    <div ref={ref} className="ob-dial" role="listbox" aria-label="Tanggal gajian" onScroll={onScroll}>
      {Array.from({ length: max }, (_, i) => i + 1).map((d) => (
        <button
          key={d}
          type="button"
          role="option"
          data-day={d}
          aria-selected={d === value}
          aria-label={`Tanggal ${d}`}
          onClick={(e) => {
            const dl = ref.current;
            if (!dl) return;
            dl.scrollTo({
              left: centreOf(e.currentTarget) - dl.clientWidth / 2,
              behavior: prefersReducedMotion() ? 'auto' : 'smooth',
            });
            onChange(d);
          }}
        >
          {d}
        </button>
      ))}
    </div>
  );
};

/**
 * A month (Monday first) with the period from `startDay` to the end of the month shaded and
 * `payDay` (when it falls in this month) marked in the accent.
 */
export const MiniMonth: React.FC<{ year: number; month: number; startDay: number; payDay: number | null }> = ({
  year,
  month,
  startDay,
  payDay,
}) => {
  const days = new Date(year, month + 1, 0).getDate();
  const lead = (new Date(year, month, 1).getDay() + 6) % 7;
  return (
    <>
      <div className="ob-mm-head" aria-hidden="true">
        {['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min'].map((x) => (
          <span key={x}>{x}</span>
        ))}
      </div>
      <div className="ob-mm" aria-hidden="true">
        {Array.from({ length: lead }, (_, i) => (
          <span key={`l${i}`} />
        ))}
        {Array.from({ length: days }, (_, i) => {
          const d = i + 1;
          const inP = d >= startDay;
          const cls = [
            inP ? 'is-in' : '',
            inP && (d === startDay || (lead + i) % 7 === 0) ? 'is-start' : '',
            inP && (d === days || (lead + i) % 7 === 6) ? 'is-end' : '',
            d === payDay ? 'is-pay' : '',
          ].join(' ');
          return (
            <span key={d} className={cls}>
              {d}
            </span>
          );
        })}
      </div>
    </>
  );
};

/* ---------- Savings target: drag across rice grains, one grain = 5% ---------- */
export const GrainSlider: React.FC<{
  value: number;
  max: number;
  onChange: (v: number) => void;
}> = ({ value, max, onChange }) => {
  const total = Math.round(max / 5);
  const down = useRef(false);
  const at = (e: React.PointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width;
    if (x <= 0.01) return 0;
    return Math.min(max, Math.max(5, Math.ceil(x * total) * 5));
  };
  const set = (v: number) => {
    const c = Math.min(max, Math.max(0, v));
    if (c !== value) onChange(c);
  };
  return (
    <div
      className="ob-grain-slider"
      role="slider"
      tabIndex={0}
      aria-label="Target tabungan"
      aria-valuemin={0}
      aria-valuemax={max}
      aria-valuenow={value}
      aria-valuetext={`${value}%`}
      onPointerDown={(e) => {
        down.current = true;
        e.currentTarget.setPointerCapture?.(e.pointerId);
        set(at(e));
      }}
      onPointerMove={(e) => {
        if (down.current) set(at(e));
      }}
      onPointerUp={() => (down.current = false)}
      onPointerCancel={() => (down.current = false)}
      onKeyDown={(e) => {
        const step = Math.round(value / 5) * 5;
        if (e.key === 'ArrowRight' || e.key === 'ArrowUp') {
          e.preventDefault();
          set(step + 5 > value ? step + 5 : step + 10);
        } else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') {
          e.preventDefault();
          set(step - 5 < value ? step - 5 : step - 10);
        } else if (e.key === 'Home') {
          e.preventDefault();
          set(0);
        } else if (e.key === 'End') {
          e.preventDefault();
          set(max);
        }
      }}
    >
      <GrainRow filled={Math.floor(value / 5)} total={total} label={`${value}%`} />
    </div>
  );
};

/* ---------- Backup option with a check that draws itself ---------- */
export const DrawnCheck: React.FC = () => (
  <span className="ob-check" aria-hidden="true">
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="m6 12.5 4 4 8-9" pathLength={20} />
    </svg>
  </span>
);

export const ChevronLeft: React.FC = () => (
  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="m14.5 6-6 6 6 6" />
  </svg>
);

/* ---------- A rain of gold rice grains, once (about 2.5 s), then it stops ---------- */
export const GrainRain: React.FC = () => {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const cv = ref.current;
    if (!cv || prefersReducedMotion()) return;
    const ctx = cv.getContext('2d');
    if (!ctx) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = (cv.width = Math.round(cv.clientWidth * dpr));
    const h = (cv.height = Math.round(cv.clientHeight * dpr));
    const gold = getComputedStyle(document.documentElement).getPropertyValue('--accent').trim() || '#C9B37E';
    const parts = Array.from({ length: 70 }, () => ({
      x: Math.random() * w,
      y: -Math.random() * h * 0.5,
      vy: (2 + Math.random() * 3) * dpr * 0.5,
      vx: (Math.random() - 0.5) * 1.2 * dpr * 0.5,
      r: Math.random() * Math.PI,
      vr: (Math.random() - 0.5) * 0.1,
      s: (0.8 + Math.random() * 0.7) * dpr * 0.5,
    }));
    let raf = 0;
    let t0 = 0;
    const frame = (t: number) => {
      if (!t0) t0 = t;
      ctx.clearRect(0, 0, w, h);
      if (t - t0 > 2500) return;
      ctx.fillStyle = gold;
      parts.forEach((p) => {
        p.vy += 0.12 * dpr * 0.5;
        p.y += p.vy;
        p.x += p.vx;
        p.r += p.vr;
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.r);
        ctx.scale(p.s, p.s);
        ctx.beginPath();
        ctx.ellipse(0, 0, 5, 11, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      });
      raf = requestAnimationFrame(frame);
    };
    const start = window.setTimeout(() => (raf = requestAnimationFrame(frame)), 250);
    return () => {
      window.clearTimeout(start);
      cancelAnimationFrame(raf);
    };
  }, []);
  return <canvas ref={ref} className="ob-rain" aria-hidden="true" />;
};
