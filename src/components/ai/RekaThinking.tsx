import React, { useEffect, useRef, useState } from 'react';

/** Short money tips shown, quietly, while Réka works */
export const REKA_WAIT_LINES = [
  'Bayar diri sendiri dulu: sisihkan tabungan pas gajian, bukan nunggu sisa.',
  'Dana darurat idealnya 3-6 kali pengeluaran bulanan.',
  'Kopi 25rb tiap hari = Rp750rb sebulan. Cuma info ya.',
  'Belanja pas lapar itu musuh dompet.',
  'Tunggu 24 jam sebelum beli barang non-darurat.',
  'Tagihan rutin paling enak dibayar di awal gajian.',
  'Parkir 2rb kalau sebulan bisa jadi semangkuk bakso.',
  'Cicilan 0% tetap cicilan. Hitung dulu sisa per bulannya.',
];

/** How many hairline bars the voice row has */
const BAR_COUNT = 14;
const BARS = Array.from({ length: BAR_COUNT }, (_, i) => i);

/**
 * A row of thin voice-level bars: they rise with the voice while listening, ripple gently
 * while thinking, and rest otherwise. Heights are written straight to the bars as a
 * transform each frame, so speaking never re-renders React.
 */
export const RekaDots: React.FC<{
  mode: 'listening' | 'thinking' | 'idle';
  levelRef?: React.MutableRefObject<number>;
  size?: number;
  align?: 'start' | 'center';
}> = ({ mode, levelRef, size = 12, align = 'start' }) => {
  const wrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const dots = Array.from(wrapRef.current?.children ?? []) as HTMLElement[];
    if (!dots.length) return;
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (reduce || mode === 'idle') {
      dots.forEach((d) => (d.style.transform = 'scaleY(1)'));
      return;
    }
    const smooth = dots.map(() => 0);
    let raf = 0;
    const started = performance.now();
    const tick = (now: number) => {
      const t = (now - started) / 1000;
      dots.forEach((d, i) => {
        let target = 0;
        if (mode === 'listening') {
          // Each bar reacts a little differently so the row feels alive, not mechanical
          const lvl = levelRef?.current ?? 0;
          target = lvl * (0.55 + 0.45 * Math.abs(Math.sin(t * 7 + i * 0.7)));
        } else if (mode === 'thinking') {
          target = 0.3 * Math.max(0, Math.sin(t * 4 - i * 0.45));
        }
        smooth[i] += (target - smooth[i]) * 0.25;
        const h = 1 + smooth[i] * 5;
        d.style.transform = `scaleY(${h.toFixed(3)})`;
      });
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [mode, levelRef]);

  const barH = Math.max(3, Math.round(size / 3));
  return (
    <div
      ref={wrapRef}
      className={`flex items-center ${align === 'center' ? 'justify-center' : 'justify-start'}`}
      style={{ gap: 3, height: barH * 6.5 }}
      aria-hidden="true"
    >
      {BARS.map((i) => (
        <span
          key={i}
          className="block rounded-full"
          style={{
            width: 3,
            height: barH,
            backgroundColor: 'var(--text-secondary)',
            willChange: 'transform',
            transition: 'opacity 300ms ease',
            opacity: mode === 'idle' ? 0.45 : 1,
          }}
        />
      ))}
    </div>
  );
};

/**
 * A 1.5px champagne line along the panel's bottom edge: dim at rest, brightening with the
 * voice, steady while thinking.
 */
export const RekaEdgeGlow: React.FC<{
  mode: 'listening' | 'thinking' | 'idle';
  levelRef?: React.MutableRefObject<number>;
}> = ({ mode, levelRef }) => {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    let raf = 0;
    let smooth = 0;
    const tick = () => {
      const target = mode === 'listening' ? 0.35 + (levelRef?.current ?? 0) * 0.65 : mode === 'thinking' ? 0.55 : 0;
      smooth += (target - smooth) * 0.12;
      el.style.opacity = smooth.toFixed(3);
      // Nothing left to animate at rest
      if (mode === 'idle' && smooth < 0.005) {
        el.style.opacity = '0';
        return;
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [mode, levelRef]);
  return (
    <div
      ref={ref}
      className="reka-edge-glow"
      data-mode={mode}
      aria-hidden="true"
      style={{
        left: 30,
        right: 30,
        height: 1.5,
        borderRadius: 1,
        background: 'linear-gradient(90deg, transparent, var(--accent), transparent)',
        boxShadow: 'none',
        animation: 'none',
      }}
    />
  );
};

/** Thinking: the bars ripple, plus one quiet line that changes every few seconds */
export const RekaThinking: React.FC = () => {
  const [i, setI] = useState(() => Math.floor(Math.random() * REKA_WAIT_LINES.length));
  useEffect(() => {
    const t = window.setInterval(() => setI((n) => (n + 1) % REKA_WAIT_LINES.length), 5000);
    return () => window.clearInterval(t);
  }, []);
  return (
    <div className="mt-1 px-[22px]">
      <RekaDots mode="thinking" />
      <p key={i} className="animate-fade mt-3 text-[13px] leading-relaxed" style={{ color: 'var(--text-muted)' }}>
        {REKA_WAIT_LINES[i]}
      </p>
    </div>
  );
};

/** One quiet tip under the typing dots in the full chat */
export const RekaWaitLine: React.FC = () => {
  const [i, setI] = useState(() => Math.floor(Math.random() * REKA_WAIT_LINES.length));
  useEffect(() => {
    const t = window.setInterval(() => setI((n) => (n + 1) % REKA_WAIT_LINES.length), 5000);
    return () => window.clearInterval(t);
  }, []);
  return (
    <span key={i} className="animate-fade mt-1 block text-[12.5px] leading-snug" style={{ color: 'var(--text-muted)' }}>
      {REKA_WAIT_LINES[i]}
    </span>
  );
};
