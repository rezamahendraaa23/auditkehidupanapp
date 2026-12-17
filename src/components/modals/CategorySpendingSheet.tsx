import React, { useEffect, useMemo, useRef } from 'react';
import { useSheetMotion } from '../common/useSheetMotion';
import { ModalPortal } from '../common/ModalPortal';
import { CategoryGlyph } from '../icons/CategoryGlyph';
import type { CategoryBudgetProgress, Transaction } from '../../types/finance';
import { formatDayGroupLabel } from '../../engine/date';
import { useAppStore } from '../../store/useAppStore';
import { AppIcon } from '../icons/Icons';
import { PrivacyAmount } from '../common/PrivacyAmount';
import { Ruas } from '../reka-ui/RekaUi';
import { ThinAmount } from '../../screens/anggaranKalenderUi';
import { useFamilyTx } from '../family/useFamilyTx';

interface CategorySpendingSheetProps {
  item: CategoryBudgetProgress | null;
  onClose: () => void;
  /** Left out when the viewer cannot change categories (anggota in family mode) */
  onEditCategory?: () => void;
  onAddExpense: () => void;
}

export const CategorySpendingSheet: React.FC<CategorySpendingSheetProps> = ({
  item: itemProp,
  onClose,
  onEditCategory,
  onAddExpense,
}) => {
  const { selectedSummary, todayIso } = useAppStore();
  const { recorderName } = useFamilyTx();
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
  const statusTone =
    item.status === 'exceeded' ? 'over' : item.status === 'warning' ? 'warn' : item.status === 'safe' ? 'ok' : 'ink';
  const { elapsedDays, totalDays } = selectedSummary.period;
  const periodTick = selectedSummary.period.isActive ? (elapsedDays / Math.max(1, totalDays)) * 100 : null;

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
        <div {...sheet.dragHandleProps} className="flex items-start justify-between gap-3 px-5 pb-1 pt-2">
          <div className="flex min-w-0 items-center gap-3">
            <span
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full"
              style={{ color: item.category.color, border: '1px solid var(--line-2)' }}
            >
              <CategoryGlyph icon={item.category.icon} imageUrl={item.category.customIconDataUrl} size={17} />
            </span>
            <div className="min-w-0">
              <h2 id="cat-spend-title" className="truncate font-display text-lg font-medium">
                {item.category.name}
              </h2>
              <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                {selectedSummary.period.label}, {txs.length} transaksi
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup rincian"
            className="pressable -mr-2 flex h-11 w-11 shrink-0 items-center justify-center rounded-full"
            style={{ color: 'var(--text-secondary)' }}
          >
            <AppIcon name="close" size={18} />
          </button>
        </div>

        <div className="on-surface px-5 pb-4 pt-4">
          <div className="ak-k">
            {item.limit === null
              ? 'Keluar periode ini, tanpa batas'
              : item.remaining !== null && item.remaining < 0
                ? 'Lewat batas'
                : 'Sisa jatah'}
          </div>
          <ThinAmount
            value={item.remaining === null ? spent : Math.abs(item.remaining)}
            size={40}
            className={`mt-2 ${item.remaining !== null && item.remaining < 0 ? 'ak-over' : ''}`}
          />
          {item.limit !== null && (
            <>
              <Ruas
                pct={item.percentUsed ?? 0}
                tone={statusTone}
                tick={periodTick}
                className="mt-5"
                label={`Terpakai ${Math.round(item.percentUsed ?? 0)}%`}
              />
              <div className="mt-1.5 flex justify-between text-[11.5px]" style={{ color: 'var(--text-muted)' }}>
                <span className="num-tabular">
                  Terpakai <PrivacyAmount amount={spent} compact /> dari{' '}
                  <PrivacyAmount amount={item.limit} compact />
                </span>
                <span>Garis emas: hari ini</span>
              </div>
            </>
          )}
        </div>

        <div className="flex-1 overflow-y-auto px-5 pb-4">
          {txs.length === 0 ? (
            <p className="py-8 text-center text-sm" style={{ color: 'var(--text-muted)' }}>
              Belum ada pengeluaran di kategori ini selama periode ini.
            </p>
          ) : (
            <>
              <h3 className="mb-2 mt-3 font-display text-[15px] font-medium">Paling banyak dipakai untuk</h3>
              <ul className="ak-rows on-surface mb-6">
                {topNotes.map((n) => (
                  <li key={n.label} className="ak-r stack no-indent" style={{ minHeight: 0, padding: '12px 0' }}>
                    <span className="ak-t">
                      <b style={{ fontWeight: 500 }}>
                        {n.label}
                        {n.count > 1 && (
                          <span className="font-normal" style={{ color: 'var(--text-muted)' }}>
                            {' '}
                            {n.count} kali
                          </span>
                        )}
                      </b>
                    </span>
                    <PrivacyAmount amount={n.total} className="ak-n shrink-0" />
                    <Ruas
                      slim
                      pct={topMax > 0 ? (n.total / topMax) * 100 : 0}
                      color={item.category.color}
                    />
                  </li>
                ))}
              </ul>

              <h3 className="mb-2 font-display text-[15px] font-medium">Semua transaksi</h3>
              <div className="space-y-4">
                {dayGroups.map((g) => (
                  <div key={g.date}>
                    <div
                      className="mb-1 flex items-center justify-between text-[12px] font-semibold"
                      style={{ color: 'var(--text-muted)' }}
                    >
                      <span>{formatDayGroupLabel(g.date, todayIso)}</span>
                      <PrivacyAmount amount={g.total} compact />
                    </div>
                    <ul className="ak-rows">
                      {g.items.map((t) => (
                        <li key={t.id} className="ak-r" style={{ minHeight: 0, padding: '11px 0' }}>
                          <span className="ak-t text-sm">
                            {t.note.trim() || (
                              <span style={{ color: 'var(--text-muted)' }}>Tanpa catatan</span>
                            )}
                            {recorderName(t) && <span className="fm-by">, oleh {recorderName(t)}</span>}
                          </span>
                          <PrivacyAmount amount={t.amount} className="ak-n shrink-0" />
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
          className="flex gap-2 border-t px-5 pt-3"
          style={{ borderColor: 'var(--line)', paddingBottom: '12px' }}
        >
          {onEditCategory && (
            <button
              type="button"
              onClick={onEditCategory}
              className="pressable min-h-[48px] flex-1 rounded-full border text-sm font-semibold"
              style={{ borderColor: 'var(--line-2)' }}
            >
              Atur kategori
            </button>
          )}
          <button
            type="button"
            onClick={onAddExpense}
            className="pressable min-h-[48px] flex-1 rounded-full text-sm font-semibold"
            style={{ backgroundColor: 'var(--ink)', color: 'var(--on-ink)' }}
          >
            Catat
          </button>
        </div>
      </div>
    </div>
    </ModalPortal>
  );
};
