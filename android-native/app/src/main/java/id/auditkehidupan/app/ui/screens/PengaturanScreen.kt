package id.auditkehidupan.app.ui.screens

import android.content.Intent
import android.net.Uri
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.ArrowBack
import androidx.compose.material.icons.rounded.KeyboardArrowDown
import androidx.compose.material.icons.rounded.KeyboardArrowUp
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import id.auditkehidupan.app.BuildConfig
import id.auditkehidupan.app.data.AuditStore
import id.auditkehidupan.app.data.AuditUiState
import id.auditkehidupan.app.engine.SyncAndUpdate
import id.auditkehidupan.app.model.Category
import id.auditkehidupan.app.ui.theme.LocalAuditPalette
import id.auditkehidupan.app.ui.theme.categoryIconVector
import id.auditkehidupan.app.ui.theme.parseHexColor
import java.time.LocalDate

@Composable
fun PengaturanScreen(
    ui: AuditUiState,
    store: AuditStore,
    onBack: () -> Unit,
    onEditCategory: (Category?) -> Unit,
    onRequestExportJson: () -> Unit,
    onRequestImportJson: () -> Unit,
    modifier: Modifier = Modifier
) {
    val palette = LocalAuditPalette.current
    val context = LocalContext.current
    val settings = ui.db.settings

    var tabIdx by rememberSaveable { mutableIntStateOf(0) } // 0=Umum, 1=Siklus, 2=Cadangan, 3=Libur
    var catKindTab by rememberSaveable { mutableStateOf("expense") }

    // Local editable drafts with explicit Simpan buttons
    var paydayText by remember(settings.defaultPayday) { mutableStateOf(settings.defaultPayday.toString()) }
    var savingsPctText by remember(settings.savingsTargetPercent) { mutableStateOf(settings.savingsTargetPercent.toInt().toString()) }
    var policyDraft by remember(settings.paydayHolidayPolicy) { mutableStateOf(settings.paydayHolidayPolicy) }
    var syncUrlDraft by remember(settings.syncEndpointUrl) { mutableStateOf(settings.syncEndpointUrl) }
    var syncKeyDraft by remember(settings.syncKey) { mutableStateOf(settings.syncKey) }
    var holidayKeyDraft by remember(settings.holidayApiKey) { mutableStateOf(settings.holidayApiKey) }
    var customHolDate by remember { mutableStateOf("") }
    var customHolName by remember { mutableStateOf("") }

    val fieldColors = OutlinedTextFieldDefaults.colors(
        focusedBorderColor = palette.textPrimary,
        unfocusedBorderColor = palette.borderStrong,
        focusedTextColor = palette.textPrimary,
        unfocusedTextColor = palette.textPrimary,
        cursorColor = palette.textPrimary
    )

    LazyColumn(
        modifier = modifier.fillMaxSize(),
        contentPadding = PaddingValues(start = 16.dp, end = 16.dp, top = 4.dp, bottom = 48.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp)
    ) {
        // Header bar
        item(key = "hdr") {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(20.dp))
                    .background(palette.bgSurface)
                    .border(1.dp, palette.borderSubtle, RoundedCornerShape(20.dp))
                    .padding(14.dp),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Column {
                    Text("Audit Kehidupan", color = palette.textPrimary, fontSize = 15.sp, fontWeight = FontWeight.Bold)
                    Text("v${BuildConfig.VERSION_NAME} · 100% Native 120Hz", color = palette.safeFg, fontSize = 11.5.sp, fontWeight = FontWeight.SemiBold)
                }
                Row(
                    modifier = Modifier
                        .clip(CircleShape)
                        .background(palette.bgSurface2)
                        .clickable(onClick = onBack)
                        .padding(horizontal = 12.dp, vertical = 8.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(4.dp)
                ) {
                    Icon(Icons.Rounded.ArrowBack, contentDescription = null, tint = palette.textPrimary, modifier = Modifier.size(16.dp))
                    Text("Kembali", color = palette.textPrimary, fontSize = 12.sp, fontWeight = FontWeight.Bold)
                }
            }
        }

        // 4 clean category tabs
        item(key = "tabs") {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(18.dp))
                    .background(palette.bgSurface)
                    .border(1.dp, palette.borderSubtle, RoundedCornerShape(18.dp))
                    .padding(4.dp),
                horizontalArrangement = Arrangement.spacedBy(4.dp)
            ) {
                listOf("Umum", "Siklus", "Cadangan", "Libur").forEachIndexed { idx, label ->
                    val active = idx == tabIdx
                    Box(
                        modifier = Modifier
                            .weight(1f)
                            .clip(RoundedCornerShape(14.dp))
                            .background(if (active) palette.fabBg else Color.Transparent)
                            .clickable { tabIdx = idx }
                            .padding(vertical = 10.dp),
                        contentAlignment = Alignment.Center
                    ) {
                        Text(label, color = if (active) palette.fabFg else palette.textSecondary, fontSize = 11.5.sp, fontWeight = FontWeight.Bold)
                    }
                }
            }
        }

        when (tabIdx) {
            0 -> {
                // UMUM
                item(key = "theme_privacy") {
                    SettingsCard(title = "Tampilan & Privasi") {
                        SettingActionRow(
                            title = "Tema Aplikasi",
                            subtitle = if (settings.theme == "dark") "Obsidian Gelap aktif" else "Terang Bersih aktif",
                            actionLabel = if (settings.theme == "dark") "Mode Terang" else "Mode Gelap",
                            onClick = { store.toggleTheme() }
                        )
                        Spacer(Modifier.height(10.dp))
                        SettingActionRow(
                            title = "Mode Privasi Nominal",
                            subtitle = "Blur seluruh angka Rupiah di layar",
                            actionLabel = if (settings.privacyHidden) "Aktif" else "Nonaktif",
                            onClick = { store.togglePrivacy() }
                        )
                    }
                }

                item(key = "updater") {
                    SettingsCard(title = "Pembaruan Aplikasi (GitHub Releases)") {
                        Text(
                            text = "Terpasang v${BuildConfig.VERSION_NAME}. Update langsung di aplikasi tanpa menghapus data lokal.",
                            color = palette.textMuted,
                            fontSize = 12.sp
                        )
                        Spacer(Modifier.height(10.dp))
                        if (ui.updateDownloading) {
                            LinearProgressIndicator(
                                progress = { ui.updateProgress / 100f },
                                modifier = Modifier.fillMaxWidth().height(6.dp).clip(CircleShape),
                                color = palette.safeFg
                            )
                            Spacer(Modifier.height(6.dp))
                            Text("Mengunduh ${ui.updateProgress}%...", color = palette.safeFg, fontSize = 12.sp, fontWeight = FontWeight.Bold)
                        } else if (ui.updateInfo?.hasUpdate == true && ui.updateInfo.downloadUrl != null) {
                            Button(
                                onClick = { store.installAvailableUpdate() },
                                modifier = Modifier.fillMaxWidth(),
                                shape = RoundedCornerShape(14.dp),
                                colors = ButtonDefaults.buttonColors(containerColor = palette.safeFg, contentColor = Color(0xFF09090B))
                            ) {
                                Text("Pasang Update v${ui.updateInfo.latestVersion}", fontWeight = FontWeight.Bold)
                            }
                        } else {
                            Button(
                                onClick = { store.checkForUpdateManual() },
                                modifier = Modifier.fillMaxWidth(),
                                shape = RoundedCornerShape(14.dp),
                                colors = ButtonDefaults.buttonColors(containerColor = palette.fabBg, contentColor = palette.fabFg)
                            ) {
                                Text("Cek Pembaruan Sekarang", fontWeight = FontWeight.Bold)
                            }
                        }
                    }
                }
            }

            1 -> {
                // SIKLUS & KATEGORI
                item(key = "payday_card") {
                    SettingsCard(title = "Siklus Gajian & Target Tabungan") {
                        Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                            OutlinedTextField(
                                value = paydayText,
                                onValueChange = { paydayText = it.filter(Char::isDigit).take(2) },
                                label = { Text("Tgl Gajian (1-31)") },
                                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                                singleLine = true,
                                colors = fieldColors,
                                modifier = Modifier.weight(1f)
                            )
                            OutlinedTextField(
                                value = savingsPctText,
                                onValueChange = { savingsPctText = it.filter(Char::isDigit).take(2) },
                                label = { Text("Target Tabungan %") },
                                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                                singleLine = true,
                                colors = fieldColors,
                                modifier = Modifier.weight(1f)
                            )
                        }
                        Spacer(Modifier.height(10.dp))
                        Text("Jika tanggal gajian jatuh di hari libur:", color = palette.textSecondary, fontSize = 12.sp)
                        Spacer(Modifier.height(6.dp))
                        Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                            listOf(
                                "previous_workday" to "Majukan (Hari Kerja)",
                                "next_workday" to "Undurkan",
                                "none" to "Tetap"
                            ).forEach { (id, label) ->
                                val active = policyDraft == id
                                Box(
                                    modifier = Modifier
                                        .weight(1f)
                                        .clip(RoundedCornerShape(12.dp))
                                        .background(if (active) palette.fabBg else palette.bgSurface2)
                                        .clickable { policyDraft = id }
                                        .padding(vertical = 8.dp, horizontal = 6.dp),
                                    contentAlignment = Alignment.Center
                                ) {
                                    Text(label, color = if (active) palette.fabFg else palette.textSecondary, fontSize = 10.5.sp, fontWeight = FontWeight.Bold, maxLines = 1, overflow = TextOverflow.Ellipsis)
                                }
                            }
                        }
                        Spacer(Modifier.height(12.dp))
                        Button(
                            onClick = {
                                val pDay = (paydayText.toIntOrNull() ?: 28).coerceIn(1, 31)
                                val sPct = (savingsPctText.toDoubleOrNull() ?: 20.0).coerceIn(0.0, 90.0)
                                store.updateSettings {
                                    it.copy(defaultPayday = pDay, paydayHolidayPolicy = policyDraft, savingsTargetPercent = sPct)
                                }
                                store.showToast("Aturan siklus gajian disimpan.")
                            },
                            modifier = Modifier.fillMaxWidth(),
                            shape = RoundedCornerShape(14.dp),
                            colors = ButtonDefaults.buttonColors(containerColor = palette.fabBg, contentColor = palette.fabFg)
                        ) {
                            Text("Simpan Pengaturan Siklus", fontWeight = FontWeight.Bold)
                        }
                    }
                }

                item(key = "cat_mgmt_hdr") {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                            listOf("expense" to "Pengeluaran", "income" to "Pemasukan").forEach { (k, label) ->
                                val active = catKindTab == k
                                Box(
                                    modifier = Modifier
                                        .clip(CircleShape)
                                        .background(if (active) palette.fabBg else palette.bgSurface)
                                        .clickable { catKindTab = k }
                                        .padding(horizontal = 12.dp, vertical = 7.dp)
                                ) {
                                    Text(label, color = if (active) palette.fabFg else palette.textSecondary, fontSize = 11.5.sp, fontWeight = FontWeight.Bold)
                                }
                            }
                        }
                        Box(
                            modifier = Modifier
                                .clip(CircleShape)
                                .background(palette.fabBg)
                                .clickable { onEditCategory(null) }
                                .padding(horizontal = 12.dp, vertical = 7.dp)
                        ) {
                            Text("+ Baru", color = palette.fabFg, fontSize = 11.5.sp, fontWeight = FontWeight.Bold)
                        }
                    }
                }

                val kindCats = ui.db.categories
                    .filter { it.kind == catKindTab }
                    .sortedWith(compareBy<Category> { it.deletedAt != null }.thenBy { it.sortOrder })

                itemsIndexed(kindCats, key = { _, c -> c.id }) { idx, cat ->
                    val isActive = cat.deletedAt == null
                    val shape = RoundedCornerShape(16.dp)
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .clip(shape)
                            .background(palette.bgSurface)
                            .border(1.dp, palette.borderSubtle, shape)
                            .padding(10.dp),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Row(
                            modifier = Modifier.weight(1f),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(8.dp)
                        ) {
                            Box(
                                modifier = Modifier
                                    .size(34.dp)
                                    .clip(RoundedCornerShape(10.dp))
                                    .background(parseHexColor(cat.color).copy(alpha = if (isActive) 1f else 0.4f)),
                                contentAlignment = Alignment.Center
                            ) {
                                Icon(categoryIconVector(cat.icon), contentDescription = null, tint = Color.White, modifier = Modifier.size(16.dp))
                            }
                            Column(modifier = Modifier.weight(1f)) {
                                Text(cat.name, color = if (isActive) palette.textPrimary else palette.textMuted, fontSize = 13.sp, fontWeight = FontWeight.Bold, maxLines = 1, overflow = TextOverflow.Ellipsis)
                                Text(
                                    if (!isActive) "Nonaktif" else if (cat.isSalaryTrigger) "Penanda mulai periode" else cat.budgetType,
                                    color = palette.textMuted,
                                    fontSize = 10.5.sp
                                )
                            }
                        }
                        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                            if (isActive) {
                                Icon(
                                    Icons.Rounded.KeyboardArrowUp,
                                    contentDescription = "Naik",
                                    tint = if (idx > 0) palette.textPrimary else palette.borderStrong,
                                    modifier = Modifier.size(24.dp).clickable { store.moveCategoryOrder(catKindTab, cat.id, -1) }
                                )
                                Icon(
                                    Icons.Rounded.KeyboardArrowDown,
                                    contentDescription = "Turun",
                                    tint = palette.textPrimary,
                                    modifier = Modifier.size(24.dp).clickable { store.moveCategoryOrder(catKindTab, cat.id, 1) }
                                )
                            }
                            Box(
                                modifier = Modifier
                                    .clip(RoundedCornerShape(8.dp))
                                    .background(palette.bgSurface2)
                                    .clickable { onEditCategory(cat) }
                                    .padding(horizontal = 8.dp, vertical = 5.dp)
                            ) {
                                Text("Atur", color = palette.textPrimary, fontSize = 11.sp, fontWeight = FontWeight.SemiBold)
                            }
                            if (!cat.isSalaryTrigger) {
                                Box(
                                    modifier = Modifier
                                        .clip(RoundedCornerShape(8.dp))
                                        .background(if (isActive) palette.safeBg else palette.bgSurface2)
                                        .clickable { store.toggleCategoryActive(cat.id) }
                                        .padding(horizontal = 8.dp, vertical = 5.dp)
                                ) {
                                    Text(if (isActive) "Aktif" else "Off", color = if (isActive) palette.safeFg else palette.textMuted, fontSize = 11.sp, fontWeight = FontWeight.Bold)
                                }
                            }
                        }
                    }
                }
            }

            2 -> {
                // CADANGAN & GOOGLE SHEET
                item(key = "local_json") {
                    SettingsCard(title = "Cadangan File Lokal (JSON)") {
                        Text(
                            text = "100% kompatibel dengan cadangan v1.x dan file migrasi kamu (${ui.db.transactions.count { it.deletedAt == null }} transaksi tersimpan di HP).",
                            color = palette.textMuted,
                            fontSize = 12.sp
                        )
                        Spacer(Modifier.height(10.dp))
                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            Button(
                                onClick = onRequestExportJson,
                                modifier = Modifier.weight(1f),
                                shape = RoundedCornerShape(14.dp),
                                colors = ButtonDefaults.buttonColors(containerColor = palette.bgSurface2, contentColor = palette.textPrimary)
                            ) {
                                Text("Ekspor JSON", fontSize = 12.sp, fontWeight = FontWeight.Bold)
                            }
                            Button(
                                onClick = onRequestImportJson,
                                modifier = Modifier.weight(1f),
                                shape = RoundedCornerShape(14.dp),
                                colors = ButtonDefaults.buttonColors(containerColor = palette.fabBg, contentColor = palette.fabFg)
                            ) {
                                Text("Impor JSON", fontSize = 12.sp, fontWeight = FontWeight.Bold)
                            }
                        }
                    }
                }

                item(key = "gsheet_sync") {
                    SettingsCard(title = "Sinkronisasi Google Sheet & Dashboard") {
                        Text(
                            text = "Hubungkan ke Web App Apps Script kamu agar data tercadang aman dan dashboard web + notifikasi WA Fonnte tetap akurat.",
                            color = palette.textMuted,
                            fontSize = 12.sp
                        )
                        Spacer(Modifier.height(8.dp))
                        Button(
                            onClick = {
                                context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(SyncAndUpdate.MASTER_SHEET_COPY_URL)))
                            },
                            modifier = Modifier.fillMaxWidth(),
                            shape = RoundedCornerShape(14.dp),
                            colors = ButtonDefaults.buttonColors(containerColor = palette.safeBg, contentColor = palette.safeFg)
                        ) {
                            Text("Buka Template Master Google Sheet (1-Klik)", fontSize = 12.sp, fontWeight = FontWeight.Bold)
                        }
                        Spacer(Modifier.height(10.dp))
                        OutlinedTextField(
                            value = syncUrlDraft,
                            onValueChange = { syncUrlDraft = it },
                            label = { Text("URL Web App Apps Script") },
                            singleLine = true,
                            colors = fieldColors,
                            modifier = Modifier.fillMaxWidth()
                        )
                        Spacer(Modifier.height(8.dp))
                        OutlinedTextField(
                            value = syncKeyDraft,
                            onValueChange = { syncKeyDraft = it },
                            label = { Text("SYNC_KEY") },
                            singleLine = true,
                            colors = fieldColors,
                            modifier = Modifier.fillMaxWidth()
                        )
                        Spacer(Modifier.height(10.dp))
                        Button(
                            onClick = {
                                store.updateSettings { it.copy(syncEndpointUrl = syncUrlDraft.trim(), syncKey = syncKeyDraft.trim()) }
                                store.showToast("Kredensial Google Sheet disimpan.")
                            },
                            modifier = Modifier.fillMaxWidth(),
                            shape = RoundedCornerShape(14.dp),
                            colors = ButtonDefaults.buttonColors(containerColor = palette.bgSurface2, contentColor = palette.textPrimary)
                        ) {
                            Text("Simpan URL & SYNC_KEY", fontWeight = FontWeight.Bold)
                        }
                        Spacer(Modifier.height(8.dp))
                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            Button(
                                onClick = { store.pushBackupToSheet() },
                                enabled = !ui.syncing,
                                modifier = Modifier.weight(1f),
                                shape = RoundedCornerShape(14.dp),
                                colors = ButtonDefaults.buttonColors(containerColor = palette.fabBg, contentColor = palette.fabFg)
                            ) {
                                Text(if (ui.syncing) "Proses..." else "Cadangkan", fontSize = 12.sp, fontWeight = FontWeight.Bold)
                            }
                            Button(
                                onClick = { store.pullBackupFromSheet() },
                                enabled = !ui.syncing,
                                modifier = Modifier.weight(1f),
                                shape = RoundedCornerShape(14.dp),
                                colors = ButtonDefaults.buttonColors(containerColor = palette.infoBg, contentColor = palette.infoFg)
                            ) {
                                Text("Pulihkan", fontSize = 12.sp, fontWeight = FontWeight.Bold)
                            }
                        }
                    }
                }
            }

            else -> {
                // LIBUR NASIONAL
                item(key = "hol_api") {
                    SettingsCard(title = "API Hari Libur Indonesia") {
                        OutlinedTextField(
                            value = holidayKeyDraft,
                            onValueChange = { holidayKeyDraft = it },
                            label = { Text("API Key apiindonesia.id") },
                            singleLine = true,
                            colors = fieldColors,
                            modifier = Modifier.fillMaxWidth()
                        )
                        Spacer(Modifier.height(10.dp))
                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            Button(
                                onClick = {
                                    store.updateSettings { it.copy(holidayApiKey = holidayKeyDraft.trim()) }
                                    store.showToast("API Key Hari Libur disimpan.")
                                },
                                modifier = Modifier.weight(1f),
                                shape = RoundedCornerShape(14.dp),
                                colors = ButtonDefaults.buttonColors(containerColor = palette.bgSurface2, contentColor = palette.textPrimary)
                            ) {
                                Text("Simpan Key", fontSize = 12.sp, fontWeight = FontWeight.Bold)
                            }
                            Button(
                                onClick = {
                                    store.updateSettings { it.copy(holidayApiKey = holidayKeyDraft.trim()) }
                                    store.syncHolidaysFromApi(LocalDate.now().year)
                                },
                                enabled = !ui.syncing,
                                modifier = Modifier.weight(1f),
                                shape = RoundedCornerShape(14.dp),
                                colors = ButtonDefaults.buttonColors(containerColor = palette.fabBg, contentColor = palette.fabFg)
                            ) {
                                Text("Perbarui ${LocalDate.now().year}", fontSize = 12.sp, fontWeight = FontWeight.Bold)
                            }
                        }
                    }
                }

                item(key = "hol_custom") {
                    SettingsCard(title = "Tambah Hari Libur Manual (${ui.db.holidays.size} tersimpan)") {
                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            OutlinedTextField(
                                value = customHolDate,
                                onValueChange = { customHolDate = it },
                                label = { Text("YYYY-MM-DD") },
                                singleLine = true,
                                colors = fieldColors,
                                modifier = Modifier.weight(1f)
                            )
                            OutlinedTextField(
                                value = customHolName,
                                onValueChange = { customHolName = it },
                                label = { Text("Nama Libur") },
                                singleLine = true,
                                colors = fieldColors,
                                modifier = Modifier.weight(1.3f)
                            )
                        }
                        Spacer(Modifier.height(8.dp))
                        Button(
                            onClick = {
                                if (customHolDate.length == 10 && customHolName.isNotBlank()) {
                                    store.addHoliday(customHolDate.trim(), customHolName.trim())
                                    customHolDate = ""
                                    customHolName = ""
                                }
                            },
                            modifier = Modifier.fillMaxWidth(),
                            shape = RoundedCornerShape(14.dp),
                            colors = ButtonDefaults.buttonColors(containerColor = palette.fabBg, contentColor = palette.fabFg)
                        ) {
                            Text("Tambah Hari Libur", fontWeight = FontWeight.Bold)
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun SettingsCard(title: String, content: @Composable () -> Unit) {
    val palette = LocalAuditPalette.current
    val shape = RoundedCornerShape(22.dp)
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .clip(shape)
            .background(palette.bgSurface)
            .border(1.dp, palette.borderSubtle, shape)
            .padding(16.dp)
    ) {
        Text(title, color = palette.textPrimary, fontSize = 14.5.sp, fontWeight = FontWeight.Bold)
        Spacer(Modifier.height(10.dp))
        content()
    }
}

@Composable
private fun SettingActionRow(title: String, subtitle: String, actionLabel: String, onClick: () -> Unit) {
    val palette = LocalAuditPalette.current
    Row(
        modifier = Modifier.fillMaxWidth(),
        horizontalArrangement = Arrangement.SpaceBetween,
        verticalAlignment = Alignment.CenterVertically
    ) {
        Column(modifier = Modifier.weight(1f)) {
            Text(title, color = palette.textPrimary, fontSize = 13.5.sp, fontWeight = FontWeight.SemiBold)
            Text(subtitle, color = palette.textMuted, fontSize = 11.5.sp)
        }
        Box(
            modifier = Modifier
                .clip(RoundedCornerShape(12.dp))
                .background(palette.bgSurface2)
                .clickable(onClick = onClick)
                .padding(horizontal = 12.dp, vertical = 8.dp)
        ) {
            Text(actionLabel, color = palette.textPrimary, fontSize = 12.sp, fontWeight = FontWeight.Bold)
        }
    }
}
