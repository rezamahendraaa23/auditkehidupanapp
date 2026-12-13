import React from 'react';
import { formatRupiah, formatRupiahNumberOnly } from '../../engine/date';
import { useAppStore } from '../../store/useAppStore';
import { useCountUp } from './useCountUp';

interface PrivacyAmountProps {
  amount: number;
  compact?: boolean;
  hidePrefix?: boolean;
  signed?: boolean;
  className?: string;
  /** Roll the number into place when it first shows or changes */
  animate?: boolean;
}

export const PrivacyAmount: React.FC<PrivacyAmountProps> = ({
  amount,
  compact = false,
  hidePrefix = false,
  signed = false,
  className = '',
  animate = false,
}) => {
  const { state } = useAppStore();
  const hidden = state.settings.privacyHidden;
  const shown = useCountUp(amount, animate);

  const formatted = hidePrefix
    ? formatRupiahNumberOnly(Math.abs(shown), compact)
    : formatRupiah(Math.abs(shown), compact);

  let prefix = '';
  if (shown < 0) prefix = '-';
  else if (signed && shown > 0) prefix = '+';

  // Hidden amounts are blurred instead of replaced, so the toggle animates in place
  // and the layout does not jump. Screen readers get a label, not the blurred digits.
  return (
    <span
      className={`num-tabular privacy-amount ${hidden ? 'is-hidden' : ''} ${className}`}
      aria-label={hidden ? 'Nominal disembunyikan' : undefined}
    >
      <span aria-hidden={hidden || undefined}>{`${prefix}${formatted}`}</span>
    </span>
  );
};
