import { useEffect, useRef, useState } from 'react';
import type React from 'react';
import { lockPageScroll } from './scrollLock';

const EXIT_MS = 240;
const EASE = 'cubic-bezier(0.22, 1, 0.36, 1)';
const SLIDE = `transform ${EXIT_MS + 40}ms ${EASE}`;
const FADE = `opacity ${EXIT_MS}ms ease`;

/**
 * Bottom-sheet motion shared by every popup:
 * - slides up on open and slides down (with the backdrop fading) on close, instead of
 *   vanishing; the sheet stays mounted until the exit finishes
 * - the handle/header can be dragged down; let go past a third of the sheet's height
 *   (or flick down fast) and it closes, otherwise it springs back
 * The drag writes transform/opacity straight to the elements, so following the finger
 * never re-renders the (often large) sheet component.
 */
export function useSheetMotion(open: boolean, onClose: () => void) {
  const [mounted, setMounted] = useState(open);
  const [shown, setShown] = useState(false);
  const panelRef = useRef<HTMLElement | null>(null);
  const overlayRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef<{ startY: number; lastY: number; lastT: number; id: number } | null>(null);
  const rafRef = useRef(0);

  useEffect(() => {
    if (open) {
      setMounted(true);
      // Two frames so the off-screen start position is painted before sliding in
      let r2 = 0;
      const r1 = requestAnimationFrame(() => {
        r2 = requestAnimationFrame(() => setShown(true));
      });
      return () => {
        cancelAnimationFrame(r1);
        cancelAnimationFrame(r2);
      };
    }
    setShown(false);
    const t = window.setTimeout(() => setMounted(false), EXIT_MS);
    return () => window.clearTimeout(t);
  }, [open]);

  // React owns the resting styles; a finished drag hands control back by clearing overrides
  const clearDragStyles = () => {
    const panel = panelRef.current;
    const overlay = overlayRef.current;
    if (panel) {
      panel.style.transition = '';
      panel.style.transform = '';
    }
    if (overlay) {
      overlay.style.transition = '';
      overlay.style.opacity = '';
    }
  };

  const applyDrag = (dy: number) => {
    cancelAnimationFrame(rafRef.current);
    rafRef.current = requestAnimationFrame(() => {
      const panel = panelRef.current;
      const overlay = overlayRef.current;
      if (panel) panel.style.transform = `translate3d(0, ${Math.round(dy)}px, 0)`;
      if (overlay) overlay.style.opacity = String(Math.max(0.25, 1 - Math.max(0, dy) / 500));
    });
  };

  const onPointerDown = (e: React.PointerEvent<HTMLElement>) => {
    // Let taps on buttons and inputs inside the header behave normally
    if ((e.target as HTMLElement).closest('button, a, input, select, textarea')) return;
    dragRef.current = { startY: e.clientY, lastY: e.clientY, lastT: performance.now(), id: e.pointerId };
    if (panelRef.current) panelRef.current.style.transition = 'none';
    if (overlayRef.current) overlayRef.current.style.transition = 'none';
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const onPointerMove = (e: React.PointerEvent<HTMLElement>) => {
    const d = dragRef.current;
    if (!d || d.id !== e.pointerId) return;
    const dy = e.clientY - d.startY;
    // Pulling up is resisted, pulling down follows the finger
    applyDrag(dy > 0 ? dy : dy * 0.15);
    d.lastY = e.clientY;
    d.lastT = performance.now();
  };

  const endDrag = (e: React.PointerEvent<HTMLElement>) => {
    const d = dragRef.current;
    if (!d || d.id !== e.pointerId) return;
    dragRef.current = null;
    cancelAnimationFrame(rafRef.current);
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    const dy = e.clientY - d.startY;
    const height = panelRef.current?.offsetHeight ?? 600;
    const velocity = (e.clientY - d.lastY) / Math.max(1, performance.now() - d.lastT);
    const panel = panelRef.current;
    const overlay = overlayRef.current;
    if (dy > height / 3 || (dy > 40 && velocity > 0.6)) {
      // Continue the slide down from where the finger let go, then close
      if (panel) {
        panel.style.transition = SLIDE;
        panel.style.transform = 'translate3d(0, 105%, 0)';
      }
      if (overlay) {
        overlay.style.transition = FADE;
        overlay.style.opacity = '0';
      }
      onClose();
    } else {
      // Spring back
      if (panel) panel.style.transition = SLIDE;
      if (overlay) overlay.style.transition = FADE;
      requestAnimationFrame(clearDragStyles);
    }
  };

  useEffect(() => {
    if (!mounted) {
      dragRef.current = null;
      return;
    }
    // The page underneath stays put for as long as the sheet is on screen
    return lockPageScroll();
  }, [mounted]);

  return {
    mounted,
    panelRef,
    overlayRef,
    overlayStyle: {
      opacity: shown ? 1 : 0,
      transition: FADE,
    } as React.CSSProperties,
    panelStyle: {
      transform: shown ? 'translate3d(0, 0, 0)' : 'translate3d(0, 105%, 0)',
      transition: SLIDE,
      willChange: 'transform',
    } as React.CSSProperties,
    dragHandleProps: {
      onPointerDown,
      onPointerMove,
      onPointerUp: endDrag,
      onPointerCancel: endDrag,
      style: { touchAction: 'none' } as React.CSSProperties,
    },
  };
}
