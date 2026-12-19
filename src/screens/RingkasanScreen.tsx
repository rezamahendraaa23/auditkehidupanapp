import React, { useMemo, useState } from 'react';
import { FlowBreakdownSheet, type FlowKind } from '../components/modals/FlowBreakdownSheet';
import { HomeDeckEditorModal } from '../components/modals/HomeDeckEditorModal';
import type { QuickAddInitial } from '../components/modals/QuickAddSheet';
import { DEFAULT_HOME_DECK_CARDS } from '../data/defaults';
import { generateAuditRecommendations } from '../engine/recommendations';
import { formatRupiah, formatShortDateId } from '../engine/date';
import { useAppStore } from '../store/useAppStore';
import { HeroBalanceCard } from '../components/cards/HeroBalanceCard';
import { SwipeCardDeck, type DeckCardItem } from '../components/cards/SwipeCardDeck';
import { dailyExpenseSeries, mutedColor } from '../components/cards/dailySeries';
import { DailySafeSpendCard } from '../components/charts/DailySafeSpendCard';
import { CashflowCompareCard } from '../components/charts/CashflowCompareCard';
import { SpendingTrendChart } from '../components/charts/SpendingTrendChart';
import { CategoryTreemap } from '../components/charts/CategoryTreemap';
import { SavingsRateChart } from '../components/charts/SavingsRateChart';
import { RecommendationCard } from '../components/cards/RecommendationCard';
import { EmptyState } from '../components/common/EmptyState';
import { PrivacyAmount } from '../components/common/PrivacyAmount';
import { AppIcon } from '../components/icons/Icons';
import { Ruas } from '../components/reka-ui/RekaUi';
import { MemberFilter } from '../components/family/MemberFilter';
import { FamilyOverview } from '../components/family/FamilyOverview';
import './ringkasan.css';

interface RingkasanScreenProps {
  onOpenQuickAdd: (initial?: QuickAddInitial) => void;
  onNavigateBudget: (subTab?: 'kategori' | 'tagihan' | 'tabungan') => void;
  onNavigateHistoryCategory: (categoryId: string) => void;
}

const rp = (n: number) => formatRupiah(n, true);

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
    toggleBillPaid,
    pendingPeriodClose,
    openPeriodClose,
    finishPeriodClose,
    workspaceMode,
    familyView,
    canClosePeriod,
  } = useAppStore();
  const [flowKind, setFlowKind] = useState<FlowKind | null>(null);
  const [flowOrigin, setFlowOrigin] = useState<HTMLElement | null>(null);
  const [deckEditorOpen, setDeckEditorOpen] = useState(false);

  const openFlow = (kind: FlowKind, origin?: HTMLElement) => {
    setFlowOrigin(origin ?? null);
    setFlowKind(kind);
  };

  const recommendations = useMemo(() => {
    if (!selectedSummary) return [];
    return generateAuditRecommendations(selectedSummary, previousSummary, activeBills, state.settings);
  }, [selectedSummary, previousSummary, activeBills, state.settings]);

  const deckItems: DeckCardItem[] = useMemo(() => {
    if (!selectedSummary) return [];
    // The rail only reads form/material/series; gradient/textColor/icon stay for the stack deck
    const base = { gradient: 'none', textColor: 'inherit' };

    const goalCard = (gp: (typeof goalsProgress)[number], id: string): DeckCardItem => ({
      ...base,
      id,
      form: 'goal',
      material: 'hutan',
      eyebrow: 'Tabungan',
      title: gp.goal.name,
      subtitle:
        gp.goal.targetAmount > 0 ? `${Math.round(gp.percent)}% dari ${rp(gp.goal.targetAmount)}` : 'Tanpa target',
      amount: gp.totalSaved,
      progressPercent: gp.goal.targetAmount > 0 ? gp.percent : undefined,
      rightBottomText:
        gp.goal.targetAmount <= 0
          ? 'Tabungan bebas'
          : gp.remaining > 0
            ? `${Math.round(gp.percent)}% dari ${rp(gp.goal.targetAmount)}`
            : 'Target tercapai',
      icon: gp.goal.icon,
      actionLabel: gp.goal.assetKind === 'gold' || gp.goal.assetKind === 'stock' ? 'Beli' : 'Setor',
      onAction: () => onOpenQuickAdd({ type: 'saving', goalId: gp.goal.id }),
      onCardClick: () => onNavigateBudget('tabungan'),
    });

    const buildCardById = (slotId: string): DeckCardItem | null => {
      if (slotId === 'savings') {
        const topGoal = goalsProgress[0];
        if (topGoal) return goalCard(topGoal, `deck_goal_${topGoal.goal.id}`);
        const target = state.settings.savingsTargetPercent;
        return {
          ...base,
          id: 'deck_savings_period',
          form: 'goal',
          material: 'hutan',
          eyebrow: 'Tabungan periode',
          title: `Target ${target}% pemasukan`,
          subtitle:
            selectedSummary.savingsGapAmount > 0
              ? `Kurang ${rp(selectedSummary.savingsGapAmount)} lagi`
              : 'Target periode ini terpenuhi',
          amount: selectedSummary.totalSavings,
          progressPercent: target > 0 ? (selectedSummary.savingsRatePercent / target) * 100 : 0,
          rightBottomText:
            selectedSummary.savingsGapAmount > 0
              ? `Kurang ${rp(selectedSummary.savingsGapAmount)} lagi`
              : 'Target periode ini terpenuhi',
          icon: 'saving',
          actionLabel: 'Setor',
          onAction: () => onOpenQuickAdd({ type: 'saving' }),
          onCardClick: () => onNavigateBudget('tabungan'),
        };
      }

      if (slotId === 'bills') {
        const unpaidBills = activeBills.filter((b) => !b.isPaid);
        const nextBill = unpaidBills[0];
        if (!nextBill) {
          return {
            ...base,
            id: 'deck_bills',
            form: 'plain',
            material: 'nila',
            eyebrow: 'Tagihan periode',
            title: 'Semua tagihan lunas',
            subtitle: 'Tidak ada tagihan rutin yang tertunda',
            amount: 0,
            icon: 'bill',
            actionLabel: 'Kelola',
            onAction: () => onNavigateBudget('tagihan'),
            onCardClick: () => onNavigateBudget('tagihan'),
          };
        }
        return {
          ...base,
          id: 'deck_bills',
          form: 'bill',
          material: 'nila',
          eyebrow: `Tagihan, jatuh tempo ${formatShortDateId(nextBill.dueDate)}`,
          title: nextBill.bill.name,
          subtitle: `${unpaidBills.length} tagihan belum lunas`,
          amount: nextBill.bill.amount,
          dueInDays: nextBill.daysUntilDue,
          icon: 'bill',
          actionLabel: 'Tandai lunas',
          stampOnAction: true,
          onAction: () => toggleBillPaid(nextBill),
          onCardClick: () => onNavigateBudget('tagihan'),
        };
      }

      if (slotId === 'top_expense') {
        const topCat = selectedSummary.categories
          .filter((c) => c.spent > 0)
          .sort((a, b) => b.spent - a.spent)[0];
        if (!topCat) {
          return {
            ...base,
            id: 'deck_top_expense_empty',
            form: 'plain',
            material: 'liat',
            eyebrow: 'Pos paling dipakai',
            title: 'Belum ada pengeluaran',
            subtitle: 'Catat pengeluaran pertamamu di periode ini',
            amount: 0,
            icon: 'wallet-budget',
            actionLabel: 'Catat',
            onAction: () => onOpenQuickAdd({ type: 'expense' }),
          };
        }
        return {
          ...base,
          id: `deck_cat_${topCat.category.id}`,
          form: 'category',
          material: 'liat',
          eyebrow: 'Pos paling dipakai',
          title: topCat.category.name,
          amountLabel:
            topCat.remaining !== null
              ? topCat.remaining < 0
                ? 'Lewat jatah'
                : 'Sisa jatah'
              : 'Terpakai periode ini',
          amount: topCat.remaining !== null ? Math.abs(topCat.remaining) : topCat.spent,
          subtitle: `${topCat.transactionCount} transaksi`,
          rightBottomText:
            topCat.limit !== null
              ? `Terpakai ${rp(topCat.spent)} dari ${rp(topCat.limit)}`
              : `${topCat.transactionCount} transaksi, tanpa batas`,
          dailySeries: dailyExpenseSeries(selectedSummary, topCat.category.id),
          icon: topCat.category.icon,
          actionLabel: 'Catat',
          onAction: () => onOpenQuickAdd({ type: 'expense', categoryId: topCat.category.id }),
          onCardClick: () => onNavigateHistoryCategory(topCat.category.id),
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
          ...base,
          id: 'deck_daily_safe',
          form: 'plain',
          material: 'nila',
          eyebrow: 'Batas aman harian',
          title: `${Math.max(1, selectedSummary.period.remainingDays)} hari menuju gajian`,
          subtitle: `Rata-rata keluar ${rp(selectedSummary.dailyAverageSpend)} per hari`,
          amount: selectedSummary.dailySafeSpend,
          amountLabel: 'Aman per hari',
          rightTopBadge: paceLabel,
          rightBottomText: `Ideal ${rp(selectedSummary.idealDailySpend)} per hari`,
          icon: 'calendar',
          actionLabel: 'Catat',
          onAction: () => onOpenQuickAdd({ type: 'expense' }),
        };
      }

      if (slotId === 'total_expense') {
        const prevExp = previousSummary?.totalExpense ?? 0;
        const deltaText =
          prevExp > 0
            ? `${selectedSummary.totalExpense >= prevExp ? '+' : ''}${Math.round(
                ((selectedSummary.totalExpense - prevExp) / prevExp) * 100
              )}% dari periode lalu`
            : `${Math.round(selectedSummary.expenseRatioPercent)}% dari pemasukan`;
        return {
          ...base,
          id: 'deck_total_expense',
          form: 'plain',
          material: 'liat',
          eyebrow: 'Total keluar periode ini',
          title: selectedSummary.period.label,
          subtitle: deltaText,
          amount: selectedSummary.totalExpense,
          progressPercent: Math.min(100, selectedSummary.expenseRatioPercent),
          rightTopBadge: `${Math.round(selectedSummary.expenseRatioPercent)}%`,
          icon: 'history',
          actionLabel: 'Rincian',
          onAction: () => {
            setFlowOrigin(null);
            setFlowKind('expense');
          },
        };
      }

      if (slotId.startsWith('cat:')) {
        const cid = slotId.slice(4);
        const item = selectedSummary.categories.find((c) => c.category.id === cid);
        if (!item) return null;
        const dailyText =
          item.category.showDailyAllowance && item.dailyBudgetRemaining !== null
            ? item.dailyBudgetRemaining < 0
              ? `Lewat ${rp(Math.abs(item.dailyBudgetRemaining))} hari ini`
              : `Sisa hari ini ${rp(item.dailyBudgetRemaining)}`
            : null;
        return {
          ...base,
          id: `deck_custom_cat_${cid}`,
          form: 'category',
          material: 'liat',
          eyebrow: item.category.showDailyAllowance ? 'Pos harian' : 'Pos anggaran',
          title: item.category.name,
          amountLabel:
            item.remaining !== null
              ? item.remaining < 0
                ? 'Lewat jatah'
                : 'Sisa jatah'
              : 'Terpakai periode ini',
          amount: item.remaining !== null ? Math.abs(item.remaining) : item.spent,
          subtitle:
            item.limit !== null
              ? `Terpakai ${rp(item.spent)} dari ${rp(item.limit)}`
              : `${item.transactionCount} transaksi, tanpa batas`,
          rightBottomText:
            dailyText ??
            (item.limit !== null
              ? `Terpakai ${rp(item.spent)} dari ${rp(item.limit)}`
              : `${item.transactionCount} transaksi`),
          dailySeries: dailyExpenseSeries(selectedSummary, cid),
          icon: item.category.icon,
          actionLabel: 'Catat',
          onAction: () => onOpenQuickAdd({ type: 'expense', categoryId: item.category.id }),
          onCardClick: () => onNavigateHistoryCategory(item.category.id),
        };
      }

      if (slotId.startsWith('goal:')) {
        const gid = slotId.slice(5);
        const gp = goalsProgress.find((g) => g.goal.id === gid);
        if (!gp) return null;
        return goalCard(gp, `deck_custom_goal_${gid}`);
      }

      return null;
    };

    const chosen =
      Array.isArray(state.settings.homeDeckCards) && state.settings.homeDeckCards.length > 0
        ? state.settings.homeDeckCards
        : DEFAULT_HOME_DECK_CARDS;

    const built = chosen.map(buildCardById).filter((c): c is DeckCardItem => c !== null);
    if (built.length > 0) return built;
    return DEFAULT_HOME_DECK_CARDS.map(buildCardById).filter((c): c is DeckCardItem => c !== null);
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
    toggleBillPaid,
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
    <div className="rk">
      <MemberFilter />
      <FamilyOverview />
      <HeroBalanceCard
        summary={selectedSummary}
        onQuickAddSalary={() => onOpenQuickAdd({ type: 'income', categoryId: 'inc_gaji' })}
        onOpenFlow={openFlow}
        onOpenSavings={() => onNavigateBudget('tabungan')}
        // In the family book only the owner of the period on screen adjusts its balance
        onAdjustBalance={canClosePeriod ? () => openPeriodClose('adjust') : undefined}
        label={
          workspaceMode === 'family' && familyView === 'all'
            ? selectedSummary.period.isActive
              ? 'Sisa uang keluarga'
              : 'Sisa uang keluarga, akhir periode'
            : undefined
        }
      />

      {/* A new salary started this period and the one before is not closed yet */}
      {pendingPeriodClose && selectedSummary.period.id === pendingPeriodClose.current.period.id && (
        <div className="rk-close">
          <span className="rk-t">
            <b>Periode lalu belum ditutup</b>
            <span>
              Sisa tercatat <PrivacyAmount amount={pendingPeriodClose.previous.remainingBalance} compact />.{' '}
              <button type="button" className="rk-textbtn" style={{ minHeight: 32, fontSize: 12.5, textDecoration: 'underline', textUnderlineOffset: 3 }} onClick={finishPeriodClose}>
                Sembunyikan
              </button>
            </span>
          </span>
          <button type="button" className="rk-close-go" onClick={() => openPeriodClose('close')}>
            Tutup periode
          </button>
        </div>
      )}

      <FlowBreakdownSheet
        kind={flowKind}
        origin={flowOrigin}
        onClose={() => setFlowKind(null)}
        onOpenCategoryHistory={(catId) => {
          setFlowKind(null);
          onNavigateHistoryCategory(catId);
        }}
      />

      {isEmpty ? (
        <div className="mt-10">
          <EmptyState
            icon="salary"
            title="Belum ada transaksi di periode ini"
            description="Catat pemasukan gaji untuk memulai periode baru dari nol, atau langsung catat pengeluaran pertamamu."
            actionLabel="Catat gaji sekarang"
            onAction={() => onOpenQuickAdd({ type: 'income', categoryId: 'inc_gaji' })}
            secondaryLabel="Muat data contoh (sementara)"
            onSecondary={enableSamplePreview}
          />
        </div>
      ) : (
        <>
          <div className="rk-sec">
            <h2>Sorotan</h2>
            <button type="button" className="rk-textbtn" onClick={() => setDeckEditorOpen(true)}>
              Atur kartu
            </button>
          </div>
          <SwipeCardDeck items={deckItems} variant="rail" />

          <HomeDeckEditorModal open={deckEditorOpen} onClose={() => setDeckEditorOpen(false)} />

          {/* Daily allowance for categories that track a per-day limit (e.g. makan) */}
          {dailyTrackedCategories.length > 0 && (
            <div className="rk-rows" style={{ marginTop: 34 }}>
              {dailyTrackedCategories.map((item) => {
                const remToday = item.dailyBudgetRemaining ?? 0;
                const dailyCap = item.dailyBudgetLimit ?? 0;
                const isOver = remToday < 0;
                const isLow = !isOver && dailyCap > 0 && remToday <= dailyCap * 0.25;
                return (
                  <div key={item.category.id} className="rk-r">
                    <span
                      className="rk-dot"
                      style={{ backgroundColor: mutedColor(item.category.color) }}
                      aria-hidden="true"
                    />
                    <button
                      type="button"
                      className="rk-t rk-press"
                      onClick={() => onNavigateHistoryCategory(item.category.id)}
                    >
                      <b>Jatah {item.category.name.toLowerCase()} hari ini</b>
                      <span className="num-tabular">
                        <PrivacyAmount amount={item.spentToday} compact /> dari{' '}
                        <PrivacyAmount amount={dailyCap} compact />
                      </span>
                    </button>
                    <span className={`rk-n ${isOver ? 'st-over' : isLow ? 'st-warn' : 'st-ok'}`}>
                      {isOver ? '+' : ''}
                      <PrivacyAmount amount={Math.abs(remToday)} compact />
                      <small>{isOver ? 'lewat jatah' : 'masih aman'}</small>
                    </span>
                    <button
                      type="button"
                      onClick={() => onOpenQuickAdd({ type: 'expense', categoryId: item.category.id })}
                      aria-label={`Catat ${item.category.name}`}
                      className="rk-plus"
                    >
                      <AppIcon name="plus" size={18} />
                    </button>
                  </div>
                );
              })}
            </div>
          )}

          <SpendingTrendChart current={selectedSummary} previous={previousSummary} />

          <section aria-label="Rincian">
            <div className="rk-sec">
              <h2>Rincian</h2>
            </div>
            <div className="rk-quad">
              <CategoryTreemap summary={selectedSummary} onSelectCategory={onNavigateHistoryCategory} />
              <DailySafeSpendCard summary={selectedSummary} />
              <CashflowCompareCard summary={selectedSummary} onOpen={(el) => openFlow('expense', el)} />
              <SavingsRateChart
                periods={periods}
                selectedSummary={selectedSummary}
                targetPercent={state.settings.savingsTargetPercent}
                onOpen={() => onNavigateBudget('tabungan')}
              />
            </div>
          </section>

          {flaggedCategories.length > 0 && (
            <section aria-label="Pos anggaran perlu perhatian">
              <div className="rk-sec">
                <h2>Perlu perhatian</h2>
                <button type="button" onClick={() => onNavigateBudget('kategori')} className="rk-textbtn">
                  Semua pos
                </button>
              </div>
              <div className="rk-rows">
                {flaggedCategories.map((item) => {
                  const isOver = item.status === 'exceeded';
                  return (
                    <button
                      key={item.category.id}
                      type="button"
                      onClick={() => onNavigateBudget('kategori')}
                      className="rk-r is-stack rk-press"
                    >
                      <span
                        className="rk-dot"
                        style={{ backgroundColor: mutedColor(item.category.color) }}
                        aria-hidden="true"
                      />
                      <span className="rk-t">
                        <b>{item.category.name}</b>
                        <span className="num-tabular">
                          <PrivacyAmount amount={item.spent} compact /> dari{' '}
                          <PrivacyAmount amount={item.limit ?? 0} compact />
                        </span>
                      </span>
                      <span className={`rk-n ${isOver ? 'st-over' : 'st-warn'}`}>
                        <small style={{ color: 'inherit' }}>{isOver ? 'Lewat batas' : 'Hampir habis'}</small>
                      </span>
                      <Ruas
                        pct={item.percentUsed ?? 0}
                        tone={isOver ? 'over' : 'warn'}
                        label={`${Math.round(item.percentUsed ?? 0)}% terpakai`}
                      />
                    </button>
                  );
                })}
              </div>
            </section>
          )}

          {recommendations.length > 0 && (
            <section aria-label="Audit dan saran perbaikan">
              <div className="rk-sec">
                <h2>Dari Réka</h2>
                <span className="rk-k">{recommendations.length} temuan</span>
              </div>
              <div>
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
