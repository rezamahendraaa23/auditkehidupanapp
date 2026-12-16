import React from 'react';
import type { PeriodSummary } from '../../types/finance';
import { PrivacyAmount } from '../common/PrivacyAmount';
import { mutedColor } from '../cards/dailySeries';

interface CategoryTreemapProps {
  summary: PeriodSummary;
  onSelectCategory?: (categoryId: string) => void;
}

/**
 * "Kategori teratas" figure of the Rincian grid: the biggest category, its share, and one
 * thin stacked bar of every category in its own (muted) colour. Tap opens that category.
 */
export const CategoryTreemap: React.FC<CategoryTreemapProps> = ({ summary, onSelectCategory }) => {
  const spentCats = summary.categories.filter((c) => c.spent > 0).sort((a, b) => b.spent - a.spent);

  if (spentCats.length === 0) {
    return (
      <div className="rk-q">
        <span className="rk-k">Kategori teratas</span>
        <span className="rk-qs" style={{ marginTop: 12, whiteSpace: 'normal' }}>
          Belum ada pengeluaran di periode ini.
        </span>
      </div>
    );
  }

  const total = Math.max(1, summary.totalExpense);
  const top = spentCats[0];
  const topPct = Math.round((top.spent / total) * 100);

  return (
    <button
      type="button"
      className="rk-q rk-press"
      onClick={() => onSelectCategory?.(top.category.id)}
      aria-label={`Kategori teratas ${top.category.name}, ${topPct}%. Buka riwayatnya`}
    >
      <span className="rk-k">Kategori teratas</span>
      <span className="rk-qv">
        <PrivacyAmount amount={top.spent} compact />
      </span>
      <span className="rk-qs">
        {top.category.name}, {topPct}%
      </span>
      <span className="rk-spacer" />
      <span className="rk-stackbar" aria-hidden="true">
        {spentCats.map((c) => (
          <i
            key={c.category.id}
            style={{ flex: c.spent, background: mutedColor(c.category.color) }}
          />
        ))}
      </span>
    </button>
  );
};
