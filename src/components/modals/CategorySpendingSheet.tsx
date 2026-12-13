import React, { useEffect, useMemo, useRef } from 'react';
import { useSheetMotion } from '../common/useSheetMotion';
import { ModalPortal } from '../common/ModalPortal';
import { CategoryGlyph } from '../icons/CategoryGlyph';
import type { CategoryBudgetProgress, Transaction } from '../../types/finance';
import { formatDayGroupLabel } from '../../engine/date';
import { useAppStore } from '../../store/useAppStore';
import { AppIcon } from '../icons/Icons';
import { PrivacyAmount } from '../common/PrivacyAmount';

interface CategorySpendingSheetProps {
  item: CategoryBudgetProgress | null;
  onClose: () => void;
  onEditCategory: () => void;
  onAddExpense: () => void;
}

export const CategorySpendingSheet: React.FC<CategorySpendingSheetProps> = ({
  item: itemProp,
  onClose,
  onEditCategory,
  onAddExpense,
}) => {
  const { selectedSummary, todayIso } = useAppStore();
  // Keep the last category on screen while the sheet slides out
  const lastItemRef = useRef<CategoryBudgetProgress | null>(itemProp);
  if (itemProp) lastItemRef.current = itemProp;
  const item = itemProp ?? lastItemRef.current;
  const sheet = useSheetMotion(itemProp !== null, onClose);

  useEffect(() => {
    if (!itemProp) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [itemProp, onClose]);

  const txs = useMemo(() => {
    if (!item || !selectedSummary) return [];
    return selectedSummary.transactions
      .filter(
        (t) => !t.deletedAt && t.type === 'expense' && t.categoryId === item.category.id
      )
      .sort((a, b) =>
        a.date !== b.date ? b.date.localeCompare(a.date) : b.createdAt.localeCompare(a.createdAt)
      );
  }, [item, selectedSummary]);

  // Same note (case-insensitive) is grouped so repeated spends like "bensin" show as one line
  const topNotes = useMemo(() => {
    const map = new Map<string, { label: string; total: number; count: number }>();
    for (const t of txs) {
      const label = t.note.trim() || 'Tanpa catatan';
      const key = label.toLowerCase();
      const cur = map.get(key) ?? { label, total: 0, count: 0 };
      cur.total += t.amount;
      cur.count += 1;
      map.set(key, cur);
    }
    return Array.from(map.values())
      .sort((a, b) => b.total - a.total)
      .slice(0, 5);
  }, [txs]);

  const dayGroups = useMemo(() => {
    const groups: Array<{ date: string; total: number; items: Transaction[] }> = [];
    for (const t of txs) {
      const last = groups[groups.length - 1];
      if (last && last.date === t.date) {
        last.items.push(t);
        last.total += t.amount;
      } else {
        groups.push({ date: t.date, total: t.amount, items: [t] });
      }
    }
    return groups;
  }, [txs]);

  if (!sheet.mounted || !item || !selectedSummary) return null;

  const spent = item.spent;
  const topMax = topNotes[0]?.total ?? 0;

  return (
    <ModalPortal>
    <div
      className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="cat-spend-title"
    >
      <div ref={sheet.overlayRef} aria-hidden="true" className="absolute inset-0 bg-black/70" style={sheet.overlayStyle} onClick={onClose} />
      <div
        ref={sheet.panelRef as React.Ref<HTMLDivElement>}
        className="relative flex max-h-[88%] w-full max-w-[440px] flex-col overflow-hidden rounded-t-[26px] border sm:rounded-[26px]"
        style={{
          backgroundColor: 'var(--bg-surface)',
          borderColor: 'var(--border-strong)',
          paddingBottom: 'var(--safe-bottom)',
          ...sheet.panelStyle,
        }}
      >
        <div aria-hidden="true" className="mx-auto mt-2 h-[5px] w-10 rounded-full" style={{ backgroundColor: 'var(--border-strong)' }} />
        <div {...sheet.dragHandleProps} className="flex items-start justify-between gap-3 px-4 pb-3 pt-2">
          <div className="flex min-w-0 items-center gap-3">
            <span
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl text-white"
              style={{ backgroundColor: item.category.color }}
            >
              <CategoryGlyph icon={item.category.icon} imageUrl={item.category.customIconDataUrl} size={20} />
            </span>
            <div className="min-w-0">
              <h2 id="cat-spend-title" className="truncate font-display text-lg font-bold">
                {item.category.name}
              </h2>
              <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                {selectedSummary.period.label} · {txs.length} transaksi
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup rincian"
            className="pressable flex h-11 w-11 shrink-0 items-center justify-center rounded-full"
            style={{ backgroundColor: 'var(--bg-surface-2)' }}
          >
            <AppIcon name="close" size={18} />
          </button>
        </div>

        <div className="grid grid-cols-2 gap-2 px-4 pb-3">
          <div className="rounded-2xl p-3" style={{ backgroundColor: 'var(--bg-surface-2)' }}>
            <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
              Terpakai
            </div>
            <div className="font-display text-base font-bold">
              <PrivacyAmount amount={spent} />
            </div>
          </div>
          <div className="rounded-2xl p-3" style={{ backgroundColor: 'var(--bg-surface-2)' }}>
            <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
              {item.limit === null
                ? 'Tanpa batas'
                : item.remaining !== null && item.remaining < 0
                  ? 'Lewat batas'
                  : 'Sisa jatah'}
            </div>
            <div
              className="font-display text-base font-bold"
              style={{
                color:
                  item.remaining !== null && item.remaining < 0
                    ? 'var(--danger-fg)'
                    : undefined,
              }}
            >
              {item.remaining === null ? '-' : <PrivacyAmount amount={Math.abs(item.remaining)} />}
            </div>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto px-4 pb-4">
          {txs.length === 0 ? (
            <p className="py-8 text-center text-sm" style={{ color: 'var(--text-muted)' }}>
              Belum ada pengeluaran di kategori ini selama periode ini.
            </p>
          ) : (
            <>
              <h3
                className="mb-2 text-[11px] font-bold uppercase tracking-wider"
                style={{ color: 'var(--text-muted)' }}
              >
                Paling banyak dipakai untuk
              </h3>
              <ul className="mb-4 space-y-2">
                {topNotes.map((n) => (
                  <li key={n.label}>
                    <div className="flex items-center justify-between gap-2 text-sm">
                      <span className="min-w-0 truncate font-semibold">
                        {n.label}
                        {n.count > 1 && (
                          <span className="font-normal" style={{ color: 'var(--text-muted)' }}>
                            {' '}
                            ×{n.count}
                          </span>
                        )}
                      </span>
                      <PrivacyAmount amount={n.total} className="shrink-0 font-semibold" />
                    </div>
                    <div
                      className="mt-1 h-1.5 w-full overflow-hidden rounded-full"
                      style={{ backgroundColor: 'var(--bg-surface-2)' }}
                    >
                      <div
                        className="h-full rounded-full"
                        style={{
                          width: `${topMax > 0 ? Math.max(4, (n.total / topMax) * 100) : 0}%`,
                          backgroundColor: item.category.color,
                        }}
                      />
                    </div>
                  </li>
                ))}
              </ul>

              <h3
                className="mb-2 text-[11px] font-bold uppercase tracking-wider"
                style={{ color: 'var(--text-muted)' }}
              >
                Semua transaksi
              </h3>
              <div className="space-y-3">
                {dayGroups.map((g) => (
                  <div key={g.date}>
                    <div
                      className="mb-1 flex items-center justify-between text-[11px] font-semibold"
                      style={{ color: 'var(--text-muted)' }}
                    >
                      <span>{formatDayGroupLabel(g.date, todayIso)}</span>
                      <PrivacyAmount amount={g.total} compact />
                    </div>
                    <ul
                      className="divide-y rounded-2xl border"
                      style={{
                        borderColor: 'var(--border-subtle)',
                        backgroundColor: 'var(--bg-surface-2)',
                      }}
                    >
                      {g.items.map((t) => (
                        <li
                          key={t.id}
                          className="flex items-center justify-between gap-2 px-3 py-2.5 text-sm"
                          style={{ borderColor: 'var(--border-subtle)' }}
                        >
                          <span className="min-w-0 truncate">
                            {t.note.trim() || (
                              <span style={{ color: 'var(--text-muted)' }}>Tanpa catatan</span>
                            )}
                          </span>
                          <PrivacyAmount amount={t.amount} className="shrink-0 font-semibold" />
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
            </>
          )}
        </div>

        <div
          className="flex gap-2 border-t px-4 pt-3"
          style={{ borderColor: 'var(--border-subtle)', paddingBottom: '12px' }}
        >
          <button
            type="button"
            onClick={onEditCategory}
            className="pressable min-h-[48px] flex-1 rounded-xl border text-sm font-semibold"
            style={{
              backgroundColor: 'var(--bg-surface-2)',
              borderColor: 'var(--border-subtle)',
            }}
          >
            Atur kategori
          </button>
          <button
            type="button"
            onClick={onAddExpense}
            className="pressable min-h-[48px] flex-1 rounded-xl text-sm font-bold"
            style={{ backgroundColor: 'var(--fab-bg)', color: 'var(--fab-fg)' }}
          >
            + Catat
          </button>
        </div>
      </div>
    </div>
    </ModalPortal>
  );
};
