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
  /** Roll smoothly when the value itself changes (never replays on mount/tab switch) */
  animate?: boolean;
}

function formatAmount(value: number, compact: boolean, hidePrefix: boolean, signed: boolean): string {
  const body = hidePrefix
    ? formatRupiahNumberOnly(Math.abs(value), compact)
    : formatRupiah(Math.abs(value), compact);
  const prefix = value < 0 ? '-' : signed && value > 0 ? '+' : '';
  return `${prefix}${body}`;
}

export const PrivacyAmount: React.FC<PrivacyAmountProps> = React.memo(({
  amount,
  compact = false,
  hidePrefix = false,
  signed = false,
  className = '',
  animate = false,
}) => {
  const { state } = useAppStore();
  const hidden = state.settings.privacyHidden;
  const textRef = useRef<HTMLSpanElement>(null);
  const prevAmountRef = useRef<number>(amount);

  const finalText = formatAmount(amount, compact, hidePrefix, signed);

  // Only roll when an explicit animated figure actually changes value; never trigger
  // synchronous layout reads (getBoundingClientRect) or rAF loops during tab switches.
  useEffect(() => {
    const prev = prevAmountRef.current;
    prevAmountRef.current = amount;
    const span = textRef.current;
    const node = span?.firstChild;
    if (!span || !(node instanceof Text)) return;
    if (!animate || hidden || prev === amount || prefersReducedMotion()) {
      stopRoll(node, finalText);
      return;
    }
    rollAmount(node, prev, amount, (v) => formatAmount(v, compact, hidePrefix, signed));
    return () => stopRoll(node, finalText);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [amount, compact, hidePrefix, signed, animate, hidden]);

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
