import React from 'react';

/**
 * RÉKA brand marks. Straight strokes 8 units wide on a 48-unit cap height, mitred
 * corners, A without a crossbar: the same drawing rules as the sibling KALA app. Only the E is
 * different: its three bars stand apart from the stem, and a gold grain of rice sits
 * where the accent of É goes ("ilmu padi": the fuller it gets, the lower it bows).
 */

export const REKA_GOLD = '#D9A93B';
export const REKA_GOLD_DEEP = '#B8861E';

const R = 'M4 48V4H26L34 12V18L26 26H8M22 26L36 48';
const E = 'M50 0V48 M60 4H80 M60 24H76 M60 44H80';
const K = 'M94 0V48M128 0L100 24L128 48';
const A = 'M136 48L156 2L176 48';
const GRAIN = 'M0 -7 C4 -4 4 4 0 7 C-4 4 -4 -4 0 -7 Z';

interface MarkProps {
  /** Rendered height in px */
  height?: number;
  /** Grain colour; defaults to gold */
  grainColor?: string;
  className?: string;
  style?: React.CSSProperties;
}

/** The full RÉKA wordmark, in currentColor with a gold grain */
export const RekaWordmark: React.FC<MarkProps> = ({ height = 24, grainColor = REKA_GOLD, className, style }) => (
  <svg
    role="img"
    aria-label="RÉKA"
    viewBox="-2 -26 182 80"
    height={height}
    className={className}
    style={style}
    fill="none"
    stroke="currentColor"
    strokeWidth={8}
    strokeLinejoin="miter"
  >
    <path d={R} />
    <path d={E} />
    <path d={K} />
    <path d={A} />
    <path d={GRAIN} transform="translate(66 -15) rotate(30)" fill={grainColor} stroke="none" />
  </svg>
);

/** Just the É with its grain: the app icon and small badges */
export const RekaMark: React.FC<MarkProps> = ({ height = 24, grainColor = REKA_GOLD, className, style }) => (
  <svg
    role="img"
    aria-label="RÉKA"
    viewBox="42 -26 44 80"
    height={height}
    className={className}
    style={style}
    fill="none"
    stroke="currentColor"
    strokeWidth={8}
  >
    <path d={E} />
    <path d={GRAIN} transform="translate(66 -15) rotate(30)" fill={grainColor} stroke="none" />
  </svg>
);
