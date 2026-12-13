import React, { useRef, useState } from 'react';
import type { IconName } from '../../types/finance';
import { CategoryGlyph } from '../icons/CategoryGlyph';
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
  iconImageUrl?: string;
  secondaryActionLabel?: string;
  onSecondaryAction?: () => void;
  onAction?: () => void;
  actionLabel?: string;
  onCardClick?: () => void;
}

interface SwipeCardDeckProps {
  items: DeckCardItem[];
  activeIndex?: number;
  onActiveIndexChange?: (idx: number) => void;
  hintText?: string;
}

const CardFaceContent: React.FC<{ card: DeckCardItem; interactive: boolean }> = ({
  card,
  interactive,
}) => (
  <>
    <div className="relative z-10 flex items-start justify-between gap-2">
      <div className="flex min-w-0 items-center gap-2.5">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl border border-white/20 bg-black/16">
          <CategoryGlyph icon={card.icon} imageUrl={card.iconImageUrl} size={20} />
        </div>
        <div className="min-w-0">
          <div className="truncate text-[10.5px] font-bold uppercase tracking-wider opacity-85">
            {card.eyebrow}
          </div>
          <h3 className="truncate font-display text-[17px] font-bold leading-tight">
            {card.title}
          </h3>
        </div>
      </div>

      {card.rightTopBadge && (
        <span className="shrink-0 rounded-full bg-black/28 px-2.5 py-1 text-[11px] font-bold">
          {card.rightTopBadge}
        </span>
      )}
    </div>

    <div className="relative z-10 mt-3 flex items-end justify-between gap-2.5">
      <div className="min-w-0">
        {card.amountLabel && (
          <div className="text-[11px] font-medium opacity-80">{card.amountLabel}</div>
        )}
        <div className="text-[26px] font-bold leading-none">
          <PrivacyAmount amount={card.amount} />
        </div>
        <div className="mt-1 truncate text-xs font-medium opacity-85">
          {card.subtitle}
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-1.5">
        {card.secondaryActionLabel && card.onSecondaryAction && (
          <button
            type="button"
            tabIndex={interactive ? 0 : -1}
            onClick={interactive ? card.onSecondaryAction : undefined}
            className="pressable rounded-full border border-white/25 bg-black/22 px-3 py-1.5 text-[11px] font-bold"
          >
            {card.secondaryActionLabel}
          </button>
        )}
        {card.actionLabel && card.onAction && (
          <button
            type="button"
            tabIndex={interactive ? 0 : -1}
            onClick={interactive ? card.onAction : undefined}
            className="pressable rounded-full bg-white px-3.5 py-1.5 text-xs font-bold text-zinc-950 shadow-sm"
          >
            {card.actionLabel}
          </button>
        )}
      </div>
    </div>

    {typeof card.progressPercent === 'number' && (
      <div className="relative z-10 mt-3">
        <div className="h-2 w-full overflow-hidden rounded-full bg-black/22">
          <div
            className="h-full rounded-full bg-current transition-all duration-300"
            style={{
              width: `${Math.min(100, Math.max(4, card.progressPercent))}%`,
            }}
          />
        </div>
        {card.rightBottomText && (
          <div className="mt-1 flex items-center justify-between text-[11px] font-semibold opacity-88">
            <span>{Math.round(card.progressPercent)}%</span>
            <span className="truncate pl-2">{card.rightBottomText}</span>
          </div>
        )}
      </div>
    )}
  </>
);

// Real-content 3D layered swipe deck:
// The ACTUAL next/previous card content renders live behind the top card so the moment you drag,
// the next card's real title, amount, and progress bar smoothly rise into view with zero pop-in.
export const SwipeCardDeck: React.FC<SwipeCardDeckProps> = ({
  items,
  activeIndex: controlledIndex,
  onActiveIndexChange,
  hintText = 'Geser kartu kiri/kanan',
}) => {
  const [internalIndex, setInternalIndex] = useState(0);
  const [dragX, setDragX] = useState(0);
  const [isDragging, setIsDragging] = useState(false);
  const [flingDir, setFlingDir] = useState<-1 | 0 | 1>(0);
  const [skipFrontSnap, setSkipFrontSnap] = useState(false);

  const startRef = useRef<{ x: number; y: number; locked: boolean | null; id: number } | null>(
    null
  );
  // A swipe must not also count as a tap that opens the card detail
  const movedRef = useRef(false);

  if (items.length === 0) return null;

  const activeIndex = controlledIndex ?? internalIndex;
  const setIndex = (next: number) => {
    const normalized = ((next % items.length) + items.length) % items.length;
    if (onActiveIndexChange) onActiveIndexChange(normalized);
    else setInternalIndex(normalized);
  };

  const safeIdx = ((activeIndex % items.length) + items.length) % items.length;
  const hasMultiple = items.length > 1;

  // Determine which underlying card peeks dynamically based on drag direction
  const peekOffset = dragX > 6 || flingDir === 1 ? -1 : 1;
  const frontCard = items[safeIdx];
  const underCard = hasMultiple
    ? items[(safeIdx + peekOffset + items.length) % items.length]
    : null;
  const thirdCard =
    items.length > 2
      ? items[(safeIdx + peekOffset * 2 + items.length * 2) % items.length]
      : null;

  const commitFling = (dir: -1 | 1) => {
    if (!hasMultiple || flingDir !== 0) return;
    setFlingDir(dir);
    window.setTimeout(() => {
      // Disable front-card return animation for 1 frame so promoted card stays seamlessly locked in place
      setSkipFrontSnap(true);
      setIndex(safeIdx + (dir === -1 ? 1 : -1));
      setFlingDir(0);
      setDragX(0);
      requestAnimationFrame(() => {
        requestAnimationFrame(() => setSkipFrontSnap(false));
      });
    }, 240);
  };

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    movedRef.current = false;
    if (!hasMultiple || flingDir !== 0) return;
    if ((e.target as HTMLElement).closest('button')) return;
    startRef.current = { x: e.clientX, y: e.clientY, locked: null, id: e.pointerId };
  };

  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const st = startRef.current;
    if (!st || st.id !== e.pointerId) return;
    const dx = e.clientX - st.x;
    const dy = e.clientY - st.y;

    if (st.locked === null) {
      if (Math.abs(dx) < 6 && Math.abs(dy) < 6) return;
      if (Math.abs(dx) > Math.abs(dy)) {
        st.locked = true;
        movedRef.current = true;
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
      if (Math.abs(dragX) > 62) {
        commitFling(dragX < 0 ? -1 : 1);
      } else {
        setDragX(0);
      }
    }
  };

  const progress =
    flingDir !== 0 ? 1 : Math.min(1, Math.abs(dragX) / 150);

  const frontTransform =
    flingDir !== 0
      ? `translate3d(${flingDir * 390}px, 10px, 0) rotateZ(${flingDir * 10}deg)`
      : `translate3d(${dragX}px, 0, 0) rotateZ(${dragX * 0.032}deg)`;

  const underScale = 0.945 + progress * 0.055;
  const underTranslateY = -10 * (1 - progress);
  const underOpacity = 0.72 + progress * 0.28;

  return (
    <section aria-label="Kartu sorotan yang bisa digeser" className="select-none">
      <div className="relative pt-4">
        {/* Layer 3 subtle stack depth rim */}
        {thirdCard && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-5 top-0 h-[164px] rounded-[24px] border border-white/12"
            style={{
              background: thirdCard.gradient,
              transform: `translate3d(0, ${-4 * (1 - progress)}px, 0) scale(${0.89 + progress * 0.055})`,
              opacity: 0.45 + progress * 0.27,
              transition:
                isDragging || skipFrontSnap
                  ? 'none'
                  : 'transform 260ms cubic-bezier(0.22, 1, 0.36, 1), opacity 240ms ease',
              zIndex: 1,
            }}
          />
        )}

        {/* Layer 2: LIVE REAL CONTENT of next/previous card already visible underneath! */}
        {underCard && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 top-4 min-h-[166px] overflow-hidden rounded-[24px] border border-white/20 p-4 shadow-lg"
            style={{
              background: underCard.gradient,
              color: underCard.textColor,
              transform: `translate3d(0, ${underTranslateY}px, 0) scale(${underScale})`,
              opacity: underOpacity,
              filter: `brightness(${0.86 + progress * 0.14})`,
              transition:
                isDragging || skipFrontSnap
                  ? 'none'
                  : 'transform 260ms cubic-bezier(0.22, 1, 0.36, 1), opacity 240ms ease, filter 240ms ease',
              zIndex: 2,
              boxShadow:
                '0 14px 28px rgba(0, 0, 0, 0.30), inset 0 1.5px 0 rgba(255, 255, 255, 0.30)',
            }}
          >
            <CardFaceContent card={underCard} interactive={false} />
          </div>
        )}

        {/* Layer 1: Active draggable front card */}
        <div
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={finishDrag}
          onPointerCancel={finishDrag}
          onClick={(e) => {
            if (!frontCard.onCardClick || movedRef.current) return;
            if ((e.target as HTMLElement).closest('button')) return;
            frontCard.onCardClick();
          }}
          className="relative z-10 min-h-[166px] cursor-grab overflow-hidden rounded-[24px] border border-white/25 p-4 active:cursor-grabbing"
          style={{
            background: frontCard.gradient,
            color: frontCard.textColor,
            touchAction: 'pan-y',
            transform: frontTransform,
            opacity: flingDir !== 0 ? 0 : 1,
            transition:
              isDragging || skipFrontSnap
                ? 'none'
                : 'transform 280ms cubic-bezier(0.22, 1, 0.36, 1), opacity 220ms ease',
            boxShadow:
              '0 18px 34px rgba(0, 0, 0, 0.36), inset 0 1.5px 0 rgba(255, 255, 255, 0.38)',
          }}
        >
          <CardFaceContent card={frontCard} interactive={true} />
        </div>
      </div>

      {hasMultiple && (
        <div className="mt-2.5 flex items-center justify-between px-1">
          <div className="flex items-center gap-1.5" role="tablist" aria-label="Pilih kartu">
            {items.map((item, idx) => {
              const active = idx === safeIdx;
              return (
                <button
                  key={item.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  aria-label={`Kartu ${idx + 1}: ${item.title}`}
                  onClick={() => setIndex(idx)}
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
            {hintText}
          </span>
        </div>
      )}
    </section>
  );
};
