import React from 'react';
import type { PeriodSummary } from '../../types/finance';
import { formatShortDateId } from '../../engine/date';
import { PrivacyAmount } from '../common/PrivacyAmount';

interface SavingsRateChartProps {
  periods: PeriodSummary[];
  selectedSummary: PeriodSummary;
  targetPercent: number;
}

export const SavingsRateChart: React.FC<SavingsRateChartProps> = ({
  periods,
  selectedSummary,
  targetPercent,
}) => {
  const recent = periods.slice(-5);
  const maxRate = Math.max(
    targetPercent + 10,
    25,
    ...recent.map((p) => p.savingsRatePercent)
  );

  return (
    <article
      className="flex flex-col justify-between overflow-hidden rounded-[24px] border shadow-md"
      style={{
        background: 'var(--card-save-bg)',
        borderColor: 'var(--border-subtle)',
        boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.07)',
      }}
    >
      <div className="px-4 pb-3 pt-4">
        <div className="flex items-center justify-between gap-1">
          <h2 className="truncate text-[13px] font-semibold" style={{ color: 'var(--text-secondary)' }}>
            Tingkat Tabungan
          </h2>
        </div>

        <div className="num-tabular mt-1 text-[28px] font-bold leading-tight">
          {selectedSummary.savingsRatePercent.toFixed(0)}%
        </div>
        <p className="mt-0.5 truncate text-xs" style={{ color: 'var(--text-muted)' }}>
          <PrivacyAmount amount={selectedSummary.totalSavings} compact /> · Target {targetPercent}%
        </p>
      </div>

      {/* Edge-to-edge multi-period column strip with luminous emerald cap (exact Reference 4) */}
      <div
        className="grid h-[76px] divide-x border-t"
        style={{
          gridTemplateColumns: `repeat(${Math.max(recent.length, 3)}, minmax(0, 1fr))`,
          borderColor: 'rgba(255,255,255,0.07)',
          backgroundColor: 'rgba(16, 56, 42, 0.28)',
        }}
      >
        {recent.map((item) => {
          const isSelected = item.period.id === selectedSummary.period.id;
          const pctH = Math.max(
            12,
            Math.round((item.savingsRatePercent / maxRate) * 100)
          );
          const shortLbl =
            formatShortDateId(item.period.startDate).split(' ')[1] ?? 'Prd';

          return (
            <div
              key={item.period.id}
              className="relative flex flex-col justify-between overflow-hidden pt-1.5 text-center"
              style={{ borderColor: 'rgba(255,255,255,0.06)' }}
              title={`${item.period.label}: ${item.savingsRatePercent.toFixed(1)}%`}
            >
              <span
                className="relative z-10 text-[10px] font-semibold"
                style={{
                  color: isSelected ? 'var(--text-primary)' : 'var(--text-muted)',
                }}
              >
                {shortLbl}
              </span>

              <div className="relative flex h-[48px] items-end">
                <div
                  className="w-full transition-all duration-500 ease-[cubic-bezier(0.22,1,0.36,1)]"
                  style={{
                    height: `${pctH}%`,
                    background: isSelected
                      ? 'linear-gradient(180deg, #1E825B 0%, #104933 100%)'
                      : 'linear-gradient(180deg, rgba(52,211,153,0.22) 0%, rgba(16,73,51,0.2) 100%)',
                    borderTop: isSelected
                      ? '2px solid #34D399'
                      : '1px solid rgba(52,211,153,0.25)',
                  }}
                />
              </div>
            </div>
          );
        })}
      </div>
    </article>
  );
};
