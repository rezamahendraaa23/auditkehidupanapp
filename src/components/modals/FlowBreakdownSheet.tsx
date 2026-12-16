import React, { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { useSheetMotion } from '../common/useSheetMotion';
import { ModalPortal } from '../common/ModalPortal';
import { useAppStore } from '../../store/useAppStore';
import { AppIcon } from '../icons/Icons';
import { PrivacyAmount } from '../common/PrivacyAmount';
import { Ruas } from '../reka-ui/RekaUi';
import { mutedColor } from '../cards/dailySeries';

export type FlowKind = 'income' | 'expense';

interface FlowBreakdownSheetProps {
  kind: FlowKind | null;
  onClose: () => void;
  onOpenCategoryHistory: (categoryId: string) => void;
  /** The element that was tapped: the sheet grows out of it (container transform) */
  origin?: HTMLElement | null;
}

// Where this period's money came from (income by source) or went (expense by category)
export const FlowBreakdownSheet: React.FC<FlowBreakdownSheetProps> = ({
  kind: kindProp,
  onClose,
  onOpenCategoryHistory,
  origin,
}) => {
  const { state, selectedSummary } = useAppStore();
  // Keep showing the last kind while the sheet slides out after kind becomes null
  const lastKindRef = useRef<FlowKind | null>(kindProp);
  if (kindProp) lastKindRef.current = kindProp;
  const kind = kindProp ?? lastKindRef.current;
  const sheet = useSheetMotion(kindProp !== null, onClose);
  const isOpen = kindProp !== null;

  useEffect(() => {
    if (!kindProp) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [kindProp, onClose]);

  // Container transform: the sheet starts clipped to the tapped figure and opens to full
  // size. Only clip-path animates; a held transform keeps the slide-up out of the way.
  useLayoutEffect(() => {
    const panel = sheet.panelRef.current;
    if (!isOpen || !sheet.mounted || !panel || !origin || !document.contains(origin)) return;
    if (typeof panel.animate !== 'function') return;
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    const hold = panel.animate([{ transform: 'none' }, { transform: 'none' }], { duration: 560 });
    const p = panel.getBoundingClientRect();
    const o = origin.getBoundingClientRect();
    if (p.width === 0 || p.height === 0) {
      hold.cancel();
      return;
    }
    const top = Math.max(0, o.top - p.top);
    const left = Math.max(0, o.left - p.left);
    const right = Math.max(0, p.right - o.right);
    const bottom = Math.max(0, p.bottom - o.bottom);
    panel.animate(
      [
        { clipPath: `inset(${top}px ${right}px ${bottom}px ${left}px round 14px)`, opacity: 0.6 },
        { clipPath: 'inset(0px 0px 0px 0px round 26px 26px 0px 0px)', opacity: 1 },
      ],
      { duration: 520, easing: 'cubic-bezier(0.16, 1, 0.3, 1)' }
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, sheet.mounted]);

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

  // Income rows also list carry-over and balance corrections, so the total includes them
  const grandTotal =
    kind === 'income'
      ? selectedSummary.totalIncome + selectedSummary.adjustmentIncome
      : selectedSummary.totalExpense;
  const isIncome = kind === 'income';

  return (
    <ModalPortal>
    <div
      className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="flow-breakdown-title"
    >
      <div ref={sheet.overlayRef} aria-hidden="true" className="absolute inset-0 bg-black/60" style={sheet.overlayStyle} onClick={onClose} />
      <div
        ref={sheet.panelRef as React.Ref<HTMLDivElement>}
        className="relative flex max-h-[85%] w-full max-w-[440px] flex-col overflow-hidden rounded-t-[26px] sm:rounded-[26px]"
        style={{
          backgroundColor: 'var(--bg-surface)',
          paddingBottom: 'var(--safe-bottom)',
          ...sheet.panelStyle,
        }}
      >
        <div aria-hidden="true" className="mx-auto mt-3 h-1 w-9 rounded-full" style={{ backgroundColor: 'var(--line-2)' }} />
        <div {...sheet.dragHandleProps} className="flex items-start justify-between gap-3 px-[22px] pb-2 pt-4">
          <div className="min-w-0">
            <h2 id="flow-breakdown-title" className="font-display text-[17px] font-medium">
              {isIncome ? 'Uang masuk dari' : 'Uang keluar untuk'}
            </h2>
            <p className="text-[12.5px]" style={{ color: 'var(--text-muted)' }}>
              {selectedSummary.period.label}
            </p>
            <div
              className="mt-3 font-display text-[42px] leading-none"
              style={{ fontWeight: 250, letterSpacing: '-0.03em' }}
            >
              <PrivacyAmount amount={grandTotal} />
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

        <div className="flex-1 overflow-y-auto px-[22px] pb-5 pt-3">
          {rows.length === 0 ? (
            <p className="py-8 text-center text-sm" style={{ color: 'var(--text-muted)' }}>
              {isIncome ? 'Belum ada pemasukan di periode ini.' : 'Belum ada pengeluaran di periode ini.'}
            </p>
          ) : (
            <ul style={{ borderTop: '1px solid var(--line)' }}>
              {rows.map((r) => {
                const pct = grandTotal > 0 ? (r.total / grandTotal) * 100 : 0;
                const color = r.category ? mutedColor(r.category.color) : 'var(--text-muted)';
                return (
                  <li key={r.categoryId}>
                    <button
                      type="button"
                      onClick={() => onOpenCategoryHistory(r.categoryId)}
                      className="block w-full py-3.5 text-left active:opacity-60"
                      style={{ borderBottom: '1px solid var(--line)' }}
                    >
                      <div className="flex items-center gap-3.5">
                        <span className="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: color }} />
                        <div className="min-w-0 flex-1">
                          <div className="truncate text-[14.5px] font-semibold">
                            {r.category?.name ?? 'Lainnya'}
                          </div>
                          <div className="text-[12.5px]" style={{ color: 'var(--text-muted)' }}>
                            {r.count} transaksi, {pct.toFixed(0)}%
                            {r.category?.excludeFromIncomeBase && ', bukan pemasukan baru'}
                          </div>
                        </div>
                        <PrivacyAmount amount={r.total} className="shrink-0 font-display text-[17px]" />
                      </div>
                      <div className="on-surface" style={{ marginLeft: 22 }}>
                        <Ruas pct={pct} color={color} slim label={`${pct.toFixed(0)}%`} />
                      </div>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
          {rows.length > 0 && (
            <p className="mt-4 text-center text-[12px]" style={{ color: 'var(--text-muted)' }}>
              Ketuk salah satu untuk lihat transaksinya di Riwayat
            </p>
          )}
        </div>
      </div>
    </div>
    </ModalPortal>
  );
};
