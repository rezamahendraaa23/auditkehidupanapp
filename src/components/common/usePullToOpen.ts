import { useEffect, useRef } from 'react';

const MAX_PULL = 140;
/** Pull distance (after resistance) past which letting go opens */
const ARM_AT = 78;
const RING_LENGTH = 2 * Math.PI * 15;

/**
 * Pull down from the very top of the page and let go: a pill follows the finger, its
 * ring fills with the distance, and once full, releasing runs `onOpen`. Pushing back
 * up before letting go cancels. Uses touch events because the page's pan-y
 * touch-action cancels pointer events as soon as a vertical drag starts. The pill is
 * moved by writing styles directly, so a pull never re-renders the app.
 */
export function usePullToOpen(enabled: boolean, onOpen: () => void) {
  const pillRef = useRef<HTMLDivElement>(null);
  const ringRef = useRef<SVGCircleElement>(null);
  const labelRef = useRef<HTMLSpanElement>(null);
  const onOpenRef = useRef(onOpen);
  onOpenRef.current = onOpen;

  useEffect(() => {
    if (!enabled) return;
    let s: { x: number; y: number; active: boolean; armed: boolean } | null = null;

    const setLabel = (t: string) => {
      if (labelRef.current && labelRef.current.textContent !== t) labelRef.current.textContent = t;
    };

    const place = (dist: number, animate: boolean) => {
      const pill = pillRef.current;
      if (!pill) return;
      pill.style.transition = animate
        ? 'transform 320ms cubic-bezier(0.22, 1, 0.36, 1), opacity 220ms ease'
        : 'none';
      pill.style.transform = `translate3d(-50%, ${Math.round(dist - 64)}px, 0) scale(${0.86 + Math.min(1, dist / ARM_AT) * 0.14})`;
      pill.style.opacity = String(Math.min(1, dist / 44));
      const ring = ringRef.current;
      if (ring) ring.style.strokeDashoffset = String(RING_LENGTH * (1 - Math.min(1, dist / ARM_AT)));
    };

    const reset = () => {
      place(0, true);
      pillRef.current?.removeAttribute('data-armed');
    };

    // A drag inside a list that is itself scrolled down is that list scrolling back up
    const insideScrolledBox = (target: Element) => {
      for (let el: Element | null = target; el && el !== document.body; el = el.parentElement) {
        if (el.scrollTop > 0) return true;
      }
      return false;
    };

    const blocked = (target: EventTarget | null) =>
      document.body.style.position === 'fixed' ||
      (target instanceof Element &&
        (!!target.closest('[role="dialog"], [role="listbox"], input, textarea, select, [data-pull-ignore="true"]') ||
          insideScrolledBox(target)));

    const onStart = (e: TouchEvent) => {
      s = null;
      if (e.touches.length !== 1 || window.scrollY > 2 || blocked(e.target)) return;
      const t = e.touches[0];
      s = { x: t.clientX, y: t.clientY, active: false, armed: false };
    };

    const onMove = (e: TouchEvent) => {
      if (!s) return;
      const t = e.touches[0];
      const dx = t.clientX - s.x;
      const dy = t.clientY - s.y;
      if (!s.active) {
        if (Math.abs(dx) < 10 && Math.abs(dy) < 10) return;
        if (dy <= 0 || Math.abs(dx) > dy * 0.8 || window.scrollY > 2) {
          s = null;
          return;
        }
        s.active = true;
      }
      const dist = Math.min(MAX_PULL, Math.max(0, dy) * 0.55);
      place(dist, false);
      const armed = dist >= ARM_AT;
      if (armed !== s.armed) {
        s.armed = armed;
        if (armed) pillRef.current?.setAttribute('data-armed', 'true');
        else pillRef.current?.removeAttribute('data-armed');
      }
      setLabel(armed ? 'Lepas, ngobrol sama Kala' : 'Tarik buat panggil Kala');
    };

    const onEnd = () => {
      if (!s) return;
      const open = s.active && s.armed;
      s = null;
      reset();
      if (open) onOpenRef.current();
    };

    // The system took the touch away: that is not the finger letting go
    const onCancel = () => {
      if (!s) return;
      s = null;
      reset();
    };

    window.addEventListener('touchstart', onStart, { passive: true });
    window.addEventListener('touchmove', onMove, { passive: true });
    window.addEventListener('touchend', onEnd, { passive: true });
    window.addEventListener('touchcancel', onCancel, { passive: true });
    return () => {
      window.removeEventListener('touchstart', onStart);
      window.removeEventListener('touchmove', onMove);
      window.removeEventListener('touchend', onEnd);
      window.removeEventListener('touchcancel', onCancel);
    };
  }, [enabled]);

  return { pillRef, ringRef, labelRef, ringLength: RING_LENGTH };
}
