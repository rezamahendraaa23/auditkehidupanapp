import React, { useRef } from 'react';
import { AppIcon } from '../icons/Icons';
import { triggerActionHaptic } from '../../engine/haptics';

interface SwipeToDeleteProps {
  onDelete: () => void;
  children: React.ReactNode;
  label?: string;
}

/**
 * Swipe a row left to reveal "Hapus"; let go past a third of its width to delete.
 * The row follows the finger through direct style writes (no re-render per frame),
 * vertical scrolling still works, and a tap that did not move stays a normal tap.
 */
export const SwipeToDelete: React.FC<SwipeToDeleteProps> = ({
  onDelete,
  children,
  label = 'Hapus',
}) => {
  const rowRef = useRef<HTMLDivElement>(null);
  const bgRef = useRef<HTMLDivElement>(null);
  const drag = useRef<{ x: number; y: number; id: number; axis: 'x' | 'y' | null; dx: number } | null>(
    null
  );
  const suppressClick = useRef(false);
  const armed = useRef(false);

  const setX = (dx: number, animate: boolean) => {
    const row = rowRef.current;
    if (!row) return;
    row.style.transition = animate ? 'transform 220ms cubic-bezier(0.22, 1, 0.36, 1)' : 'none';
    row.style.transform = dx === 0 ? '' : `translate3d(${dx}px, 0, 0)`;
    if (bgRef.current) bgRef.current.style.opacity = dx < 0 ? '1' : '0';
  };

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    drag.current = { x: e.clientX, y: e.clientY, id: e.pointerId, axis: null, dx: 0 };
    suppressClick.current = false;
    armed.current = false;
  };

  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    const dx = e.clientX - d.x;
    const dy = e.clientY - d.y;
    if (d.axis === null) {
      if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
      d.axis = Math.abs(dx) > Math.abs(dy) && dx < 0 ? 'x' : 'y';
      if (d.axis === 'x') {
        suppressClick.current = true;
        e.currentTarget.setPointerCapture(e.pointerId);
      }
    }
    if (d.axis !== 'x') return;
    d.dx = Math.min(0, dx);
    setX(d.dx, false);
    // One light buzz when crossing the delete threshold
    const width = rowRef.current?.offsetWidth ?? 320;
    const past = -d.dx > width / 3;
    if (past !== armed.current) {
      armed.current = past;
      if (past) triggerActionHaptic();
    }
  };

  const onPointerEnd = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    drag.current = null;
    if (d.axis !== 'x') return;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    const width = rowRef.current?.offsetWidth ?? 320;
    if (-d.dx > width / 3) {
      setX(-width, true);
      window.setTimeout(onDelete, 180);
    } else {
      setX(0, true);
    }
  };

  return (
    <div className="relative overflow-hidden">
      <div
        ref={bgRef}
        aria-hidden="true"
        className="absolute inset-0 flex items-center justify-end gap-1.5 pr-5 text-xs font-bold text-white"
        style={{ backgroundColor: '#B82535', opacity: 0, transition: 'opacity 120ms ease' }}
      >
        <AppIcon name="trash" size={15} />
        {label}
      </div>
      <div
        ref={rowRef}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerEnd}
        onPointerCancel={onPointerEnd}
        onClickCapture={(e) => {
          if (suppressClick.current) {
            e.stopPropagation();
            e.preventDefault();
            suppressClick.current = false;
          }
        }}
        className="relative"
        style={{ touchAction: 'pan-y', backgroundColor: 'var(--bg-surface)' }}
      >
        {children}
      </div>
    </div>
  );
};
