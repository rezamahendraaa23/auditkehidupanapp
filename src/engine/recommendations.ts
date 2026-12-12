import type {
  AppSettings,
  AuditRecommendation,
  PeriodSummary,
} from '../types/finance';
import type { BillPeriodStatus } from './analytics';
import { computeSameWindowDelta } from './analytics';
import { formatRupiah, formatShortDateId } from './date';

// Generates clear, actionable Indonesian recommendations grounded strictly in real period data.
export function generateAuditRecommendations(
  current: PeriodSummary,
  previous: PeriodSummary | null,
  bills: BillPeriodStatus[],
  settings: AppSettings
): AuditRecommendation[] {
  const recs: AuditRecommendation[] = [];

  if (current.transactions.length === 0) {
    return [];
  }

  // 1. Categories exceeding budget
  const exceeded = current.categories
    .filter((c) => c.status === 'exceeded' && c.limit !== null)
    .sort((a, b) => (b.spent - (b.limit ?? 0)) - (a.spent - (a.limit ?? 0)));

  for (const item of exceeded.slice(0, 2)) {
    const overBy = item.spent - (item.limit ?? 0);
    recs.push({
      id: `exceeded_${item.category.id}`,
      severity: 'danger',
      title: `Pos ${item.category.name} sudah melewati jatah`,
      detail: `Terpakai ${formatRupiah(item.spent)} dari batas ${formatRupiah(item.limit ?? 0)} (lebih ${formatRupiah(overBy)}). Rem pengeluaran di pos ini hingga gajian berikutnya, atau evaluasi nominal jatahnya di periode depan.`,
      metricLabel: `+${formatRupiah(overBy)}`,
    });
  }

  // 2. Categories nearing budget (80%-100%)
  const warnings = current.categories
    .filter((c) => c.status === 'warning' && c.remaining !== null && c.remaining >= 0)
    .sort((a, b) => (b.percentUsed ?? 0) - (a.percentUsed ?? 0));

  if (warnings.length > 0) {
    const topWarn = warnings[0];
    const perDayLeft =
      current.period.remainingDays > 0
        ? Math.round((topWarn.remaining ?? 0) / current.period.remainingDays)
        : topWarn.remaining ?? 0;
    recs.push({
      id: `warning_${topWarn.category.id}`,
      severity: 'warning',
      title: `Jatah ${topWarn.category.name} hampir habis`,
      detail: `Sudah terpakai ${Math.round(topWarn.percentUsed ?? 0)}%, sisa ${formatRupiah(topWarn.remaining ?? 0)}. Agar cukup sampai estimasi gajian ${formatShortDateId(current.period.nextEstimatedPayday)}, batasi sekitar ${formatRupiah(perDayLeft)} per hari.`,
      metricLabel: `${Math.round(topWarn.percentUsed ?? 0)}% terpakai`,
    });
  }

  // 3. Spending pace vs remaining days
  if (current.period.isActive && current.totalIncome > 0 && current.pacingStatus === 'cepat') {
    recs.push({
      id: 'pace_fast',
      severity: 'warning',
      title: 'Laju pengeluaran lebih cepat dari sisa hari',
      detail: `Rata-rata belanjamu ${formatRupiah(current.dailyAverageSpend)} per hari, di atas laju aman ${formatRupiah(current.idealDailySpend)} per hari. Turunkan belanja harian ke maksimal ${formatRupiah(current.dailySafeSpend)} agar tidak sesak di akhir periode.`,
      metricLabel: `Aman ${formatRupiah(current.dailySafeSpend, true)}/hari`,
    });
  }

  // 4. Cross-period spike detection (same elapsed days comparison)
  if (previous) {
    const windowCmp = computeSameWindowDelta(current, previous);
    if (windowCmp.deltaPercent !== null && windowCmp.deltaPercent >= 15 && windowCmp.deltaAmount >= 100000) {
      const biggestJump = current.categories
        .filter((c) => c.previousSpent > 0 && c.deltaAmount > 0)
        .sort((a, b) => b.deltaAmount - a.deltaAmount)[0];

      const causeText = biggestJump
        ? ` Penyumbang kenaikan terbesar ada di pos ${biggestJump.category.name} (+${formatRupiah(biggestJump.deltaAmount)}).`
        : '';

      recs.push({
        id: 'period_spike',
        severity: 'warning',
        title: `Pengeluaran naik ${Math.round(windowCmp.deltaPercent)}% dibanding periode lalu`,
        detail: `Dalam ${windowCmp.windowDays} hari pertama, total keluar ${formatRupiah(windowCmp.currentWindowSpent)} dibanding ${formatRupiah(windowCmp.previousWindowSpent)} di periode sebelumnya.${causeText}`,
        metricLabel: `+${Math.round(windowCmp.deltaPercent)}%`,
      });
    } else if (windowCmp.deltaPercent !== null && windowCmp.deltaPercent <= -10 && windowCmp.previousWindowSpent > 0) {
      recs.push({
        id: 'period_drop',
        severity: 'positive',
        title: `Pengeluaran lebih hemat ${Math.abs(Math.round(windowCmp.deltaPercent))}%`,
        detail: `Pengeluaran ${windowCmp.windowDays} hari pertama turun ${formatRupiah(Math.abs(windowCmp.deltaAmount))} dibanding periode lalu. Selisih ini cocok langsung dialihkan ke tabungan.`,
        metricLabel: `${Math.round(windowCmp.deltaPercent)}%`,
      });
    }
  }

  // 5. Savings target audit
  if (current.totalIncome > 0 && settings.savingsTargetPercent > 0) {
    if (current.savingsRatePercent < settings.savingsTargetPercent) {
      const baseLabel =
        settings.savingsTargetBase === 'salary_only' ? 'gaji' : 'total pemasukan';
      recs.push({
        id: 'savings_gap',
        severity: current.totalSavings === 0 ? 'warning' : 'info',
        title: `Tabungan baru ${current.savingsRatePercent.toFixed(1).replace('.', ',')}% dari target ${settings.savingsTargetPercent}%`,
        detail: `Saat ini terkumpul ${formatRupiah(current.totalSavings)} dari target ${formatRupiah(current.savingsTargetAmount)} (${settings.savingsTargetPercent}% dari ${baseLabel}). Masih perlu menyisihkan ${formatRupiah(current.savingsGapAmount)} lagi di periode ini.`,
        metricLabel: `Kurang ${formatRupiah(current.savingsGapAmount, true)}`,
      });
    } else {
      recs.push({
        id: 'savings_hit',
        severity: 'positive',
        title: `Target tabungan ${settings.savingsTargetPercent}% sudah tercapai`,
        detail: `Kamu berhasil menyisihkan ${formatRupiah(current.totalSavings)} (${current.savingsRatePercent.toFixed(1).replace('.', ',')}%). Pertahankan pola ini sampai gajian berikutnya.`,
        metricLabel: `${current.savingsRatePercent.toFixed(0)}% tercapai`,
      });
    }
  }

  // 6. Unpaid recurring bills due soon
  const unpaidBills = bills.filter((b) => !b.isPaid);
  if (unpaidBills.length > 0 && current.period.isActive) {
    const unpaidTotal = unpaidBills.reduce((sum, b) => sum + b.bill.amount, 0);
    const urgent = unpaidBills.filter((b) => b.daysUntilDue <= 5);
    if (urgent.length > 0) {
      const names = urgent.slice(0, 2).map((u) => u.bill.name).join(', ');
      recs.push({
        id: 'bills_due_soon',
        severity: 'info',
        title: `${urgent.length} tagihan rutin jatuh tempo dalam 5 hari`,
        detail: `Siapkan ${formatRupiah(unpaidTotal)} untuk ${unpaidBills.length} tagihan belum lunas (terdekat: ${names}). Tandai lunas di menu Anggaran saat sudah dibayar agar sisa dana tetap akurat.`,
        metricLabel: formatRupiah(unpaidTotal, true),
      });
    }
  }

  // 7. If everything is healthy and no negative flags exist, give clear confirmation
  if (recs.length === 0 && current.totalIncome > 0) {
    recs.push({
      id: 'all_healthy',
      severity: 'positive',
      title: 'Semua pos anggaran dalam batas aman',
      detail: `Pengeluaran sebesar ${formatRupiah(current.totalExpense)} (${Math.round(current.expenseRatioPercent)}% dari pemasukan) terkendali dengan sisa dana ${formatRupiah(current.remainingBalance)}.`,
      metricLabel: 'Aman',
    });
  }

  return recs;
}
