import { useEffect, useRef, useState } from 'react';

function prefersReducedMotion(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

/**
 * Eases a number from its previous value to `target` (ease-out, ~600 ms) so totals
 * roll into place instead of jumping. Returns the target as is when motion is reduced.
 */
export function useCountUp(target: number, enabled = true, durationMs = 600): number {
  const [shown, setShown] = useState(enabled && !prefersReducedMotion() ? 0 : target);
  const fromRef = useRef(shown);

  useEffect(() => {
    if (!enabled || prefersReducedMotion()) {
      fromRef.current = target;
      setShown(target);
      return;
    }
    const from = fromRef.current;
    if (from === target) return;
    let raf = 0;
    let start = 0;
    const step = (now: number) => {
      if (!start) start = now;
      const t = Math.min(1, (now - start) / durationMs);
      const eased = 1 - Math.pow(1 - t, 3);
      const value = Math.round(from + (target - from) * eased);
      fromRef.current = value;
      setShown(value);
      if (t < 1) raf = requestAnimationFrame(step);
    };
    // Wait for the tab slide (280 ms) to finish so the two animations don't share frames
    const delay = window.setTimeout(() => {
      raf = requestAnimationFrame(step);
    }, 260);
    return () => {
      window.clearTimeout(delay);
      cancelAnimationFrame(raf);
    };
  }, [target, enabled, durationMs]);

  return shown;
}
