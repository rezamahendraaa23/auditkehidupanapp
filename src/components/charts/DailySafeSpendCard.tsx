import React from 'react';
import type { PeriodSummary } from '../../types/finance';
import { PrivacyAmount } from '../common/PrivacyAmount';

interface DailySafeSpendCardProps {
  summary: PeriodSummary;
}

export const DailySafeSpendCard: React.FC<DailySafeSpendCardProps> = ({ summary }) => {
  const timePct = Math.min(
    86,
    Math.max(14, (summary.period.elapsedDays / Math.max(1, summary.period.totalDays)) * 100)
  );
  const spendCap =
    summary.totalIncome > 0
      ? Math.max(1, summary.totalIncome - Math.max(summary.totalSavings, summary.savingsTargetAmount))
      : Math.max(1, summary.totalPlannedBudget);
  const spendPct = Math.min(100, Math.max(0, (summary.totalExpense / spendCap) * 100));

  const statusText =
    summary.pacingStatus === 'hemat'
      ? 'Lebih hemat'
      : summary.pacingStatus === 'cepat'
        ? 'Agak cepat'
        : 'Sesuai laju';

  return (
    <article
      className="flex flex-col justify-between overflow-hidden rounded-[24px] border shadow-md"
      style={{
        background: 'var(--card-pace-bg)',
        borderColor: 'var(--border-subtle)',
        boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.07)',
      }}
    >
      <div className="px-4 pb-3 pt-4">
        <h2 className="text-[13px] font-semibold" style={{ color: 'var(--text-secondary)' }}>
          Batas Aman
        </h2>
        <div className="mt-1 flex items-baseline gap-1">
          <span className="text-[26px] font-bold leading-tight">
            <PrivacyAmount amount={summary.dailySafeSpend} compact />
          </span>
          <span className="text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
            / hari
          </span>
        </div>
        <p className="mt-0.5 text-xs font-medium" style={{ color: 'var(--text-muted)' }}>
          {statusText}
        </p>
      </div>

      {/* Edge-to-edge full-bleed pacing slab with crisp vertical "Hari ini" needle (exact Reference 4) */}
      <div
        className="relative h-[68px] w-full overflow-hidden border-t"
        style={{
          backgroundColor: 'var(--card-pace-track)',
          borderColor: 'rgba(255,255,255,0.08)',
        }}
      >
        {/* Spent fill bar */}
        <div
          className="absolute inset-y-0 left-0 transition-all duration-500 ease-[cubic-bezier(0.22,1,0.36,1)]"
          style={{
            width: `${spendPct}%`,
            background: 'linear-gradient(90deg, var(--card-pace-fill) 0%, #8A6D19 100%)',
          }}
        />

        {/* Crisp full-height "Hari ini" marker line */}
        <div
          className="absolute inset-y-0 w-[2.5px]"
          style={{
            left: `${timePct}%`,
            backgroundColor: 'var(--text-primary)',
            boxShadow: '0 0 8px rgba(255,255,255,0.35)',
          }}
          aria-hidden="true"
        />

        {/* Labels neatly positioned on whichever side of the needle has wider space */}
        <div
          className="relative z-10 flex h-full flex-col justify-between py-2 text-[11px] font-bold"
          style={
            timePct <= 55
              ? { paddingLeft: `calc(${timePct}% + 9px)`, paddingRight: '10px' }
              : { paddingLeft: '10px', paddingRight: `calc(${100 - timePct}% + 9px)` }
          }
        >
          <span className="num-tabular">{Math.round(spendPct)}%</span>
          <span style={{ color: 'var(--text-secondary)' }}>Hari ini</span>
        </div>
      </div>
    </article>
  );
};
