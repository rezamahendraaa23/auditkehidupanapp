import React from 'react';
import type { PeriodSummary } from '../../types/finance';
import { PrivacyAmount } from '../common/PrivacyAmount';
import { ThinAmount } from '../../screens/anggaranKalenderUi';

interface BudgetHealthHeroProps {
  summary: PeriodSummary;
  onSelectCategory: (categoryId: string) => void;
}

const R = 46;
const C = 2 * Math.PI * R;
const GAP = 2.5;

// A thin ring split into category-coloured segments (drawn in one after another), beside
// what is left of every limited budget this period.
export const BudgetHealthHero: React.FC<BudgetHealthHeroProps> = ({ summary, onSelectCategory }) => {
  const budgeted = summary.categories.filter((c) => c.limit !== null && c.limit > 0);
  const totalLimit = budgeted.reduce((s, c) => s + (c.limit ?? 0), 0);
  const totalBudgetSpent = budgeted.reduce((s, c) => s + c.spent, 0);
  const totalRemaining = totalLimit - totalBudgetSpent;
  const usedPct = totalLimit > 0 ? Math.round((totalBudgetSpent / totalLimit) * 100) : 0;

  const exceededCount = summary.categories.filter((c) => c.status === 'exceeded').length;
  const warningCount = summary.categories.filter((c) => c.status === 'warning').length;

  // Over 100% the ring is full; each category keeps its share of the drawn part
  const scale = totalBudgetSpent > totalLimit && totalBudgetSpent > 0 ? totalLimit / totalBudgetSpent : 1;
  let offset = 0;
  const segments = budgeted
    .filter((c) => c.spent > 0)
    .map((c) => {
      const len = Math.max(0.5, (c.spent / Math.max(1, totalLimit)) * scale * C - GAP);
      const seg = { id: c.category.id, name: c.category.name, color: c.category.color, len, offset };
      offset += len + GAP;
      return seg;
    });

  // Where income went this period (kept from the old allocation ribbon)
  const ribbonBase = Math.max(summary.totalIncome, summary.totalExpense + summary.totalSavings, 1);
  const expShare = Math.min(100, (summary.totalExpense / ribbonBase) * 100);
  const savShare = Math.min(100 - expShare, (summary.totalSavings / ribbonBase) * 100);
  const freeShare = Math.max(0, 100 - expShare - savShare);

  return (
    <section aria-label="Kesehatan anggaran periode" className="pt-8">
      <div className="flex items-center gap-[22px]">
        <div className="ak-ring">
          <svg viewBox="0 0 100 100" role="img" aria-label={`Pemakaian jatah anggaran ${usedPct} persen`}>
            <circle cx="50" cy="50" r={R} fill="none" stroke="var(--line-2)" strokeWidth="1" />
            {segments.map((seg, i) => (
              <circle
                key={seg.id}
                className="ak-seg"
                cx="50"
                cy="50"
                r={R}
                fill="none"
                stroke={seg.color}
                strokeWidth="3"
                strokeDasharray={`${seg.len} ${C}`}
                strokeDashoffset={-seg.offset}
                style={{ animationDelay: `${i * 110}ms`, cursor: 'pointer' }}
                onClick={() => onSelectCategory(seg.id)}
              >
                <title>{seg.name}</title>
              </circle>
            ))}
          </svg>
          <div className="ak-ring-c">
            <strong className="num-tabular">{usedPct}%</strong>
            <span>terpakai</span>
          </div>
        </div>

        <div className="min-w-0 flex-1">
          <div className="ak-k">{totalRemaining < 0 ? 'Jatah terlampaui' : 'Sisa jatah berbatas'}</div>
          <ThinAmount
            value={Math.abs(totalRemaining)}
            size={Math.abs(totalRemaining) >= 10_000_000 ? 30 : 36}
            className={`mt-2 ${totalRemaining < 0 ? 'ak-over' : ''}`}
          />
          <div className="ak-readout num-tabular">
            Kepake <PrivacyAmount amount={totalBudgetSpent} compact /> dari{' '}
            <PrivacyAmount amount={totalLimit} compact />
          </div>
          <div className="mt-1 text-[12.5px] font-semibold">
            {exceededCount > 0 && <span className="ak-over">{exceededCount} pos lewat</span>}
            {exceededCount > 0 && warningCount > 0 && <span style={{ color: 'var(--text-muted)' }}>, </span>}
            {warningCount > 0 && <span className="ak-warn">{warningCount} hampir habis</span>}
            {exceededCount === 0 && warningCount === 0 && <span className="ak-ok">Semua pos aman</span>}
          </div>
        </div>
      </div>

      <div className="mt-7" aria-label="Pembagian pemasukan periode ini">
        <div className="flex h-[2px] w-full gap-[3px]" aria-hidden="true">
          {expShare > 0 && <span style={{ width: `${expShare}%`, background: 'var(--ink)' }} />}
          {savShare > 0 && <span style={{ width: `${savShare}%`, background: 'var(--ok)' }} />}
          {freeShare > 0 && <span style={{ width: `${freeShare}%`, background: 'var(--line-2)' }} />}
        </div>
        <div className="mt-2 flex justify-between text-[11.5px]" style={{ color: 'var(--text-muted)' }}>
          <span>Keluar {Math.round(expShare)}%</span>
          <span>Tabung {Math.round(savShare)}%</span>
          <span>Sisa {Math.round(freeShare)}%</span>
        </div>
      </div>
    </section>
  );
};
