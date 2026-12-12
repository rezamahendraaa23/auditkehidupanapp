import React from 'react';
import { formatRupiah, formatRupiahNumberOnly } from '../../engine/date';
import { useAppStore } from '../../store/useAppStore';

interface PrivacyAmountProps {
  amount: number;
  compact?: boolean;
  hidePrefix?: boolean;
  signed?: boolean;
  className?: string;
}

export const PrivacyAmount: React.FC<PrivacyAmountProps> = ({
  amount,
  compact = false,
  hidePrefix = false,
  signed = false,
  className = '',
}) => {
  const { state } = useAppStore();

  if (state.settings.privacyHidden) {
    const prefix = signed ? (amount > 0 ? '+' : amount < 0 ? '-' : '') : '';
    return (
      <span
        className={`num-tabular tracking-widest ${className}`}
        aria-label="Nominal disembunyikan"
      >
        {prefix}
        {hidePrefix ? '••••••' : 'Rp••••••'}
      </span>
    );
  }

  const formatted = hidePrefix
    ? formatRupiahNumberOnly(Math.abs(amount), compact)
    : formatRupiah(Math.abs(amount), compact);

  let prefix = '';
  if (amount < 0) prefix = '-';
  else if (signed && amount > 0) prefix = '+';

  return <span className={`num-tabular ${className}`}>{`${prefix}${formatted}`}</span>;
};
