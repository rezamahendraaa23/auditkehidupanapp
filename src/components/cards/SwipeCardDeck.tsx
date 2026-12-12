import React, { useRef, useState } from 'react';
import type { IconName } from '../../types/finance';
import { AppIcon } from '../icons/Icons';
import { PrivacyAmount } from '../common/PrivacyAmount';

export interface DeckCardItem {
  id: string;
  eyebrow: string;
  title: string;
  subtitle: string;
  amount: number;
  amountLabel?: string;
  progressPercent?: number;
  rightTopBadge?: string;
  rightBottomText?: string;
  gradient: string;
  textColor: string;
  icon: IconName;
  onAction?: () => void;
  actionLabel?: string;
}

interface SwipeCardDeckProps {
  items: DeckCardItem[];
}

// 3D layered swipeable card stack inspired directly by References 2 and 9.
// Dragging moves ONLY the front card with 1:1 pointer tracking and spring-smooth stack lift.
export const SwipeCardDeck: React.FC<SwipeCardDeckProps> = ({ items }) => {
  const [activeIndex, setActiveIndex] = useState(0);
  const [dragX, setDragX] = useState(0);
  const [isDragging, setIsDragging] = useState(false);
  const [exitDir, setExitDir] = useState<-1 | 0 | 1>(0);

  const startRef = useRef<{ x: number; y: number; locked: boolean | null; id: number } | null>(
    null
  );

  if (items.length === 0) return null;

  const safeIdx = activeIndex % items.length;
  const getCard = (offset: number) => items[(safeIdx + offset) % items.length];
  const hasMultiple = items.length > 1;

  const advance = (dir: -1 | 1) => {
    if (!hasMultiple) return;
    setExitDir(dir);
    window.setTimeout(() => {
      setActiveIndex((prev) => (prev + (dir === -1 ? 1 : items.length - 1)) % items.length);
      setExitDir(0);
      setDragX(0);
    }, 230);
  };

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!hasMultiple || exitDir !== 0) return;
    if ((e.target as HTMLElement).closest('button')) return;
    startRef.current = { x: e.clientX, y: e.clientY, locked: null, id: e.pointerId };
  };

  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const st = startRef.current;
    if (!st || st.id !== e.pointerId) return;
    const dx = e.clientX - st.x;
    const dy = e.clientY - st.y;

    if (st.locked === null) {
      if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
      if (Math.abs(dx) > Math.abs(dy)) {
        st.locked = true;
        setIsDragging(true);
        e.currentTarget.setPointerCapture(e.pointerId);
      } else {
        st.locked = false;
        return;
      }
    }

    if (st.locked) {
      setDragX(dx);
    }
  };

  const finishDrag = (e: React.PointerEvent<HTMLDivElement>) => {
    const st = startRef.current;
    if (!st || st.id !== e.pointerId) return;
    startRef.current = null;
    if (isDragging) {
      setIsDragging(false);
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
      if (Math.abs(dragX) > 64) {
        advance(dragX < 0 ? -1 : 1);
      } else {
        setDragX(0);
      }
    }
  };

  const dragProgress = Math.min(1, Math.abs(dragX) / 140);
  const frontCard = getCard(0);
  const back1 = hasMultiple ? getCard(1) : null;
  const back2 = items.length > 2 ? getCard(2) : null;

  const frontTransform =
    exitDir !== 0
      ? `translate3d(${exitDir * 360}px, 12px, 0) rotateZ(${exitDir * 9}deg)`
      : `translate3d(${dragX}px, 0, 0) rotateZ(${dragX * 0.032}deg)`;

  return (
    <section aria-label="Kartu sorotan yang bisa digeser" className="select-none">
      <div className="relative pt-4">
        {/* Back layer 2 peeking subtly from top (3D depth stack like Reference 9) */}
        {back2 && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-4 top-0 h-[168px] rounded-[24px] border border-white/15"
            style={{
              background: back2.gradient,
              transform: `translate3d(0, ${-dragProgress * 5}px, 0) scale(${0.9 + dragProgress * 0.04})`,
              opacity: 0.6 + dragProgress * 0.2,
              transition: isDragging
                ? 'none'
                : 'transform 340ms cubic-bezier(0.22, 1, 0.36, 1), opacity 300ms ease',
              zIndex: 1,
            }}
          />
        )}

        {/* Back layer 1 smoothly rising as front card drags */}
        {back1 && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-2 top-2 h-[170px] rounded-[24px] border border-white/20 shadow-lg"
            style={{
              background: back1.gradient,
              transform: `translate3d(0, ${-dragProgress * 6}px, 0) scale(${0.95 + dragProgress * 0.05})`,
              opacity: 0.85 + dragProgress * 0.15,
              transition: isDragging
                ? 'none'
                : 'transform 340ms cubic-bezier(0.22, 1, 0.36, 1), opacity 300ms ease',
              zIndex: 2,
            }}
          />
        )}

        {/* Active interactive draggable front card */}
        <div
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={finishDrag}
          onPointerCancel={finishDrag}
          className="relative z-10 min-h-[176px] cursor-grab rounded-[24px] border border-white/25 p-5 active:cursor-grabbing"
          style={{
            background: frontCard.gradient,
            color: frontCard.textColor,
            touchAction: 'pan-y',
            transform: frontTransform,
            opacity: exitDir !== 0 ? 0 : 1,
            transition: isDragging
              ? 'none'
              : 'transform 360ms cubic-bezier(0.22, 1, 0.36, 1), opacity 220ms ease',
            boxShadow:
              '0 18px 36px rgba(0, 0, 0, 0.34), inset 0 1.5px 0 rgba(255, 255, 255, 0.38)',
          }}
        >
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-black/15 backdrop-blur-xs">
                <AppIcon name={frontCard.icon} size={20} />
              </div>
              <div>
                <div className="text-[11px] font-bold uppercase tracking-wider opacity-80">
                  {frontCard.eyebrow}
                </div>
                <h3 className="font-display text-lg font-bold leading-tight">
                  {frontCard.title}
                </h3>
              </div>
            </div>

            {frontCard.rightTopBadge && (
              <span className="rounded-full bg-black/22 px-2.5 py-1 text-[11px] font-bold">
                {frontCard.rightTopBadge}
              </span>
            )}
          </div>

          <div className="mt-3.5 flex items-end justify-between gap-3">
            <div>
              <div className="text-[28px] font-bold leading-none">
                <PrivacyAmount amount={frontCard.amount} />
              </div>
              <div className="mt-1 text-xs font-medium opacity-85">
                {frontCard.subtitle}
              </div>
            </div>

            {frontCard.actionLabel && frontCard.onAction && (
              <button
                type="button"
                onClick={frontCard.onAction}
                className="pressable shrink-0 rounded-full bg-black/22 px-3.5 py-2 text-xs font-bold backdrop-blur-xs"
              >
                {frontCard.actionLabel}
              </button>
            )}
          </div>

          {typeof frontCard.progressPercent === 'number' && (
            <div className="mt-3.5">
              <div className="h-2 w-full overflow-hidden rounded-full bg-black/20">
                <div
                  className="h-full rounded-full bg-current transition-all duration-500 ease-[cubic-bezier(0.22,1,0.36,1)]"
                  style={{ width: `${Math.min(100, Math.max(4, frontCard.progressPercent))}%` }}
                />
              </div>
              {frontCard.rightBottomText && (
                <div className="mt-1.5 flex items-center justify-between text-[11px] font-semibold opacity-85">
                  <span>{Math.round(frontCard.progressPercent)}% tercapai</span>
                  <span>{frontCard.rightBottomText}</span>
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Smooth interactive dots + subtle hint */}
      {hasMultiple && (
        <div className="mt-2.5 flex items-center justify-between px-1">
          <div className="flex items-center gap-1.5" role="tablist" aria-label="Pilih kartu sorotan">
            {items.map((item, idx) => {
              const active = idx === safeIdx;
              return (
                <button
                  key={item.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  aria-label={`Kartu ${idx + 1}: ${item.title}`}
                  onClick={() => setActiveIndex(idx)}
                  className="h-2 rounded-full transition-all duration-300"
                  style={{
                    width: active ? '20px' : '7px',
                    backgroundColor: active
                      ? 'var(--text-primary)'
                      : 'var(--border-strong)',
                  }}
                />
              );
            })}
          </div>
          <span className="text-[11px] font-medium" style={{ color: 'var(--text-muted)' }}>
            Geser kartu kiri/kanan
          </span>
        </div>
      )}
    </section>
  );
};
