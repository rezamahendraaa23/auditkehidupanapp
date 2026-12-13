import React from 'react';
import type { CategoryBudgetProgress, PeriodSummary } from '../../types/finance';
import { PrivacyAmount } from '../common/PrivacyAmount';
import { AppIcon } from '../icons/Icons';

interface BudgetHealthHeroProps {
  summary: PeriodSummary;
  selectedCategoryId: string | null;
  onSelectCategory: (categoryId: string) => void;
  onAddCategory: () => void;
}

// Sculpted 3D Budget Health Orb: animated multi-segment SVG radial ring + live allocation ribbon.
export const BudgetHealthHero: React.FC<BudgetHealthHeroProps> = ({
  summary,
  selectedCategoryId,
  onSelectCategory,
  onAddCategory,
}) => {
  const budgeted = summary.categories.filter((c) => c.limit !== null && c.limit > 0);
  const totalLimit = budgeted.reduce((s, c) => s + (c.limit ?? 0), 0);
  const totalBudgetSpent = budgeted.reduce((s, c) => s + c.spent, 0);
  const totalRemaining = totalLimit - totalBudgetSpent;
  const usedPct =
    totalLimit > 0 ? Math.min(100, Math.round((totalBudgetSpent / totalLimit) * 100)) : 0;

  const exceededCount = summary.categories.filter((c) => c.status === 'exceeded').length;
  const warningCount = summary.categories.filter((c) => c.status === 'warning').length;

  // Radial ring geometry
  const radius = 44;
  const circumference = 2 * Math.PI * radius;
  const spentTotalForArcs = Math.max(1, totalBudgetSpent);
  const arcTotalSpan = Math.min(1, totalLimit > 0 ? totalBudgetSpent / totalLimit : 0);

  let cumulativeFraction = 0;
  const segments = budgeted
    .filter((c) => c.spent > 0)
    .map((c: CategoryBudgetProgress) => {
      const share = (c.spent / spentTotalForArcs) * arcTotalSpan;
      const segLen = Math.max(0.02, share) * circumference;
      const offset = -cumulativeFraction * circumference;
      cumulativeFraction += share;
      return {
        id: c.category.id,
        name: c.category.name,
        color: c.status === 'exceeded' ? '#FB7185' : c.category.color,
        segLen,
        offset,
      };
    });

  // Income allocation ribbon proportions
  const ribbonBase = Math.max(
    summary.totalIncome,
    summary.totalExpense + summary.totalSavings,
    1
  );
  const expShare = Math.min(100, (summary.totalExpense / ribbonBase) * 100);
  const savShare = Math.min(100 - expShare, (summary.totalSavings / ribbonBase) * 100);
  const freeShare = Math.max(0, 100 - expShare - savShare);

  return (
    <section
      aria-label="Visualisasi kesehatan anggaran periode"
      className="overflow-hidden rounded-[26px] border p-4 shadow-xl"
      style={{
        backgroundColor: 'var(--bg-surface)',
        borderColor: 'var(--border-strong)',
      }}
    >
      <div className="flex items-center gap-4">
        {/* Interactive Multi-Segment 3D Radial Ring */}
        <div className="relative h-[108px] w-[108px] shrink-0">
          <svg
            viewBox="0 0 110 110"
            className="h-full w-full -rotate-90"
            role="img"
            aria-label={`Pemakaian jatah anggaran ${usedPct} persen`}
          >
            <circle
              cx="55"
              cy="55"
              r={radius}
              fill="none"
              stroke="var(--bg-surface-3)"
              strokeWidth="11"
            />
            {segments.map((seg) => {
              const active = selectedCategoryId === seg.id;
              return (
                <circle
                  key={seg.id}
                  cx="55"
                  cy="55"
                  r={radius}
                  fill="none"
                  stroke={seg.color}
                  strokeWidth={active ? 13 : 10.5}
                  strokeLinecap="round"
                  strokeDasharray={`${Math.max(4, seg.segLen - 4)} ${circumference}`}
                  strokeDashoffset={seg.offset}
                  onClick={() => onSelectCategory(seg.id)}
                  className="cursor-pointer transition-[stroke-width,stroke-dasharray,stroke-dashoffset] duration-300"
                />
              );
            })}
          </svg>
          <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
            <span className="num-tabular text-xl font-bold leading-none">
              {usedPct}%
            </span>
            <span className="mt-0.5 text-[10px] font-medium" style={{ color: 'var(--text-muted)' }}>
              terpakai
            </span>
          </div>
        </div>

        {/* Summary & Quick Add */}
        <div className="min-w-0 flex-1">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold" style={{ color: 'var(--text-secondary)' }}>
              {totalRemaining < 0 ? 'Jatah terlampaui' : 'Sisa jatah berbatas'}
            </span>
            <button
              type="button"
              onClick={onAddCategory}
              className="pressable flex min-h-[34px] items-center gap-1 rounded-full px-3 text-[11px] font-bold shadow-sm"
              style={{ backgroundColor: 'var(--fab-bg)', color: 'var(--fab-fg)' }}
            >
              <AppIcon name="plus" size={13} />
              <span>Pos</span>
            </button>
          </div>

          <div
            className="mt-1 text-2xl font-bold leading-tight"
            style={{ color: totalRemaining < 0 ? 'var(--danger-fg)' : 'var(--text-primary)' }}
          >
            <PrivacyAmount amount={Math.abs(totalRemaining)} />
          </div>

          <div className="mt-1 text-xs" style={{ color: 'var(--text-muted)' }}>
            Terpakai <PrivacyAmount amount={totalBudgetSpent} compact /> /{' '}
            <PrivacyAmount amount={totalLimit} compact />
          </div>

          <div className="mt-2 flex flex-wrap gap-1.5">
            {exceededCount > 0 && (
              <span
                className="rounded-full px-2 py-0.5 text-[10px] font-bold"
                style={{ backgroundColor: 'var(--danger-bg)', color: 'var(--danger-fg)' }}
              >
                {exceededCount} melebihi
              </span>
            )}
            {warningCount > 0 && (
              <span
                className="rounded-full px-2 py-0.5 text-[10px] font-bold"
                style={{ backgroundColor: 'var(--warn-bg)', color: 'var(--warn-fg)' }}
              >
                {warningCount} hampir habis
              </span>
            )}
            {exceededCount === 0 && warningCount === 0 && (
              <span
                className="rounded-full px-2 py-0.5 text-[10px] font-bold"
                style={{ backgroundColor: 'var(--safe-bg)', color: 'var(--safe-fg)' }}
              >
                Semua pos aman
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Proportional Income Allocation Ribbon */}
      <div className="mt-3.5 border-t pt-3" style={{ borderColor: 'var(--border-subtle)' }}>
        <div className="flex h-2.5 w-full gap-1 overflow-hidden rounded-full bg-black/15 p-[1px]">
          {expShare > 0 && (
            <div
              className="h-full rounded-full transition-[width] duration-500"
              style={{
                width: `${Math.max(4, expShare)}%`,
                backgroundColor: '#C85334',
              }}
              title="Pengeluaran"
            />
          )}
          {savShare > 0 && (
            <div
              className="h-full rounded-full transition-[width] duration-500"
              style={{
                width: `${Math.max(4, savShare)}%`,
                backgroundColor: '#168453',
              }}
              title="Tabungan"
            />
          )}
          {freeShare > 0 && (
            <div
              className="h-full rounded-full transition-[width] duration-500"
              style={{
                width: `${freeShare}%`,
                backgroundColor: 'var(--bg-surface-3)',
              }}
              title="Sisa dana"
            />
          )}
        </div>
        <div
          className="mt-1.5 flex items-center justify-between text-[10.5px] font-semibold"
          style={{ color: 'var(--text-muted)' }}
        >
          <span>Keluar {Math.round(expShare)}%</span>
          <span>Tabung {Math.round(savShare)}%</span>
          <span>Sisa {Math.round(freeShare)}%</span>
        </div>
      </div>
    </section>
  );
};
