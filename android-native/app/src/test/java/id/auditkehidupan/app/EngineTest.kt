package id.auditkehidupan.app

import id.auditkehidupan.app.engine.AppJson
import id.auditkehidupan.app.engine.BudgetEngine
import id.auditkehidupan.app.engine.PaydayEngine
import id.auditkehidupan.app.engine.VoiceParser
import id.auditkehidupan.app.model.DatabaseState
import id.auditkehidupan.app.model.Defaults
import id.auditkehidupan.app.model.Holiday
import id.auditkehidupan.app.model.Transaction
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class EngineTest {
    @Test
    fun paydayShiftsToPreviousWorkdayOnWeekendOrHoliday() {
        // 2026-06-28 is a Sunday -> should shift back to Friday 2026-06-26
        val resolved = PaydayEngine.resolvePaydayForMonth(2026, 6, 28, "previous_workday", emptySet())
        assertEquals("2026-06-26", resolved.toString())

        // If 2026-06-26 is also a holiday -> shifts back to Thursday 2026-06-25
        val resolvedHol = PaydayEngine.resolvePaydayForMonth(2026, 6, 28, "previous_workday", setOf("2026-06-26"))
        assertEquals("2026-06-25", resolvedHol.toString())
    }

    @Test
    fun salaryTransactionStartsNewPeriodAndComputesBudgets() {
        val db = Defaults.createEmptyDatabaseState()
        val txs = listOf(
            Transaction(id = "t1", type = "income", amount = 10_000_000L, date = "2026-11-27", categoryId = "inc_gaji", note = "Gaji Nov"),
            Transaction(id = "t2", type = "expense", amount = 50_000L, date = "2026-12-13", categoryId = "cat_konsumsi", note = "Makan siang"),
            Transaction(id = "t3", type = "saving", amount = 2_000_000L, date = "2026-11-28", categoryId = "sav_tabungan", note = "Tabung")
        )
        val periods = PaydayEngine.computePaydayPeriods(txs, db.categories, db.holidays, db.settings, "2026-12-13")
        assertEquals(1, periods.size)
        assertEquals("2026-11-27", periods[0].startDate)

        val summary = BudgetEngine.computePeriodSummary(periods[0], txs, db.categories, db.settings, "2026-12-13")
        assertEquals(10_000_000L, summary.totalIncome)
        assertEquals(50_000L, summary.totalExpense)
        assertEquals(2_000_000L, summary.totalSavings)
        assertEquals(7_950_000L, summary.netAvailable)
        val sedekah = summary.categories.first { it.category.id == "cat_sedekah" }
        assertEquals(250_000L, sedekah.limit) // 2.5% of 10jt
    }

    @Test
    fun voiceParserExtractsAmountAndCategory() {
        val cats = Defaults.defaultCategories()
        val parsed = VoiceParser.parse("parkir 2rb", cats, "cat_konsumsi")
        assertEquals(2_000L, parsed.amount)
        assertEquals("cat_transport", parsed.categoryId)
        assertEquals("expense", parsed.type)
    }

    @Test
    fun jsonCodecDecodesLegacyV1BackupCleanly() {
        val sampleV1 = """
            {
              "schemaVersion": 2,
              "settings": { "defaultPayday": 28, "onboardingCompleted": true, "unknownLegacyField": 123 },
              "categories": [],
              "transactions": [
                { "id": "tx_1", "type": "expense", "amount": 25000, "date": "2026-12-10", "categoryId": "cat_konsumsi", "note": "Kopi" }
              ],
              "splitBills": [{ "id": "ignored_sb" }]
            }
        """.trimIndent()
        val decoded = AppJson.codec.decodeFromString<DatabaseState>(sampleV1)
        assertEquals(1, decoded.transactions.size)
        assertEquals(25_000L, decoded.transactions[0].amount)
        assertTrue(decoded.settings.onboardingCompleted)
    }
}
