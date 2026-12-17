import React, { useEffect, useRef, useState } from 'react';
import { PrivacyText } from '../common/PrivacyAmount';
import type { IconName } from '../../types/finance';
import { CategoryGlyph } from '../icons/CategoryGlyph';
import { PrivacyAmount } from '../common/PrivacyAmount';
import { GrainRow, Ruas } from '../reka-ui/RekaUi';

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
  /** Leave out for a card without an icon */
  icon?: IconName;
  iconImageUrl?: string;
  secondaryActionLabel?: string;
  onSecondaryAction?: () => void;
  onAction?: () => void;
  actionLabel?: string;
  onCardClick?: () => void;
  /* ---- Optional, read only by the "rail" variant (mewah minimal) ---- */
  /** Shape of the card: grains for savings, a torn ticket for a bill, daily rhythm for a category */
  form?: 'goal' | 'bill' | 'category' | 'plain';
  /** Deep material colour of the card */
  material?: 'hutan' | 'nila' | 'liat';
  /** Bill: days until due (negative = late) */
  dueInDays?: number | null;
  /** Category: spend per day of the period, and how many of those days have passed */
  dailySeries?: { values: number[]; elapsed: number };
  /** Play the LUNAS stamp before calling onAction */
  stampOnAction?: boolean;
}

interface SwipeCardDeckProps {
  items: DeckCardItem[];
  activeIndex?: number;
  onActiveIndexChange?: (idx: number) => void;
  hintText?: string;
  /** "stack" (default): the swipeable stack. "rail": a scroll-snap row of material cards. */
  variant?: 'stack' | 'rail';
}

const CardFaceContent: React.FC<{ card: DeckCardItem; interactive: boolean }> = ({
  card,
  interactive,
}) => (
  <>
    <div className="relative z-10 flex items-start justify-between gap-2">
      <div className="flex min-w-0 items-center gap-2.5">
        {card.icon && (
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl border border-white/20 bg-black/16">
            <CategoryGlyph icon={card.icon} imageUrl={card.iconImageUrl} size={20} />
          </div>
        )}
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
            className="h-full rounded-full bg-current transition-[width] duration-300"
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
export const SwipeCardDeck: React.FC<SwipeCardDeckProps> = (props) =>
  props.variant === 'rail' ? <RailDeck {...props} /> : <StackDeck {...props} />;

const StackDeck: React.FC<SwipeCardDeckProps> = ({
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
    <section
      data-swipe-ignore="true"
      aria-label="Kartu sorotan yang bisa digeser"
      className="select-none"
    >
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
              transition:
                isDragging || skipFrontSnap
                  ? 'none'
                  : 'transform 260ms cubic-bezier(0.22, 1, 0.36, 1), opacity 240ms ease',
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
                  className="h-2 rounded-full transition-[width,background-color] duration-300"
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

/* ------------------------------------------------------------------------------------------
 * Rail variant: a native scroll-snap row of deep material cards with a champagne hairline.
 * Cards lean away as they leave the centre, like a deck turning. The lean is written to the
 * DOM in one rAF per scroll event (never React state), and skipped for reduced motion.
 * ---------------------------------------------------------------------------------------- */
const prefersReduced = () =>
  typeof window !== 'undefined' &&
  typeof window.matchMedia === 'function' &&
  window.matchMedia('(prefers-reduced-motion: reduce)').matches;

const RailCard: React.FC<{ card: DeckCardItem }> = ({ card }) => {
  const rootRef = useRef<HTMLElement>(null);
  const busyRef = useRef(false);
  const stampTimer = useRef(0);
  useEffect(() => () => window.clearTimeout(stampTimer.current), []);
  const form = card.form ?? 'plain';
  const material = card.material ?? (form === 'goal' ? 'hutan' : form === 'bill' ? 'nila' : 'liat');

  const runAction = () => {
    if (!card.onAction || busyRef.current) return;
    const el = rootRef.current;
    if (!card.stampOnAction || !el || prefersReduced()) {
      card.onAction();
      return;
    }
    busyRef.current = true;
    el.classList.add('is-stamped');
    stampTimer.current = window.setTimeout(() => {
      busyRef.current = false;
      el.classList.remove('is-stamped');
      card.onAction?.();
    }, 900);
  };

  const head = (
    <>
      <div className="rk-k flex items-baseline justify-between gap-2">
        <span className="truncate">{card.eyebrow}</span>
        {card.rightTopBadge && form !== 'bill' && <span className="shrink-0">{card.rightTopBadge}</span>}
      </div>
      <h3>{card.title}</h3>
      {card.amountLabel && <span className="rk-v-label">{card.amountLabel}</span>}
      <span className="rk-v">
        <PrivacyAmount amount={card.amount} />
      </span>
    </>
  );

  let visual: React.ReactNode = null;
  if (form === 'goal' && typeof card.progressPercent === 'number') {
    const filled = Math.max(0, Math.min(20, Math.floor(card.progressPercent / 5)));
    visual = <GrainRow filled={filled} label={`${Math.round(card.progressPercent)}% terkumpul`} />;
  } else if (form === 'category' && card.dailySeries) {
    const { values, elapsed } = card.dailySeries;
    const max = Math.max(1, ...values.slice(0, elapsed));
    visual = (
      <div className="rk-mini" role="img" aria-label={`Pengeluaran ${card.title} per hari`}>
        {values.map((v, i) =>
          i >= elapsed ? (
            <b key={i} className="is-future" />
          ) : (
            <b
              key={i}
              style={{ ['--h' as string]: (v ? Math.max(0.1, v / max) : 0.07).toFixed(3) } as React.CSSProperties}
            />
          )
        )}
      </div>
    );
  } else if (form !== 'bill' && typeof card.progressPercent === 'number') {
    visual = (
      <Ruas
        pct={card.progressPercent}
        tone={card.progressPercent > 100 ? 'over' : 'ink'}
        label={`${Math.round(card.progressPercent)}%`}
      />
    );
  }

  const foot =
    form === 'bill' && typeof card.dueInDays === 'number' ? (
      <span className="rk-due">
        {card.dueInDays < 0 ? (
          <>
            <b className="num-tabular st-over">{Math.abs(card.dueInDays)}</b> hari lewat
          </>
        ) : card.dueInDays === 0 ? (
          <>
            <b>Hari ini</b> jatuh tempo
          </>
        ) : (
          <>
            <b className="num-tabular">{card.dueInDays}</b> hari lagi
          </>
        )}
      </span>
    ) : (
      <span>{typeof (card.rightBottomText ?? card.subtitle) === 'string' ? <PrivacyText text={(card.rightBottomText ?? card.subtitle) as string} /> : card.rightBottomText ?? card.subtitle}</span>
    );

  return (
    <article
      ref={rootRef}
      className={`rk-card m-${material} ${form === 'bill' && card.dueInDays != null ? 'is-ticket' : ''}`}
      aria-label={card.title}
    >
      <span className="rk-mono" aria-hidden="true">
        É
      </span>
      {card.onCardClick ? (
        <button
          type="button"
          className="rk-open"
          onClick={card.onCardClick}
          aria-label={`${card.title}, buka rincian`}
        >
          {head}
          {visual}
        </button>
      ) : (
        <div className="rk-open">
          {head}
          {visual}
        </div>
      )}
      {form === 'bill' && card.dueInDays != null ? (
        <div className="rk-tear" aria-hidden="true" />
      ) : (
        form !== 'goal' &&
        form !== 'category' &&
        card.subtitle &&
        card.rightBottomText && (
          <div className="rk-row" style={{ marginTop: 14 }}>
            <span>{card.subtitle}</span>
          </div>
        )
      )}
      <div className="rk-row">
        {foot}
        <span className="flex shrink-0 items-center">
          {card.secondaryActionLabel && card.onSecondaryAction && (
            <button type="button" className="rk-act" onClick={card.onSecondaryAction}>
              {card.secondaryActionLabel}
            </button>
          )}
          {card.actionLabel && card.onAction && (
            <button type="button" className="rk-act" onClick={runAction}>
              {card.actionLabel}
            </button>
          )}
        </span>
      </div>
      {card.stampOnAction && (
        <span className="rk-stamp" aria-hidden="true">
          LUNAS
        </span>
      )}
    </article>
  );
};

const RailDeck: React.FC<SwipeCardDeckProps> = ({ items, onActiveIndexChange }) => {
  const railRef = useRef<HTMLDivElement>(null);
  const pipsRef = useRef<HTMLDivElement>(null);
  const indexRef = useRef(0);
  const onChangeRef = useRef(onActiveIndexChange);
  useEffect(() => {
    onChangeRef.current = onActiveIndexChange;
  }, [onActiveIndexChange]);

  useEffect(() => {
    const rail = railRef.current;
    if (!rail) return;
    const reduced = prefersReduced();
    let raf = 0;
    const tilt = () => {
      raf = 0;
      const cards = Array.from(rail.children) as HTMLElement[];
      if (cards.length === 0) return;
      const mid = rail.scrollLeft + rail.clientWidth / 2;
      if (!reduced) {
        for (const c of cards) {
          const centre = c.offsetLeft + c.offsetWidth / 2;
          const off = Math.max(-1, Math.min(1, (centre - mid) / Math.max(1, c.offsetWidth)));
          c.style.transform = `rotateY(${(off * -14).toFixed(2)}deg) scale(${(1 - Math.abs(off) * 0.06).toFixed(3)})`;
        }
      }
      const step = cards[0].offsetWidth + 12;
      const maxScroll = rail.scrollWidth - rail.clientWidth;
      const i =
        rail.scrollLeft >= maxScroll - 2
          ? cards.length - 1
          : Math.max(0, Math.min(cards.length - 1, Math.round(rail.scrollLeft / Math.max(1, step))));
      if (i !== indexRef.current) {
        indexRef.current = i;
        onChangeRef.current?.(i);
      }
      const pips = pipsRef.current?.children;
      if (pips) for (let k = 0; k < pips.length; k += 1) pips[k].classList.toggle('is-on', k === i);
    };
    const onScroll = () => {
      if (!raf) raf = requestAnimationFrame(tilt);
    };
    rail.addEventListener('scroll', onScroll, { passive: true });
    tilt();
    return () => {
      rail.removeEventListener('scroll', onScroll);
      cancelAnimationFrame(raf);
    };
  }, [items.length]);

  if (items.length === 0) return null;

  return (
    <section aria-label="Kartu sorotan" className="select-none">
      <div ref={railRef} className="rk-rail" data-swipe-ignore="true" data-pull-ignore="true">
        {items.map((card) => (
          <RailCard key={card.id} card={card} />
        ))}
      </div>
      {items.length > 1 && (
        <div ref={pipsRef} className="rk-pips" aria-hidden="true">
          {items.map((card, i) => (
            <i key={card.id} className={i === 0 ? 'is-on' : ''} />
          ))}
        </div>
      )}
    </section>
  );
};
