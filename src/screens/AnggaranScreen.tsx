import React, { useEffect, useMemo, useState } from 'react';
import type { Category, RecurringBill, SavingsGoal } from '../types/finance';
import type { QuickAddInitial } from '../components/modals/QuickAddSheet';
import { formatRupiah, formatShortDateId } from '../engine/date';
import { useAppStore } from '../store/useAppStore';
import { PrivacyAmount } from '../components/common/PrivacyAmount';
import { StackedPassCard } from '../components/cards/StackedPassCard';
import {
  SwipeCardDeck,
  type DeckCardItem,
} from '../components/cards/SwipeCardDeck';
import { BudgetHealthHero } from '../components/charts/BudgetHealthHero';
import { EmptyState } from '../components/common/EmptyState';
import { CategoryEditorModal } from '../components/modals/CategoryEditorModal';
import { GoalEditorModal } from '../components/modals/GoalEditorModal';
import { BillEditorModal } from '../components/modals/BillEditorModal';
import { CategorySpendingSheet } from '../components/modals/CategorySpendingSheet';
import { useTabSlideClass } from '../components/common/useTabSlide';
import { GrainRow, Ruas } from '../components/reka-ui/RekaUi';
import { Dot, TextTabs, ThinAmount, statusClass } from './anggaranKalenderUi';
import { MemberFilter } from '../components/family/MemberFilter';
import {
  computeHoldings,
  goalAssetKind,
  quoteKey,
  valueGoal,
  type GoalValuation,
  type QuoteSource,
} from '../engine/assets';
import { useAssetQuotes } from '../components/savings/useAssetQuotes';
import { formatAgo } from '../components/family/useFamilyTx';

export type BudgetSubTab = 'kategori' | 'tagihan' | 'tabungan';

const SUB_TAB_ORDER: readonly BudgetSubTab[] = ['kategori', 'tagihan', 'tabungan'];

interface AnggaranScreenProps {
  initialSubTab?: BudgetSubTab;
  onOpenQuickAdd: (initial?: QuickAddInitial) => void;
}

// The card deck keeps its own colours; these are its gradients per category colour
const CATEGORY_3D_GRADIENTS: Record<string, string> = {
  '#157A4C': 'linear-gradient(180deg, #178753 0%, #116840 100%)',
  '#B82535': 'linear-gradient(180deg, #C72839 0%, #9E1B29 100%)',
  '#1958B8': 'linear-gradient(180deg, #1C63CC 0%, #144CA0 100%)',
  '#B34B1D': 'linear-gradient(180deg, #C45221 0%, #9A3B14 100%)',
  '#0F6E7A': 'linear-gradient(180deg, #117E8C 0%, #0B5D68 100%)',
  '#8F2D5E': 'linear-gradient(180deg, #9C3267 0%, #7A234F 100%)',
  '#2B2E38': 'linear-gradient(180deg, #323642 0%, #232630 100%)',
};

const MINI_C = 2 * Math.PI * 18;

const fmtQty = (kind: GoalValuation['kind'], qty: number) =>
  kind === 'gold'
    ? `${qty.toLocaleString('id-ID', { maximumFractionDigits: 3 })} gram`
    : `${qty.toLocaleString('id-ID')} lot`;

/** What a gold or stock goal holds, each at today's price against what was paid */
const HoldingRows: React.FC<{ valuation: GoalValuation; goldSource?: QuoteSource; hidden: boolean }> = ({
  valuation,
  goldSource,
  // Privacy mode: grams or lots times a public price would give the amount away
  hidden,
}) => {
  if (valuation.rows.length === 0 && valuation.cashOnly <= 0) {
    return (
      <p className="mb-2 text-[12.5px]" style={{ color: 'var(--text-muted)' }}>
        Belum ada {valuation.kind === 'gold' ? 'emas' : 'saham'}. Ketuk Setor untuk mencatat pembelian pertama.
      </p>
    );
  }
  return (
    <div className="mb-2.5 space-y-1.5">
      {valuation.rows.map((r) => (
        <div key={r.symbol} className="flex items-baseline justify-between gap-3 text-[12.5px]">
          <span className="min-w-0 truncate">
            <b style={{ fontWeight: 600 }}>{valuation.kind === 'gold' ? 'Emas' : r.symbol}</b>{' '}
            {!hidden && <span style={{ color: 'var(--text-muted)' }}>{fmtQty(valuation.kind, r.qty)}</span>}
          </span>
          <span className="num-tabular shrink-0 text-right">
            <PrivacyAmount amount={r.value} compact />
            {r.gain !== null && !hidden && (
              <span
                className={r.gain < 0 ? 'ak-over' : undefined}
                style={{ marginLeft: 6, color: r.gain < 0 ? undefined : r.gain > 0 ? 'var(--ok)' : 'var(--text-muted)' }}
              >
                {r.gainPercent !== null
                  ? `${r.gainPercent > 0 ? '+' : ''}${r.gainPercent.toFixed(1).replace('.', ',')}%`
                  : ''}
              </span>
            )}
            {r.price === null && (
              <span style={{ marginLeft: 6, color: 'var(--text-muted)' }}>(belum ada harga, pakai harga beli)</span>
            )}
          </span>
        </div>
      ))}
      {valuation.cashOnly > 0 && (
        <div className="flex items-baseline justify-between gap-3 text-[12.5px]" style={{ color: 'var(--text-muted)' }}>
          <span>Uang tanpa rincian</span>
          <PrivacyAmount amount={valuation.cashOnly} compact />
        </div>
      )}
      <p className="text-[11.5px]" style={{ color: 'var(--text-muted)' }}>
        {valuation.kind !== 'gold'
          ? 'Dinilai dengan harga terakhir di BEI.'
          : goldSource === 'gold_spot'
            ? 'Harga Antam belum bisa diambil, sementara dinilai dengan harga emas dunia.'
            : 'Dinilai dengan harga buyback Antam, yaitu uang yang kamu terima kalau emasnya dijual hari ini.'}
      </p>
    </div>
  );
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
    workspaceMode,
    canEditBudget,
  } = useAppStore();
  // Anggota in family mode record money but leave categories, bills and goals to the pengelola
  const readOnly = workspaceMode === 'family' && !canEditBudget;

  const [subTab, setSubTab] = useState<BudgetSubTab>(initialSubTab);
  const subTabSlideClass = useTabSlideClass(subTab, SUB_TAB_ORDER);
  const [catViewMode, setCatViewMode] = useState<'deck' | 'list'>('list');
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

  // Swipeable cards for every expense category (the alternative "Kartu" view)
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
        eyebrow: `${isDefault ? 'Bawaan · ' : ''}${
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
        secondaryActionLabel: readOnly ? undefined : 'Atur',
        onSecondaryAction: readOnly
          ? undefined
          : () => {
              setEditingCat(item.category);
              setCatModalOpen(true);
            },
        actionLabel: '+ Catat',
        onAction: () =>
          onOpenQuickAdd({ type: 'expense', categoryId: item.category.id }),
        onCardClick: () => setDetailCatId(item.category.id),
      };
    });
  }, [selectedSummary, state.settings.defaultExpenseCategoryId, onOpenQuickAdd, readOnly]);

  // Gold and stock goals: today's prices for everything they hold
  const assetKeys = useMemo(() => {
    const keys = new Set<string>();
    for (const gp of goalsProgress) {
      const kind = goalAssetKind(gp.goal);
      if (kind === 'cash') continue;
      for (const h of computeHoldings(gp.goal, state.transactions).holdings) keys.add(quoteKey(kind, h.symbol));
    }
    return [...keys].sort();
  }, [goalsProgress, state.transactions]);
  const priceWatch = useAssetQuotes(subTab === 'tabungan' ? assetKeys : []);
  const { quotes } = priceWatch;
  const priceSig = assetKeys.map((k) => quotes[k]?.price ?? 0).join('|');
  const valuations = useMemo(() => {
    const out = new Map<string, GoalValuation>();
    for (const gp of goalsProgress) {
      if (goalAssetKind(gp.goal) === 'cash') continue;
      out.set(gp.goal.id, valueGoal(gp.goal, state.transactions, (k) => quotes[k]?.price ?? null));
    }
    return out;
    // quotes is a new object each render; only its prices (priceSig) matter
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [goalsProgress, state.transactions, priceSig]);
  const oldestQuote = assetKeys
    .map((k) => quotes[k])
    .filter((q): q is NonNullable<typeof q> => Boolean(q))
    .sort((a, b) => a.fetchedAt.localeCompare(b.fetchedAt))[0];

  if (!selectedSummary) return null;

  const unpaidCount = activeBills.filter((b) => !b.isPaid).length;
  const billsTotal = activeBills.reduce((s, b) => s + b.bill.amount, 0);
  const billsPaidTotal = activeBills
    .filter((b) => b.isPaid)
    .reduce((s, b) => s + b.bill.amount, 0);
  const billsRemaining = Math.max(0, billsTotal - billsPaidTotal);
  const billsPaidPct = billsTotal > 0 ? Math.round((billsPaidTotal / billsTotal) * 100) : 0;

  // Gold and shares count at what they are worth today
  const goalWorth = (gp: (typeof goalsProgress)[number]) => valuations.get(gp.goal.id)?.value ?? gp.totalSaved;
  const goalsSavedTotal = goalsProgress.reduce((s, g) => s + goalWorth(g), 0);
  // "x% dari target" only over the goals that have one: savings without a target stay out
  const targeted = goalsProgress.filter((g) => g.goal.targetAmount > 0);
  const goalsTargetTotal = targeted.reduce((s, g) => s + g.goal.targetAmount, 0);
  const targetedSaved = targeted.reduce((s, g) => s + goalWorth(g), 0);
  const goalsRemainingTotal = Math.max(0, goalsTargetTotal - targetedSaved);
  const goalsPct = goalsTargetTotal > 0 ? Math.round((targetedSaved / goalsTargetTotal) * 100) : 0;

  const openNewCategory = () => {
    setEditingCat(null);
    setDefaultCatKind('expense');
    setCatModalOpen(true);
  };
  const openNewBill = () => {
    setEditingBill(null);
    setBillModalOpen(true);
  };
  const openNewGoal = () => {
    setEditingGoal(null);
    setGoalModalOpen(true);
  };

  const sortedBills = [...activeBills].sort((a, b) => a.dueDate.localeCompare(b.dueDate));

  return (
    <div className="px-5 pb-32">
      <MemberFilter />
      <TextTabs
        label="Submenu anggaran"
        active={subTab}
        onChange={(id) => {
          setSubTab(id);
          setExpandedPassId(null);
        }}
        tabs={[
          { id: 'kategori', label: 'Kategori' },
          { id: 'tagihan', label: unpaidCount > 0 ? `Tagihan ${unpaidCount}` : 'Tagihan' },
          { id: 'tabungan', label: 'Tabungan' },
        ]}
      />
      {readOnly && <p className="fm-quiet">Anggaran keluarga diatur oleh pengelola.</p>}

      {subTab === 'kategori' && (
        <div className={subTabSlideClass}>
          <BudgetHealthHero
            summary={selectedSummary}
            onSelectCategory={(catId) => setDetailCatId(catId)}
          />

          <div className="ak-sec">
            <h2>Pos anggaran</h2>
            <div className="flex items-center gap-3">
              <div className="flex items-center gap-2" role="group" aria-label="Tampilan pos">
                <button
                  type="button"
                  className="ak-textbtn"
                  aria-pressed={catViewMode === 'list'}
                  onClick={() => setCatViewMode('list')}
                  style={{ color: catViewMode === 'list' ? 'var(--text-primary)' : 'var(--text-muted)' }}
                >
                  Daftar
                </button>
                <button
                  type="button"
                  className="ak-textbtn"
                  aria-pressed={catViewMode === 'deck'}
                  onClick={() => setCatViewMode('deck')}
                  style={{ color: catViewMode === 'deck' ? 'var(--text-primary)' : 'var(--text-muted)' }}
                >
                  Kartu
                </button>
              </div>
              {!readOnly && (
                <button type="button" className="ak-textbtn" onClick={openNewCategory}>
                  + Pos baru
                </button>
              )}
            </div>
          </div>

          {catViewMode === 'deck' ? (
            <div className="pt-2">
              <SwipeCardDeck
                items={categoryDeckItems}
                activeIndex={deckIndex}
                onActiveIndexChange={setDeckIndex}
                hintText="Geser kartu, ketuk untuk rincian"
              />
            </div>
          ) : (
            <div className="ak-rows">
              {selectedSummary.categories.map((item) => {
                const isDefault =
                  item.category.id === state.settings.defaultExpenseCategoryId;
                const hasLimit = item.limit !== null;
                const over = item.remaining !== null && item.remaining < 0;
                const daily =
                  item.category.showDailyAllowance && item.dailyBudgetRemaining !== null
                    ? item.dailyBudgetRemaining
                    : null;
                return (
                  <button
                    key={item.category.id}
                    type="button"
                    onClick={() => setDetailCatId(item.category.id)}
                    className="ak-r stack"
                  >
                    <Dot color={item.category.color} />
                    <span className="ak-t">
                      <b>
                        {item.category.name}
                        {isDefault && (
                          <span className="ml-2 text-[11px] font-semibold" style={{ color: 'var(--accent)' }}>
                            Bawaan
                          </span>
                        )}
                      </b>
                      <span className="num-tabular">
                        <PrivacyAmount amount={item.spent} compact />
                        {hasLimit ? (
                          <>
                            {' '}dari <PrivacyAmount amount={item.limit ?? 0} compact />
                          </>
                        ) : (
                          `, tanpa batas, ${item.transactionCount} transaksi`
                        )}
                      </span>
                      {daily !== null && (
                        <span className={`num-tabular ${daily < 0 ? 'ak-over' : ''}`}>
                          {daily < 0 ? 'Hari ini lewat ' : 'Hari ini sisa '}
                          <PrivacyAmount amount={Math.abs(daily)} compact />, jatah{' '}
                          <PrivacyAmount amount={item.dailyBudgetLimit ?? 0} compact />
                        </span>
                      )}
                    </span>
                    {item.remaining !== null && (
                      <span className={`ak-n ${statusClass(item.status)}`}>
                        <PrivacyAmount amount={Math.abs(item.remaining)} compact />
                        <small>
                          {over ? 'lewat' : item.status === 'warning' ? 'sisa, hampir habis' : 'sisa'}
                        </small>
                      </span>
                    )}
                    {hasLimit && (
                      <Ruas
                        pct={item.percentUsed ?? 0}
                        color={over ? 'var(--over)' : item.category.color}
                        label={`${item.category.name} terpakai ${Math.round(item.percentUsed ?? 0)}%`}
                      />
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}

      {subTab === 'tagihan' && (
        <div className={subTabSlideClass}>
          <div className="pt-8">
            <div className="ak-k">Belum dibayar periode ini</div>
            <ThinAmount value={billsRemaining} size={46} className="mt-2" />
            <div className="ak-readout num-tabular">
              {unpaidCount} dari {activeBills.length} tagihan belum lunas, {billsPaidPct}% terbayar.{' '}
              Lunas <PrivacyAmount amount={billsPaidTotal} compact /> dari{' '}
              <PrivacyAmount amount={billsTotal} compact />
            </div>
          </div>

          <div className="ak-sec">
            <h2>Jadwal</h2>
            {!readOnly && (
              <button type="button" className="ak-textbtn" onClick={openNewBill}>
                + Tagihan
              </button>
            )}
          </div>

          {activeBills.length === 0 ? (
            <EmptyState
              icon="bill"
              title="Belum ada tagihan rutin"
              description={
                readOnly
                  ? 'Pengelola keluarga belum menambahkan tagihan rutin.'
                  : 'Tambahkan kewajiban tetap seperti listrik, internet, BPJS, atau kos, lalu tandai lunas dengan satu ketukan.'
              }
              actionLabel={readOnly ? undefined : 'Tambah tagihan rutin'}
              onAction={readOnly ? undefined : openNewBill}
            />
          ) : (
            <div className="ak-rows">
              {sortedBills.map((item) => {
                const catName =
                  state.categories.find((c) => c.id === item.bill.categoryId)?.name ??
                  'Tagihan';
                const due = item.isPaid
                  ? 'lunas'
                  : item.daysUntilDue < 0
                    ? `lewat ${Math.abs(item.daysUntilDue)} hari`
                    : item.daysUntilDue === 0
                      ? 'hari ini'
                      : `${item.daysUntilDue} hari lagi`;
                const [dayNum, monthShort] = formatShortDateId(item.dueDate).split(' ');
                return (
                  <StackedPassCard
                    key={item.bill.id}
                    leading={
                      <span className="ak-day num-tabular" aria-hidden="true">
                        {dayNum}
                        <small>{monthShort}</small>
                      </span>
                    }
                    title={item.bill.name}
                    meta={
                      <>
                        <PrivacyAmount amount={item.bill.amount} />
                        <span className={!item.isPaid && item.daysUntilDue < 0 ? 'ak-over' : undefined}>
                          , {due}
                        </span>
                      </>
                    }
                    muted={item.isPaid}
                    expanded={expandedPassId === item.bill.id}
                    onToggleExpand={() =>
                      setExpandedPassId((cur) => (cur === item.bill.id ? null : item.bill.id))
                    }
                    details={
                      <span className="min-w-0">
                        Jatuh tempo {formatShortDateId(item.dueDate)}, masuk ke {catName}
                      </span>
                    }
                    onEdit={
                      readOnly
                        ? undefined
                        : () => {
                            setEditingBill(item.bill);
                            setBillModalOpen(true);
                          }
                    }
                    actionLabel={item.isPaid ? 'Lunas' : 'Bayar'}
                    actionAriaLabel={
                      item.isPaid
                        ? `${item.bill.name} sudah lunas, ketuk untuk batalkan`
                        : `Tandai ${item.bill.name} lunas`
                    }
                    actionPressed={item.isPaid}
                    actionDone={item.isPaid}
                    onActionClick={() => {
                      toggleBillPaid(item);
                      setExpandedPassId(null);
                    }}
                  />
                );
              })}
            </div>
          )}
        </div>
      )}

      {subTab === 'tabungan' && (
        <div className={subTabSlideClass}>
          <div className="pt-8">
            <div className="ak-k">Terkumpul di semua tujuan</div>
            <ThinAmount value={goalsSavedTotal} size={46} className="mt-2" />
            {goalsTargetTotal > 0 && (
              <div className="ak-readout num-tabular">
                {goalsPct}% dari target <PrivacyAmount amount={goalsTargetTotal} compact />, masih perlu{' '}
                <PrivacyAmount amount={goalsRemainingTotal} compact />
              </div>
            )}
            <div className="ak-readout num-tabular" style={{ marginTop: 4 }}>
              Masuk periode ini <PrivacyAmount amount={selectedSummary.totalSavings} signed compact /> (
              {selectedSummary.savingsRatePercent.toFixed(1).replace('.', ',')}% dari target{' '}
              {state.settings.savingsTargetPercent}%)
            </div>
          </div>

          <div className="ak-sec">
            <h2>Tujuan</h2>
            {!readOnly && (
              <button type="button" className="ak-textbtn" onClick={openNewGoal}>
                + Tujuan
              </button>
            )}
          </div>

          {assetKeys.length > 0 && (
            <div className="flex items-center justify-between gap-3 text-[12px]" style={{ color: 'var(--text-muted)' }}>
              <span>
                {priceWatch.loading
                  ? 'Mengambil harga emas dan saham...'
                  : oldestQuote
                    ? `Harga diperbarui ${formatAgo(oldestQuote.fetchedAt) ?? ''}${priceWatch.failed ? ', sebagian belum bisa diambil' : ''}`
                    : 'Harga terkini belum bisa diambil, nilai memakai harga beli.'}
              </span>
              <button
                type="button"
                className="ak-textbtn"
                onClick={priceWatch.refresh}
                disabled={priceWatch.loading}
              >
                Perbarui harga
              </button>
            </div>
          )}

          {goalsProgress.length === 0 ? (
            <EmptyState
              icon="target"
              title="Belum ada target tabungan"
              description={
                readOnly
                  ? 'Pengelola keluarga belum membuat tujuan tabungan. Kamu tetap bisa setor ke tabungan umum.'
                  : 'Buat kantong tujuan seperti Dana Darurat atau Liburan untuk memantau progres tabunganmu dari periode ke periode.'
              }
              actionLabel={readOnly ? undefined : 'Buat target tabungan'}
              onAction={readOnly ? undefined : openNewGoal}
              secondaryLabel="Setor tabungan umum"
              onSecondary={() => onOpenQuickAdd({ type: 'saving' })}
            />
          ) : (
            <div className="ak-rows">
              {goalsProgress.map((gp) => {
                const val = valuations.get(gp.goal.id) ?? null;
                const worth = goalWorth(gp);
                const percent =
                  val && gp.goal.targetAmount > 0 ? Math.min(100, (worth / gp.goal.targetAmount) * 100) : gp.percent;
                const pct = Math.max(0, Math.min(100, percent));
                const hasTarget = gp.goal.targetAmount > 0;
                const reached = hasTarget && worth >= gp.goal.targetAmount;
                const gainTotal = val && val.fullyPriced ? val.value - val.cost : null;
                const actionLabel = goalAssetKind(gp.goal) === 'gold' || goalAssetKind(gp.goal) === 'stock' ? 'Beli' : 'Setor';
                return (
                  <StackedPassCard
                    key={gp.goal.id}
                    leading={
                      <svg className="ak-mini-ring" viewBox="0 0 40 40" aria-hidden="true">
                        <circle cx="20" cy="20" r="18" fill="none" stroke="var(--line-2)" strokeWidth="1.5" />
                        {hasTarget ? (
                          <circle
                            cx="20"
                            cy="20"
                            r="18"
                            fill="none"
                            stroke="var(--ok)"
                            strokeWidth="1.5"
                            strokeLinecap="round"
                            strokeDasharray={`${(pct / 100) * MINI_C} ${MINI_C}`}
                          />
                        ) : (
                          <circle cx="20" cy="20" r="4" fill={gp.goal.color} />
                        )}
                      </svg>
                    }
                    title={gp.goal.name}
                    meta={
                      <>
                        {val ? 'Nilai ' : hasTarget ? '' : 'Terkumpul '}
                        <PrivacyAmount amount={worth} compact />
                        {hasTarget && (
                          <>
                            {' '}dari <PrivacyAmount amount={gp.goal.targetAmount} compact />, {Math.round(percent)}%
                          </>
                        )}
                        {gainTotal !== null && gainTotal !== 0 && (
                          <span className={gainTotal < 0 ? 'ak-over' : undefined} style={gainTotal > 0 ? { color: 'var(--ok)' } : undefined}>
                            {' '}(<PrivacyAmount amount={gainTotal} signed compact />)
                          </span>
                        )}
                      </>
                    }
                    expanded={expandedPassId === gp.goal.id}
                    onToggleExpand={() =>
                      setExpandedPassId((cur) => (cur === gp.goal.id ? null : gp.goal.id))
                    }
                    details={
                      <>
                        {hasTarget && (
                          <GrainRow
                            filled={Math.round(pct / 5)}
                            label={`${Math.round(percent)}% terkumpul`}
                            className="mb-2.5"
                          />
                        )}
                        {val && (
                          <HoldingRows
                            valuation={val}
                            goldSource={quotes.GOLD?.source}
                            hidden={state.settings.privacyHidden}
                          />
                        )}
                        <span className="num-tabular">
                          {reached ? (
                            'Target tercapai'
                          ) : (
                            <>
                              {gp.goal.targetDate ? `Target ${formatShortDateId(gp.goal.targetDate)}, ` : ''}
                              periode ini <PrivacyAmount amount={gp.periodAdded} signed compact />
                            </>
                          )}
                        </span>
                      </>
                    }
                    onEdit={
                      readOnly
                        ? undefined
                        : () => {
                            setEditingGoal(gp.goal);
                            setGoalModalOpen(true);
                          }
                    }
                    actionLabel={actionLabel}
                    actionAriaLabel={`${actionLabel} untuk ${gp.goal.name}`}
                    onActionClick={() =>
                      onOpenQuickAdd({ type: 'saving', goalId: gp.goal.id })
                    }
                  />
                );
              })}
            </div>
          )}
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
        onEditCategory={
          readOnly
            ? undefined
            : () => {
                const cat = state.categories.find((c) => c.id === detailCatId) ?? null;
                setDetailCatId(null);
                setEditingCat(cat);
                setCatModalOpen(true);
              }
        }
        onAddExpense={() => {
          const catId = detailCatId;
          setDetailCatId(null);
          if (catId) onOpenQuickAdd({ type: 'expense', categoryId: catId });
        }}
      />
    </div>
  );
};
