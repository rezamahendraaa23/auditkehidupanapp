import React, { useEffect, useRef } from 'react';
import { formatRupiah, formatRupiahNumberOnly } from '../../engine/date';
import { useAppStore } from '../../store/useAppStore';
import { prefersReducedMotion, rollAmount, stopRoll } from './amountTicker';

interface PrivacyAmountProps {
  amount: number;
  compact?: boolean;
  hidePrefix?: boolean;
  signed?: boolean;
  className?: string;
  /** Roll from the old value when the amount changes. Never counts up on first show. */
  animate?: boolean;
}

function formatAmount(value: number, compact: boolean, hidePrefix: boolean, signed: boolean): string {
  const body = hidePrefix
    ? formatRupiahNumberOnly(Math.abs(value), compact)
    : formatRupiah(Math.abs(value), compact);
  const prefix = value < 0 ? '-' : signed && value > 0 ? '+' : '';
  return `${prefix}${body}`;
}

export const PrivacyAmount: React.FC<PrivacyAmountProps> = React.memo(function PrivacyAmount({
  amount,
  compact = false,
  hidePrefix = false,
  signed = false,
  className = '',
  animate = false,
}) {
  const { state } = useAppStore();
  const hidden = state.settings.privacyHidden;
  const textRef = useRef<HTMLSpanElement>(null);
  const prevAmountRef = useRef(amount);

  const finalText = formatAmount(amount, compact, hidePrefix, signed);

  // Amounts appear at their final value. Only a real change of value rolls, and that
  // needs no layout read, so showing a tab never forces the browser to measure anything.
  useEffect(() => {
    const prev = prevAmountRef.current;
    prevAmountRef.current = amount;
    if (!animate || prev === amount) return;
    const node = textRef.current?.firstChild;
    if (!(node instanceof Text)) return;
    if (hidden || prefersReducedMotion()) {
      stopRoll(node, finalText);
      return;
    }
    rollAmount(node, prev, amount, (v) => formatAmount(v, compact, hidePrefix, signed));
    return () => stopRoll(node, finalText);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [amount]);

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
});

const RP_IN_TEXT = /[-+]?Rp\s?[\d.,]+(?:\s?(?:jt|rb|juta|ribu))?/gi;

/** Masks every rupiah amount inside a sentence while privacy mode is on */
export function maskAmounts(text: string, hidden: boolean): string {
  return hidden ? text.replace(RP_IN_TEXT, 'Rp•••') : text;
}

/** A sentence that may contain amounts ("Terpakai Rp1,1jt dari Rp1,5jt") */
export const PrivacyText: React.FC<{ text: string }> = ({ text }) => {
  const { state } = useAppStore();
  return <>{maskAmounts(text, state.settings.privacyHidden)}</>;
};
