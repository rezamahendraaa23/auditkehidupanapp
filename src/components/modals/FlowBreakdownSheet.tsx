import React, { useEffect, useMemo, useRef } from 'react';
import { useSheetMotion } from '../common/useSheetMotion';
import { ModalPortal } from '../common/ModalPortal';
import { useAppStore } from '../../store/useAppStore';
import { AppIcon } from '../icons/Icons';
import { CategoryGlyph } from '../icons/CategoryGlyph';
import { PrivacyAmount } from '../common/PrivacyAmount';

export type FlowKind = 'income' | 'expense';

interface FlowBreakdownSheetProps {
  kind: FlowKind | null;
  onClose: () => void;
  onOpenCategoryHistory: (categoryId: string) => void;
}

// Where this period's money came from (income by source) or went (expense by category)
export const FlowBreakdownSheet: React.FC<FlowBreakdownSheetProps> = ({
  kind: kindProp,
  onClose,
  onOpenCategoryHistory,
}) => {
  const { state, selectedSummary } = useAppStore();
  // Keep showing the last kind while the sheet slides out after kind becomes null
  const lastKindRef = useRef<FlowKind | null>(kindProp);
  if (kindProp) lastKindRef.current = kindProp;
  const kind = kindProp ?? lastKindRef.current;
  const sheet = useSheetMotion(kindProp !== null, onClose);

  useEffect(() => {
    if (!kindProp) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [kindProp, onClose]);

  const rows = useMemo(() => {
    if (!kind || !selectedSummary) return [];
    const catMap = new Map(state.categories.map((c) => [c.id, c]));
    const byCat = new Map<string, { total: number; count: number }>();
    for (const t of selectedSummary.transactions) {
      if (t.deletedAt || t.type !== kind) continue;
      const cur = byCat.get(t.categoryId) ?? { total: 0, count: 0 };
      cur.total += t.amount;
      cur.count += 1;
      byCat.set(t.categoryId, cur);
    }
    return Array.from(byCat.entries())
      .map(([categoryId, v]) => ({
        categoryId,
        category: catMap.get(categoryId) ?? null,
        ...v,
      }))
      .sort((a, b) => b.total - a.total);
  }, [kind, selectedSummary, state.categories]);

  if (!sheet.mounted || !kind || !selectedSummary) return null;

  const grandTotal = kind === 'income' ? selectedSummary.totalIncome : selectedSummary.totalExpense;
  const isIncome = kind === 'income';

  return (
    <ModalPortal>
    <div
      className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="flow-breakdown-title"
    >
      <div ref={sheet.overlayRef} aria-hidden="true" className="absolute inset-0 bg-black/70" style={sheet.overlayStyle} onClick={onClose} />
      <div
        ref={sheet.panelRef as React.Ref<HTMLDivElement>}
        className="relative flex max-h-[85%] w-full max-w-[440px] flex-col overflow-hidden rounded-t-[26px] border sm:rounded-[26px]"
        style={{
          backgroundColor: 'var(--bg-surface)',
          borderColor: 'var(--border-strong)',
          paddingBottom: 'var(--safe-bottom)',
          ...sheet.panelStyle,
        }}
      >
        <div aria-hidden="true" className="mx-auto mt-2 h-[5px] w-10 rounded-full" style={{ backgroundColor: 'var(--border-strong)' }} />
        <div {...sheet.dragHandleProps} className="flex items-start justify-between gap-3 px-4 pb-3 pt-2">
          <div className="min-w-0">
            <h2 id="flow-breakdown-title" className="font-display text-lg font-bold">
              {isIncome ? 'Uang masuk dari' : 'Uang keluar untuk'}
            </h2>
            <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
              {selectedSummary.period.label}
            </p>
            <div
              className="mt-1 font-display text-2xl font-bold"
              style={{ color: isIncome ? 'var(--info-fg)' : 'var(--danger-fg)' }}
            >
              <PrivacyAmount amount={grandTotal} />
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

        <div className="flex-1 overflow-y-auto px-4 pb-4">
          {rows.length === 0 ? (
            <p className="py-8 text-center text-sm" style={{ color: 'var(--text-muted)' }}>
              {isIncome ? 'Belum ada pemasukan di periode ini.' : 'Belum ada pengeluaran di periode ini.'}
            </p>
          ) : (
            <ul className="space-y-2">
              {rows.map((r) => {
                const pct = grandTotal > 0 ? (r.total / grandTotal) * 100 : 0;
                const color = r.category?.color ?? '#2B2E38';
                return (
                  <li key={r.categoryId}>
                    <button
                      type="button"
                      onClick={() => onOpenCategoryHistory(r.categoryId)}
                      className="pressable w-full rounded-2xl border px-3 py-2.5 text-left"
                      style={{
                        backgroundColor: 'var(--bg-canvas)',
                        borderColor: 'var(--border-subtle)',
                      }}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex min-w-0 items-center gap-2.5">
                          <span
                            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-white"
                            style={{ backgroundColor: color }}
                          >
                            <CategoryGlyph
                              icon={r.category?.icon ?? 'other'}
                              imageUrl={r.category?.customIconDataUrl}
                              size={16}
                            />
                          </span>
                          <div className="min-w-0">
                            <div className="truncate text-sm font-bold">
                              {r.category?.name ?? 'Lainnya'}
                            </div>
                            <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                              {r.count} transaksi · {pct.toFixed(0)}%
                            </div>
                          </div>
                        </div>
                        <PrivacyAmount amount={r.total} className="shrink-0 text-sm font-bold" />
                      </div>
                      <div
                        className="mt-2 h-1.5 w-full overflow-hidden rounded-full"
                        style={{ backgroundColor: 'var(--bg-surface-2)' }}
                      >
                        <div
                          className="h-full rounded-full"
                          style={{ width: `${Math.max(3, pct)}%`, backgroundColor: color }}
                        />
                      </div>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
          {rows.length > 0 && (
            <p className="mt-3 text-center text-[11px]" style={{ color: 'var(--text-muted)' }}>
              Ketuk salah satu untuk lihat transaksinya di Riwayat
            </p>
          )}
        </div>
      </div>
    </div>
    </ModalPortal>
  );
};
