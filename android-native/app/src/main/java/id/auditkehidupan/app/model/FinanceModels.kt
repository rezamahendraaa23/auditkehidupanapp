package id.auditkehidupan.app.model

import kotlinx.serialization.Serializable

@Serializable
data class AppSettings(
    val defaultPayday: Int = 28,
    val paydayHolidayPolicy: String = "previous_workday", // "previous_workday" | "next_workday" | "none"
    val defaultExpenseCategoryId: String = "cat_konsumsi",
    val savingsTargetPercent: Double = 20.0,
    val savingsTargetBase: String = "all_income", // "salary_only" | "all_income"
    val theme: String = "dark", // "dark" | "light"
    val privacyHidden: Boolean = false,
    val onboardingCompleted: Boolean = false,
    val backupPreference: String = "google_sheet",
    val isSampleMode: Boolean = false,
    val syncEndpointUrl: String = "",
    val syncKey: String = "",
    val autoSyncEnabled: Boolean = false,
    val lastSyncedAt: String? = null,
    val holidayApiKey: String = "",
    val lastHolidaySyncYear: Int? = null,
    val quickNotes: List<String> = listOf(
        "Makan siang", "Kopi", "Sarapan", "Bensin", "Parkir", "Belanja harian"
    ),
    val homeDeckCards: List<String> = listOf("savings", "bills", "top_expense"),
    val updatedAt: String = ""
)

@Serializable
data class Category(
    val id: String,
    val kind: String = "expense", // "expense" | "income"
    val name: String,
    val icon: String = "other",
    val customIconDataUrl: String? = null,
    val color: String = "#2B2E38",
    val budgetType: String = "unlimited", // "percentage" | "fixed" | "unlimited"
    val budgetValue: Double = 0.0,
    val percentageBase: String = "all_income", // "salary_only" | "all_income"
    val showDailyAllowance: Boolean = false,
    val isSalaryTrigger: Boolean = false,
    val keywords: List<String> = emptyList(),
    val sortOrder: Int = 1,
    val createdAt: String = "",
    val updatedAt: String = "",
    val deletedAt: String? = null
)

@Serializable
data class Transaction(
    val id: String,
    val type: String = "expense", // "income" | "expense" | "saving"
    val amount: Long,
    val date: String, // YYYY-MM-DD
    val categoryId: String,
    val goalId: String? = null,
    val billId: String? = null,
    val billPeriodId: String? = null,
    val note: String = "",
    val createdAt: String = "",
    val updatedAt: String = "",
    val deletedAt: String? = null
)

@Serializable
data class SavingsGoal(
    val id: String,
    val name: String,
    val targetAmount: Long,
    val initialSaved: Long = 0L,
    val targetDate: String? = null,
    val color: String = "#157A4C",
    val icon: String = "shield",
    val createdAt: String = "",
    val updatedAt: String = "",
    val deletedAt: String? = null
)

@Serializable
data class RecurringBill(
    val id: String,
    val name: String,
    val amount: Long,
    val dueDay: Int = 1,
    val categoryId: String = "cat_tagihan",
    val color: String = "#1958B8",
    val icon: String = "bill",
    val customLogoDataUrl: String? = null,
    val createdAt: String = "",
    val updatedAt: String = "",
    val deletedAt: String? = null
)

@Serializable
data class Holiday(
    val date: String, // YYYY-MM-DD
    val name: String,
    val source: String = "bundled" // "bundled" | "custom" | "api"
)

@Serializable
data class DatabaseState(
    val schemaVersion: Int = 2,
    val settings: AppSettings = AppSettings(),
    val categories: List<Category> = emptyList(),
    val transactions: List<Transaction> = emptyList(),
    val savingsGoals: List<SavingsGoal> = emptyList(),
    val recurringBills: List<RecurringBill> = emptyList(),
    val holidays: List<Holiday> = emptyList(),
    val dirtySinceSync: Boolean = false
)

@Serializable
data class SyncPayload(
    val schemaVersion: Int = 2,
    val syncedAt: String,
    val appVersion: String = "2.0.0",
    val settings: AppSettings,
    val categories: List<Category>,
    val transactions: List<Transaction>,
    val savingsGoals: List<SavingsGoal>,
    val recurringBills: List<RecurringBill>,
    val holidays: List<Holiday>
)

// Computed domain models (in-memory, fast immutable data classes)
data class PeriodInfo(
    val id: String,
    val label: String,
    val startDate: String,
    val endDate: String,
    val isSalaryAnchored: Boolean,
    val salaryTransactionId: String?,
    val isActive: Boolean,
    val totalDays: Int,
    val elapsedDays: Int,
    val remainingDays: Int
)

data class CategoryBudgetProgress(
    val category: Category,
    val spent: Long,
    val limit: Long?,
    val remaining: Long?,
    val percentUsed: Double?,
    val status: String, // "safe" | "warning" | "exceeded" | "unlimited"
    val transactionCount: Int,
    val spentToday: Long,
    val dailyBudgetLimit: Long?,
    val dailyBudgetRemaining: Long?
)

data class PeriodSummary(
    val period: PeriodInfo,
    val salaryIncome: Long,
    val otherIncome: Long,
    val totalIncome: Long,
    val totalExpense: Long,
    val totalSavings: Long,
    val netAvailable: Long,
    val savingsRatePercent: Double,
    val savingsTargetAmount: Long,
    val dailyAverageExpense: Long,
    val dailySafeSpend: Long,
    val categories: List<CategoryBudgetProgress>,
    val transactions: List<Transaction>
)

data class AuditRecommendation(
    val id: String,
    val severity: String, // "danger" | "warning" | "info" | "positive"
    val title: String,
    val message: String,
    val actionHint: String
)

data class GoalProgress(
    val goal: SavingsGoal,
    val savedTotal: Long,
    val savedThisPeriod: Long,
    val remaining: Long,
    val percent: Double
)

data class BillPeriodStatus(
    val bill: RecurringBill,
    val dueDateIso: String,
    val isPaid: Boolean,
    val isOverdue: Boolean,
    val paidTxId: String?
)
