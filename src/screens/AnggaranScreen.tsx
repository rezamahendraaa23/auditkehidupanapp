import React, { useEffect, useMemo, useState } from 'react';
import type { Category, RecurringBill, SavingsGoal } from '../types/finance';
import type { QuickAddInitial } from '../components/modals/QuickAddSheet';
import { formatRupiah, formatShortDateId } from '../engine/date';
import { useAppStore } from '../store/useAppStore';
import { AppIcon } from '../components/icons/Icons';
import { PrivacyAmount } from '../components/common/PrivacyAmount';
import { StackedPassCard } from '../components/cards/StackedPassCard';
import {
  SwipeCardDeck,
  type DeckCardItem,
} from '../components/cards/SwipeCardDeck';
import { BudgetHealthHero } from '../components/charts/BudgetHealthHero';
import { EmptyState } from '../components/common/EmptyState';
import { SplitBillPanel } from '../components/split/SplitBillPanel';
import { CategoryEditorModal } from '../components/modals/CategoryEditorModal';
import { GoalEditorModal } from '../components/modals/GoalEditorModal';
import { BillEditorModal } from '../components/modals/BillEditorModal';
import { CategorySpendingSheet } from '../components/modals/CategorySpendingSheet';
import { useTabSlideClass } from '../components/common/useTabSlide';

export type BudgetSubTab = 'kategori' | 'tagihan' | 'tabungan' | 'split';

const SUB_TAB_ORDER: readonly BudgetSubTab[] = ['kategori', 'tagihan', 'tabungan', 'split'];

interface AnggaranScreenProps {
  initialSubTab?: BudgetSubTab;
  onOpenQuickAdd: (initial?: QuickAddInitial) => void;
}

const CATEGORY_3D_GRADIENTS: Record<string, string> = {
  '#157A4C': 'linear-gradient(180deg, #178753 0%, #116840 100%)',
  '#B82535': 'linear-gradient(180deg, #C72839 0%, #9E1B29 100%)',
  '#1958B8': 'linear-gradient(180deg, #1C63CC 0%, #144CA0 100%)',
  '#B34B1D': 'linear-gradient(180deg, #C45221 0%, #9A3B14 100%)',
  '#0F6E7A': 'linear-gradient(180deg, #117E8C 0%, #0B5D68 100%)',
  '#8F2D5E': 'linear-gradient(180deg, #9C3267 0%, #7A234F 100%)',
  '#2B2E38': 'linear-gradient(180deg, #323642 0%, #232630 100%)',
};

export const AnggaranScreen: React.FC<AnggaranScreenProps> = ({
  initialSubTab = 'kategori',
  onOpenQuickAdd,
}) => {
  const {
    state,
    selectedSummary,
    activeBills,
    goalsProgress,
    toggleBillPaid,
  } = useAppStore();

  const [subTab, setSubTab] = useState<BudgetSubTab>(initialSubTab);
  const subTabSlideClass = useTabSlideClass(subTab, SUB_TAB_ORDER);
  const [catViewMode, setCatViewMode] = useState<'deck' | 'list'>('deck');
  const [deckIndex, setDeckIndex] = useState(0);
  const [expandedPassId, setExpandedPassId] = useState<string | null>(null);

  const [catModalOpen, setCatModalOpen] = useState(false);
  const [editingCat, setEditingCat] = useState<Category | null>(null);
  const [defaultCatKind, setDefaultCatKind] = useState<'expense' | 'income'>('expense');

  const [goalModalOpen, setGoalModalOpen] = useState(false);
  const [editingGoal, setEditingGoal] = useState<SavingsGoal | null>(null);

  const [billModalOpen, setBillModalOpen] = useState(false);
  const [editingBill, setEditingBill] = useState<RecurringBill | null>(null);

  const [detailCatId, setDetailCatId] = useState<string | null>(null);

  useEffect(() => {
    setSubTab(initialSubTab);
  }, [initialSubTab]);

  const incomeCategories = useMemo(
    () =>
      state.categories
        .filter((c) => c.kind === 'income' && !c.deletedAt)
        .sort((a, b) => a.sortOrder - b.sortOrder),
    [state.categories]
  );

  // Build interactive 3D swipeable cards for every expense category
  const categoryDeckItems: DeckCardItem[] = useMemo(() => {
    if (!selectedSummary) return [];
    return selectedSummary.categories.map((item) => {
      const isDefault =
        item.category.id === state.settings.defaultExpenseCategoryId;
      const statusLabel =
        item.status === 'exceeded'
          ? 'Melebihi'
          : item.status === 'warning'
            ? 'Hampir habis'
            : item.status === 'safe'
              ? 'Aman'
              : 'Bebas';

      const ruleInfo =
        item.category.budgetType === 'percentage'
          ? `${item.category.budgetValue}% · ${
              item.category.percentageBase === 'salary_only' ? 'Gaji' : 'Semua masuk'
            }`
          : item.category.budgetType === 'fixed'
            ? `Batas ${formatRupiah(item.limit ?? 0, true)}`
            : 'Tanpa batas';

      const dailySummaryText =
        item.category.showDailyAllowance && item.dailyBudgetRemaining !== null
          ? item.dailyBudgetRemaining < 0
            ? `Lewat ${formatRupiah(Math.abs(item.dailyBudgetRemaining), true)} hari ini`
            : `Sisa hari ini ${formatRupiah(item.dailyBudgetRemaining, true)} / ${formatRupiah(item.dailyBudgetLimit ?? 0, true)}`
          : null;

      return {
        id: item.category.id,
        eyebrow: `${isDefault ? '★ Bawaan · ' : ''}${
          item.category.showDailyAllowance ? 'Harian · ' : ''
        }${ruleInfo}`,
        title: item.category.name,
        amountLabel:
          item.remaining !== null
            ? item.remaining < 0
              ? 'Melebihi batas sebesar'
              : 'Sisa jatah periode ini'
            : 'Total terpakai periode ini',
        amount:
          item.remaining !== null ? Math.abs(item.remaining) : item.spent,
        subtitle:
          item.limit !== null
            ? `Terpakai ${formatRupiah(item.spent, true)} / ${formatRupiah(item.limit, true)}`
            : `${item.transactionCount} transaksi`,
        progressPercent: item.percentUsed ?? undefined,
        rightTopBadge: statusLabel,
        rightBottomText:
          dailySummaryText ?? `${item.transactionCount} transaksi`,
        gradient:
          item.status === 'exceeded'
            ? CATEGORY_3D_GRADIENTS['#B82535']
            : CATEGORY_3D_GRADIENTS[item.category.color] ??
              CATEGORY_3D_GRADIENTS['#2B2E38'],
        textColor: '#FFFFFF',
        icon: item.category.icon,
        secondaryActionLabel: 'Atur',
        onSecondaryAction: () => {
          setEditingCat(item.category);
          setCatModalOpen(true);
        },
        actionLabel: '+ Catat',
        onAction: () =>
          onOpenQuickAdd({ type: 'expense', categoryId: item.category.id }),
        onCardClick: () => setDetailCatId(item.category.id),
      };
    });
  }, [selectedSummary, state.settings.defaultExpenseCategoryId, onOpenQuickAdd]);

  if (!selectedSummary) return null;

  const activeCategoryId =
    selectedSummary.categories[
      deckIndex % Math.max(1, selectedSummary.categories.length)
    ]?.category.id ?? null;

  const billsTotal = activeBills.reduce((s, b) => s + b.bill.amount, 0);
  const billsPaidTotal = activeBills
    .filter((b) => b.isPaid)
    .reduce((s, b) => s + b.bill.amount, 0);
  const billsRemaining = Math.max(0, billsTotal - billsPaidTotal);
  const billsPaidPct = billsTotal > 0 ? Math.round((billsPaidTotal / billsTotal) * 100) : 0;

  const goalsTargetTotal = goalsProgress.reduce((s, g) => s + g.goal.targetAmount, 0);
  const goalsSavedTotal = goalsProgress.reduce((s, g) => s + g.totalSaved, 0);
  const goalsRemainingTotal = Math.max(0, goalsTargetTotal - goalsSavedTotal);
  const goalsPct =
    goalsTargetTotal > 0 ? Math.round((goalsSavedTotal / goalsTargetTotal) * 100) : 0;

  const tabIndex =
    subTab === 'kategori'
      ? 0
      : subTab === 'tagihan'
        ? 1
        : subTab === 'tabungan'
          ? 2
          : 3;

  return (
    <div className="space-y-4 px-4 pb-32">
      {/* Smooth sliding segmented tab indicator (4 crisp tabs including Split Bill) */}
      <div
        className="relative grid grid-cols-4 rounded-2xl border p-1"
        style={{
          backgroundColor: 'var(--bg-surface)',
          borderColor: 'var(--border-subtle)',
        }}
        role="tablist"
        aria-label="Submenu anggaran"
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-1 left-1 w-[calc(25%-2px)] rounded-xl transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]"
          style={{
            backgroundColor: 'var(--fab-bg)',
            transform: `translate3d(${tabIndex * 100}%, 0, 0)`,
          }}
        />
        {(
          [
            { id: 'kategori', label: 'Kategori' },
            {
              id: 'tagihan',
              label:
                activeBills.filter((b) => !b.isPaid).length > 0
                  ? `Tagihan (${activeBills.filter((b) => !b.isPaid).length})`
                  : 'Tagihan',
            },
            { id: 'tabungan', label: 'Tabungan' },
            { id: 'split', label: 'Split Bill' },
          ] as const
        ).map((tab) => {
          const active = subTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => {
                setSubTab(tab.id);
                setExpandedPassId(null);
              }}
              className="relative z-10 min-h-[40px] truncate rounded-xl px-1 text-[11px] font-semibold transition-colors"
              style={{
                color: active ? 'var(--fab-fg)' : 'var(--text-secondary)',
              }}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* TAB 1: REDESIGNED 3D INTERACTIVE BUDGET VISUALIZATION */}
      {subTab === 'kategori' && (
        <div className={`${subTabSlideClass} space-y-4`}>
          {/* Interactive Multi-Segment Radial Ring + Allocation Ribbon */}
          <BudgetHealthHero
            summary={selectedSummary}
            selectedCategoryId={activeCategoryId}
            onSelectCategory={(catId) => {
              const found = selectedSummary.categories.findIndex(
                (c) => c.category.id === catId
              );
              if (found >= 0) {
                setDeckIndex(found);
                setCatViewMode('deck');
              }
            }}
            onAddCategory={() => {
              setEditingCat(null);
              setDefaultCatKind('expense');
              setCatModalOpen(true);
            }}
          />

          {/* Mode switcher: Interactive 3D Card Deck vs Full List */}
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-display text-sm font-bold" style={{ color: 'var(--text-secondary)' }}>
              Pos Anggaran ({selectedSummary.categories.length})
            </h2>
            <div
              className="flex rounded-full border p-0.5"
              style={{
                backgroundColor: 'var(--bg-surface)',
                borderColor: 'var(--border-subtle)',
              }}
            >
              <button
                type="button"
                onClick={() => setCatViewMode('deck')}
                aria-pressed={catViewMode === 'deck'}
                className="flex min-h-[34px] items-center gap-1 rounded-full px-3 text-[11px] font-bold transition-colors"
                style={{
                  backgroundColor:
                    catViewMode === 'deck' ? 'var(--fab-bg)' : 'transparent',
                  color:
                    catViewMode === 'deck' ? 'var(--fab-fg)' : 'var(--text-secondary)',
                }}
              >
                <AppIcon name="layers" size={13} />
                <span>Kartu 3D</span>
              </button>
              <button
                type="button"
                onClick={() => setCatViewMode('list')}
                aria-pressed={catViewMode === 'list'}
                className="flex min-h-[34px] items-center gap-1 rounded-full px-3 text-[11px] font-bold transition-colors"
                style={{
                  backgroundColor:
                    catViewMode === 'list' ? 'var(--fab-bg)' : 'transparent',
                  color:
                    catViewMode === 'list' ? 'var(--fab-fg)' : 'var(--text-secondary)',
                }}
              >
                <AppIcon name="history" size={13} />
                <span>Daftar</span>
              </button>
            </div>
          </div>

          {catViewMode === 'deck' ? (
            <div className="space-y-3">
              {/* Interactive 3D Swipeable Budget Cards (real next card visible live behind!) */}
              <SwipeCardDeck
                items={categoryDeckItems}
                activeIndex={deckIndex}
                onActiveIndexChange={setDeckIndex}
                hintText="Geser kartu · Ketuk untuk rincian"
              />

              {/* Quick-jump interactive category pill rail with live mini status dots */}
              <div className="grid grid-cols-2 gap-2">
                {selectedSummary.categories.map((item, idx) => {
                  const selected = idx === deckIndex % selectedSummary.categories.length;
                  const statusColor =
                    item.status === 'exceeded'
                      ? '#FB7185'
                      : item.status === 'warning'
                        ? '#FBBF24'
                        : item.status === 'safe'
                          ? '#34D399'
                          : '#94949E';

                  return (
                    <button
                      key={item.category.id}
                      type="button"
                      onClick={() => {
                        // First tap jumps the deck; tapping the already selected chip opens the detail
                        if (selected) setDetailCatId(item.category.id);
                        else setDeckIndex(idx);
                      }}
                      className="pressable flex min-h-[54px] items-center justify-between gap-2 rounded-2xl border px-3 py-2 text-left transition-colors"
                      style={{
                        backgroundColor: selected
                          ? 'var(--bg-surface-2)'
                          : 'var(--bg-surface)',
                        borderColor: selected
                          ? 'var(--text-primary)'
                          : 'var(--border-subtle)',
                      }}
                    >
                      <div className="flex min-w-0 items-center gap-2">
                        <span
                          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl text-white"
                          style={{ backgroundColor: item.category.color }}
                        >
                          <AppIcon name={item.category.icon} size={15} />
                        </span>
                        <div className="min-w-0">
                          <div className="truncate text-xs font-bold">
                            {item.category.name}
                          </div>
                          <div
                            className="num-tabular truncate text-[10.5px]"
                            style={{ color: 'var(--text-muted)' }}
                          >
                            <PrivacyAmount amount={item.spent} compact />
                          </div>
                        </div>
                      </div>
                      <span
                        className="h-2.5 w-2.5 shrink-0 rounded-full"
                        style={{ backgroundColor: statusColor }}
                        title={item.status}
                      />
                    </button>
                  );
                })}
              </div>
            </div>
          ) : (
            <div className="space-y-2.5">
              {selectedSummary.categories.map((item) => {
                const isDefault =
                  item.category.id === state.settings.defaultExpenseCategoryId;
                const badgeStyle =
                  item.status === 'exceeded'
                    ? { backgroundColor: 'var(--danger-bg)', color: 'var(--danger-fg)', text: 'Melebihi' }
                    : item.status === 'warning'
                      ? { backgroundColor: 'var(--warn-bg)', color: 'var(--warn-fg)', text: 'Hampir habis' }
                      : item.status === 'safe'
                        ? { backgroundColor: 'var(--safe-bg)', color: 'var(--safe-fg)', text: 'Aman' }
                        : { backgroundColor: 'var(--bg-surface-2)', color: 'var(--text-secondary)', text: 'Bebas' };

                const ruleText =
                  item.category.budgetType === 'percentage'
                    ? `${item.category.budgetValue}% dari ${
                        item.category.percentageBase === 'salary_only'
                          ? 'Gaji saja'
                          : 'semua pemasukan'
                      }`
                    : item.category.budgetType === 'fixed'
                      ? 'Jatah nominal tetap'
                      : 'Catat tanpa batas';

                const barPct =
                  item.percentUsed !== null ? Math.min(100, Math.max(0, item.percentUsed)) : 0;

                return (
                  <button
                    key={item.category.id}
                    type="button"
                    onClick={() => setDetailCatId(item.category.id)}
                    className="pressable w-full rounded-[22px] border p-4 text-left shadow-sm"
                    style={{
                      backgroundColor: 'var(--bg-surface)',
                      borderColor: 'var(--border-subtle)',
                    }}
                  >
                    <div className="flex items-start justify-between gap-2.5">
                      <div className="flex min-w-0 items-center gap-3">
                        <span
                          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl text-white shadow-sm"
                          style={{
                            background:
                              CATEGORY_3D_GRADIENTS[item.category.color] ??
                              item.category.color,
                          }}
                        >
                          <AppIcon name={item.category.icon} size={20} />
                        </span>
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="truncate font-display text-[15px] font-bold">
                              {item.category.name}
                            </span>
                            {isDefault && (
                              <span
                                className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold"
                                style={{
                                  backgroundColor: 'var(--bg-surface-2)',
                                  color: 'var(--text-primary)',
                                }}
                              >
                                <AppIcon name="star" size={10} filled />
                                Bawaan
                              </span>
                            )}
                          </div>
                          <div className="text-xs" style={{ color: 'var(--text-muted)' }}>
                            {ruleText}
                          </div>
                        </div>
                      </div>

                      <span
                        className="shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-semibold"
                        style={{
                          backgroundColor: badgeStyle.backgroundColor,
                          color: badgeStyle.color,
                        }}
                      >
                        {badgeStyle.text}
                      </span>
                    </div>

                    <div className="mt-3 flex items-baseline justify-between gap-2 text-sm">
                      <div>
                        <span className="font-bold">
                          <PrivacyAmount amount={item.spent} />
                        </span>
                        {item.category.showDailyAllowance &&
                      item.dailyBudgetRemaining !== null && (
                        <div
                          className="mt-2.5 flex items-center justify-between gap-2 rounded-xl px-3 py-1.5 text-[11px] font-semibold"
                          style={{
                            backgroundColor:
                              item.dailyBudgetRemaining < 0
                                ? 'var(--danger-bg)'
                                : 'var(--safe-bg)',
                            color:
                              item.dailyBudgetRemaining < 0
                                ? 'var(--danger-fg)'
                                : 'var(--safe-fg)',
                          }}
                        >
                          <span>
                            {item.dailyBudgetRemaining < 0
                              ? 'Lewat jatah hari ini '
                              : 'Sisa hari ini '}
                            <PrivacyAmount amount={Math.abs(item.dailyBudgetRemaining)} />
                          </span>
                          <span className="num-tabular opacity-85">
                            Jatah <PrivacyAmount amount={item.dailyBudgetLimit ?? 0} compact />/hr
                          </span>
                        </div>
                      )}

                    {item.limit !== null && (
                          <span
                            className="ml-1 text-xs"
                            style={{ color: 'var(--text-muted)' }}
                          >
                            / <PrivacyAmount amount={item.limit} compact />
                          </span>
                        )}
                      </div>

                      {item.remaining !== null ? (
                        <span
                          className="text-xs font-semibold"
                          style={{
                            color:
                              item.remaining < 0
                                ? 'var(--danger-fg)'
                                : 'var(--text-secondary)',
                          }}
                        >
                          {item.remaining < 0 ? 'Lebih ' : 'Sisa '}
                          <PrivacyAmount amount={Math.abs(item.remaining)} compact />
                        </span>
                      ) : (
                        <span className="text-xs" style={{ color: 'var(--text-muted)' }}>
                          {item.transactionCount} transaksi
                        </span>
                      )}
                    </div>

                    {item.category.showDailyAllowance &&
                      item.dailyBudgetRemaining !== null && (
                        <div
                          className="mt-2.5 flex items-center justify-between gap-2 rounded-xl px-3 py-1.5 text-[11px] font-semibold"
                          style={{
                            backgroundColor:
                              item.dailyBudgetRemaining < 0
                                ? 'var(--danger-bg)'
                                : 'var(--safe-bg)',
                            color:
                              item.dailyBudgetRemaining < 0
                                ? 'var(--danger-fg)'
                                : 'var(--safe-fg)',
                          }}
                        >
                          <span>
                            {item.dailyBudgetRemaining < 0
                              ? 'Lewat jatah hari ini '
                              : 'Sisa hari ini '}
                            <PrivacyAmount amount={Math.abs(item.dailyBudgetRemaining)} />
                          </span>
                          <span className="num-tabular opacity-85">
                            Jatah <PrivacyAmount amount={item.dailyBudgetLimit ?? 0} compact />/hr
                          </span>
                        </div>
                      )}

                    {item.limit !== null && (
                      <div
                        className="mt-2.5 h-2 w-full overflow-hidden rounded-full"
                        style={{ backgroundColor: 'var(--bg-surface-2)' }}
                      >
                        <div
                          className="h-full rounded-full transition-all duration-500"
                          style={{
                            width: `${barPct}%`,
                            backgroundColor:
                              item.status === 'exceeded'
                                ? '#FB7185'
                                : item.status === 'warning'
                                  ? '#FBBF24'
                                  : item.category.color,
                          }}
                        />
                      </div>
                    )}
                  </button>
                );
              })}
            </div>
          )}

          {/* Income Sources Management */}
          <section className="pt-1">
            <div className="mb-2 flex items-center justify-between">
              <h2 className="font-display text-sm font-bold" style={{ color: 'var(--text-secondary)' }}>
                Sumber Pemasukan
              </h2>
              <button
                type="button"
                onClick={() => {
                  setEditingCat(null);
                  setDefaultCatKind('income');
                  setCatModalOpen(true);
                }}
                className="min-h-[36px] text-xs font-semibold underline-offset-4 hover:underline"
                style={{ color: 'var(--text-primary)' }}
              >
                + Tambah Sumber
              </button>
            </div>
            <div className="flex flex-wrap gap-2">
              {incomeCategories.map((inc) => (
                <button
                  key={inc.id}
                  type="button"
                  onClick={() => {
                    setEditingCat(inc);
                    setCatModalOpen(true);
                  }}
                  className="pressable flex min-h-[44px] items-center gap-2 rounded-xl border px-3 text-xs font-semibold"
                  style={{
                    backgroundColor: 'var(--bg-surface)',
                    borderColor: 'var(--border-subtle)',
                    color: 'var(--text-primary)',
                  }}
                >
                  <span
                    className="flex h-6 w-6 items-center justify-center rounded-lg text-white"
                    style={{ backgroundColor: inc.color }}
                  >
                    <AppIcon name={inc.icon} size={13} />
                  </span>
                  <span>{inc.name}</span>
                  {inc.isSalaryTrigger && (
                    <span
                      className="rounded-full px-2 py-0.5 text-[10px]"
                      style={{
                        backgroundColor: 'var(--safe-bg)',
                        color: 'var(--safe-fg)',
                      }}
                    >
                      Mulai periode
                    </span>
                  )}
                </button>
              ))}
            </div>
          </section>
        </div>
      )}

      {/* TAB 2: TAGIHAN RUTIN (3D Overlapping Wallet Pass Deck) */}
      {subTab === 'tagihan' && (
        <div className={`${subTabSlideClass} space-y-4`}>
          <div
            className="rounded-[24px] border p-5 shadow-md"
            style={{
              backgroundColor: 'var(--bg-surface)',
              borderColor: 'var(--border-subtle)',
              boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.06)',
            }}
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
                  Sisa tagihan
                </div>
                <div className="mt-1.5 flex flex-wrap items-center gap-2">
                  <span className="text-[32px] font-bold leading-none">
                    <PrivacyAmount amount={billsRemaining} />
                  </span>
                  <span
                    className="num-tabular rounded-full px-2.5 py-0.5 text-xs font-semibold"
                    style={{
                      backgroundColor: 'var(--safe-bg)',
                      color: 'var(--safe-fg)',
                    }}
                  >
                    {billsPaidPct}% lunas
                  </span>
                </div>
              </div>

              <button
                type="button"
                onClick={() => {
                  setEditingBill(null);
                  setBillModalOpen(true);
                }}
                className="pressable flex min-h-[42px] items-center gap-1.5 rounded-full px-3.5 text-xs font-bold"
                style={{ backgroundColor: 'var(--fab-bg)', color: 'var(--fab-fg)' }}
              >
                <AppIcon name="plus" size={14} />
                <span>Tagihan</span>
              </button>
            </div>

            <div
              className="mt-4 space-y-1.5 border-t pt-3 text-sm"
              style={{ borderColor: 'var(--border-subtle)' }}
            >
              <div className="flex justify-between">
                <span style={{ color: 'var(--text-secondary)' }}>Total</span>
                <span className="font-semibold">
                  <PrivacyAmount amount={billsTotal} />
                </span>
              </div>
              <div className="flex justify-between">
                <span style={{ color: 'var(--text-secondary)' }}>Lunas</span>
                <span className="font-semibold" style={{ color: 'var(--safe-fg)' }}>
                  <PrivacyAmount amount={billsPaidTotal} />
                </span>
              </div>
            </div>
          </div>

          {activeBills.length === 0 ? (
            <EmptyState
              icon="bill"
              title="Belum ada tagihan rutin"
              description="Tambahkan kewajiban tetap seperti listrik, internet, BPJS, atau kos agar kamu bisa menandai lunas dengan satu geseran atau ketukan."
              actionLabel="Tambah Tagihan Rutin"
              onAction={() => {
                setEditingBill(null);
                setBillModalOpen(true);
              }}
            />
          ) : (
            <div>
              <p
                className="mb-2.5 px-1 text-[11px] font-medium"
                style={{ color: 'var(--text-muted)' }}
              >
                Ketuk kartu untuk aksi cepat atau geser kanan untuk langsung Tandai Lunas.
              </p>
              <div className="pb-2">
                {activeBills.map((item, idx) => {
                  const catName =
                    state.categories.find((c) => c.id === item.bill.categoryId)?.name ??
                    'Tagihan';
                  const statusBadge = item.isPaid
                    ? 'Lunas'
                    : item.daysUntilDue < 0
                      ? `Lewat ${Math.abs(item.daysUntilDue)} hari`
                      : item.daysUntilDue === 0
                        ? 'Hari ini'
                        : `${item.daysUntilDue} hari lagi`;

                  return (
                    <StackedPassCard
                      key={item.bill.id}
                      index={idx}
                      title={item.bill.name}
                      subtitle={`${catName} · ${formatShortDateId(item.dueDate)}`}
                      amount={item.bill.amount}
                      badgeText={statusBadge}
                      color={item.bill.color}
                      icon={item.bill.icon}
                      brandKey={item.bill.brandKey}
                      customLogoDataUrl={item.bill.customLogoDataUrl}
                      muted={item.isPaid}
                      expanded={expandedPassId === item.bill.id}
                      onToggleExpand={() =>
                        setExpandedPassId((cur) =>
                          cur === item.bill.id ? null : item.bill.id
                        )
                      }
                      onEdit={() => {
                        setEditingBill(item.bill);
                        setBillModalOpen(true);
                      }}
                      actionLabel={item.isPaid ? 'Batalkan Lunas' : 'Tandai Lunas'}
                      onActionClick={() => {
                        toggleBillPaid(item);
                        setExpandedPassId(null);
                      }}
                    />
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 3: TARGET TABUNGAN (3D Overlapping Wallet Pass Deck) */}
      {subTab === 'tabungan' && (
        <div className={`${subTabSlideClass} space-y-4`}>
          <div
            className="rounded-[24px] border p-5 shadow-md"
            style={{
              backgroundColor: 'var(--bg-surface)',
              borderColor: 'var(--border-subtle)',
              boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.06)',
            }}
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
                  Terkumpul
                </div>
                <div className="mt-1.5 flex flex-wrap items-center gap-2">
                  <span className="text-[32px] font-bold leading-none">
                    <PrivacyAmount amount={goalsSavedTotal} />
                  </span>
                  {goalsTargetTotal > 0 && (
                    <span
                      className="num-tabular rounded-full px-2.5 py-0.5 text-xs font-semibold"
                      style={{
                        backgroundColor: 'var(--safe-bg)',
                        color: 'var(--safe-fg)',
                      }}
                    >
                      {goalsPct}% dari target
                    </span>
                  )}
                </div>
              </div>

              <button
                type="button"
                onClick={() => {
                  setEditingGoal(null);
                  setGoalModalOpen(true);
                }}
                className="pressable flex min-h-[42px] items-center gap-1.5 rounded-full px-3.5 text-xs font-bold"
                style={{ backgroundColor: 'var(--fab-bg)', color: 'var(--fab-fg)' }}
              >
                <AppIcon name="plus" size={14} />
                <span>Target</span>
              </button>
            </div>

            <div
              className="mt-4 space-y-1.5 border-t pt-3 text-sm"
              style={{ borderColor: 'var(--border-subtle)' }}
            >
              {goalsTargetTotal > 0 && (
                <>
                  <div className="flex justify-between">
                    <span style={{ color: 'var(--text-secondary)' }}>Target</span>
                    <span className="font-semibold">
                      <PrivacyAmount amount={goalsTargetTotal} />
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span style={{ color: 'var(--text-secondary)' }}>Masih perlu</span>
                    <span className="font-semibold">
                      <PrivacyAmount amount={goalsRemainingTotal} />
                    </span>
                  </div>
                </>
              )}
              <div className="flex justify-between">
                <span style={{ color: 'var(--text-secondary)' }}>
                  Masuk periode ini ({selectedSummary.savingsRatePercent.toFixed(1).replace('.', ',')}% / {state.settings.savingsTargetPercent}%)
                </span>
                <span className="font-semibold" style={{ color: 'var(--safe-fg)' }}>
                  <PrivacyAmount amount={selectedSummary.totalSavings} signed />
                </span>
              </div>
            </div>
          </div>

          {goalsProgress.length === 0 ? (
            <EmptyState
              icon="target"
              title="Belum ada target tabungan"
              description="Buat kantong tujuan seperti Dana Darurat atau Liburan untuk memantau progres tabunganmu dari periode ke periode."
              actionLabel="Buat Target Tabungan"
              onAction={() => {
                setEditingGoal(null);
                setGoalModalOpen(true);
              }}
              secondaryLabel="Setor Tabungan Umum"
              onSecondary={() => onOpenQuickAdd({ type: 'saving' })}
            />
          ) : (
            <div>
              <p
                className="mb-2.5 px-1 text-[11px] font-medium"
                style={{ color: 'var(--text-muted)' }}
              >
                Ketuk kartu untuk rincian progres, atau geser kanan untuk langsung setor tabungan.
              </p>
              <div className="pb-2">
                {goalsProgress.map((gp, idx) => (
                  <StackedPassCard
                    key={gp.goal.id}
                    index={idx}
                    title={gp.goal.name}
                    subtitle={
                      gp.remaining === 0
                        ? 'Target tercapai'
                        : gp.goal.targetDate
                          ? `Target ${formatShortDateId(gp.goal.targetDate)} · Periode ini +${gp.periodAdded.toLocaleString('id-ID')}`
                          : `Periode ini +Rp${gp.periodAdded.toLocaleString('id-ID')}`
                    }
                    amount={gp.totalSaved}
                    badgeText={`${Math.round(gp.percent)}%`}
                    color={gp.goal.color}
                    icon={gp.goal.icon}
                    progressPercent={gp.percent}
                    expanded={expandedPassId === gp.goal.id}
                    onToggleExpand={() =>
                      setExpandedPassId((cur) =>
                        cur === gp.goal.id ? null : gp.goal.id
                      )
                    }
                    onEdit={() => {
                      setEditingGoal(gp.goal);
                      setGoalModalOpen(true);
                    }}
                    actionLabel="+ Setor Tabungan"
                    onActionClick={() =>
                      onOpenQuickAdd({ type: 'saving', goalId: gp.goal.id })
                    }
                  />
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 4: SPLIT BILL PATUNGAN + SCAN SS STRUK + KIRIM WA */}
      {subTab === 'split' && (
        <div className={subTabSlideClass}>
          <SplitBillPanel />
        </div>
      )}

      <CategoryEditorModal
        open={catModalOpen}
        editingCategory={editingCat}
        defaultKind={defaultCatKind}
        onClose={() => setCatModalOpen(false)}
      />

      <GoalEditorModal
        open={goalModalOpen}
        editingGoal={editingGoal}
        onClose={() => setGoalModalOpen(false)}
      />

      <BillEditorModal
        open={billModalOpen}
        editingBill={editingBill}
        onClose={() => setBillModalOpen(false)}
      />

      <CategorySpendingSheet
        item={
          selectedSummary.categories.find((c) => c.category.id === detailCatId) ?? null
        }
        onClose={() => setDetailCatId(null)}
        onEditCategory={() => {
          const cat = state.categories.find((c) => c.id === detailCatId) ?? null;
          setDetailCatId(null);
          setEditingCat(cat);
          setCatModalOpen(true);
        }}
        onAddExpense={() => {
          const catId = detailCatId;
          setDetailCatId(null);
          if (catId) onOpenQuickAdd({ type: 'expense', categoryId: catId });
        }}
      />
    </div>
  );
};
