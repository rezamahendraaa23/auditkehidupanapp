import React from 'react';
import type { PeriodSummary } from '../../types/finance';
import { PrivacyAmount } from '../common/PrivacyAmount';

interface CategoryTreemapProps {
  summary: PeriodSummary;
  onSelectCategory?: (categoryId: string) => void;
}

// Sunlit apricot to roasted copper 3D-shaded tiles (WCAG AA contrast verified)
const TILE_GRADIENTS = [
  { bg: 'linear-gradient(145deg, #F0B174 0%, #DF8F4B 100%)', fg: '#160E07' },
  { bg: 'linear-gradient(145deg, #9A4A1C 0%, #753411 100%)', fg: '#FFFFFF' },
  { bg: 'linear-gradient(145deg, #7A3D1B 0%, #5C2B11 100%)', fg: '#FFFFFF' },
  { bg: 'linear-gradient(145deg, #643318 0%, #48230F 100%)', fg: '#FFFFFF' },
  { bg: 'linear-gradient(145deg, #522914 0%, #3A1C0D 100%)', fg: '#FFFFFF' },
];

export const CategoryTreemap: React.FC<CategoryTreemapProps> = ({
  summary,
  onSelectCategory,
}) => {
  const spentCats = summary.categories
    .filter((c) => c.spent > 0)
    .sort((a, b) => b.spent - a.spent);

  if (spentCats.length === 0) {
    return (
      <article
        className="flex flex-col justify-between overflow-hidden rounded-[24px] border p-4 shadow-md"
        style={{
          background: 'var(--card-cat-bg)',
          borderColor: 'var(--border-subtle)',
        }}
      >
        <h2 className="text-[13px] font-semibold" style={{ color: 'var(--text-secondary)' }}>
          Kategori Teratas
        </h2>
        <p className="mt-4 text-xs" style={{ color: 'var(--text-muted)' }}>
          Belum ada pengeluaran di periode ini.
        </p>
      </article>
    );
  }

  const total = Math.max(1, summary.totalExpense);
  const top1 = spentCats[0];
  const top2 = spentCats[1] ?? null;
  const rightList = spentCats.slice(2, 5);
  const top1Pct = Math.round((top1.spent / total) * 100);
  const top2Pct = top2 ? Math.max(1, Math.round((top2.spent / total) * 100)) : 0;

  return (
    <article
      className="flex flex-1 flex-col justify-between overflow-hidden rounded-[24px] border shadow-md"
      style={{
        background: 'var(--card-cat-bg)',
        borderColor: 'var(--border-subtle)',
        boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.07)',
      }}
    >
      <div className="px-4 pb-3 pt-4">
        <h2 className="text-[13px] font-semibold" style={{ color: 'var(--text-secondary)' }}>
          Kategori Teratas
        </h2>
        <div className="mt-1 text-[28px] font-bold leading-tight">
          <PrivacyAmount amount={top1.spent} compact />
        </div>
        <p className="mt-0.5 truncate text-xs" style={{ color: 'var(--text-muted)' }}>
          {top1.category.name} · {top1Pct}%
        </p>
      </div>

      {/* Edge-to-edge geometric treemap flush with card bottom edges (exact Reference 4) */}
      <div className="grid h-[184px] grid-cols-12 gap-[2px] bg-black/50 pt-[2px]">
        {/* Left column: Top 1 (tall) + Top 2 (bottom) */}
        <div
          className={`${rightList.length > 0 ? 'col-span-7' : 'col-span-12'} flex flex-col gap-[2px]`}
        >
          <button
            type="button"
            onClick={() => onSelectCategory?.(top1.category.id)}
            className="pressable flex flex-[1.55] flex-col justify-between p-2.5 text-left"
            style={{
              background: TILE_GRADIENTS[0].bg,
              color: TILE_GRADIENTS[0].fg,
              boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.35)',
            }}
          >
            <div>
              <div className="line-clamp-2 text-xs font-bold leading-tight">
                {top1.category.name}
              </div>
              <div className="num-tabular mt-0.5 text-sm font-bold">{top1Pct}%</div>
            </div>
          </button>

          {top2 && (
            <button
              type="button"
              onClick={() => onSelectCategory?.(top2.category.id)}
              className="pressable flex flex-1 flex-col justify-between p-2.5 text-left"
              style={{
                background: TILE_GRADIENTS[1].bg,
                color: TILE_GRADIENTS[1].fg,
                boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.16)',
              }}
            >
              <div className="truncate text-[11px] font-bold leading-tight">
                {top2.category.name}
              </div>
              <div className="num-tabular text-xs font-bold">{top2Pct}%</div>
            </button>
          )}
        </div>

        {/* Right stacked proportional percentage tiles */}
        {rightList.length > 0 && (
          <div className="col-span-5 flex flex-col gap-[2px]">
            {rightList.map((item, idx) => {
              const pct = Math.max(1, Math.round((item.spent / total) * 100));
              const tile = TILE_GRADIENTS[Math.min(idx + 2, TILE_GRADIENTS.length - 1)];
              return (
                <button
                  key={item.category.id}
                  type="button"
                  onClick={() => onSelectCategory?.(item.category.id)}
                  title={`${item.category.name}: ${pct}%`}
                  className="pressable flex flex-1 flex-col justify-center px-2 py-1 text-left"
                  style={{
                    background: tile.bg,
                    color: tile.fg,
                    boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.12)',
                  }}
                >
                  <span className="truncate text-[10px] font-medium opacity-85">
                    {item.category.name}
                  </span>
                  <span className="num-tabular text-xs font-bold">{pct}%</span>
                </button>
              );
            })}
          </div>
        )}
      </div>
    </article>
  );
};
