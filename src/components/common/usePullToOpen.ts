import { useEffect, useRef } from 'react';

const MAX_PULL = 150;
/** Pull distance (after resistance) at which holding starts to count */
const ARM_AT = 92;
const HOLD_MS = 420;
const RING_LENGTH = 2 * Math.PI * 15;

/**
 * Pull down from the very top of the page and hold: a pill slides in under the finger,
 * its ring fills while held past the mark, and when full `onOpen` runs.
 * Letting go early (or scrolling sideways) puts it away. Uses touch events because the
 * page's pan-y touch-action cancels pointer events as soon as a vertical drag starts.
 * The pill is moved by writing styles directly, so a pull never re-renders the app.
 */
export function usePullToOpen(enabled: boolean, onOpen: () => void) {
  const pillRef = useRef<HTMLDivElement>(null);
  const ringRef = useRef<SVGCircleElement>(null);
  const labelRef = useRef<HTMLSpanElement>(null);
  const onOpenRef = useRef(onOpen);
  onOpenRef.current = onOpen;

  useEffect(() => {
    if (!enabled) return;
    let s: {
      x: number;
      y: number;
      active: boolean;
      armed: boolean;
      done: boolean;
      timer: number;
    } | null = null;

    const setLabel = (t: string) => {
      if (labelRef.current && labelRef.current.textContent !== t) labelRef.current.textContent = t;
    };

    const setRing = (full: boolean) => {
      const ring = ringRef.current;
      if (!ring) return;
      ring.style.transition = full ? `stroke-dashoffset ${HOLD_MS}ms linear` : 'none';
      ring.style.strokeDashoffset = full ? '0' : String(RING_LENGTH);
    };

    const place = (dist: number, animate: boolean) => {
      const pill = pillRef.current;
      if (!pill) return;
      pill.style.transition = animate
        ? 'transform 320ms cubic-bezier(0.22, 1, 0.36, 1), opacity 220ms ease'
        : 'none';
      pill.style.transform = `translate3d(-50%, ${Math.round(dist - 64)}px, 0) scale(${0.86 + Math.min(1, dist / ARM_AT) * 0.14})`;
      pill.style.opacity = String(Math.min(1, dist / 48));
    };

    const reset = () => {
      if (s?.timer) window.clearTimeout(s.timer);
      setRing(false);
      place(0, true);
      pillRef.current?.removeAttribute('data-armed');
    };

    const blocked = (target: EventTarget | null) =>
      document.body.style.position === 'fixed' ||
      (target instanceof Element &&
        !!target.closest('[role="dialog"], input, textarea, select, [data-pull-ignore="true"]'));

    const onStart = (e: TouchEvent) => {
      s = null;
      if (e.touches.length !== 1 || window.scrollY > 2 || blocked(e.target)) return;
      const t = e.touches[0];
      s = { x: t.clientX, y: t.clientY, active: false, armed: false, done: false, timer: 0 };
    };

    const onMove = (e: TouchEvent) => {
      if (!s || s.done) return;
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

      if (dist >= ARM_AT && !s.armed) {
        s.armed = true;
        pillRef.current?.setAttribute('data-armed', 'true');
        setLabel('Tahan...');
        setRing(true);
        s.timer = window.setTimeout(() => {
          if (!s) return;
          s.done = true;
          setLabel('Tanya AI');
          pillRef.current?.removeAttribute('data-armed');
          onOpenRef.current();
          window.setTimeout(reset, 160);
        }, HOLD_MS);
      } else if (dist < ARM_AT && s.armed) {
        s.armed = false;
        window.clearTimeout(s.timer);
        pillRef.current?.removeAttribute('data-armed');
        setLabel('Tarik & tahan');
        setRing(false);
      } else if (!s.armed) {
        setLabel('Tarik & tahan');
      }
    };

    const onEnd = () => {
      if (!s) return;
      const wasActive = s.active && !s.done;
      if (wasActive) reset();
      s = null;
    };

    window.addEventListener('touchstart', onStart, { passive: true });
    window.addEventListener('touchmove', onMove, { passive: true });
    window.addEventListener('touchend', onEnd, { passive: true });
    window.addEventListener('touchcancel', onEnd, { passive: true });
    return () => {
      window.removeEventListener('touchstart', onStart);
      window.removeEventListener('touchmove', onMove);
      window.removeEventListener('touchend', onEnd);
      window.removeEventListener('touchcancel', onEnd);
      if (s?.timer) window.clearTimeout(s.timer);
    };
  }, [enabled]);

  return { pillRef, ringRef, labelRef, ringLength: RING_LENGTH };
}
