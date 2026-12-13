import React, { useLayoutEffect, useRef } from 'react';
import { formatRupiah, formatRupiahNumberOnly } from '../../engine/date';
import { useAppStore } from '../../store/useAppStore';
import { isInViewport, prefersReducedMotion, rollAmount, stopRoll } from './amountTicker';

interface PrivacyAmountProps {
  amount: number;
  compact?: boolean;
  hidePrefix?: boolean;
  signed?: boolean;
  className?: string;
  /** Count up from 0 when it appears and roll to new values (default on) */
  animate?: boolean;
}

function formatAmount(value: number, compact: boolean, hidePrefix: boolean, signed: boolean): string {
  const body = hidePrefix
    ? formatRupiahNumberOnly(Math.abs(value), compact)
    : formatRupiah(Math.abs(value), compact);
  const prefix = value < 0 ? '-' : signed && value > 0 ? '+' : '';
  return `${prefix}${body}`;
}

export const PrivacyAmount: React.FC<PrivacyAmountProps> = ({
  amount,
  compact = false,
  hidePrefix = false,
  signed = false,
  className = '',
  animate = true,
}) => {
  const { state } = useAppStore();
  const hidden = state.settings.privacyHidden;
  const textRef = useRef<HTMLSpanElement>(null);
  const shownRef = useRef<number | null>(null);

  const finalText = formatAmount(amount, compact, hidePrefix, signed);

  // Runs before paint: a newly shown amount starts at 0 and a changed one rolls from
  // its old value. React renders the final text; the shared ticker only rewrites the
  // text node in between, so there is no per-frame re-render.
  useLayoutEffect(() => {
    const span = textRef.current;
    const node = span?.firstChild;
    if (!span || !(node instanceof Text)) return;
    // Same amount as last time means the effect re-ran because the amount came back
    // into view (first mount, or its kept tab was shown again): count up from 0.
    // A different amount is a real change: roll from the old value.
    const prev = shownRef.current;
    const from = prev === null || prev === amount ? 0 : prev;
    shownRef.current = amount;
    if (!animate || hidden || prefersReducedMotion() || !isInViewport(span)) {
      stopRoll(node, finalText);
      return;
    }
    rollAmount(node, from, amount, (v) => formatAmount(v, compact, hidePrefix, signed));
    return () => stopRoll(node, finalText);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [amount, compact, hidePrefix, signed]);

  // Hidden amounts are blurred instead of replaced, so the toggle animates in place
  // and the layout does not jump. Screen readers get a label, not the blurred digits.
  return (
    <span
      className={`num-tabular privacy-amount ${hidden ? 'is-hidden' : ''} ${className}`}
      aria-label={hidden ? 'Nominal disembunyikan' : undefined}
    >
      <span ref={textRef} aria-hidden={hidden || undefined}>
        {finalText}
      </span>
    </span>
  );
};
