package id.auditkehidupan.app.engine

import java.text.NumberFormat
import java.time.LocalDate
import java.time.format.DateTimeFormatter
import java.util.Locale
import kotlin.math.abs
import kotlin.math.roundToLong

object Formatters {
    private val ID_LOCALE = Locale("id", "ID")
    private val NUMBER_FMT: NumberFormat
        get() = NumberFormat.getIntegerInstance(ID_LOCALE)

    private val SHORT_MONTHS = arrayOf(
        "Jan", "Feb", "Mar", "Apr", "Mei", "Jun",
        "Jul", "Agu", "Sep", "Okt", "Nov", "Des"
    )
    private val FULL_MONTHS = arrayOf(
        "Januari", "Februari", "Maret", "April", "Mei", "Juni",
        "Juli", "Agustus", "September", "Oktober", "November", "Desember"
    )
    private val SHORT_DAYS = arrayOf("Sen", "Sel", "Rab", "Kam", "Jum", "Sab", "Min")

    fun formatRupiah(amount: Long, compact: Boolean = false): String {
        val neg = amount < 0
        val v = abs(amount)
        val sign = if (neg) "-" else ""
        if (compact) {
            return when {
                v >= 1_000_000_000L -> "${sign}Rp${String.format(ID_LOCALE, "%.1f", v / 1_000_000_000.0).replace(",0", "")}M"
                v >= 1_000_000L -> "${sign}Rp${String.format(ID_LOCALE, "%.1f", v / 1_000_000.0).replace(",0", "")}jt"
                v >= 10_000L -> "${sign}Rp${(v / 1000.0).roundToLong()}rb"
                else -> "${sign}Rp${NUMBER_FMT.format(v)}"
            }
        }
        return "${sign}Rp${NUMBER_FMT.format(v)}"
    }

    fun formatNumberOnly(amount: Long): String = NUMBER_FMT.format(abs(amount))

    fun parseIso(iso: String): LocalDate? = try {
        LocalDate.parse(iso.take(10), DateTimeFormatter.ISO_LOCAL_DATE)
    } catch (_: Exception) {
        null
    }

    fun formatShortDate(iso: String): String {
        val d = parseIso(iso) ?: return iso
        return "${d.dayOfMonth} ${SHORT_MONTHS[d.monthValue - 1]}"
    }

    fun formatMediumDate(iso: String): String {
        val d = parseIso(iso) ?: return iso
        return "${d.dayOfMonth} ${SHORT_MONTHS[d.monthValue - 1]} ${d.year}"
    }

    fun formatMonthYear(year: Int, month1to12: Int): String {
        val m = (month1to12 - 1).coerceIn(0, 11)
        return "${FULL_MONTHS[m]} $year"
    }

    fun formatDayGroupLabel(iso: String, todayIso: String): String {
        val d = parseIso(iso) ?: return iso
        val today = parseIso(todayIso) ?: LocalDate.now()
        if (d == today) return "Hari ini · ${formatShortDate(iso)}"
        if (d == today.minusDays(1)) return "Kemarin · ${formatShortDate(iso)}"
        val dow = SHORT_DAYS[(d.dayOfWeek.value - 1).coerceIn(0, 6)]
        return "$dow, ${d.dayOfMonth} ${SHORT_MONTHS[d.monthValue - 1]} ${d.year}"
    }
}
