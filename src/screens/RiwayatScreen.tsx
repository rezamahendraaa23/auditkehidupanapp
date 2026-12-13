import React, { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { SwipeToDelete } from '../components/common/SwipeToDelete';

// Days rendered at first; more are added as the list end scrolls into view
const GROUP_PAGE = 10;
import type { Transaction, TransactionType } from '../types/finance';
import type { QuickAddInitial } from '../components/modals/QuickAddSheet';
import { buildPeriodCsv, triggerFileDownload } from '../engine/csv';
import { formatDayGroupLabel } from '../engine/date';
import { useAppStore } from '../store/useAppStore';
import { AppIcon } from '../components/icons/Icons';
import { CategoryGlyph } from '../components/icons/CategoryGlyph';
import { PrivacyAmount } from '../components/common/PrivacyAmount';
import { EmptyState } from '../components/common/EmptyState';

interface RiwayatScreenProps {
  initialCategoryFilter?: string;
  onClearInitialCategoryFilter?: () => void;
  onOpenQuickAdd: (initial?: QuickAddInitial) => void;
}

export const RiwayatScreen: React.FC<RiwayatScreenProps> = React.memo(({
  initialCategoryFilter = '',
  onClearInitialCategoryFilter,
  onOpenQuickAdd,
}) => {
  const { state, todayIso, selectedSummary, showToast, deleteTransaction } = useAppStore();

  const [query, setQuery] = useState('');
  // Filtering ~1k rows waits for a typing pause instead of blocking each keystroke
  const deferredQuery = useDeferredValue(query);
  const [typeFilter, setTypeFilter] = useState<'all' | TransactionType>('all');
  const [categoryFilter, setCategoryFilter] = useState<string>(initialCategoryFilter);
  const [scope, setScope] = useState<'period' | 'all'>('period');

  React.useEffect(() => {
    if (initialCategoryFilter) {
      setCategoryFilter(initialCategoryFilter);
      setTypeFilter('expense');
      onClearInitialCategoryFilter?.();
    }
  }, [initialCategoryFilter, onClearInitialCategoryFilter]);

  const categoryMap = useMemo(
    () => new Map(state.categories.map((c) => [c.id, c])),
    [state.categories]
  );

  const goalMap = useMemo(
    () => new Map(state.savingsGoals.map((g) => [g.id, g])),
    [state.savingsGoals]
  );

  const sourceTransactions = useMemo(() => {
    if (scope === 'all') {
      return state.transactions.filter((t) => !t.deletedAt);
    }
    return selectedSummary ? selectedSummary.transactions : [];
  }, [scope, state.transactions, selectedSummary]);

  const filtered = useMemo(() => {
    const q = deferredQuery.trim().toLowerCase();
    return sourceTransactions
      .filter((tx) => {
        if (typeFilter !== 'all' && tx.type !== typeFilter) return false;
        if (categoryFilter && tx.categoryId !== categoryFilter) return false;
        if (q) {
          const catName =
            tx.type === 'saving'
              ? 'tabungan'
              : (categoryMap.get(tx.categoryId)?.name ?? '').toLowerCase();
          const goalName = tx.goalId
            ? (goalMap.get(tx.goalId)?.name ?? '').toLowerCase()
            : '';
          const noteLower = tx.note.toLowerCase();
          if (
            !noteLower.includes(q) &&
            !catName.includes(q) &&
            !goalName.includes(q)
          ) {
            return false;
          }
        }
        return true;
      })
      .slice()
      .sort(
        (a, b) =>
          b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt)
      );
  }, [sourceTransactions, typeFilter, categoryFilter, deferredQuery, categoryMap, goalMap]);

  const grouped = useMemo(() => {
    const groups: Array<{
      date: string;
      expenseTotal: number;
      items: Transaction[];
    }> = [];
    const byDate = new Map<string, { date: string; expenseTotal: number; items: Transaction[] }>();

    for (const tx of filtered) {
      let g = byDate.get(tx.date);
      if (!g) {
        g = { date: tx.date, expenseTotal: 0, items: [] };
        byDate.set(tx.date, g);
        groups.push(g);
      }
      if (tx.type === 'expense') g.expenseTotal += tx.amount;
      g.items.push(tx);
    }
    return groups;
  }, [filtered]);

  // Render the list in pages: a new filter starts from the first page again
  const [visibleGroups, setVisibleGroups] = useState(GROUP_PAGE);
  useEffect(() => {
    setVisibleGroups(GROUP_PAGE);
  }, [filtered]);
  const moreRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = moreRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((en) => en.isIntersecting)) {
          setVisibleGroups((n) => n + GROUP_PAGE);
        }
      },
      { rootMargin: '600px 0px' }
    );
    io.observe(el);
    return () => io.disconnect();
  }, [visibleGroups, grouped.length]);

  const activeCategories = useMemo(
    () =>
      state.categories
        .filter((c) => !c.deletedAt)
        .sort((a, b) => a.kind.localeCompare(b.kind) || a.sortOrder - b.sortOrder),
    [state.categories]
  );

  const hasFilters =
    Boolean(query.trim()) || typeFilter !== 'all' || Boolean(categoryFilter);

  const handleExportCsv = () => {
    if (!selectedSummary) return;
    const csv = buildPeriodCsv(
      selectedSummary.period,
      selectedSummary.transactions,
      state.categories,
      state.savingsGoals
    );
    const safeName = selectedSummary.period.startDate.replace(/[^0-9-]/g, '');
    triggerFileDownload(
      `audit-kehidupan-periode-${safeName}.csv`,
      csv,
      'text/csv;charset=utf-8;'
    );
    showToast('Laporan CSV periode berhasil diunduh.', 'success');
  };

  return (
    <div className="space-y-3.5 px-4 pb-28">
      {/* Search + CSV export bar */}
      <div className="flex items-center gap-2">
        <div
          className="flex min-h-[46px] flex-1 items-center gap-2 rounded-2xl border px-3.5"
          style={{
            backgroundColor: 'var(--bg-surface)',
            borderColor: 'var(--border-subtle)',
          }}
        >
          <AppIcon name="search" size={17} />
          <label htmlFor="history-search" className="sr-only">
            Cari catatan atau kategori transaksi
          </label>
          <input
            id="history-search"
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Cari catatan atau kategori..."
            className="w-full bg-transparent text-sm outline-none"
            style={{ color: 'var(--text-primary)' }}
          />
        </div>

        <button
          type="button"
          onClick={handleExportCsv}
          aria-label="Ekspor laporan CSV periode ini"
          title="Ekspor CSV periode ini"
          className="pressable flex min-h-[46px] shrink-0 items-center gap-1.5 rounded-2xl border px-3.5 text-xs font-semibold"
          style={{
            backgroundColor: 'var(--bg-surface)',
            borderColor: 'var(--border-subtle)',
            color: 'var(--text-primary)',
          }}
        >
          <AppIcon name="download" size={16} />
          <span>CSV</span>
        </button>
      </div>

      {/* Type filter pills */}
      <div className="flex gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
        {(
          [
            { id: 'all', label: 'Semua' },
            { id: 'expense', label: 'Pengeluaran' },
            { id: 'income', label: 'Pemasukan' },
            { id: 'saving', label: 'Tabungan' },
          ] as const
        ).map((pill) => {
          const active = typeFilter === pill.id;
          return (
            <button
              key={pill.id}
              type="button"
              onClick={() => setTypeFilter(pill.id)}
              className="pressable min-h-[40px] shrink-0 rounded-full border px-3.5 text-xs font-semibold"
              style={
                active
                  ? {
                      backgroundColor: 'var(--fab-bg)',
                      borderColor: 'var(--fab-bg)',
                      color: 'var(--fab-fg)',
                    }
                  : {
                      backgroundColor: 'var(--bg-surface)',
                      borderColor: 'var(--border-subtle)',
                      color: 'var(--text-secondary)',
                    }
              }
            >
              {pill.label}
            </button>
          );
        })}
      </div>

      {/* Category & scope controls */}
      <div className="grid grid-cols-12 gap-2">
        <div className="col-span-7">
          <label htmlFor="history-cat-filter" className="sr-only">
            Saring kategori
          </label>
          <select
            id="history-cat-filter"
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="min-h-[44px] w-full rounded-xl border px-3 text-xs font-medium"
            style={{
              backgroundColor: 'var(--bg-surface)',
              borderColor: 'var(--border-subtle)',
              color: 'var(--text-primary)',
            }}
          >
            <option value="">Semua kategori</option>
            {activeCategories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name} ({c.kind === 'income' ? 'Masuk' : 'Keluar'})
              </option>
            ))}
          </select>
        </div>

        <div className="col-span-5">
          <label htmlFor="history-scope" className="sr-only">
            Cakupan periode
          </label>
          <select
            id="history-scope"
            value={scope}
            onChange={(e) => setScope(e.target.value as 'period' | 'all')}
            className="min-h-[44px] w-full rounded-xl border px-2.5 text-xs font-medium"
            style={{
              backgroundColor: 'var(--bg-surface)',
              borderColor: 'var(--border-subtle)',
              color: 'var(--text-primary)',
            }}
          >
            <option value="period">Periode dipilih</option>
            <option value="all">Semua periode</option>
          </select>
        </div>
      </div>

      {/* Results count */}
      <div
        className="flex items-center justify-between text-xs"
        style={{ color: 'var(--text-muted)' }}
      >
        <span>{filtered.length} transaksi ditemukan</span>
        {hasFilters && (
          <button
            type="button"
            onClick={() => {
              setQuery('');
              setTypeFilter('all');
              setCategoryFilter('');
            }}
            className="font-semibold underline"
            style={{ color: 'var(--text-primary)' }}
          >
            Reset filter
          </button>
        )}
      </div>

      {/* Grouped feed */}
      {grouped.length === 0 ? (
        <EmptyState
          icon="history"
          title={
            hasFilters
              ? 'Tidak ada transaksi yang cocok'
              : 'Belum ada riwayat transaksi'
          }
          description={
            hasFilters
              ? 'Coba ubah kata kunci pencarian atau reset saringan kategori untuk melihat transaksi lainnya.'
              : 'Semua pemasukan, pengeluaran, dan setoran tabungan yang kamu catat akan tampil rapi di sini.'
          }
          actionLabel={hasFilters ? 'Reset Saringan' : 'Catat Transaksi Pertama'}
          onAction={
            hasFilters
              ? () => {
                  setQuery('');
                  setTypeFilter('all');
                  setCategoryFilter('');
                }
              : () => onOpenQuickAdd({ type: 'expense' })
          }
        />
      ) : (
        <div className="space-y-4">
          {grouped.slice(0, visibleGroups).map((group) => (
            <section
              key={group.date}
              // Off-screen days are not laid out or painted until scrolled near
              style={{
                contentVisibility: 'auto',
                containIntrinsicSize: `auto ${group.items.length * 67 + 30}px`,
              }}
            >
              <div className="mb-2 flex items-center justify-between px-0.5 text-xs font-semibold">
                <span style={{ color: 'var(--text-secondary)' }}>
                  {formatDayGroupLabel(group.date, todayIso)}
                </span>
                {group.expenseTotal > 0 && (
                  <span style={{ color: 'var(--text-muted)' }}>
                    <PrivacyAmount amount={-group.expenseTotal} signed />
                  </span>
                )}
              </div>

              <div
                className="divide-y overflow-hidden rounded-[20px] border"
                style={{
                  backgroundColor: 'var(--bg-surface)',
                  borderColor: 'var(--border-subtle)',
                }}
              >
                {group.items.map((tx) => {
                  const cat = categoryMap.get(tx.categoryId);
                  const goal = tx.goalId ? goalMap.get(tx.goalId) : null;
                  const icon =
                    tx.type === 'saving' ? 'saving' : cat?.icon ?? 'other';
                  const color =
                    tx.type === 'saving' ? '#157A4C' : cat?.color ?? '#2B2E38';
                  const catLabel =
                    tx.type === 'saving'
                      ? goal
                        ? `Tabungan · ${goal.name}`
                        : 'Tabungan Umum'
                      : cat?.name ?? 'Lainnya';

                  return (
                    <SwipeToDelete
                      key={tx.id}
                      onDelete={() => deleteTransaction(tx.id)}
                      onEdit={() => onOpenQuickAdd({ editingTransaction: tx })}
                    >
                    <button
                      type="button"
                      onClick={() => onOpenQuickAdd({ editingTransaction: tx })}
                      className="pressable flex min-h-[66px] w-full items-center justify-between gap-3 px-4 py-3 text-left"
                      style={{ borderColor: 'var(--border-subtle)' }}
                    >
                      <div className="flex min-w-0 items-center gap-3">
                        <span
                          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-white"
                          style={{ backgroundColor: color }}
                        >
                          <CategoryGlyph
                            icon={icon}
                            imageUrl={tx.type === 'saving' ? undefined : cat?.customIconDataUrl}
                            size={18}
                          />
                        </span>
                        <div className="min-w-0">
                          <div className="truncate text-sm font-semibold">
                            {tx.note || catLabel}
                          </div>
                          <div
                            className="flex items-center gap-1.5 text-xs"
                            style={{ color: 'var(--text-muted)' }}
                          >
                            <span className="truncate">{catLabel}</span>
                            {tx.type === 'income' && cat?.isSalaryTrigger && (
                              <span
                                className="rounded-full px-1.5 py-0.5 text-[10px] font-semibold"
                                style={{
                                  backgroundColor: 'var(--safe-bg)',
                                  color: 'var(--safe-fg)',
                                }}
                              >
                                Awal periode
                              </span>
                            )}
                          </div>
                        </div>
                      </div>

                      <div
                        className="shrink-0 text-sm font-bold"
                        style={{
                          color:
                            tx.type === 'income'
                              ? 'var(--safe-fg)'
                              : tx.type === 'saving'
                                ? 'var(--info-fg)'
                                : 'var(--text-primary)',
                        }}
                      >
                        <PrivacyAmount
                          amount={tx.type === 'expense' ? -tx.amount : tx.amount}
                          signed
                        />
                      </div>
                    </button>
                    </SwipeToDelete>
                  );
                })}
              </div>
            </section>
          ))}
          {grouped.length > visibleGroups && (
            <div ref={moreRef} className="py-4 text-center text-xs" style={{ color: 'var(--text-muted)' }}>
              Memuat transaksi lainnya...
            </div>
          )}
        </div>
      )}
    </div>
  );
});
