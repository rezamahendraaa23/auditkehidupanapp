import React, { useRef, useState } from 'react';
import type { IconName } from '../../types/finance';
import { AppIcon } from '../icons/Icons';
import { PrivacyAmount } from '../common/PrivacyAmount';

interface StackedPassCardProps {
  title: string;
  subtitle: string;
  amount: number;
  badgeText: string;
  color: string;
  icon: IconName;
  index: number;
  muted?: boolean;
  expanded: boolean;
  onToggleExpand: () => void;
  onEdit: () => void;
  actionLabel?: string;
  onActionClick?: () => void;
  progressPercent?: number;
}

// Rich 3D enamel gradients mapped to every verified WCAG AA pass color (>= 4.5:1 white text)
const PASS_GRADIENTS: Record<string, string> = {
  '#157A4C': 'linear-gradient(135deg, #1E9E63 0%, #147649 52%, #0C5433 100%)',
  '#B82535': 'linear-gradient(135deg, #DC3548 0%, #B42333 52%, #821723 100%)',
  '#1958B8': 'linear-gradient(135deg, #2974E3 0%, #1856B4 52%, #103C82 100%)',
  '#B34B1D': 'linear-gradient(135deg, #D9612A 0%, #B0491C 52%, #803312 100%)',
  '#0F6E7A': 'linear-gradient(135deg, #1994A3 0%, #0F6C78 52%, #094D56 100%)',
  '#8F2D5E': 'linear-gradient(135deg, #B53B78 0%, #8C2B5C 52%, #631C40 100%)',
  '#2B2E38': 'linear-gradient(135deg, #3A3E4C 0%, #282B35 55%, #1A1C23 100%)',
};

// Sleek 3D overlapping Apple-Wallet pass deck (References 1 & 7).
// Features smooth card-only horizontal drag swipe for 1-gesture action + spring accordion expand.
export const StackedPassCard: React.FC<StackedPassCardProps> = ({
  title,
  subtitle,
  amount,
  badgeText,
  color,
  icon,
  index,
  muted = false,
  expanded,
  onToggleExpand,
  onEdit,
  actionLabel,
  onActionClick,
  progressPercent,
}) => {
  const [dragX, setDragX] = useState(0);
  const [dragging, setDragging] = useState(false);
  const startRef = useRef<{ x: number; y: number; locked: boolean | null; id: number } | null>(
    null
  );

  const bgGradient = muted
    ? PASS_GRADIENTS['#2B2E38']
    : PASS_GRADIENTS[color] ??
      `linear-gradient(135deg, ${color} 0%, ${color}DD 100%)`;

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!actionLabel || !onActionClick) return;
    if ((e.target as HTMLElement).closest('button[data-pass-action="true"]')) return;
    startRef.current = { x: e.clientX, y: e.clientY, locked: null, id: e.pointerId };
  };

  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const st = startRef.current;
    if (!st || st.id !== e.pointerId) return;
    const dx = e.clientX - st.x;
    const dy = e.clientY - st.y;
    if (st.locked === null) {
      if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
      if (dx > 8 && Math.abs(dx) > Math.abs(dy)) {
        st.locked = true;
        setDragging(true);
        e.currentTarget.setPointerCapture(e.pointerId);
      } else {
        st.locked = false;
        return;
      }
    }
    if (st.locked) {
      setDragX(Math.max(0, Math.min(92, dx)));
    }
  };

  const onPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const st = startRef.current;
    if (!st || st.id !== e.pointerId) return;
    startRef.current = null;
    if (dragging) {
      setDragging(false);
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
      if (dragX >= 56 && onActionClick) {
        onActionClick();
      }
      setDragX(0);
    }
  };

  return (
    <article
      className="relative"
      style={{
        marginTop: index === 0 ? 0 : expanded ? '4px' : '-14px',
        marginBottom: expanded ? '18px' : 0,
        zIndex: index + 1,
        transition: 'margin 300ms cubic-bezier(0.22, 1, 0.36, 1)',
      }}
    >
      {/* Revealed swipe action tray sitting strictly behind THIS card */}
      {actionLabel && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 left-0 flex w-28 items-center rounded-[24px] bg-emerald-600/90 pl-4 text-xs font-bold text-white"
          style={{
            opacity: Math.min(1, dragX / 48),
          }}
        >
          {actionLabel}
        </div>
      )}

      {/* Draggable 3D sculpted pass surface */}
      <div
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        className="relative overflow-hidden rounded-[24px] border border-white/20 text-white"
        style={{
          background: bgGradient,
          touchAction: 'pan-y',
          transform: `translate3d(${dragX}px, 0, 0)`,
          transition: dragging
            ? 'none'
            : 'transform 320ms cubic-bezier(0.22, 1, 0.36, 1), box-shadow 260ms ease',
          boxShadow:
            index === 0
              ? '0 10px 26px rgba(0,0,0,0.34), inset 0 1.5px 0 rgba(255,255,255,0.32)'
              : '0 -8px 22px rgba(0,0,0,0.44), 0 10px 24px rgba(0,0,0,0.28), inset 0 1.5px 0 rgba(255,255,255,0.32)',
        }}
      >
        {/* Subtle 3D glossy diagonal light sheen */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0"
          style={{
            background:
              'linear-gradient(120deg, rgba(255,255,255,0.16) 0%, rgba(255,255,255,0.02) 45%, rgba(0,0,0,0.14) 100%)',
          }}
        />

        {/* Sleek single-band pass header (matching exact proportions of References 1 & 7) */}
        <button
          type="button"
          onClick={onToggleExpand}
          aria-expanded={expanded}
          className="relative z-10 flex w-full items-center justify-between gap-3 px-4 pb-5 pt-4 text-left"
        >
          <div className="flex min-w-0 flex-1 items-center gap-3">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[14px] border border-white/25 bg-white/18 text-white shadow-sm backdrop-blur-xs">
              <AppIcon name={icon} size={21} />
            </div>
            <div className="min-w-0">
              <div className="truncate font-display text-[16px] font-bold leading-snug text-white">
                {title}
              </div>
              <div className="truncate text-xs text-white/85">{subtitle}</div>
            </div>
          </div>

          <div className="flex shrink-0 flex-col items-end gap-1">
            <div className="text-[17px] font-bold leading-none text-white">
              <PrivacyAmount amount={amount} />
            </div>
            <span className="rounded-full bg-black/38 px-2.5 py-0.5 text-[11px] font-semibold text-white">
              {badgeText}
            </span>
          </div>
        </button>

        {/* Smooth spring accordion drawer on tap */}
        <div
          className="relative z-10 grid transition-[grid-template-rows] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]"
          style={{ gridTemplateRows: expanded ? '1fr' : '0fr' }}
          aria-hidden={!expanded}
        >
          <div className="overflow-hidden">
            <div className="border-t border-white/15 bg-black/22 px-4 py-3">
              {typeof progressPercent === 'number' && (
                <div className="mb-3">
                  <div className="h-2 w-full overflow-hidden rounded-full bg-white/20">
                    <div
                      className="h-full rounded-full bg-white transition-all duration-500"
                      style={{ width: `${Math.min(100, Math.max(3, progressPercent))}%` }}
                    />
                  </div>
                </div>
              )}

              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  data-pass-action="true"
                  tabIndex={expanded ? 0 : -1}
                  onClick={onEdit}
                  className="pressable min-h-[40px] rounded-xl bg-white/16 px-3.5 text-xs font-semibold text-white"
                >
                  Ubah Detail
                </button>
                {actionLabel && onActionClick && (
                  <button
                    type="button"
                    data-pass-action="true"
                    tabIndex={expanded ? 0 : -1}
                    onClick={onActionClick}
                    className="pressable min-h-[40px] flex-1 rounded-xl bg-white px-4 text-xs font-bold text-zinc-950 shadow-sm"
                  >
                    {actionLabel}
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    </article>
  );
};
