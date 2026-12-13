import React, { useMemo, useState } from 'react';
import { CategoryGlyph } from '../components/icons/CategoryGlyph';
import { FlowBreakdownSheet, type FlowKind } from '../components/modals/FlowBreakdownSheet';
import { HomeDeckEditorModal } from '../components/modals/HomeDeckEditorModal';
import type { QuickAddInitial } from '../components/modals/QuickAddSheet';
import { DEFAULT_HOME_DECK_CARDS } from '../data/defaults';
import { generateAuditRecommendations } from '../engine/recommendations';
import { formatRupiah, formatShortDateId } from '../engine/date';
import { useAppStore } from '../store/useAppStore';
import { HeroBalanceCard } from '../components/cards/HeroBalanceCard';
import {
  SwipeCardDeck,
  type DeckCardItem,
} from '../components/cards/SwipeCardDeck';
import { DailySafeSpendCard } from '../components/charts/DailySafeSpendCard';
import { CashflowCompareCard } from '../components/charts/CashflowCompareCard';
import { SpendingTrendChart } from '../components/charts/SpendingTrendChart';
import { CategoryTreemap } from '../components/charts/CategoryTreemap';
import { SavingsRateChart } from '../components/charts/SavingsRateChart';
import { RecommendationCard } from '../components/cards/RecommendationCard';
import { EmptyState } from '../components/common/EmptyState';
import { PrivacyAmount } from '../components/common/PrivacyAmount';
import { AppIcon } from '../components/icons/Icons';

interface RingkasanScreenProps {
  onOpenQuickAdd: (initial?: QuickAddInitial) => void;
  onNavigateBudget: (subTab?: 'kategori' | 'tagihan' | 'tabungan' | 'split') => void;
  onNavigateHistoryCategory: (categoryId: string) => void;
}

export const RingkasanScreen: React.FC<RingkasanScreenProps> = ({
  onOpenQuickAdd,
  onNavigateBudget,
  onNavigateHistoryCategory,
}) => {
  const {
    state,
    periods,
    selectedSummary,
    previousSummary,
    activeBills,
    goalsProgress,
    enableSamplePreview,
  } = useAppStore();
  const [flowKind, setFlowKind] = useState<FlowKind | null>(null);
  const [deckEditorOpen, setDeckEditorOpen] = useState(false);

  const recommendations = useMemo(() => {
    if (!selectedSummary) return [];
    return generateAuditRecommendations(
      selectedSummary,
      previousSummary,
      activeBills,
      state.settings
    );
  }, [selectedSummary, previousSummary, activeBills, state.settings]);

  const deckItems: DeckCardItem[] = useMemo(() => {
    if (!selectedSummary) return [];

    const colorGradients: Record<string, string> = {
      '#157A4C': 'linear-gradient(180deg, #178753 0%, #116840 100%)',
      '#B82535': 'linear-gradient(180deg, #C72839 0%, #9E1B29 100%)',
      '#1958B8': 'linear-gradient(180deg, #1C63CC 0%, #144CA0 100%)',
      '#B34B1D': 'linear-gradient(180deg, #C45221 0%, #9A3B14 100%)',
      '#0F6E7A': 'linear-gradient(180deg, #117E8C 0%, #0B5D68 100%)',
      '#8F2D5E': 'linear-gradient(180deg, #9C3267 0%, #7A234F 100%)',
      '#2B2E38': 'linear-gradient(180deg, #323642 0%, #232630 100%)',
    };

    const buildCardById = (slotId: string): DeckCardItem | null => {
      if (slotId === 'savings') {
        const topGoal = goalsProgress[0];
        if (topGoal) {
          return {
            id: `deck_goal_${topGoal.goal.id}`,
            eyebrow: 'Target Tabungan',
            title: topGoal.goal.name,
            subtitle: `Terkumpul dari target Rp${topGoal.goal.targetAmount.toLocaleString('id-ID')}`,
            amount: topGoal.totalSaved,
            progressPercent: topGoal.percent,
            rightTopBadge: `${Math.round(topGoal.percent)}%`,
            rightBottomText:
              topGoal.remaining > 0
                ? `Sisa Rp${topGoal.remaining.toLocaleString('id-ID')}`
                : 'Target tercapai',
            gradient: 'linear-gradient(180deg, #178552 0%, #11663E 100%)',
            textColor: '#FFFFFF',
            icon: topGoal.goal.icon,
            actionLabel: '+ Setor',
            onAction: () =>
              onOpenQuickAdd({ type: 'saving', goalId: topGoal.goal.id }),
          };
        }
        return {
          id: 'deck_savings_period',
          eyebrow: 'Tabungan Periode',
          title: `Target ${state.settings.savingsTargetPercent}% Pemasukan`,
          subtitle:
            selectedSummary.savingsGapAmount > 0
              ? `Kurang Rp${selectedSummary.savingsGapAmount.toLocaleString('id-ID')} lagi`
              : 'Target tabungan periode terpenuhi',
          amount: selectedSummary.totalSavings,
          progressPercent:
            state.settings.savingsTargetPercent > 0
              ? (selectedSummary.savingsRatePercent / state.settings.savingsTargetPercent) * 100
              : 0,
          rightTopBadge: `${selectedSummary.savingsRatePercent.toFixed(1).replace('.', ',')}%`,
          rightBottomText: `Target ${state.settings.savingsTargetPercent}%`,
          gradient: 'linear-gradient(180deg, #178552 0%, #11663E 100%)',
          textColor: '#FFFFFF',
          icon: 'saving',
          actionLabel: '+ Setor',
          onAction: () => onOpenQuickAdd({ type: 'saving' }),
        };
      }

      if (slotId === 'bills') {
        const unpaidBills = activeBills.filter((b) => !b.isPaid);
        const unpaidSum = unpaidBills.reduce((s, b) => s + b.bill.amount, 0);
        const nextBill = unpaidBills[0];
        return {
          id: 'deck_bills',
          eyebrow: 'Tagihan Periode',
          title: nextBill ? nextBill.bill.name : 'Semua Tagihan Lunas',
          subtitle: nextBill
            ? `${unpaidBills.length} tagihan belum lunas · Jatuh tempo ${formatShortDateId(nextBill.dueDate)}`
            : 'Tidak ada tagihan rutin tertunda pada periode ini',
          amount: unpaidSum,
          rightTopBadge: nextBill
            ? nextBill.daysUntilDue < 0
              ? `Lewat ${Math.abs(nextBill.daysUntilDue)} hr`
              : `${nextBill.daysUntilDue} hari lagi`
            : 'Beres',
          gradient: 'linear-gradient(180deg, #1C62CC 0%, #134BA0 100%)',
          textColor: '#FFFFFF',
          icon: 'bill',
          actionLabel: 'Kelola',
          onAction: () => onNavigateBudget('tagihan'),
        };
      }

      if (slotId === 'top_expense') {
        const topCat = selectedSummary.categories
          .filter((c) => c.spent > 0)
          .sort((a, b) => b.spent - a.spent)[0];
        if (!topCat) {
          return {
            id: 'deck_top_expense_empty',
            eyebrow: 'Pos Pengeluaran Terbesar',
            title: 'Belum Ada Pengeluaran',
            subtitle: 'Catat pengeluaran pertamamu di periode ini',
            amount: 0,
            rightTopBadge: 'Aman',
            gradient: 'linear-gradient(180deg, #9B3065 0%, #7A234E 100%)',
            textColor: '#FFFFFF',
            icon: 'wallet-budget',
            actionLabel: '+ Catat',
            onAction: () => onOpenQuickAdd({ type: 'expense' }),
          };
        }
        return {
          id: `deck_cat_${topCat.category.id}`,
          eyebrow: 'Pos Pengeluaran Terbesar',
          title: topCat.category.name,
          subtitle:
            topCat.limit !== null
              ? `Jatah Rp${topCat.limit.toLocaleString('id-ID')} · ${topCat.transactionCount} transaksi`
              : `${topCat.transactionCount} transaksi · Bebas tanpa batas`,
          amount: topCat.spent,
          progressPercent: topCat.percentUsed ?? undefined,
          rightTopBadge:
            topCat.status === 'exceeded'
              ? 'Melebihi'
              : topCat.status === 'warning'
                ? 'Hampir habis'
                : 'Aman',
          rightBottomText:
            topCat.remaining !== null
              ? topCat.remaining < 0
                ? `Lebih Rp${Math.abs(topCat.remaining).toLocaleString('id-ID')}`
                : `Sisa Rp${topCat.remaining.toLocaleString('id-ID')}`
              : undefined,
          gradient: 'linear-gradient(180deg, #9B3065 0%, #7A234E 100%)',
          textColor: '#FFFFFF',
          icon: topCat.category.icon,
          actionLabel: 'Rincian',
          onAction: () => onNavigateHistoryCategory(topCat.category.id),
        };
      }

      if (slotId === 'daily_safe') {
        const paceLabel =
          selectedSummary.pacingStatus === 'hemat'
            ? 'Hemat'
            : selectedSummary.pacingStatus === 'cepat'
              ? 'Cepat'
              : 'Sesuai';
        return {
          id: 'deck_daily_safe',
          eyebrow: 'Batas Aman Harian',
          title: `${Math.max(1, selectedSummary.period.remainingDays)} Hari Menuju Gajian`,
          subtitle: `Rata-rata keluar ${formatRupiah(selectedSummary.dailyAverageSpend, true)}/hr`,
          amount: selectedSummary.dailySafeSpend,
          amountLabel: 'Batas aman per hari',
          rightTopBadge: paceLabel,
          rightBottomText: `Ideal ${formatRupiah(selectedSummary.idealDailySpend, true)}/hr`,
          gradient: 'linear-gradient(180deg, #117E8C 0%, #0B5D68 100%)',
          textColor: '#FFFFFF',
          icon: 'calendar',
          actionLabel: '+ Catat',
          onAction: () => onOpenQuickAdd({ type: 'expense' }),
        };
      }

      if (slotId === 'total_expense') {
        const prevExp = previousSummary?.totalExpense ?? 0;
        const deltaText =
          prevExp > 0
            ? `${selectedSummary.totalExpense >= prevExp ? '+' : ''}${Math.round(
                ((selectedSummary.totalExpense - prevExp) / prevExp) * 100
              )}% vs periode lalu`
            : `${Math.round(selectedSummary.expenseRatioPercent)}% dari pemasukan`;
        return {
          id: 'deck_total_expense',
          eyebrow: 'Total Pengeluaran Periode',
          title: selectedSummary.period.label,
          subtitle: deltaText,
          amount: selectedSummary.totalExpense,
          progressPercent: Math.min(100, selectedSummary.expenseRatioPercent),
          rightTopBadge: `${Math.round(selectedSummary.expenseRatioPercent)}%`,
          rightBottomText: 'Rasio keluar',
          gradient: 'linear-gradient(180deg, #C72839 0%, #9E1B29 100%)',
          textColor: '#FFFFFF',
          icon: 'history',
          actionLabel: 'Rincian',
          onAction: () => setFlowKind('expense'),
        };
      }

      if (slotId.startsWith('cat:')) {
        const cid = slotId.slice(4);
        const item = selectedSummary.categories.find((c) => c.category.id === cid);
        if (!item) return null;
        const dailyText =
          item.category.showDailyAllowance && item.dailyBudgetRemaining !== null
            ? item.dailyBudgetRemaining < 0
              ? `Lewat ${formatRupiah(Math.abs(item.dailyBudgetRemaining), true)} hari ini`
              : `Sisa hari ini ${formatRupiah(item.dailyBudgetRemaining, true)}`
            : null;
        return {
          id: `deck_custom_cat_${cid}`,
          eyebrow: item.category.showDailyAllowance ? 'Pos Harian' : 'Pos Anggaran',
          title: item.category.name,
          amountLabel:
            item.remaining !== null
              ? item.remaining < 0
                ? 'Melebihi jatah sebesar'
                : 'Sisa jatah periode ini'
              : 'Total terpakai periode ini',
          amount: item.remaining !== null ? Math.abs(item.remaining) : item.spent,
          subtitle:
            item.limit !== null
              ? `Terpakai ${formatRupiah(item.spent, true)} / ${formatRupiah(item.limit, true)}`
              : `${item.transactionCount} transaksi · Tanpa batas`,
          progressPercent: item.percentUsed ?? undefined,
          rightTopBadge:
            item.status === 'exceeded'
              ? 'Melebihi'
              : item.status === 'warning'
                ? 'Hampir habis'
                : item.status === 'safe'
                  ? 'Aman'
                  : 'Bebas',
          rightBottomText: dailyText ?? `${item.transactionCount} transaksi`,
          gradient:
            item.status === 'exceeded'
              ? colorGradients['#B82535']
              : colorGradients[item.category.color] ?? colorGradients['#2B2E38'],
          textColor: '#FFFFFF',
          icon: item.category.icon,
          actionLabel: '+ Catat',
          onAction: () =>
            onOpenQuickAdd({ type: 'expense', categoryId: item.category.id }),
        };
      }

      if (slotId.startsWith('goal:')) {
        const gid = slotId.slice(5);
        const gp = goalsProgress.find((g) => g.goal.id === gid);
        if (!gp) return null;
        return {
          id: `deck_custom_goal_${gid}`,
          eyebrow: 'Target Tabungan',
          title: gp.goal.name,
          subtitle: `Terkumpul dari target Rp${gp.goal.targetAmount.toLocaleString('id-ID')}`,
          amount: gp.totalSaved,
          progressPercent: gp.percent,
          rightTopBadge: `${Math.round(gp.percent)}%`,
          rightBottomText:
            gp.remaining > 0
              ? `Sisa Rp${gp.remaining.toLocaleString('id-ID')}`
              : 'Target tercapai',
          gradient: colorGradients[gp.goal.color] ?? colorGradients['#157A4C'],
          textColor: '#FFFFFF',
          icon: gp.goal.icon,
          actionLabel: '+ Setor',
          onAction: () => onOpenQuickAdd({ type: 'saving', goalId: gp.goal.id }),
        };
      }

      return null;
    };

    const chosen =
      Array.isArray(state.settings.homeDeckCards) &&
      state.settings.homeDeckCards.length > 0
        ? state.settings.homeDeckCards
        : DEFAULT_HOME_DECK_CARDS;

    const built = chosen
      .map(buildCardById)
      .filter((c): c is DeckCardItem => c !== null);

    if (built.length > 0) return built;
    return DEFAULT_HOME_DECK_CARDS.map(buildCardById).filter(
      (c): c is DeckCardItem => c !== null
    );
  }, [
    selectedSummary,
    previousSummary,
    goalsProgress,
    activeBills,
    state.settings.savingsTargetPercent,
    state.settings.homeDeckCards,
    onOpenQuickAdd,
    onNavigateBudget,
    onNavigateHistoryCategory,
  ]);

  if (!selectedSummary) return null;

  const isEmpty = selectedSummary.transactions.length === 0;

  const flaggedCategories = selectedSummary.categories
    .filter((c) => c.status === 'exceeded' || c.status === 'warning')
    .sort((a, b) => (b.percentUsed ?? 0) - (a.percentUsed ?? 0));

  const dailyTrackedCategories = selectedSummary.period.isActive
    ? selectedSummary.categories.filter(
        (c) =>
          c.category.showDailyAllowance &&
          c.dailyBudgetLimit !== null &&
          c.dailyBudgetRemaining !== null
      )
    : [];

  return (
    <div className="space-y-4 px-4 pb-32">
      <HeroBalanceCard
        summary={selectedSummary}
        onQuickAddSalary={() =>
          onOpenQuickAdd({ type: 'income', categoryId: 'inc_gaji' })
        }
        onOpenFlow={setFlowKind}
      />

      <FlowBreakdownSheet
        kind={flowKind}
        onClose={() => setFlowKind(null)}
        onOpenCategoryHistory={(catId) => {
          setFlowKind(null);
          onNavigateHistoryCategory(catId);
        }}
      />

      {isEmpty ? (
        <EmptyState
          icon="salary"
          title="Belum ada transaksi di periode ini"
          description="Catat pemasukan Gaji untuk memulai siklus periode baru dari nol, atau langsung catat pengeluaran pertamamu."
          actionLabel="Catat Gaji Sekarang"
          onAction={() =>
            onOpenQuickAdd({ type: 'income', categoryId: 'inc_gaji' })
          }
          secondaryLabel="Muat Data Contoh (Sementara)"
          onSecondary={enableSamplePreview}
        />
      ) : (
        <>
          {/* Tactile 3D swipeable stacked highlight cards + 1-tap Atur 3 Kartu */}
          <div className="space-y-2">
            <div className="flex items-center justify-between px-0.5">
              <span
                className="text-xs font-bold"
                style={{ color: 'var(--text-secondary)' }}
              >
                Kartu Sorotan
              </span>
              <button
                type="button"
                onClick={() => setDeckEditorOpen(true)}
                className="pressable inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-semibold"
                style={{
                  backgroundColor: 'var(--bg-surface)',
                  borderColor: 'var(--border-subtle)',
                  color: 'var(--text-secondary)',
                }}
              >
                <AppIcon name="settings" size={12} />
                <span>Atur Kartu</span>
              </button>
            </div>
            <SwipeCardDeck items={deckItems} />
          </div>

          <HomeDeckEditorModal
            open={deckEditorOpen}
            onClose={() => setDeckEditorOpen(false)}
          />

          {/* Daily Remaining Budget strip for daily-tracked categories (e.g. Konsumsi) */}
          {dailyTrackedCategories.length > 0 && (
            <div className="space-y-2">
              {dailyTrackedCategories.map((item) => {
                const remToday = item.dailyBudgetRemaining ?? 0;
                const dailyCap = item.dailyBudgetLimit ?? 0;
                const isOver = remToday < 0;
                const isLow = !isOver && dailyCap > 0 && remToday <= dailyCap * 0.25;
                return (
                  <div
                    key={item.category.id}
                    className="flex items-center justify-between gap-3 rounded-[20px] border px-3.5 py-3"
                    style={{
                      backgroundColor: 'var(--bg-surface)',
                      borderColor: isOver
                        ? 'var(--danger-fg)'
                        : 'var(--border-subtle)',
                    }}
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      <span
                        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-white"
                        style={{ backgroundColor: item.category.color }}
                      >
                        <CategoryGlyph icon={item.category.icon} imageUrl={item.category.customIconDataUrl} size={17} />
                      </span>
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="truncate text-xs font-bold">
                            Sisa Harian · {item.category.name}
                          </span>
                        </div>
                        <div
                          className="num-tabular truncate text-[11px]"
                          style={{ color: 'var(--text-muted)' }}
                        >
                          Hari ini <PrivacyAmount amount={item.spentToday} compact /> /{' '}
                          <PrivacyAmount amount={dailyCap} compact /> ·{' '}
                          {Math.max(1, selectedSummary.period.remainingDays)} hr lagi
                        </div>
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-2">
                      <div className="text-right">
                        <div
                          className="num-tabular font-display text-sm font-extrabold"
                          style={{
                            color: isOver
                              ? 'var(--danger-fg)'
                              : isLow
                                ? 'var(--warn-fg)'
                                : 'var(--safe-fg)',
                          }}
                        >
                          {isOver ? '-' : ''}
                          <PrivacyAmount amount={Math.abs(remToday)} />
                        </div>
                        <div
                          className="text-[10px] font-semibold"
                          style={{ color: 'var(--text-muted)' }}
                        >
                          {isOver ? 'Lewat jatah' : 'Sisa hari ini'}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          onOpenQuickAdd({
                            type: 'expense',
                            categoryId: item.category.id,
                          })
                        }
                        aria-label={`Catat ${item.category.name}`}
                        className="pressable flex h-9 w-9 items-center justify-center rounded-xl"
                        style={{
                          backgroundColor: 'var(--fab-bg)',
                          color: 'var(--fab-fg)',
                        }}
                      >
                        <AppIcon name="plus" size={16} />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* 1-tap Split Bill shortcut bar */}
          <button
            type="button"
            onClick={() => onNavigateBudget('split')}
            className="pressable flex min-h-[48px] w-full items-center justify-between gap-3 rounded-2xl border px-4 py-2.5 text-left"
            style={{
              backgroundColor: 'var(--bg-surface)',
              borderColor: 'var(--border-subtle)',
            }}
          >
            <div className="flex min-w-0 items-center gap-2.5">
              <span
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl"
                style={{
                  backgroundColor: 'var(--safe-bg)',
                  color: 'var(--safe-fg)',
                }}
              >
                <AppIcon name="users" size={16} />
              </span>
              <div className="min-w-0">
                <div className="truncate text-xs font-bold">
                  Split Bill & Tagih WA
                </div>
                <div className="truncate text-[11px]" style={{ color: 'var(--text-muted)' }}>
                  Scan SS struk, bagi rata Take Away & kirim rincian WA
                </div>
              </div>
            </div>
            <AppIcon name="chevron-right" size={16} />
          </button>

          {/* Full-bleed cumulative spending trend vs previous payday period (Reference 4) */}
          <SpendingTrendChart
            current={selectedSummary}
            previous={previousSummary}
          />

          {/* Asymmetric 2-column Editorial Masonry matching Reference 4 exactly */}
          <div className="grid grid-cols-2 items-stretch gap-3">
            <div className="flex flex-col gap-3">
              <CategoryTreemap
                summary={selectedSummary}
                onSelectCategory={onNavigateHistoryCategory}
              />
              <SavingsRateChart
                periods={periods}
                selectedSummary={selectedSummary}
                targetPercent={state.settings.savingsTargetPercent}
              />
            </div>

            <div className="flex flex-col gap-3">
              <DailySafeSpendCard summary={selectedSummary} />
              <CashflowCompareCard summary={selectedSummary} />
            </div>
          </div>

          {/* Flagged budget watch strip if any category is warning or exceeded */}
          {flaggedCategories.length > 0 && (
            <section aria-label="Pos anggaran perlu perhatian">
              <div className="mb-2 flex items-center justify-between">
                <h2 className="font-display text-base font-bold">
                  Pos Perlu Perhatian
                </h2>
                <button
                  type="button"
                  onClick={() => onNavigateBudget('kategori')}
                  className="min-h-[36px] text-xs font-semibold underline-offset-4 hover:underline"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  Lihat semua pos
                </button>
              </div>
              <div className="space-y-2">
                {flaggedCategories.map((item) => {
                  const isOver = item.status === 'exceeded';
                  return (
                    <button
                      key={item.category.id}
                      type="button"
                      onClick={() => onNavigateBudget('kategori')}
                      className="pressable flex min-h-[62px] w-full items-center justify-between gap-3 rounded-[20px] border px-4 py-3 text-left"
                      style={{
                        backgroundColor: 'var(--bg-surface)',
                        borderColor: 'var(--border-subtle)',
                      }}
                    >
                      <div className="flex min-w-0 items-center gap-3">
                        <span
                          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-white shadow-sm"
                          style={{ backgroundColor: item.category.color }}
                        >
                          <CategoryGlyph icon={item.category.icon} imageUrl={item.category.customIconDataUrl} size={18} />
                        </span>
                        <div className="min-w-0">
                          <div className="truncate text-sm font-semibold">
                            {item.category.name}
                          </div>
                          <div
                            className="text-xs"
                            style={{ color: 'var(--text-secondary)' }}
                          >
                            <PrivacyAmount amount={item.spent} compact /> /{' '}
                            <PrivacyAmount amount={item.limit ?? 0} compact />
                          </div>
                        </div>
                      </div>

                      <span
                        className="shrink-0 rounded-full px-2.5 py-1 text-xs font-semibold"
                        style={{
                          backgroundColor: isOver
                            ? 'var(--danger-bg)'
                            : 'var(--warn-bg)',
                          color: isOver ? 'var(--danger-fg)' : 'var(--warn-fg)',
                        }}
                      >
                        {isOver ? 'Melebihi' : 'Hampir habis'}
                      </span>
                    </button>
                  );
                })}
              </div>
            </section>
          )}

          {/* Plain-language Audit Recommendations */}
          {recommendations.length > 0 && (
            <section aria-label="Audit dan saran perbaikan">
              <div className="mb-2.5 flex items-center justify-between">
                <h2 className="font-display text-base font-bold">
                  Audit & Saran Perbaikan
                </h2>
                <span
                  className="text-xs"
                  style={{ color: 'var(--text-muted)' }}
                >
                  {recommendations.length} temuan
                </span>
              </div>
              <div className="space-y-2.5">
                {recommendations.map((rec) => (
                  <RecommendationCard key={rec.id} item={rec} />
                ))}
              </div>
            </section>
          )}
        </>
      )}
    </div>
  );
};
