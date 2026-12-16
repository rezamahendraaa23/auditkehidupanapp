import React from 'react';
import type { PeriodSummary } from '../../types/finance';
import { PrivacyAmount } from '../common/PrivacyAmount';

interface CashflowCompareCardProps {
  summary: PeriodSummary;
  onOpen?: (origin?: HTMLElement) => void;
}

/**
 * "Arus uang" figure of the Rincian grid: money in, and one thin bar split into what went
 * out, what was saved, and what is left.
 */
export const CashflowCompareCard: React.FC<CashflowCompareCardProps> = ({ summary, onOpen }) => {
  const income = Math.max(0, summary.totalIncome);
  const outPct = income > 0 ? Math.round((summary.totalExpense / income) * 100) : 0;
  const savePct = income > 0 ? Math.round((summary.totalSavings / income) * 100) : 0;
  const left = Math.max(0, income - summary.totalExpense - summary.totalSavings);

  const body = (
    <>
      <span className="rk-k">Arus uang</span>
      <span className="rk-qv">
        <PrivacyAmount amount={summary.totalIncome} compact />
      </span>
      <span className="rk-qs">
        {outPct}% keluar, {savePct}% ditabung
      </span>
      <span className="rk-spacer" />
      <span className="rk-stackbar" aria-hidden="true">
        <i style={{ flex: Math.max(0, summary.totalExpense), background: 'var(--over)' }} />
        <i style={{ flex: Math.max(0, summary.totalSavings), background: 'var(--ok)' }} />
        <i style={{ flex: income > 0 ? left : 1, background: 'var(--line-2)' }} />
      </span>
    </>
  );

  return onOpen ? (
    <button
      type="button"
      className="rk-q rk-press"
      onClick={(e) => onOpen(e.currentTarget)}
      aria-label={`Arus uang, ${outPct}% keluar, ${savePct}% ditabung. Lihat pengeluaran per kategori`}
    >
      {body}
    </button>
  ) : (
    <div className="rk-q">{body}</div>
  );
};
