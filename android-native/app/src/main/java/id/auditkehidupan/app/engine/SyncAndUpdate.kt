package id.auditkehidupan.app.engine

import android.content.Context
import android.content.Intent
import androidx.core.content.FileProvider
import id.auditkehidupan.app.BuildConfig
import id.auditkehidupan.app.model.Category
import id.auditkehidupan.app.model.DatabaseState
import id.auditkehidupan.app.model.Defaults
import id.auditkehidupan.app.model.Holiday
import id.auditkehidupan.app.model.RecurringBill
import id.auditkehidupan.app.model.SavingsGoal
import id.auditkehidupan.app.model.SyncPayload
import id.auditkehidupan.app.model.Transaction
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.longOrNull
import java.io.File
import java.io.FileOutputStream
import java.net.HttpURLConnection
import java.net.URL

object AppJson {
    val codec = Json {
        ignoreUnknownKeys = true
        encodeDefaults = true
        coerceInputValues = true
        isLenient = true
        prettyPrint = true
    }
}

data class SimpleResult(val ok: Boolean, val message: String)

data class UpdateInfo(
    val hasUpdate: Boolean,
    val currentVersion: String,
    val latestVersion: String,
    val releaseNotes: String,
    val downloadUrl: String?,
    val apkSizeBytes: Long,
    val message: String
)

object SyncAndUpdate {
    const val MASTER_SHEET_COPY_URL =
        "https://docs.google.com/spreadsheets/d/1eWQ8m_avpPfQsSwhZl4KFW5zrz8GPBckKrRjfGv3q4M/copy"
    private const val GITHUB_RELEASES_API =
        "https://api.github.com/repos/rezamahendraaa23/auditkehidupanapp/releases/latest"

    suspend fun pushToAppsScript(
        endpointUrl: String,
        syncKey: String,
        state: DatabaseState
    ): SimpleResult = withContext(Dispatchers.IO) {
        val urlStr = endpointUrl.trim()
        val key = syncKey.trim()
        if (urlStr.isEmpty() || key.isEmpty()) {
            return@withContext SimpleResult(false, "URL Web App dan SYNC_KEY wajib diisi dulu.")
        }
        try {
            val payload = SyncPayload(
                schemaVersion = state.schemaVersion,
                syncedAt = Defaults.nowIso(),
                appVersion = BuildConfig.VERSION_NAME,
                settings = state.settings.copy(syncEndpointUrl = "", syncKey = "", holidayApiKey = ""),
                categories = state.categories,
                transactions = state.transactions,
                savingsGoals = state.savingsGoals,
                recurringBills = state.recurringBills,
                holidays = state.holidays
            )
            val payloadJson = AppJson.codec.encodeToString(payload)
            val body = """{"action":"push","syncKey":${AppJson.codec.encodeToString(key)},"payload":$payloadJson}"""

            val conn = (URL(urlStr).openConnection() as HttpURLConnection).apply {
                requestMethod = "POST"
                instanceFollowRedirects = true
                connectTimeout = 20_000
                readTimeout = 30_000
                doOutput = true
                setRequestProperty("Content-Type", "text/plain;charset=utf-8")
            }
            conn.outputStream.use { it.write(body.toByteArray(Charsets.UTF_8)) }

            val code = conn.responseCode
            val responseText = (if (code in 200..299) conn.inputStream else conn.errorStream)
                ?.bufferedReader()?.readText().orEmpty()
            conn.disconnect()

            if (code !in 200..299) {
                return@withContext SimpleResult(false, "Gagal kirim ke Google Sheet (HTTP $code).")
            }
            val parsed = try {
                AppJson.codec.parseToJsonElement(responseText).jsonObject
            } catch (_: Exception) {
                null
            }
            if (parsed != null && parsed["ok"]?.jsonPrimitive?.contentOrNull == "false") {
                val err = parsed["error"]?.jsonPrimitive?.contentOrNull ?: "SYNC_KEY ditolak server."
                return@withContext SimpleResult(false, err)
            }
            SimpleResult(true, "Cadangan berhasil dikirim ke Google Sheet.")
        } catch (e: Exception) {
            SimpleResult(false, "Gagal sinkron ke Sheet: ${e.message ?: "periksa koneksi"}")
        }
    }

    suspend fun pullFromAppsScript(
        endpointUrl: String,
        syncKey: String
    ): Pair<SimpleResult, SyncPayload?> = withContext(Dispatchers.IO) {
        val urlStr = endpointUrl.trim()
        val key = syncKey.trim()
        if (urlStr.isEmpty() || key.isEmpty()) {
            return@withContext SimpleResult(false, "URL Web App dan SYNC_KEY wajib diisi dulu.") to null
        }
        try {
            val sep = if (urlStr.contains("?")) "&" else "?"
            val fullUrl = "${urlStr}${sep}action=pull&syncKey=${java.net.URLEncoder.encode(key, "UTF-8")}"
            val conn = (URL(fullUrl).openConnection() as HttpURLConnection).apply {
                requestMethod = "GET"
                instanceFollowRedirects = true
                connectTimeout = 20_000
                readTimeout = 30_000
            }
            val code = conn.responseCode
            val text = (if (code in 200..299) conn.inputStream else conn.errorStream)
                ?.bufferedReader()?.readText().orEmpty()
            conn.disconnect()

            if (code !in 200..299) {
                return@withContext SimpleResult(false, "Gagal menarik data (HTTP $code).") to null
            }
            val root = AppJson.codec.parseToJsonElement(text).jsonObject
            if (root["ok"]?.jsonPrimitive?.contentOrNull == "false") {
                val err = root["error"]?.jsonPrimitive?.contentOrNull ?: "SYNC_KEY salah."
                return@withContext SimpleResult(false, err) to null
            }
            val payloadEl = root["payload"] ?: return@withContext SimpleResult(false, "Data cadangan di Sheet masih kosong.") to null
            val payload = AppJson.codec.decodeFromJsonElement(SyncPayload.serializer(), payloadEl)
            SimpleResult(true, "Berhasil memulihkan ${payload.transactions.size} transaksi dari Google Sheet.") to payload
        } catch (e: Exception) {
            SimpleResult(false, "Gagal memulihkan dari Sheet: ${e.message ?: "periksa koneksi"}") to null
        }
    }

    fun mergeRemoteIntoLocal(local: DatabaseState, remote: SyncPayload): DatabaseState {
        fun <T> mergeById(a: List<T>, b: List<T>, idOf: (T) -> String, updatedOf: (T) -> String): List<T> {
            val map = LinkedHashMap<String, T>()
            for (item in a) map[idOf(item)] = item
            for (item in b) {
                val id = idOf(item)
                val existing = map[id]
                if (existing == null || updatedOf(item) >= updatedOf(existing)) {
                    map[id] = item
                }
            }
            return map.values.toList()
        }

        val mergedHolidays = (local.holidays + remote.holidays)
            .associateBy { it.date }
            .values
            .sortedBy { it.date }

        return local.copy(
            settings = remote.settings.copy(
                syncEndpointUrl = local.settings.syncEndpointUrl,
                syncKey = local.settings.syncKey,
                holidayApiKey = local.settings.holidayApiKey,
                onboardingCompleted = true,
                lastSyncedAt = Defaults.nowIso()
            ),
            categories = mergeById(local.categories, remote.categories, Category::id, Category::updatedAt),
            transactions = mergeById(local.transactions, remote.transactions, Transaction::id, Transaction::updatedAt),
            savingsGoals = mergeById(local.savingsGoals, remote.savingsGoals, SavingsGoal::id, SavingsGoal::updatedAt),
            recurringBills = mergeById(local.recurringBills, remote.recurringBills, RecurringBill::id, RecurringBill::updatedAt),
            holidays = mergedHolidays,
            dirtySinceSync = false
        )
    }

    suspend fun fetchIndonesiaHolidays(apiKey: String, year: Int): Pair<SimpleResult, List<Holiday>> =
        withContext(Dispatchers.IO) {
            val key = apiKey.trim()
            if (key.isEmpty()) {
                return@withContext SimpleResult(false, "Masukkan API Key apiindonesia.id terlebih dahulu.") to emptyList()
            }
            try {
                val url = URL("https://api.apiindonesia.id/v1/hari-libur?tahun=$year")
                val conn = (url.openConnection() as HttpURLConnection).apply {
                    requestMethod = "GET"
                    connectTimeout = 15_000
                    readTimeout = 20_000
                    setRequestProperty("x-api-key", key)
                    setRequestProperty("Accept", "application/json")
                }
                val code = conn.responseCode
                val body = (if (code in 200..299) conn.inputStream else conn.errorStream)
                    ?.bufferedReader()?.readText().orEmpty()
                conn.disconnect()

                if (code !in 200..299) {
                    return@withContext SimpleResult(false, "API Hari Libur menolak permintaan (HTTP $code).") to emptyList()
                }
                val parsed = AppJson.codec.parseToJsonElement(body)
                val arr: JsonArray = when {
                    parsed is JsonArray -> parsed
                    parsed is JsonObject && parsed["data"] is JsonArray -> parsed["data"]!!.jsonArray
                    else -> JsonArray(emptyList())
                }
                val out = mutableListOf<Holiday>()
                for (el in arr) {
                    val obj = el.jsonObject
                    val rawDate = obj["tanggal"]?.jsonPrimitive?.contentOrNull
                        ?: obj["date"]?.jsonPrimitive?.contentOrNull
                        ?: continue
                    val name = obj["keterangan"]?.jsonPrimitive?.contentOrNull
                        ?: obj["nama"]?.jsonPrimitive?.contentOrNull
                        ?: obj["name"]?.jsonPrimitive?.contentOrNull
                        ?: "Hari Libur Nasional"
                    val cleanDate = rawDate.take(10)
                    if (cleanDate.length == 10) {
                        out.add(Holiday(cleanDate, name.trim(), "api"))
                    }
                }
                SimpleResult(true, "Berhasil memuat ${out.size} hari libur tahun $year.") to out
            } catch (e: Exception) {
                SimpleResult(false, "Gagal mengambil hari libur: ${e.message ?: "offline"}") to emptyList()
            }
        }

    private fun semverTriple(tag: String): Triple<Int, Int, Int> {
        val parts = tag.trim().removePrefix("v").removePrefix("V").substringBefore("-").split(".")
        return Triple(
            parts.getOrNull(0)?.toIntOrNull() ?: 0,
            parts.getOrNull(1)?.toIntOrNull() ?: 0,
            parts.getOrNull(2)?.toIntOrNull() ?: 0
        )
    }

    fun isNewerVersion(candidate: String, current: String): Boolean {
        val (c1, c2, c3) = semverTriple(candidate)
        val (u1, u2, u3) = semverTriple(current)
        return when {
            c1 != u1 -> c1 > u1
            c2 != u2 -> c2 > u2
            else -> c3 > u3
        }
    }

    suspend fun checkGitHubUpdate(): UpdateInfo = withContext(Dispatchers.IO) {
        val cur = BuildConfig.VERSION_NAME
        try {
            val conn = (URL(GITHUB_RELEASES_API).openConnection() as HttpURLConnection).apply {
                requestMethod = "GET"
                connectTimeout = 12_000
                readTimeout = 15_000
                setRequestProperty("Accept", "application/vnd.github+json")
            }
            val code = conn.responseCode
            val text = (if (code in 200..299) conn.inputStream else conn.errorStream)
                ?.bufferedReader()?.readText().orEmpty()
            conn.disconnect()

            if (code !in 200..299) {
                return@withContext UpdateInfo(false, cur, cur, "", null, 0L, "Gagal cek rilis GitHub (HTTP $code).")
            }
            val root = AppJson.codec.parseToJsonElement(text).jsonObject
            val tag = root["tag_name"]?.jsonPrimitive?.contentOrNull.orEmpty()
            val cleanLatest = tag.removePrefix("v").removePrefix("V").ifBlank { cur }
            val notes = root["body"]?.jsonPrimitive?.contentOrNull.orEmpty().trim()
            val assets = root["assets"]?.jsonArray ?: JsonArray(emptyList())
            var apkUrl: String? = null
            var apkSize = 0L
            for (a in assets) {
                val obj = a.jsonObject
                val name = obj["name"]?.jsonPrimitive?.contentOrNull.orEmpty()
                if (name.endsWith(".apk", ignoreCase = true)) {
                    apkUrl = obj["browser_download_url"]?.jsonPrimitive?.contentOrNull
                    apkSize = obj["size"]?.jsonPrimitive?.longOrNull ?: 0L
                    break
                }
            }
            val hasNew = tag.isNotBlank() && isNewerVersion(tag, cur)
            UpdateInfo(
                hasUpdate = hasNew,
                currentVersion = cur,
                latestVersion = cleanLatest,
                releaseNotes = notes,
                downloadUrl = apkUrl,
                apkSizeBytes = apkSize,
                message = if (hasNew) "Versi baru v$cleanLatest tersedia." else "Aplikasi sudah versi terbaru (v$cur)."
            )
        } catch (e: Exception) {
            UpdateInfo(false, cur, cur, "", null, 0L, "Gagal cek update: ${e.message ?: "offline"}")
        }
    }

    suspend fun downloadAndInstallApk(
        context: Context,
        downloadUrl: String,
        version: String,
        onProgress: (Int) -> Unit
    ): SimpleResult = withContext(Dispatchers.IO) {
        try {
            val outFile = File(context.cacheDir, "AuditKehidupan-v$version.apk")
            if (outFile.exists()) outFile.delete()

            val conn = (URL(downloadUrl).openConnection() as HttpURLConnection).apply {
                instanceFollowRedirects = true
                connectTimeout = 20_000
                readTimeout = 60_000
            }
            val total = conn.contentLengthLong.coerceAtLeast(1L)
            var downloaded = 0L
            conn.inputStream.use { input ->
                FileOutputStream(outFile).use { output ->
                    val buf = ByteArray(16 * 1024)
                    var read: Int
                    while (input.read(buf).also { read = it } != -1) {
                        output.write(buf, 0, read)
                        downloaded += read
                        onProgress(((downloaded * 100) / total).toInt().coerceIn(0, 100))
                    }
                }
            }
            conn.disconnect()

            val uri = FileProvider.getUriForFile(
                context,
                "${context.packageName}.fileprovider",
                outFile
            )
            val intent = Intent(Intent.ACTION_VIEW).apply {
                setDataAndType(uri, "application/vnd.android.package-archive")
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_GRANT_READ_URI_PERMISSION)
            }
            withContext(Dispatchers.Main) {
                context.startActivity(intent)
            }
            SimpleResult(true, "Installer APK dibuka. Lanjutkan pemasangan di layar.")
        } catch (e: Exception) {
            SimpleResult(false, "Gagal mengunduh APK: ${e.message ?: "error"}")
        }
    }
}
