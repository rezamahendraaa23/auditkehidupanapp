import React from 'react';
import type { PeriodSummary } from '../../types/finance';
import { PrivacyAmount } from '../common/PrivacyAmount';
import { Ruas } from '../reka-ui/RekaUi';

interface SavingsRateChartProps {
  periods: PeriodSummary[];
  selectedSummary: PeriodSummary;
  targetPercent: number;
  onOpen?: () => void;
}

/**
 * "Tingkat tabungan" figure of the Rincian grid: this period's savings rate, the period
 * before it, and a hairline toward the target.
 */
export const SavingsRateChart: React.FC<SavingsRateChartProps> = ({
  periods,
  selectedSummary,
  targetPercent,
  onOpen,
}) => {
  const idx = periods.findIndex((p) => p.period.id === selectedSummary.period.id);
  const before = idx > 0 ? periods[idx - 1] : null;
  const rate = selectedSummary.savingsRatePercent;
  const toTarget = targetPercent > 0 ? (rate / targetPercent) * 100 : 0;

  const body = (
    <>
      <span className="rk-k">Tingkat tabungan</span>
      <span className="rk-qv">{rate.toFixed(0)}%</span>
      <span className="rk-qs">
        Target {targetPercent}%
        {before ? `, lalu ${before.savingsRatePercent.toFixed(0)}%` : ''}
      </span>
      <span className="rk-qs" style={{ marginTop: 2 }}>
        <PrivacyAmount amount={selectedSummary.totalSavings} compact /> periode ini
      </span>
      <span className="rk-spacer" />
      <Ruas pct={toTarget} tone="ok" slim label={`${Math.round(toTarget)}% dari target tabungan`} />
    </>
  );

  return onOpen ? (
    <button type="button" className="rk-q rk-press" onClick={onOpen}>
      {body}
    </button>
  ) : (
    <div className="rk-q">{body}</div>
  );
};
