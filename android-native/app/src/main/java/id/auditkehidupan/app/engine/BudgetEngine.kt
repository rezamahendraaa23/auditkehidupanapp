package id.auditkehidupan.app.engine

import id.auditkehidupan.app.model.AppSettings
import id.auditkehidupan.app.model.AuditRecommendation
import id.auditkehidupan.app.model.BillPeriodStatus
import id.auditkehidupan.app.model.Category
import id.auditkehidupan.app.model.CategoryBudgetProgress
import id.auditkehidupan.app.model.GoalProgress
import id.auditkehidupan.app.model.PeriodInfo
import id.auditkehidupan.app.model.PeriodSummary
import id.auditkehidupan.app.model.RecurringBill
import id.auditkehidupan.app.model.SavingsGoal
import id.auditkehidupan.app.model.Transaction
import java.time.LocalDate
import kotlin.math.abs
import kotlin.math.roundToLong

object BudgetEngine {
    fun computePeriodSummary(
        period: PeriodInfo,
        allTransactions: List<Transaction>,
        categories: List<Category>,
        settings: AppSettings,
        todayIso: String
    ): PeriodSummary {
        val salaryIds = categories
            .filter { it.kind == "income" && it.isSalaryTrigger && it.deletedAt == null }
            .map { it.id }
            .toSet()

        val periodTxs = allTransactions.filter { tx ->
            tx.deletedAt == null &&
                tx.date >= period.startDate &&
                tx.date <= period.endDate
        }

        var salaryIncome = 0L
        var otherIncome = 0L
        var totalExpense = 0L
        var totalSavings = 0L

        val spentByCat = HashMap<String, Long>()
        val countByCat = HashMap<String, Int>()
        val spentTodayByCat = HashMap<String, Long>()

        for (tx in periodTxs) {
            when (tx.type) {
                "income" -> {
                    if (salaryIds.contains(tx.categoryId)) salaryIncome += tx.amount
                    else otherIncome += tx.amount
                }
                "expense" -> {
                    totalExpense += tx.amount
                    spentByCat[tx.categoryId] = (spentByCat[tx.categoryId] ?: 0L) + tx.amount
                    countByCat[tx.categoryId] = (countByCat[tx.categoryId] ?: 0) + 1
                    if (tx.date == todayIso) {
                        spentTodayByCat[tx.categoryId] = (spentTodayByCat[tx.categoryId] ?: 0L) + tx.amount
                    }
                }
                "saving" -> {
                    totalSavings += tx.amount
                }
            }
        }

        val totalIncome = salaryIncome + otherIncome
        val netAvailable = totalIncome - totalExpense - totalSavings
        val savingsBase = if (settings.savingsTargetBase == "salary_only") salaryIncome else totalIncome
        val savingsRatePercent = if (savingsBase > 0L) (totalSavings.toDouble() / savingsBase.toDouble()) * 100.0 else 0.0
        val savingsTargetAmount = (savingsBase * (settings.savingsTargetPercent / 100.0)).roundToLong()

        val elapsed = period.elapsedDays.coerceAtLeast(1)
        val remainingDaysInclusive = (period.remainingDays + 1).coerceAtLeast(1)
        val dailyAverageExpense = (totalExpense.toDouble() / elapsed).roundToLong()
        val dailySafeSpend = if (netAvailable > 0L) (netAvailable.toDouble() / remainingDaysInclusive).roundToLong() else 0L

        val expenseCats = categories
            .filter { it.kind == "expense" && it.deletedAt == null }
            .sortedBy { it.sortOrder }

        val catProgress = expenseCats.map { cat ->
            val spent = spentByCat[cat.id] ?: 0L
            val txCount = countByCat[cat.id] ?: 0
            val spentToday = spentTodayByCat[cat.id] ?: 0L

            val limit: Long? = when (cat.budgetType) {
                "fixed" -> cat.budgetValue.roundToLong().coerceAtLeast(0L)
                "percentage" -> {
                    val base = if (cat.percentageBase == "salary_only") salaryIncome else totalIncome
                    (base * (cat.budgetValue / 100.0)).roundToLong().coerceAtLeast(0L)
                }
                else -> null
            }

            val remaining = limit?.let { it - spent }
            val percentUsed = if (limit != null && limit > 0L) (spent.toDouble() / limit.toDouble()) * 100.0 else null
            val status = when {
                limit == null -> "unlimited"
                limit == 0L && spent > 0L -> "exceeded"
                percentUsed != null && percentUsed >= 100.0 -> "exceeded"
                percentUsed != null && percentUsed >= 80.0 -> "warning"
                else -> "safe"
            }

            val dailyLimit: Long?
            val dailyRemaining: Long?
            if (cat.showDailyAllowance && limit != null && limit > 0L && period.isActive) {
                val spentBeforeToday = (spent - spentToday).coerceAtLeast(0L)
                val remainingBeforeToday = limit - spentBeforeToday
                dailyLimit = if (remainingBeforeToday > 0L) {
                    (remainingBeforeToday.toDouble() / remainingDaysInclusive).roundToLong()
                } else 0L
                dailyRemaining = dailyLimit - spentToday
            } else {
                dailyLimit = null
                dailyRemaining = null
            }

            CategoryBudgetProgress(
                category = cat,
                spent = spent,
                limit = limit,
                remaining = remaining,
                percentUsed = percentUsed,
                status = status,
                transactionCount = txCount,
                spentToday = spentToday,
                dailyBudgetLimit = dailyLimit,
                dailyBudgetRemaining = dailyRemaining
            )
        }

        return PeriodSummary(
            period = period,
            salaryIncome = salaryIncome,
            otherIncome = otherIncome,
            totalIncome = totalIncome,
            totalExpense = totalExpense,
            totalSavings = totalSavings,
            netAvailable = netAvailable,
            savingsRatePercent = savingsRatePercent,
            savingsTargetAmount = savingsTargetAmount,
            dailyAverageExpense = dailyAverageExpense,
            dailySafeSpend = dailySafeSpend,
            categories = catProgress,
            transactions = periodTxs
        )
    }

    fun computeGoalsProgress(
        goals: List<SavingsGoal>,
        allTransactions: List<Transaction>,
        period: PeriodInfo
    ): List<GoalProgress> {
        val activeGoals = goals.filter { it.deletedAt == null }
        return activeGoals.map { goal ->
            val txs = allTransactions.filter {
                it.deletedAt == null && it.type == "saving" && it.goalId == goal.id
            }
            val addedTotal = txs.sumOf { it.amount }
            val savedThisPeriod = txs
                .filter { it.date >= period.startDate && it.date <= period.endDate }
                .sumOf { it.amount }
            val savedTotal = goal.initialSaved + addedTotal
            val remaining = (goal.targetAmount - savedTotal).coerceAtLeast(0L)
            val pct = if (goal.targetAmount > 0L) {
                ((savedTotal.toDouble() / goal.targetAmount.toDouble()) * 100.0).coerceAtMost(100.0)
            } else 0.0
            GoalProgress(goal, savedTotal, savedThisPeriod, remaining, pct)
        }
    }

    fun computeBillsForPeriod(
        bills: List<RecurringBill>,
        summary: PeriodSummary,
        todayIso: String
    ): List<BillPeriodStatus> {
        val start = Formatters.parseIso(summary.period.startDate) ?: LocalDate.now()
        val end = Formatters.parseIso(summary.period.endDate) ?: start.plusMonths(1)
        return bills
            .filter { it.deletedAt == null }
            .sortedBy { it.dueDay }
            .map { bill ->
                // Find due date inside period
                var due = start.withDayOfMonth(bill.dueDay.coerceIn(1, start.lengthOfMonth()))
                if (due.isBefore(start)) {
                    val nextM = start.plusMonths(1)
                    due = nextM.withDayOfMonth(bill.dueDay.coerceIn(1, nextM.lengthOfMonth()))
                }
                if (due.isAfter(end)) due = end
                val dueIso = due.toString()

                val paidTx = summary.transactions.firstOrNull { tx ->
                    tx.deletedAt == null && tx.type == "expense" && (
                        (tx.billId == bill.id && tx.billPeriodId == summary.period.id) ||
                            tx.note.equals("Bayar tagihan: ${bill.name}", ignoreCase = true)
                        )
                }
                val isPaid = paidTx != null
                val isOverdue = !isPaid && dueIso < todayIso
                BillPeriodStatus(bill, dueIso, isPaid, isOverdue, paidTx?.id)
            }
    }

    fun generateRecommendations(
        current: PeriodSummary,
        previous: PeriodSummary?,
        settings: AppSettings
    ): List<AuditRecommendation> {
        val recs = mutableListOf<AuditRecommendation>()

        // 1. Over-budget categories
        val exceeded = current.categories
            .filter { it.status == "exceeded" }
            .sortedByDescending { it.percentUsed ?: 0.0 }
        for (cat in exceeded.take(2)) {
            val overBy = abs(cat.remaining ?: 0L)
            recs.add(
                AuditRecommendation(
                    id = "over_${cat.category.id}",
                    severity = "danger",
                    title = "${cat.category.name} sudah lewat jatah",
                    message = "Pengeluaran ${cat.category.name} sudah mencapai ${Formatters.formatRupiah(cat.spent)}, melewati batas sebesar ${Formatters.formatRupiah(overBy)}.",
                    actionHint = "Rem belanja di pos ini sampai gajian berikutnya."
                )
            )
        }

        // 2. Period-over-period expense spike
        if (previous != null && previous.totalExpense > 0L && current.totalExpense > 0L) {
            val diff = current.totalExpense - previous.totalExpense
            val pctChange = (diff.toDouble() / previous.totalExpense.toDouble()) * 100.0
            if (pctChange >= 12.0) {
                recs.add(
                    AuditRecommendation(
                        id = "spike_total",
                        severity = "warning",
                        title = "Pengeluaran naik ${pctChange.toInt()}% dari periode lalu",
                        message = "Periode ini sudah keluar ${Formatters.formatRupiah(current.totalExpense)}, lebih tinggi ${Formatters.formatRupiah(diff)} dibanding periode lalu.",
                        actionHint = "Cek pos terbesar dan kurangi pengeluaran non-esensial."
                    )
                )
            } else if (pctChange <= -10.0 && !current.period.isActive) {
                recs.add(
                    AuditRecommendation(
                        id = "hemat_total",
                        severity = "positive",
                        title = "Pengeluaran turun ${abs(pctChange).toInt()}% dibanding periode lalu",
                        message = "Kamu berhasil menghemat ${Formatters.formatRupiah(abs(diff))} pada periode ini.",
                        actionHint = "Pertahankan ritme belanja seperti ini."
                    )
                )
            }
        }

        // 3. Savings rate check
        if (current.totalIncome > 0L) {
            if (current.savingsRatePercent < settings.savingsTargetPercent) {
                val shortfall = (current.savingsTargetAmount - current.totalSavings).coerceAtLeast(0L)
                recs.add(
                    AuditRecommendation(
                        id = "saving_low",
                        severity = "warning",
                        title = "Tabungan masih di bawah target ${settings.savingsTargetPercent.toInt()}%",
                        message = "Baru terkumpul ${String.format("%.1f", current.savingsRatePercent)}% (${Formatters.formatRupiah(current.totalSavings)}). Kurang ${Formatters.formatRupiah(shortfall)} lagi untuk capai target.",
                        actionHint = "Sisihkan tabungan di awal saat gajian masuk."
                    )
                )
            } else {
                recs.add(
                    AuditRecommendation(
                        id = "saving_ok",
                        severity = "positive",
                        title = "Target tabungan ${settings.savingsTargetPercent.toInt()}% tercapai",
                        message = "Kamu sudah menabung ${String.format("%.1f", current.savingsRatePercent)}% (${Formatters.formatRupiah(current.totalSavings)}) dari pemasukan periode ini.",
                        actionHint = "Sangat baik, alokasikan ke target dana darurat atau tujuan utama."
                    )
                )
            }
        }

        // 4. Almost out of budget warning
        val warning = current.categories.firstOrNull { it.status == "warning" }
        if (warning != null && recs.size < 4) {
            recs.add(
                AuditRecommendation(
                    id = "warn_${warning.category.id}",
                    severity = "info",
                    title = "Jatah ${warning.category.name} hampir habis",
                    message = "Sisa jatah tinggal ${Formatters.formatRupiah(warning.remaining ?: 0L)} (${(warning.percentUsed ?: 0.0).toInt()}% terpakai).",
                    actionHint = "Atur ritme belanja harian agar tidak jebol."
                )
            )
        }

        return recs
    }

    fun buildPeriodCsv(summary: PeriodSummary, categories: List<Category>): String {
        val catMap = categories.associateBy { it.id }
        val sb = StringBuilder()
        sb.appendLine("Tanggal,Jenis,Kategori,Nominal,Catatan")
        for (tx in summary.transactions.sortedBy { it.date }) {
            val catName = if (tx.type == "saving") "Tabungan" else (catMap[tx.categoryId]?.name ?: tx.categoryId)
            val safeNote = tx.note.replace("\"", "\"\"")
            sb.appendLine("${tx.date},${tx.type},\"$catName\",${tx.amount},\"$safeNote\"")
        }
        return sb.toString()
    }
}
