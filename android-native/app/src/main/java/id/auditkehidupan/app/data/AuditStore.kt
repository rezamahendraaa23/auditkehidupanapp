package id.auditkehidupan.app.data

import android.app.Application
import android.content.Intent
import android.net.Uri
import androidx.core.content.FileProvider
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import id.auditkehidupan.app.engine.AppJson
import id.auditkehidupan.app.engine.BudgetEngine
import id.auditkehidupan.app.engine.PaydayEngine
import id.auditkehidupan.app.engine.SyncAndUpdate
import id.auditkehidupan.app.engine.UpdateInfo
import id.auditkehidupan.app.model.AppSettings
import id.auditkehidupan.app.model.AuditRecommendation
import id.auditkehidupan.app.model.BillPeriodStatus
import id.auditkehidupan.app.model.Category
import id.auditkehidupan.app.model.DatabaseState
import id.auditkehidupan.app.model.Defaults
import id.auditkehidupan.app.model.GoalProgress
import id.auditkehidupan.app.model.Holiday
import id.auditkehidupan.app.model.PeriodSummary
import id.auditkehidupan.app.model.RecurringBill
import id.auditkehidupan.app.model.SavingsGoal
import id.auditkehidupan.app.model.Transaction
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import kotlinx.serialization.encodeToString
import java.io.File

data class ToastBanner(
    val id: Long = System.currentTimeMillis(),
    val text: String,
    val isError: Boolean = false,
    val undoTxId: String? = null
)

data class AuditUiState(
    val loading: Boolean = true,
    val db: DatabaseState = Defaults.createEmptyDatabaseState(),
    val todayIso: String = Defaults.todayIso(),
    val periods: List<PeriodSummary> = emptyList(),
    val selectedPeriodId: String = "",
    val selectedSummary: PeriodSummary? = null,
    val previousSummary: PeriodSummary? = null,
    val recommendations: List<AuditRecommendation> = emptyList(),
    val activeBills: List<BillPeriodStatus> = emptyList(),
    val goalsProgress: List<GoalProgress> = emptyList(),
    val toast: ToastBanner? = null,
    val syncing: Boolean = false,
    val updateInfo: UpdateInfo? = null,
    val updateDownloading: Boolean = false,
    val updateProgress: Int = 0
)

class AuditStore(app: Application) : AndroidViewModel(app) {
    private val dbFile = File(app.filesDir, "audit_kehidupan_db_v2.json")
    private val _ui = MutableStateFlow(AuditUiState())
    val ui: StateFlow<AuditUiState> = _ui.asStateFlow()

    init {
        viewModelScope.launch {
            val loaded = withContext(Dispatchers.IO) { readFromDisk() }
            recomputeAndEmit(loaded, preferredPeriodId = null, markLoadingDone = true)
            // Silent non-blocking update check
            val upd = SyncAndUpdate.checkGitHubUpdate()
            if (upd.hasUpdate && upd.downloadUrl != null) {
                _ui.update { it.copy(updateInfo = upd) }
            }
        }
    }

    private fun readFromDisk(): DatabaseState {
        if (!dbFile.exists()) return Defaults.createEmptyDatabaseState()
        return try {
            val raw = dbFile.readText(Charsets.UTF_8)
            val parsed = AppJson.codec.decodeFromString<DatabaseState>(raw)
            if (parsed.categories.isEmpty()) {
                parsed.copy(categories = Defaults.defaultCategories())
            } else {
                parsed
            }
        } catch (_: Exception) {
            Defaults.createEmptyDatabaseState()
        }
    }

    private fun writeToDiskAsync(state: DatabaseState) {
        viewModelScope.launch(Dispatchers.IO) {
            try {
                val tmp = File(dbFile.parentFile, "${dbFile.name}.tmp")
                tmp.writeText(AppJson.codec.encodeToString(state), Charsets.UTF_8)
                if (!tmp.renameTo(dbFile)) {
                    dbFile.writeText(tmp.readText(Charsets.UTF_8), Charsets.UTF_8)
                    tmp.delete()
                }
            } catch (_: Exception) {
                // Keep in-memory state intact
            }
        }
    }

    private fun recomputeAndEmit(
        db: DatabaseState,
        preferredPeriodId: String? = _ui.value.selectedPeriodId,
        markLoadingDone: Boolean = false
    ) {
        viewModelScope.launch(Dispatchers.Default) {
            val today = Defaults.todayIso()
            val periodInfos = PaydayEngine.computePaydayPeriods(
                db.transactions, db.categories, db.holidays, db.settings, today
            )
            val summaries = periodInfos.map { p ->
                BudgetEngine.computePeriodSummary(p, db.transactions, db.categories, db.settings, today)
            }
            val selected = summaries.firstOrNull { it.period.id == preferredPeriodId }
                ?: summaries.firstOrNull { it.period.isActive }
                ?: summaries.firstOrNull()
            val selectedIdx = summaries.indexOfFirst { it.period.id == selected?.period?.id }
            val previous = if (selectedIdx >= 0 && selectedIdx + 1 < summaries.size) {
                summaries[selectedIdx + 1]
            } else null

            val recs = if (selected != null) {
                BudgetEngine.generateRecommendations(selected, previous, db.settings)
            } else emptyList()

            val bills = if (selected != null) {
                BudgetEngine.computeBillsForPeriod(db.recurringBills, selected, today)
            } else emptyList()

            val goals = if (selected != null) {
                BudgetEngine.computeGoalsProgress(db.savingsGoals, db.transactions, selected.period)
            } else emptyList()

            _ui.update { cur ->
                cur.copy(
                    loading = if (markLoadingDone) false else cur.loading,
                    db = db,
                    todayIso = today,
                    periods = summaries,
                    selectedPeriodId = selected?.period?.id.orEmpty(),
                    selectedSummary = selected,
                    previousSummary = previous,
                    recommendations = recs,
                    activeBills = bills,
                    goalsProgress = goals
                )
            }
        }
    }

    private fun mutateDb(
        markDirty: Boolean = true,
        preferredPeriodId: String? = _ui.value.selectedPeriodId,
        transform: (DatabaseState) -> DatabaseState
    ) {
        val cur = _ui.value.db
        val next = transform(cur).let { if (markDirty) it.copy(dirtySinceSync = true) else it }
        writeToDiskAsync(next)
        recomputeAndEmit(next, preferredPeriodId = preferredPeriodId)
    }

    fun showToast(text: String, isError: Boolean = false, undoTxId: String? = null) {
        _ui.update { it.copy(toast = ToastBanner(text = text, isError = isError, undoTxId = undoTxId)) }
    }

    fun dismissToast() {
        _ui.update { it.copy(toast = null) }
    }

    fun selectPeriod(periodId: String) {
        recomputeAndEmit(_ui.value.db, preferredPeriodId = periodId)
    }

    fun updateSettings(transform: (AppSettings) -> AppSettings) {
        mutateDb { db ->
            db.copy(settings = transform(db.settings).copy(updatedAt = Defaults.nowIso()))
        }
    }

    fun toggleTheme() {
        updateSettings { it.copy(theme = if (it.theme == "dark") "light" else "dark") }
    }

    fun togglePrivacy() {
        updateSettings { it.copy(privacyHidden = !it.privacyHidden) }
    }

    fun completeOnboarding(
        payday: Int,
        policy: String,
        savingsTargetPct: Double,
        savingsBase: String
    ) {
        updateSettings {
            it.copy(
                defaultPayday = payday.coerceIn(1, 31),
                paydayHolidayPolicy = policy,
                savingsTargetPercent = savingsTargetPct.coerceIn(0.0, 90.0),
                savingsTargetBase = savingsBase,
                onboardingCompleted = true
            )
        }
    }

    // Transactions
    fun saveTransaction(
        type: String,
        amount: Long,
        date: String,
        categoryId: String,
        note: String,
        goalId: String? = null,
        existingId: String? = null
    ) {
        val now = Defaults.nowIso()
        val cleanNote = note.trim()
        mutateDb(preferredPeriodId = null) { db ->
            val list = db.transactions.toMutableList()
            if (existingId != null) {
                val idx = list.indexOfFirst { it.id == existingId }
                if (idx >= 0) {
                    list[idx] = list[idx].copy(
                        type = type, amount = amount, date = date,
                        categoryId = categoryId, goalId = goalId, note = cleanNote, updatedAt = now
                    )
                }
            } else {
                list.add(
                    Transaction(
                        id = Defaults.generateId("tx"),
                        type = type, amount = amount, date = date,
                        categoryId = categoryId, goalId = goalId, note = cleanNote,
                        createdAt = now, updatedAt = now
                    )
                )
            }
            db.copy(transactions = list)
        }
        showToast(if (existingId != null) "Transaksi diperbarui." else "Transaksi tersimpan.")
    }

    fun deleteTransaction(txId: String) {
        val now = Defaults.nowIso()
        mutateDb { db ->
            db.copy(
                transactions = db.transactions.map {
                    if (it.id == txId) it.copy(deletedAt = now, updatedAt = now) else it
                }
            )
        }
        showToast("Transaksi dihapus.", undoTxId = txId)
    }

    fun restoreTransaction(txId: String) {
        val now = Defaults.nowIso()
        mutateDb { db ->
            db.copy(
                transactions = db.transactions.map {
                    if (it.id == txId) it.copy(deletedAt = null, updatedAt = now) else it
                }
            )
        }
        showToast("Transaksi dikembalikan.")
    }

    // Categories
    fun saveCategory(cat: Category, isNew: Boolean, makeDefault: Boolean) {
        val now = Defaults.nowIso()
        mutateDb { db ->
            val list = db.categories.toMutableList()
            if (isNew) {
                list.add(cat.copy(createdAt = now, updatedAt = now))
            } else {
                val idx = list.indexOfFirst { it.id == cat.id }
                if (idx >= 0) list[idx] = cat.copy(updatedAt = now)
            }
            val nextSettings = if (makeDefault && cat.kind == "expense") {
                db.settings.copy(defaultExpenseCategoryId = cat.id, updatedAt = now)
            } else db.settings
            db.copy(categories = list, settings = nextSettings)
        }
        showToast(if (isNew) "Kategori ditambahkan." else "Kategori diperbarui.")
    }

    fun toggleCategoryActive(catId: String) {
        val now = Defaults.nowIso()
        mutateDb { db ->
            db.copy(
                categories = db.categories.map {
                    if (it.id == catId && !it.isSalaryTrigger) {
                        it.copy(deletedAt = if (it.deletedAt == null) now else null, updatedAt = now)
                    } else it
                }
            )
        }
    }

    fun moveCategoryOrder(kind: String, catId: String, direction: Int) {
        val now = Defaults.nowIso()
        mutateDb { db ->
            val active = db.categories
                .filter { it.kind == kind && it.deletedAt == null }
                .sortedBy { it.sortOrder }
                .toMutableList()
            val idx = active.indexOfFirst { it.id == catId }
            val target = idx + direction
            if (idx < 0 || target !in active.indices) return@mutateDb db
            val item = active.removeAt(idx)
            active.add(target, item)
            val orderMap = active.mapIndexed { i, c -> c.id to (i + 1) }.toMap()
            db.copy(
                categories = db.categories.map { c ->
                    val newOrder = orderMap[c.id]
                    if (newOrder != null) c.copy(sortOrder = newOrder, updatedAt = now) else c
                }
            )
        }
    }

    // Recurring Bills
    fun saveBill(bill: RecurringBill, isNew: Boolean) {
        val now = Defaults.nowIso()
        mutateDb { db ->
            val list = db.recurringBills.toMutableList()
            if (isNew) list.add(bill.copy(createdAt = now, updatedAt = now))
            else {
                val idx = list.indexOfFirst { it.id == bill.id }
                if (idx >= 0) list[idx] = bill.copy(updatedAt = now)
            }
            db.copy(recurringBills = list)
        }
        showToast("Tagihan disimpan.")
    }

    fun deleteBill(billId: String) {
        val now = Defaults.nowIso()
        mutateDb { db ->
            db.copy(
                recurringBills = db.recurringBills.map {
                    if (it.id == billId) it.copy(deletedAt = now, updatedAt = now) else it
                }
            )
        }
        showToast("Tagihan dihapus.")
    }

    fun toggleBillPaid(status: BillPeriodStatus) {
        val period = _ui.value.selectedSummary?.period ?: return
        val now = Defaults.nowIso()
        if (status.isPaid && status.paidTxId != null) {
            deleteTransaction(status.paidTxId)
            return
        }
        mutateDb { db ->
            val tx = Transaction(
                id = Defaults.generateId("tx"),
                type = "expense",
                amount = status.bill.amount,
                date = _ui.value.todayIso.coerceIn(period.startDate, period.endDate),
                categoryId = status.bill.categoryId,
                billId = status.bill.id,
                billPeriodId = period.id,
                note = "Bayar tagihan: ${status.bill.name}",
                createdAt = now,
                updatedAt = now
            )
            db.copy(transactions = db.transactions + tx)
        }
        showToast("${status.bill.name} ditandai lunas.")
    }

    // Savings Goals
    fun saveGoal(goal: SavingsGoal, isNew: Boolean) {
        val now = Defaults.nowIso()
        mutateDb { db ->
            val list = db.savingsGoals.toMutableList()
            if (isNew) list.add(goal.copy(createdAt = now, updatedAt = now))
            else {
                val idx = list.indexOfFirst { it.id == goal.id }
                if (idx >= 0) list[idx] = goal.copy(updatedAt = now)
            }
            db.copy(savingsGoals = list)
        }
        showToast("Target tabungan disimpan.")
    }

    fun deleteGoal(goalId: String) {
        val now = Defaults.nowIso()
        mutateDb { db ->
            db.copy(
                savingsGoals = db.savingsGoals.map {
                    if (it.id == goalId) it.copy(deletedAt = now, updatedAt = now) else it
                }
            )
        }
        showToast("Target tabungan dihapus.")
    }

    // Holidays
    fun addHoliday(date: String, name: String) {
        mutateDb { db ->
            val filtered = db.holidays.filterNot { it.date == date }
            db.copy(holidays = (filtered + Holiday(date, name.trim(), "custom")).sortedBy { it.date })
        }
        showToast("Hari libur ditambahkan.")
    }

    fun removeHoliday(date: String) {
        mutateDb { db -> db.copy(holidays = db.holidays.filterNot { it.date == date }) }
    }

    fun syncHolidaysFromApi(year: Int) {
        val key = _ui.value.db.settings.holidayApiKey
        viewModelScope.launch {
            _ui.update { it.copy(syncing = true) }
            val (res, list) = SyncAndUpdate.fetchIndonesiaHolidays(key, year)
            _ui.update { it.copy(syncing = false) }
            if (res.ok && list.isNotEmpty()) {
                mutateDb { db ->
                    val merged = (db.holidays + list).associateBy { it.date }.values.sortedBy { it.date }
                    db.copy(
                        holidays = merged,
                        settings = db.settings.copy(lastHolidaySyncYear = year, updatedAt = Defaults.nowIso())
                    )
                }
            }
            showToast(res.message, isError = !res.ok)
        }
    }

    // Google Sheet Sync
    fun pushBackupToSheet() {
        val db = _ui.value.db
        viewModelScope.launch {
            _ui.update { it.copy(syncing = true) }
            val res = SyncAndUpdate.pushToAppsScript(db.settings.syncEndpointUrl, db.settings.syncKey, db)
            _ui.update { it.copy(syncing = false) }
            if (res.ok) {
                mutateDb(markDirty = false) { cur ->
                    cur.copy(
                        dirtySinceSync = false,
                        settings = cur.settings.copy(lastSyncedAt = Defaults.nowIso())
                    )
                }
            }
            showToast(res.message, isError = !res.ok)
        }
    }

    fun pullBackupFromSheet() {
        val db = _ui.value.db
        viewModelScope.launch {
            _ui.update { it.copy(syncing = true) }
            val (res, payload) = SyncAndUpdate.pullFromAppsScript(db.settings.syncEndpointUrl, db.settings.syncKey)
            _ui.update { it.copy(syncing = false) }
            if (res.ok && payload != null) {
                val merged = SyncAndUpdate.mergeRemoteIntoLocal(db, payload)
                writeToDiskAsync(merged)
                recomputeAndEmit(merged, preferredPeriodId = null)
            }
            showToast(res.message, isError = !res.ok)
        }
    }

    // Local JSON Export / Import (100% compatible with v1.x & migrasi-audit-kehidupan-reza.json)
    fun exportJsonToUri(uri: Uri) {
        val db = _ui.value.db
        viewModelScope.launch(Dispatchers.IO) {
            try {
                val jsonText = AppJson.codec.encodeToString(db)
                getApplication<Application>().contentResolver.openOutputStream(uri)?.use { out ->
                    out.write(jsonText.toByteArray(Charsets.UTF_8))
                }
                withContext(Dispatchers.Main) {
                    showToast("Cadangan JSON berhasil disimpan.")
                }
            } catch (e: Exception) {
                withContext(Dispatchers.Main) {
                    showToast("Gagal ekspor JSON: ${e.message}", isError = true)
                }
            }
        }
    }

    fun importJsonFromUri(uri: Uri) {
        viewModelScope.launch(Dispatchers.IO) {
            try {
                val raw = getApplication<Application>().contentResolver.openInputStream(uri)
                    ?.bufferedReader()?.readText()
                    ?: throw IllegalStateException("File kosong")
                val imported = AppJson.codec.decodeFromString<DatabaseState>(raw)
                val merged = imported.copy(
                    settings = imported.settings.copy(
                        onboardingCompleted = true,
                        updatedAt = Defaults.nowIso()
                    ),
                    categories = if (imported.categories.isEmpty()) Defaults.defaultCategories() else imported.categories,
                    holidays = if (imported.holidays.isEmpty()) Defaults.defaultHolidays() else imported.holidays
                )
                writeToDiskAsync(merged)
                recomputeAndEmit(merged, preferredPeriodId = null)
                withContext(Dispatchers.Main) {
                    showToast("Berhasil impor ${merged.transactions.count { it.deletedAt == null }} transaksi!")
                }
            } catch (e: Exception) {
                withContext(Dispatchers.Main) {
                    showToast("Format JSON tidak valid: ${e.message}", isError = true)
                }
            }
        }
    }

    fun shareCurrentPeriodCsv() {
        val summary = _ui.value.selectedSummary ?: return
        val csv = BudgetEngine.buildPeriodCsv(summary, _ui.value.db.categories)
        viewModelScope.launch(Dispatchers.IO) {
            try {
                val app = getApplication<Application>()
                val file = File(app.filesDir, "audit-kehidupan-${summary.period.startDate}.csv")
                file.writeText(csv, Charsets.UTF_8)
                val uri = FileProvider.getUriForFile(app, "${app.packageName}.fileprovider", file)
                val intent = Intent(Intent.ACTION_SEND).apply {
                    type = "text/csv"
                    putExtra(Intent.EXTRA_STREAM, uri)
                    addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_ACTIVITY_NEW_TASK)
                }
                withContext(Dispatchers.Main) {
                    app.startActivity(Intent.createChooser(intent, "Bagikan CSV Periode").addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
                }
            } catch (e: Exception) {
                withContext(Dispatchers.Main) {
                    showToast("Gagal membuat CSV: ${e.message}", isError = true)
                }
            }
        }
    }

    // GitHub Releases Auto-Update
    fun checkForUpdateManual() {
        viewModelScope.launch {
            val info = SyncAndUpdate.checkGitHubUpdate()
            _ui.update { it.copy(updateInfo = info) }
            showToast(info.message, isError = !info.hasUpdate && info.message.startsWith("Gagal"))
        }
    }

    fun installAvailableUpdate() {
        val info = _ui.value.updateInfo ?: return
        val url = info.downloadUrl ?: return
        if (_ui.value.updateDownloading) return
        viewModelScope.launch {
            _ui.update { it.copy(updateDownloading = true, updateProgress = 0) }
            val res = SyncAndUpdate.downloadAndInstallApk(
                context = getApplication(),
                downloadUrl = url,
                version = info.latestVersion,
                onProgress = { pct -> _ui.update { it.copy(updateProgress = pct) } }
            )
            _ui.update { it.copy(updateDownloading = false) }
            showToast(res.message, isError = !res.ok)
        }
    }

    fun dismissUpdateBanner() {
        _ui.update { it.copy(updateInfo = null) }
    }
}
