import React, { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { SwipeToDelete } from '../components/common/SwipeToDelete';

// Days rendered at first; more are added as the list end scrolls into view
const GROUP_PAGE = 25;
import type { Transaction, TransactionType } from '../types/finance';
import type { QuickAddInitial } from '../components/modals/QuickAddSheet';
import { buildPeriodCsv, triggerFileDownload } from '../engine/csv';
import { formatDayGroupLabel } from '../engine/date';
import { useAppStore } from '../store/useAppStore';
import { AppIcon } from '../components/icons/Icons';
import { PrivacyAmount } from '../components/common/PrivacyAmount';
import { EmptyState } from '../components/common/EmptyState';
import { MemberFilter } from '../components/family/MemberFilter';
import { useFamilyTx } from '../components/family/useFamilyTx';
import { GOLD_SYMBOL } from '../engine/assets';

/** "2 lot BBCA", "5 gram emas" for a saving that bought gold or shares; just the asset when hidden */
function assetLine(tx: Transaction, hidden: boolean): string | null {
  if (tx.type !== 'saving' || !tx.assetQty || !tx.assetSymbol) return null;
  const gold = tx.assetSymbol === GOLD_SYMBOL;
  if (hidden) return gold ? 'emas' : tx.assetSymbol;
  const qty = tx.assetQty.toLocaleString('id-ID', { maximumFractionDigits: 3 });
  return gold ? `${qty} gram emas` : `${qty} lot ${tx.assetSymbol}`;
}

interface RiwayatScreenProps {
  initialCategoryFilter?: string;
  onClearInitialCategoryFilter?: () => void;
  onOpenQuickAdd: (initial?: QuickAddInitial) => void;
}

const TYPE_FILTERS = [
  { id: 'all', label: 'Semua' },
  { id: 'expense', label: 'Pengeluaran' },
  { id: 'income', label: 'Pemasukan' },
  { id: 'saving', label: 'Tabungan' },
] as const;

/** Category colours only ever show as small dots, pulled a little toward the muted ink */
const mutedDot = (color: string) => `color-mix(in srgb, ${color} 72%, var(--text-muted))`;

export const RiwayatScreen: React.FC<RiwayatScreenProps> = ({
  initialCategoryFilter = '',
  onClearInitialCategoryFilter,
  onOpenQuickAdd,
}) => {
  const { state, todayIso, selectedSummary, showToast, deleteTransaction, memberById, familyMe } = useAppStore();
  const familyTx = useFamilyTx();
  const memberName = (id: string | null | undefined) =>
    id && id === familyMe?.id ? 'Kamu' : memberById(id)?.name ?? 'Anggota';
  const openEdit = (tx: Transaction) => onOpenQuickAdd({ editingTransaction: tx });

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
      net: number;
      items: Transaction[];
    }> = [];
    const byDate = new Map<string, { date: string; net: number; items: Transaction[] }>();

    for (const tx of filtered) {
      let g = byDate.get(tx.date);
      if (!g) {
        g = { date: tx.date, net: 0, items: [] };
        byDate.set(tx.date, g);
        groups.push(g);
      }
      // What the day did to the wallet: money in, minus spending and savings set aside.
      // Money moved between family members stays in the family.
      if (tx.type !== 'transfer') g.net += tx.type === 'income' ? tx.amount : -tx.amount;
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

  const resetFilters = () => {
    setQuery('');
    setTypeFilter('all');
    setCategoryFilter('');
  };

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

  const quietSelect =
    'min-h-[44px] max-w-[48vw] shrink-0 cursor-pointer truncate border-0 bg-transparent pr-1 text-[13.5px] font-semibold outline-none';

  return (
    <div className="px-4 pb-28">
      <MemberFilter />
      {/* Search: one underline that turns champagne while typing */}
      <label
        htmlFor="history-search"
        className="mt-2 flex items-center gap-2.5 border-b transition-colors focus-within:border-[color:var(--accent)]"
        style={{ borderColor: 'var(--line-2)', color: 'var(--text-muted)' }}
      >
        <AppIcon name="search" size={18} />
        <span className="sr-only">Cari catatan atau kategori transaksi</span>
        <input
          id="history-search"
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Cari catatan atau kategori"
          autoComplete="off"
          className="h-12 min-w-0 flex-1 bg-transparent text-[15px] outline-none placeholder:text-[color:var(--text-muted)]"
          style={{ color: 'var(--text-primary)', caretColor: 'var(--accent)' }}
        />
      </label>

      {/* Filters: words, the active one underlined in the accent; quiet selects; CSV */}
      <div
        role="group"
        aria-label="Saring riwayat"
        className="no-scrollbar -mx-4 mt-2 flex items-center gap-[18px] overflow-x-auto px-4"
      >
        {TYPE_FILTERS.map((pill) => {
          const active = typeFilter === pill.id;
          return (
            <button
              key={pill.id}
              type="button"
              aria-pressed={active}
              onClick={() => setTypeFilter(pill.id)}
              className="min-h-[44px] shrink-0 text-[13.5px] font-semibold"
              style={{
                color: active ? 'var(--text-primary)' : 'var(--text-muted)',
                textDecorationLine: active ? 'underline' : 'none',
                textDecorationColor: 'var(--accent)',
                textDecorationThickness: 2,
                textUnderlineOffset: 8,
              }}
            >
              {pill.label}
            </button>
          );
        })}

        <span aria-hidden="true" className="h-4 w-px shrink-0" style={{ backgroundColor: 'var(--line-2)' }} />

        <label htmlFor="history-cat-filter" className="sr-only">
          Saring kategori
        </label>
        <select
          id="history-cat-filter"
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value)}
          className={quietSelect}
          style={{ color: categoryFilter ? 'var(--text-primary)' : 'var(--text-secondary)' }}
        >
          <option value="">Semua kategori</option>
          {activeCategories.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name} ({c.kind === 'income' ? 'Masuk' : 'Keluar'})
            </option>
          ))}
        </select>

        <label htmlFor="history-scope" className="sr-only">
          Cakupan periode
        </label>
        <select
          id="history-scope"
          value={scope}
          onChange={(e) => setScope(e.target.value as 'period' | 'all')}
          className={quietSelect}
          style={{ color: scope === 'all' ? 'var(--text-primary)' : 'var(--text-secondary)' }}
        >
          <option value="period">Periode dipilih</option>
          <option value="all">Semua periode</option>
        </select>

        <button
          type="button"
          onClick={handleExportCsv}
          aria-label="Ekspor laporan CSV periode ini"
          title="Ekspor CSV periode ini"
          className="flex min-h-[44px] shrink-0 items-center gap-1.5 text-[13.5px] font-semibold"
          style={{ color: 'var(--text-secondary)' }}
        >
          <AppIcon name="download" size={15} />
          <span>CSV</span>
        </button>
      </div>

      {/* Results count */}
      <div
        className="mt-1 flex min-h-[32px] items-center justify-between text-[12.5px]"
        style={{ color: 'var(--text-muted)' }}
      >
        <span>{filtered.length} transaksi ditemukan</span>
        {hasFilters && (
          <button
            type="button"
            onClick={resetFilters}
            className="min-h-[32px] font-semibold underline underline-offset-4"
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
          actionLabel={hasFilters ? 'Reset saringan' : 'Catat transaksi pertama'}
          onAction={hasFilters ? resetFilters : () => onOpenQuickAdd({ type: 'expense' })}
        />
      ) : (
        <div>
          {grouped.slice(0, visibleGroups).map((group) => (
            <section
              key={group.date}
              // Off-screen days are not laid out or painted until scrolled near
              style={{
                contentVisibility: 'auto',
                containIntrinsicSize: `auto ${group.items.length * 67 + 52}px`,
              }}
            >
              <div
                className="mb-0.5 mt-[30px] flex items-center justify-between text-[12.5px] font-semibold"
                style={{ color: 'var(--text-muted)' }}
              >
                <span>{formatDayGroupLabel(group.date, todayIso)}</span>
                {group.net !== 0 && <PrivacyAmount amount={group.net} signed />}
              </div>

              <div className="border-t" style={{ borderColor: 'var(--line)' }}>
                {group.items.map((tx) => {
                  const cat = categoryMap.get(tx.categoryId);
                  const goal = tx.goalId ? goalMap.get(tx.goalId) : null;
                  const isTransfer = tx.type === 'transfer';
                  const color = isTransfer
                    ? memberById(tx.toMemberId)?.color ?? '#8C887F'
                    : tx.type === 'saving'
                      ? goal?.color ?? '#82A98E'
                      : cat?.color ?? '#8C887F';
                  const asset = assetLine(tx, state.settings.privacyHidden);
                  const catLabel = isTransfer
                    ? `Pindah uang, ${memberName(tx.memberId)} ke ${tx.toMemberId === familyMe?.id ? 'kamu' : memberName(tx.toMemberId)}`
                    : tx.type === 'saving'
                      ? `${goal ? `Tabungan, ${goal.name}` : 'Tabungan umum'}${asset ? `, ${asset}` : ''}`
                      : cat?.name ?? 'Lainnya';

                  // A transfer names both people already
                  const by = isTransfer ? null : familyTx.recorderName(tx);
                  const row = (
                      <button
                        type="button"
                        onClick={() => familyTx.editOrExplain(tx, () => openEdit(tx))}
                        className="flex min-h-[66px] w-full items-center gap-3.5 border-b py-4 text-left active:opacity-60"
                        style={{ borderColor: 'var(--line)' }}
                      >
                        <span
                          aria-hidden="true"
                          className="h-2 w-2 shrink-0 rounded-full"
                          style={{ backgroundColor: mutedDot(color) }}
                        />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-[14.5px] font-semibold">
                            {tx.note || catLabel}
                          </span>
                          <span
                            className="mt-[3px] flex items-center gap-2 text-[12.5px]"
                            style={{ color: 'var(--text-muted)' }}
                          >
                            <span className="truncate">{catLabel}</span>
                            {tx.type === 'income' && cat?.isSalaryTrigger && (
                              <span className="shrink-0 font-semibold" style={{ color: 'var(--ok)' }}>
                                Awal periode
                              </span>
                            )}
                            {by && <span className="fm-by shrink-0">oleh {by}</span>}
                          </span>
                        </span>

                        <span
                          className="shrink-0 whitespace-nowrap text-right font-display text-[17px]"
                          style={{
                            fontWeight: 350,
                            color: tx.type === 'income' ? 'var(--ok)' : 'var(--text-primary)',
                          }}
                        >
                          {isTransfer ? (
                            <PrivacyAmount amount={tx.amount} />
                          ) : (
                            <PrivacyAmount
                              amount={tx.type === 'expense' ? -tx.amount : tx.amount}
                              signed
                            />
                          )}
                        </span>
                      </button>
                  );
                  // Someone else's record in the family book: tap explains, no swipe actions
                  if (!familyTx.canEdit(tx)) return <div key={tx.id}>{row}</div>;
                  return (
                    <SwipeToDelete
                      key={tx.id}
                      onDelete={() => deleteTransaction(tx.id)}
                      onEdit={() => openEdit(tx)}
                    >
                      {row}
                    </SwipeToDelete>
                  );
                })}
              </div>
            </section>
          ))}
          {grouped.length > visibleGroups ? (
            <div ref={moreRef} className="py-4 text-center text-[12.5px]" style={{ color: 'var(--text-muted)' }}>
              Memuat transaksi lainnya...
            </div>
          ) : (
            <p className="mt-8 text-center text-[12px]" style={{ color: 'var(--text-muted)' }}>
              Geser catatan ke kiri buat hapus, ke kanan buat ubah.
            </p>
          )}
        </div>
      )}
    </div>
  );
};
