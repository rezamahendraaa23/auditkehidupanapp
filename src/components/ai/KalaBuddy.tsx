import React, { useEffect, useId, useRef, useState } from 'react';

export type KalaMood = 'idle' | 'listening' | 'thinking' | 'happy' | 'sad';

interface KalaBuddyProps {
  mood: KalaMood;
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
 * Kala, the Tanya AI character: a round buddy with a gold coin on its antenna.
 * Blinks and floats on its own, follows the finger with its eyes, opens its mouth with
 * the user's voice, looks up while thinking, smiles when something is saved, and
 * squishes when tapped. Motion is written straight to the SVG, never via React state.
 */
export const KalaBuddy: React.FC<KalaBuddyProps> = ({
  mood,
  size = 72,
  levelRef,
  followPointer = false,
  onTap,
  label = 'Kala',
  className = '',
}) => {
  const uid = useId().replace(/:/g, '');
  const rootRef = useRef<SVGSVGElement>(null);
  const pupilsRef = useRef<SVGGElement>(null);
  const mouthRef = useRef<SVGEllipseElement>(null);
  const bodyRef = useRef<SVGGElement>(null);
  const [poked, setPoked] = useState(0);

  // Eyes follow the pointer
  useEffect(() => {
    if (!followPointer) return;
    let raf = 0;
    const onMove = (e: PointerEvent) => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        const svg = rootRef.current;
        const pupils = pupilsRef.current;
        if (!svg || !pupils) return;
        const r = svg.getBoundingClientRect();
        const dx = e.clientX - (r.left + r.width / 2);
        const dy = e.clientY - (r.top + r.height * 0.46);
        const dist = Math.hypot(dx, dy) || 1;
        const reach = Math.min(1, dist / 160);
        pupils.style.transform = `translate(${((dx / dist) * 3.2 * reach).toFixed(2)}px, ${((dy / dist) * 3 * reach).toFixed(2)}px)`;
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

  // Mouth and body move with the voice while listening
  useEffect(() => {
    const mouth = mouthRef.current;
    const body = bodyRef.current;
    if (mood !== 'listening' || !levelRef) {
      if (mouth) mouth.setAttribute('ry', '2');
      if (body) body.style.transform = '';
      return;
    }
    let raf = 0;
    let smooth = 0;
    const tick = () => {
      smooth += (levelRef.current - smooth) * 0.35;
      if (mouth) mouth.setAttribute('ry', (2 + smooth * 7).toFixed(2));
      if (body) body.style.transform = `scale(${(1 + smooth * 0.05).toFixed(3)}, ${(1 - smooth * 0.035).toFixed(3)})`;
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [mood, levelRef]);

  useEffect(() => {
    if (!poked) return;
    const t = window.setTimeout(() => setPoked(0), 480);
    return () => window.clearTimeout(t);
  }, [poked]);

  const dark = '#1A1527';
  const interactive = !!onTap;

  return (
    <svg
      ref={rootRef}
      viewBox="0 0 100 100"
      width={size}
      height={size}
      className={`kala ${className}`}
      data-mood={mood}
      data-poked={poked ? 'true' : undefined}
      role={interactive ? 'button' : 'img'}
      tabIndex={interactive ? 0 : undefined}
      aria-label={label}
      onClick={
        interactive
          ? () => {
              setPoked(Date.now());
              onTap?.();
            }
          : undefined
      }
      onKeyDown={
        interactive
          ? (e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                setPoked(Date.now());
                onTap?.();
              }
            }
          : undefined
      }
      style={{ overflow: 'visible', cursor: interactive ? 'pointer' : undefined, touchAction: 'manipulation' }}
    >
      <defs>
        <linearGradient id={`kb-${uid}`} x1="0.15" y1="0.05" x2="0.85" y2="1">
          <stop offset="0" stopColor="#B7BEFF" />
          <stop offset="0.5" stopColor="#7A6BF7" />
          <stop offset="1" stopColor="#D9609C" />
        </linearGradient>
        <radialGradient id={`kg-${uid}`} cx="0.78" cy="0.82" r="0.45">
          <stop offset="0" stopColor="#5FD3A3" stopOpacity="0.75" />
          <stop offset="1" stopColor="#5FD3A3" stopOpacity="0" />
        </radialGradient>
      </defs>

      <g className="k-float">
        <g className="k-squish">
          {/* Antenna with a gold coin */}
          <path d="M50 20 C50 13 54 9 58 7" fill="none" stroke="#8B7FF0" strokeWidth="3" strokeLinecap="round" />
          <g className="k-coin">
            <circle cx="59" cy="6.5" r="5.2" fill="#F2C063" />
            <circle cx="59" cy="6.5" r="2.6" fill="none" stroke="#C8912E" strokeWidth="1.3" />
          </g>

          <g ref={bodyRef} className="k-body" style={{ transformOrigin: '50px 92px' }}>
            <ellipse cx="50" cy="56" rx="38" ry="36" fill={`url(#kb-${uid})`} />
            <ellipse cx="50" cy="56" rx="38" ry="36" fill={`url(#kg-${uid})`} />
            <ellipse cx="36" cy="33" rx="13" ry="7" fill="#fff" opacity="0.28" transform="rotate(-18 36 33)" />

            {/* Cheeks */}
            <ellipse cx="25" cy="63" rx="6.5" ry="3.8" fill="#FF8FB8" opacity="0.6" />
            <ellipse cx="75" cy="63" rx="6.5" ry="3.8" fill="#FF8FB8" opacity="0.6" />

            {/* Open eyes */}
            <g className="k-eyes">
              <ellipse cx="37" cy="50" rx="9" ry="10.5" fill="#fff" />
              <ellipse cx="63" cy="50" rx="9" ry="10.5" fill="#fff" />
              <g ref={pupilsRef} className="k-pupils-follow" style={{ transition: 'transform 120ms ease-out' }}>
                <g className="k-pupils">
                  <circle cx="37" cy="51" r="5" fill={dark} />
                  <circle cx="63" cy="51" r="5" fill={dark} />
                  <circle cx="38.8" cy="49" r="1.6" fill="#fff" />
                  <circle cx="64.8" cy="49" r="1.6" fill="#fff" />
                </g>
              </g>
            </g>
            {/* Happy eyes */}
            <g className="k-eyes-happy" fill="none" stroke={dark} strokeWidth="3.4" strokeLinecap="round">
              <path d="M29 52 Q37 42 45 52" />
              <path d="M55 52 Q63 42 71 52" />
            </g>

            {/* Mouths, one shown per mood */}
            <path className="k-m-smile" d="M43 66 Q50 72 57 66" fill="none" stroke={dark} strokeWidth="3" strokeLinecap="round" />
            <ellipse ref={mouthRef} className="k-m-talk" cx="50" cy="68" rx="5" ry="2" fill={dark} />
            <circle className="k-m-o" cx="54" cy="68" r="2.6" fill={dark} />
            <path className="k-m-grin" d="M40 64 Q50 77 60 64 Z" fill={dark} />
            <path className="k-m-sad" d="M43 71 Q50 65 57 71" fill="none" stroke={dark} strokeWidth="3" strokeLinecap="round" />
          </g>
        </g>
      </g>
    </svg>
  );
};
