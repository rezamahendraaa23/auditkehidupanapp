import React from 'react';
import type { PeriodSummary } from '../../types/finance';
import { PrivacyAmount } from '../common/PrivacyAmount';

interface CashflowCompareCardProps {
  summary: PeriodSummary;
}

export const CashflowCompareCard: React.FC<CashflowCompareCardProps> = ({
  summary,
}) => {
  const maxVal = Math.max(summary.totalIncome, summary.totalExpense, 1);
  const inHeight = Math.max(26, Math.round((summary.totalIncome / maxVal) * 100));
  const outHeight = Math.max(
    summary.totalExpense > 0 ? 28 : 10,
    Math.round((summary.totalExpense / maxVal) * 100)
  );

  return (
    <article
      className="flex flex-1 flex-col justify-between overflow-hidden rounded-[24px] border shadow-md"
      style={{
        background: 'var(--card-flow-bg)',
        borderColor: 'var(--border-subtle)',
        boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.07)',
      }}
    >
      <div className="px-4 pb-3 pt-4">
        <h2 className="text-[13px] font-semibold" style={{ color: 'var(--text-secondary)' }}>
          Arus Uang
        </h2>
        <div className="mt-1 flex items-baseline gap-1">
          <span className="text-[26px] font-bold leading-tight">
            <PrivacyAmount amount={summary.totalIncome} compact />
          </span>
          <span className="text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
            masuk
          </span>
        </div>
        <p className="mt-0.5 text-xs" style={{ color: 'var(--text-muted)' }}>
          {Math.round(summary.expenseRatioPercent)}% terpakai
        </p>
      </div>

      {/* Edge-to-edge wide side-by-side 3D beveled cashflow slabs (exact Reference 4) */}
      <div className="grid h-[186px] grid-cols-2 items-end gap-[2px] px-0 pt-2">
        <div
          className="flex flex-col justify-start p-2.5 transition-all duration-500 ease-[cubic-bezier(0.22,1,0.36,1)]"
          style={{
            height: `${inHeight}%`,
            background: 'linear-gradient(180deg, #91B8FF 0%, #6D9CFA 100%)',
            color: '#091124',
            boxShadow: 'inset 0 1.5px 0 rgba(255,255,255,0.5)',
          }}
        >
          <span className="num-tabular text-[11px] font-bold leading-tight">
            <PrivacyAmount amount={summary.totalIncome} compact />
          </span>
          <span className="text-[10px] font-semibold opacity-80">masuk</span>
        </div>

        <div
          className="flex flex-col justify-start p-2.5 transition-all duration-500 ease-[cubic-bezier(0.22,1,0.36,1)]"
          style={{
            height: `${outHeight}%`,
            background: 'linear-gradient(180deg, #2B62CC 0%, #1B4291 100%)',
            color: '#FFFFFF',
            boxShadow: 'inset 0 1.5px 0 rgba(160, 198, 255, 0.5)',
          }}
        >
          <span className="num-tabular text-[11px] font-bold leading-tight">
            <PrivacyAmount amount={summary.totalExpense} compact />
          </span>
          <span className="text-[10px] font-semibold text-white/85">keluar</span>
        </div>
      </div>
    </article>
  );
};
