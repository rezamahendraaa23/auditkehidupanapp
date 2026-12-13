package id.auditkehidupan.app.model

import java.time.Instant
import java.time.LocalDate
import java.time.format.DateTimeFormatter

object Defaults {
    val PASS_COLORS = listOf(
        "#B34B1D", // Terracotta
        "#157A4C", // Emerald
        "#1958B8", // Cobalt
        "#8F2D5E", // Plum
        "#0F6E7A", // Teal
        "#B82535", // Crimson
        "#2B2E38"  // Slate
    )

    val DEFAULT_HOME_DECK_CARDS = listOf("savings", "bills", "top_expense")

    fun nowIso(): String = Instant.now().toString()
    fun todayIso(): String = LocalDate.now().format(DateTimeFormatter.ISO_LOCAL_DATE)

    fun defaultCategories(now: String = nowIso()): List<Category> = listOf(
        Category(
            id = "inc_gaji", kind = "income", name = "Gaji", icon = "salary", color = "#157A4C",
            budgetType = "unlimited", isSalaryTrigger = true,
            keywords = listOf("gaji", "gajian", "salary", "payroll"), sortOrder = 1,
            createdAt = now, updatedAt = now
        ),
        Category(
            id = "inc_bonus", kind = "income", name = "Bonus & THR", icon = "bonus", color = "#1958B8",
            keywords = listOf("bonus", "thr", "insentif"), sortOrder = 2,
            createdAt = now, updatedAt = now
        ),
        Category(
            id = "inc_sampingan", kind = "income", name = "Sampingan", icon = "freelance", color = "#0F6E7A",
            keywords = listOf("freelance", "sampingan", "project", "jualan"), sortOrder = 3,
            createdAt = now, updatedAt = now
        ),
        Category(
            id = "inc_lainnya", kind = "income", name = "Pemasukan Lain", icon = "other", color = "#2B2E38",
            keywords = listOf("refund", "cashback", "hadiah"), sortOrder = 4,
            createdAt = now, updatedAt = now
        ),
        Category(
            id = "cat_konsumsi", kind = "expense", name = "Konsumsi", icon = "food", color = "#B34B1D",
            budgetType = "fixed", budgetValue = 1500000.0, showDailyAllowance = true,
            keywords = listOf("makan", "sarapan", "makan siang", "makan malam", "nasi", "kopi", "warteg", "gofood", "grabfood"),
            sortOrder = 1, createdAt = now, updatedAt = now
        ),
        Category(
            id = "cat_sedekah", kind = "expense", name = "Sedekah", icon = "charity", color = "#157A4C",
            budgetType = "percentage", budgetValue = 2.5, percentageBase = "all_income",
            keywords = listOf("sedekah", "infaq", "zakat", "donasi", "amal"), sortOrder = 2,
            createdAt = now, updatedAt = now
        ),
        Category(
            id = "cat_jajan", kind = "expense", name = "Uang Jajan", icon = "snack", color = "#8F2D5E",
            budgetType = "percentage", budgetValue = 5.0, percentageBase = "all_income",
            keywords = listOf("jajan", "snack", "cemilan", "boba", "es krim", "nonton", "bioskop"),
            sortOrder = 3, createdAt = now, updatedAt = now
        ),
        Category(
            id = "cat_tagihan", kind = "expense", name = "Tagihan & Utilitas", icon = "bill", color = "#1958B8",
            budgetType = "unlimited",
            keywords = listOf("listrik", "pln", "wifi", "internet", "pulsa", "kuota", "kos", "sewa", "bpjs"),
            sortOrder = 4, createdAt = now, updatedAt = now
        ),
        Category(
            id = "cat_transport", kind = "expense", name = "Transportasi", icon = "transport", color = "#0F6E7A",
            budgetType = "fixed", budgetValue = 500000.0,
            keywords = listOf("parkir", "bensin", "pertalite", "pertamax", "ojol", "gojek", "grab", "tol", "kereta", "mrt"),
            sortOrder = 5, createdAt = now, updatedAt = now
        ),
        Category(
            id = "cat_kesehatan", kind = "expense", name = "Kesehatan", icon = "health", color = "#B82535",
            budgetType = "unlimited",
            keywords = listOf("obat", "apotek", "dokter", "vitamin", "klinik"), sortOrder = 6,
            createdAt = now, updatedAt = now
        ),
        Category(
            id = "cat_lainnya", kind = "expense", name = "Lainnya", icon = "other", color = "#2B2E38",
            budgetType = "unlimited",
            keywords = listOf("lainnya", "belanja", "laundry"), sortOrder = 7,
            createdAt = now, updatedAt = now
        )
    )

    fun defaultHolidays(): List<Holiday> = listOf(
        Holiday("2025-01-01", "Tahun Baru Masehi"),
        Holiday("2025-01-27", "Isra Miraj"),
        Holiday("2025-01-29", "Tahun Baru Imlek"),
        Holiday("2025-03-29", "Hari Suci Nyepi"),
        Holiday("2025-03-31", "Idul Fitri 1446 H"),
        Holiday("2025-04-01", "Idul Fitri 1446 H"),
        Holiday("2025-04-18", "Wafat Isa Almasih"),
        Holiday("2025-05-01", "Hari Buruh"),
        Holiday("2025-05-12", "Hari Raya Waisak"),
        Holiday("2025-05-29", "Kenaikan Isa Almasih"),
        Holiday("2025-06-01", "Hari Lahir Pancasila"),
        Holiday("2025-06-06", "Idul Adha 1446 H"),
        Holiday("2025-06-27", "Tahun Baru Islam"),
        Holiday("2025-08-17", "Hari Kemerdekaan RI"),
        Holiday("2025-09-05", "Maulid Nabi Muhammad SAW"),
        Holiday("2025-12-25", "Hari Raya Natal"),
        Holiday("2026-01-01", "Tahun Baru Masehi"),
        Holiday("2026-01-16", "Isra Miraj"),
        Holiday("2026-02-17", "Tahun Baru Imlek"),
        Holiday("2026-03-19", "Hari Suci Nyepi"),
        Holiday("2026-03-20", "Idul Fitri 1447 H"),
        Holiday("2026-03-21", "Idul Fitri 1447 H"),
        Holiday("2026-04-03", "Wafat Isa Almasih"),
        Holiday("2026-05-01", "Hari Buruh"),
        Holiday("2026-05-14", "Kenaikan Isa Almasih"),
        Holiday("2026-05-27", "Idul Adha 1447 H"),
        Holiday("2026-05-31", "Hari Raya Waisak"),
        Holiday("2026-06-01", "Hari Lahir Pancasila"),
        Holiday("2026-06-16", "Tahun Baru Islam"),
        Holiday("2026-08-17", "Hari Kemerdekaan RI"),
        Holiday("2026-08-25", "Maulid Nabi Muhammad SAW"),
        Holiday("2026-12-25", "Hari Raya Natal")
    )

    fun createEmptyDatabaseState(): DatabaseState {
        val now = nowIso()
        return DatabaseState(
            schemaVersion = 2,
            settings = AppSettings(updatedAt = now),
            categories = defaultCategories(now),
            transactions = emptyList(),
            savingsGoals = emptyList(),
            recurringBills = emptyList(),
            holidays = defaultHolidays(),
            dirtySinceSync = false
        )
    }

    fun generateId(prefix: String): String {
        val ts = System.currentTimeMillis().toString(36)
        val rand = ((Math.random() * 1_000_000).toInt()).toString(36).padStart(4, '0')
        return "${prefix}_${ts}_${rand}"
    }
}
