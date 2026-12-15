import React, { useEffect, useRef, useState } from 'react';

export type RekaMood = 'idle' | 'listening' | 'thinking' | 'happy' | 'sad';

interface RekaBuddyProps {
  mood: RekaMood;
  size?: number;
  /** Live mic loudness 0..1, read every frame while listening (no re-render) */
  levelRef?: React.MutableRefObject<number>;
  /** Eyes follow the finger/pointer anywhere on screen */
  followPointer?: boolean;
  onTap?: () => void;
  label?: string;
  className?: string;
}

/**
 * Réka: just two capsule eyes in the text colour, nothing else. Expression comes from the eyes
 * (look up while thinking, smile-arcs when happy, lower when sad); a small mouth shows
 * only while the user talks and opens with their voice. It blinks now and then and
 * follows the finger; nothing else moves on its own.
 */
export const RekaBuddy: React.FC<RekaBuddyProps> = ({
  mood,
  size = 72,
  levelRef,
  followPointer = false,
  onTap,
  label = 'Réka',
  className = '',
}) => {
  const rootRef = useRef<SVGSVGElement>(null);
  const eyesRef = useRef<SVGGElement>(null);
  const mouthRef = useRef<SVGRectElement>(null);
  const [poked, setPoked] = useState(0);

  useEffect(() => {
    if (!followPointer) return;
    let raf = 0;
    const onMove = (e: PointerEvent) => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        const svg = rootRef.current;
        const eyes = eyesRef.current;
        if (!svg || !eyes) return;
        const r = svg.getBoundingClientRect();
        const dx = e.clientX - (r.left + r.width / 2);
        const dy = e.clientY - (r.top + r.height / 2);
        const dist = Math.hypot(dx, dy) || 1;
        const reach = Math.min(1, dist / 180);
        eyes.style.transform = `translate(${((dx / dist) * 4 * reach).toFixed(2)}px, ${((dy / dist) * 3 * reach).toFixed(2)}px)`;
      });
    };
    window.addEventListener('pointermove', onMove, { passive: true });
    window.addEventListener('pointerdown', onMove, { passive: true });
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerdown', onMove);
    };
  }, [followPointer]);

  // The mouth opens with the voice
  useEffect(() => {
    const mouth = mouthRef.current;
    if (!mouth) return;
    if (mood !== 'listening' || !levelRef) {
      mouth.setAttribute('height', '3');
      mouth.setAttribute('y', '71');
      return;
    }
    let raf = 0;
    let smooth = 0;
    const tick = () => {
      smooth += (levelRef.current - smooth) * 0.3;
      const h = 3 + smooth * 12;
      mouth.setAttribute('height', h.toFixed(2));
      mouth.setAttribute('y', (72.5 - h / 2).toFixed(2));
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [mood, levelRef]);

  useEffect(() => {
    if (!poked) return;
    const t = window.setTimeout(() => setPoked(0), 360);
    return () => window.clearTimeout(t);
  }, [poked]);

  const interactive = !!onTap;
  const tap = () => {
    setPoked(Date.now());
    onTap?.();
  };

  return (
    <svg
      ref={rootRef}
      viewBox="0 0 100 100"
      width={size}
      height={size}
      className={`reka ${className}`}
      data-mood={mood}
      data-poked={poked ? 'true' : undefined}
      role={interactive ? 'button' : 'img'}
      tabIndex={interactive ? 0 : undefined}
      aria-label={label}
      onClick={interactive ? tap : undefined}
      onKeyDown={
        interactive
          ? (e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                tap();
              }
            }
          : undefined
      }
      style={{ overflow: 'visible', cursor: interactive ? 'pointer' : undefined, touchAction: 'manipulation' }}
    >
      <g className="k-body">
        {/* Large clear hit area for taps; draws nothing */}
        <rect x="0" y="0" width="100" height="100" fill="transparent" />

        {/* Eyes: open capsules, or smile arcs when happy */}
        <g ref={eyesRef} className="k-eyes-follow" style={{ transition: 'transform 140ms ease-out' }}>
          <g className="k-eyes">
            <rect x="28" y="26" width="13" height="32" rx="6.5" fill="currentColor" />
            <rect x="59" y="26" width="13" height="32" rx="6.5" fill="currentColor" />
          </g>
          <g className="k-eyes-happy" fill="none" stroke="currentColor" strokeWidth="7" strokeLinecap="round">
            <path d="M25 46 Q34.5 32 44 46" />
            <path d="M56 46 Q65.5 32 75 46" />
          </g>
        </g>
        <rect ref={mouthRef} className="k-mouth" x="43" y="71" width="14" height="3" rx="1.5" fill="currentColor" />
      </g>
    </svg>
  );
};
