import React, { useRef } from 'react';
import { AppIcon } from '../icons/Icons';
import { triggerActionHaptic } from '../../engine/haptics';

interface SwipeToDeleteProps {
  onDelete: () => void;
  onEdit?: () => void;
  children: React.ReactNode;
  label?: string;
  editLabel?: string;
}

/**
 * Bidirectional swipe row:
 * - Swipe left past 1/3 width to reveal "Hapus" (red) and delete.
 * - Swipe right (when onEdit is provided) to reveal "Edit" (cobalt) and open editor.
 * Direct style writes keep 60fps with zero re-renders per frame while preserving vertical scroll.
 */
export const SwipeToDelete: React.FC<SwipeToDeleteProps> = ({
  onDelete,
  onEdit,
  children,
  label = 'Hapus',
  editLabel = 'Edit',
}) => {
  const rowRef = useRef<HTMLDivElement>(null);
  const deleteBgRef = useRef<HTMLDivElement>(null);
  const editBgRef = useRef<HTMLDivElement>(null);
  const drag = useRef<{ x: number; y: number; id: number; axis: 'x' | 'y' | null; dx: number } | null>(
    null
  );
  const suppressClick = useRef(false);
  const armed = useRef<'delete' | 'edit' | null>(null);

  const setX = (dx: number, animate: boolean) => {
    const row = rowRef.current;
    if (!row) return;
    row.style.transition = animate ? 'transform 220ms cubic-bezier(0.22, 1, 0.36, 1)' : 'none';
    row.style.transform = dx === 0 ? '' : `translate3d(${dx}px, 0, 0)`;
    if (deleteBgRef.current) deleteBgRef.current.style.opacity = dx < 0 ? '1' : '0';
    if (editBgRef.current) editBgRef.current.style.opacity = dx > 0 ? '1' : '0';
  };

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    drag.current = { x: e.clientX, y: e.clientY, id: e.pointerId, axis: null, dx: 0 };
    suppressClick.current = false;
    armed.current = null;
  };

  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    const dx = e.clientX - d.x;
    const dy = e.clientY - d.y;
    if (d.axis === null) {
      if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
      const horizontalIntent = Math.abs(dx) > Math.abs(dy) && (dx < 0 || Boolean(onEdit));
      d.axis = horizontalIntent ? 'x' : 'y';
      if (d.axis === 'x') {
        suppressClick.current = true;
        e.currentTarget.setPointerCapture(e.pointerId);
      }
    }
    if (d.axis !== 'x') return;

    const width = rowRef.current?.offsetWidth ?? 320;
    const maxRight = onEdit ? Math.min(130, width * 0.42) : 0;
    d.dx = Math.max(-width, Math.min(maxRight, dx));
    setX(d.dx, false);

    // One crisp haptic tick when crossing either action threshold
    const editThreshold = Math.min(92, width * 0.26);
    const nextArmed: 'delete' | 'edit' | null =
      -d.dx > width / 3 ? 'delete' : onEdit && d.dx > editThreshold ? 'edit' : null;
    if (nextArmed !== armed.current) {
      armed.current = nextArmed;
      if (nextArmed !== null) triggerActionHaptic();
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
    const editThreshold = Math.min(92, width * 0.26);

    if (-d.dx > width / 3) {
      setX(-width, true);
      window.setTimeout(onDelete, 180);
    } else if (onEdit && d.dx > editThreshold) {
      setX(0, true);
      window.setTimeout(onEdit, 140);
    } else {
      setX(0, true);
    }
  };

  return (
    <div data-swipe-ignore="true" className="relative overflow-hidden">
      {/* Left swipe backdrop: Delete */}
      <div
        ref={deleteBgRef}
        aria-hidden="true"
        className="absolute inset-0 flex items-center justify-end gap-1.5 pr-5 text-xs font-bold text-white"
        style={{ backgroundColor: '#B82535', opacity: 0, transition: 'opacity 120ms ease' }}
      >
        <AppIcon name="trash" size={15} />
        {label}
      </div>

      {/* Right swipe backdrop: Edit */}
      {onEdit && (
        <div
          ref={editBgRef}
          aria-hidden="true"
          className="absolute inset-0 flex items-center justify-start gap-1.5 pl-5 text-xs font-bold text-white"
          style={{ backgroundColor: '#1958B8', opacity: 0, transition: 'opacity 120ms ease' }}
        >
          <AppIcon name="edit" size={15} />
          {editLabel}
        </div>
      )}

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
