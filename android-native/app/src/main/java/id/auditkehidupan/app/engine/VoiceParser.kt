package id.auditkehidupan.app.engine

import id.auditkehidupan.app.model.Category
import kotlin.math.roundToLong

data class ParsedVoiceResult(
    val amount: Long,
    val type: String, // "expense" | "income" | "saving"
    val categoryId: String?,
    val note: String
)

object VoiceParser {
    private val AMOUNT_REGEX = Regex(
        """(?:rp\.?\s*)?(\d+(?:[.,]\d+)?)\s*(jt|juta|rb|ribu|k)?\b""",
        RegexOption.IGNORE_CASE
    )

    fun parse(
        rawText: String,
        categories: List<Category>,
        defaultExpenseCategoryId: String
    ): ParsedVoiceResult {
        val clean = rawText.trim()
        val lower = clean.lowercase()

        var amount = 0L
        var note = clean

        val match = AMOUNT_REGEX.findAll(clean).lastOrNull()
        if (match != null) {
            val numStr = match.groupValues[1]
            val unit = match.groupValues[2].lowercase()
            val parsed = when (unit) {
                "jt", "juta" -> {
                    val d = numStr.replace(",", ".").toDoubleOrNull() ?: 0.0
                    (d * 1_000_000.0).roundToLong()
                }
                "rb", "ribu", "k" -> {
                    val d = numStr.replace(",", ".").toDoubleOrNull() ?: 0.0
                    (d * 1_000.0).roundToLong()
                }
                else -> {
                    numStr.replace(".", "").replace(",", "").toLongOrNull() ?: 0L
                }
            }
            if (parsed > 0L) {
                amount = parsed
                note = clean.removeRange(match.range).replace(Regex("""\s+"""), " ").trim()
            }
        }

        // Determine transaction type & best category by keyword
        val isSaving = listOf("nabung", "tabung", "tabungan", "setor tabungan").any { lower.contains(it) }
        if (isSaving) {
            return ParsedVoiceResult(amount, "saving", "sav_tabungan", note.ifBlank { "Setor tabungan" })
        }

        val activeCats = categories.filter { it.deletedAt == null }
        var matchedCat: Category? = null
        var bestScore = 0

        for (cat in activeCats) {
            val catNameLower = cat.name.lowercase()
            if (lower.contains(catNameLower) && catNameLower.length > bestScore) {
                matchedCat = cat
                bestScore = catNameLower.length
            }
            for (kw in cat.keywords) {
                val kwLower = kw.trim().lowercase()
                if (kwLower.isNotEmpty() && lower.contains(kwLower) && kwLower.length > bestScore) {
                    matchedCat = cat
                    bestScore = kwLower.length
                }
            }
        }

        val type = matchedCat?.kind ?: "expense"
        val catId = matchedCat?.id ?: defaultExpenseCategoryId
        val finalNote = note.replaceFirstChar { it.uppercase() }.ifBlank { matchedCat?.name ?: "Transaksi" }

        return ParsedVoiceResult(amount, type, catId, finalNote)
    }
}
