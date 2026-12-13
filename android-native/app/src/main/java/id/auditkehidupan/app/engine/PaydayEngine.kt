package id.auditkehidupan.app.engine

import id.auditkehidupan.app.model.AppSettings
import id.auditkehidupan.app.model.Category
import id.auditkehidupan.app.model.Holiday
import id.auditkehidupan.app.model.PeriodInfo
import id.auditkehidupan.app.model.Transaction
import java.time.DayOfWeek
import java.time.LocalDate
import java.time.temporal.ChronoUnit

object PaydayEngine {
    fun resolvePaydayForMonth(
        year: Int,
        month1to12: Int,
        defaultPayday: Int,
        policy: String,
        holidaySet: Set<String>
    ): LocalDate {
        val first = LocalDate.of(year, month1to12, 1)
        val clampedDay = defaultPayday.coerceIn(1, first.lengthOfMonth())
        var date = LocalDate.of(year, month1to12, clampedDay)
        if (policy == "none") return date

        val step = if (policy == "next_workday") 1L else -1L
        var guard = 0
        while (guard < 14) {
            val isWeekend = date.dayOfWeek == DayOfWeek.SATURDAY || date.dayOfWeek == DayOfWeek.SUNDAY
            val isHoliday = holidaySet.contains(date.toString())
            if (!isWeekend && !isHoliday) break
            date = date.plusDays(step)
            guard += 1
        }
        return date
    }

    private fun nextDefaultPaydayAfter(
        afterDate: LocalDate,
        defaultPayday: Int,
        policy: String,
        holidaySet: Set<String>
    ): LocalDate {
        val candidates = listOf(
            resolvePaydayForMonth(afterDate.year, afterDate.monthValue, defaultPayday, policy, holidaySet),
            afterDate.plusMonths(1).let {
                resolvePaydayForMonth(it.year, it.monthValue, defaultPayday, policy, holidaySet)
            },
            afterDate.plusMonths(2).let {
                resolvePaydayForMonth(it.year, it.monthValue, defaultPayday, policy, holidaySet)
            }
        )
        return candidates.firstOrNull { it.isAfter(afterDate.plusDays(5)) } ?: afterDate.plusMonths(1)
    }

    private fun prevOrEqualDefaultPayday(
        refDate: LocalDate,
        defaultPayday: Int,
        policy: String,
        holidaySet: Set<String>
    ): LocalDate {
        val cur = resolvePaydayForMonth(refDate.year, refDate.monthValue, defaultPayday, policy, holidaySet)
        if (!cur.isAfter(refDate)) return cur
        val prevMonth = refDate.minusMonths(1)
        return resolvePaydayForMonth(prevMonth.year, prevMonth.monthValue, defaultPayday, policy, holidaySet)
    }

    fun computePaydayPeriods(
        transactions: List<Transaction>,
        categories: List<Category>,
        holidays: List<Holiday>,
        settings: AppSettings,
        todayIso: String
    ): List<PeriodInfo> {
        val today = Formatters.parseIso(todayIso) ?: LocalDate.now()
        val holidaySet = holidays.map { it.date }.toSet()
        val salaryCategoryIds = categories
            .filter { it.kind == "income" && it.isSalaryTrigger && it.deletedAt == null }
            .map { it.id }
            .toSet()

        val activeTxs = transactions.filter { it.deletedAt == null }
        val salaryTxs = activeTxs
            .filter { it.type == "income" && salaryCategoryIds.contains(it.categoryId) }
            .sortedWith(compareBy<Transaction> { it.date }.thenBy { it.createdAt })

        // Deduplicate multiple salary records on the same date into one period start
        val distinctSalaryStarts = mutableListOf<Transaction>()
        for (tx in salaryTxs) {
            if (distinctSalaryStarts.none { it.date == tx.date }) {
                distinctSalaryStarts.add(tx)
            }
        }

        val periods = mutableListOf<PeriodInfo>()

        if (distinctSalaryStarts.isEmpty()) {
            val start = prevOrEqualDefaultPayday(
                today, settings.defaultPayday, settings.paydayHolidayPolicy, holidaySet
            )
            val nextPayday = nextDefaultPaydayAfter(
                start, settings.defaultPayday, settings.paydayHolidayPolicy, holidaySet
            )
            val end = nextPayday.minusDays(1)
            periods.add(buildPeriodInfo("p_${start}", start, end, false, null, today))
            return periods
        }

        for (i in distinctSalaryStarts.indices) {
            val tx = distinctSalaryStarts[i]
            val start = Formatters.parseIso(tx.date) ?: continue
            val end = if (i + 1 < distinctSalaryStarts.size) {
                val nextStart = Formatters.parseIso(distinctSalaryStarts[i + 1].date)
                nextStart?.minusDays(1) ?: start.plusMonths(1).minusDays(1)
            } else {
                val nextPayday = nextDefaultPaydayAfter(
                    start, settings.defaultPayday, settings.paydayHolidayPolicy, holidaySet
                )
                val projectedEnd = nextPayday.minusDays(1)
                if (today.isAfter(projectedEnd)) today else projectedEnd
            }
            val safeEnd = if (end.isBefore(start)) start else end
            periods.add(buildPeriodInfo("p_${tx.date}", start, safeEnd, true, tx.id, today))
        }

        // Most recent period first
        return periods.reversed()
    }

    private fun buildPeriodInfo(
        id: String,
        start: LocalDate,
        end: LocalDate,
        isSalaryAnchored: Boolean,
        salaryTxId: String?,
        today: LocalDate
    ): PeriodInfo {
        val totalDays = (ChronoUnit.DAYS.between(start, end) + 1).toInt().coerceAtLeast(1)
        val isActive = !today.isBefore(start) && !today.isAfter(end)
        val elapsedDays = when {
            today.isBefore(start) -> 0
            today.isAfter(end) -> totalDays
            else -> (ChronoUnit.DAYS.between(start, today) + 1).toInt().coerceAtLeast(1)
        }
        val remainingDays = (totalDays - elapsedDays).coerceAtLeast(0)
        val label = "${Formatters.formatShortDate(start.toString())} - ${Formatters.formatShortDate(end.toString())}"

        return PeriodInfo(
            id = id,
            label = label,
            startDate = start.toString(),
            endDate = end.toString(),
            isSalaryAnchored = isSalaryAnchored,
            salaryTransactionId = salaryTxId,
            isActive = isActive,
            totalDays = totalDays,
            elapsedDays = elapsedDays,
            remainingDays = remainingDays
        )
    }
}
