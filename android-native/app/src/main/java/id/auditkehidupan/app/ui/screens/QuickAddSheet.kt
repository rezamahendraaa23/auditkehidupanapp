package id.auditkehidupan.app.ui.screens

import android.app.Activity
import android.content.Intent
import android.speech.RecognizerIntent
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.DeleteOutline
import androidx.compose.material.icons.outlined.Mic
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Text
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import id.auditkehidupan.app.data.AuditUiState
import id.auditkehidupan.app.engine.Formatters
import id.auditkehidupan.app.engine.VoiceParser
import id.auditkehidupan.app.model.Transaction
import id.auditkehidupan.app.ui.theme.LocalAuditPalette
import id.auditkehidupan.app.ui.theme.categoryIconVector
import id.auditkehidupan.app.ui.theme.parseHexColor
import kotlinx.coroutines.delay

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun QuickAddSheet(
    ui: AuditUiState,
    initialType: String,
    initialCategoryId: String?,
    initialGoalId: String?,
    editingTx: Transaction?,
    onSave: (type: String, amount: Long, date: String, categoryId: String, note: String, goalId: String?, existingId: String?) -> Unit,
    onDelete: (String) -> Unit,
    onDismiss: () -> Unit
) {
    val palette = LocalAuditPalette.current
    val haptic = LocalHapticFeedback.current
    val sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)
    val amountFocus = remember { FocusRequester() }

    val expenseCats = remember(ui.db.categories) {
        ui.db.categories.filter { it.kind == "expense" && it.deletedAt == null }.sortedBy { it.sortOrder }
    }
    val incomeCats = remember(ui.db.categories) {
        ui.db.categories.filter { it.kind == "income" && it.deletedAt == null }.sortedBy { it.sortOrder }
    }
    val activeGoals = remember(ui.db.savingsGoals) {
        ui.db.savingsGoals.filter { it.deletedAt == null }
    }

    var txType by remember { mutableStateOf(editingTx?.type ?: initialType) }
    var digits by remember { mutableStateOf(editingTx?.amount?.toString() ?: "") }
    var dateIso by remember { mutableStateOf(editingTx?.date ?: ui.todayIso) }
    var note by remember { mutableStateOf(editingTx?.note ?: "") }
    var categoryId by remember {
        mutableStateOf(
            editingTx?.categoryId ?: initialCategoryId ?: when (txType) {
                "income" -> incomeCats.firstOrNull()?.id ?: "inc_gaji"
                "saving" -> "sav_tabungan"
                else -> ui.db.settings.defaultExpenseCategoryId
            }
        )
    }
    var goalId by remember { mutableStateOf(editingTx?.goalId ?: initialGoalId) }
    var catMenuExpanded by remember { mutableStateOf(false) }
    var vnMessage by remember { mutableStateOf<String?>(null) }

    // Auto-focus native Android numeric keyboard cleanly right after sheet settles
    LaunchedEffect(Unit) {
        if (editingTx == null) {
            delay(180)
            try {
                amountFocus.requestFocus()
            } catch (_: Exception) {
            }
        }
    }

    // Native Android Voice Note (SpeechRecognizer intent)
    val speechLauncher = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.StartActivityForResult()
    ) { result ->
        if (result.resultCode == Activity.RESULT_OK) {
            val spoken = result.data?.getStringArrayListExtra(RecognizerIntent.EXTRA_RESULTS)?.firstOrNull()
            if (!spoken.isNullOrBlank()) {
                val parsed = VoiceParser.parse(spoken, ui.db.categories, ui.db.settings.defaultExpenseCategoryId)
                txType = parsed.type
                if (parsed.amount > 0L) digits = parsed.amount.toString()
                if (parsed.categoryId != null) categoryId = parsed.categoryId
                note = parsed.note
                vnMessage = "Terbaca: \"$spoken\""
            }
        }
    }

    val amountVal = digits.toLongOrNull() ?: 0L
    val catsToShow = if (txType == "income") incomeCats else expenseCats
    val selectedCat = catsToShow.firstOrNull { it.id == categoryId } ?: catsToShow.firstOrNull()
    val fieldColors = OutlinedTextFieldDefaults.colors(
        focusedBorderColor = palette.textPrimary,
        unfocusedBorderColor = palette.borderStrong,
        focusedTextColor = palette.textPrimary,
        unfocusedTextColor = palette.textPrimary,
        cursorColor = palette.textPrimary
    )

    ModalBottomSheet(
        onDismissRequest = onDismiss,
        sheetState = sheetState,
        containerColor = palette.bgSurface,
        contentColor = palette.textPrimary
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .navigationBarsPadding()
                .imePadding()
                .verticalScroll(rememberScrollState())
                .padding(horizontal = 16.dp, vertical = 4.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            // Header
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Text(
                    text = if (editingTx != null) "Edit Transaksi" else "Catat Transaksi",
                    color = palette.textPrimary,
                    fontSize = 18.sp,
                    fontWeight = FontWeight.Bold
                )
                if (editingTx != null) {
                    Box(
                        modifier = Modifier
                            .size(38.dp)
                            .clip(CircleShape)
                            .background(palette.dangerBg)
                            .clickable {
                                onDelete(editingTx.id)
                                onDismiss()
                            },
                        contentAlignment = Alignment.Center
                    ) {
                        Icon(Icons.Outlined.DeleteOutline, contentDescription = "Hapus", tint = palette.dangerFg, modifier = Modifier.size(18.dp))
                    }
                }
            }

            // Type segmented control
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(16.dp))
                    .background(palette.bgSurface2)
                    .padding(4.dp),
                horizontalArrangement = Arrangement.spacedBy(4.dp)
            ) {
                listOf("expense" to "Pengeluaran", "income" to "Pemasukan", "saving" to "Tabungan").forEach { (id, label) ->
                    val active = txType == id
                    Box(
                        modifier = Modifier
                            .weight(1f)
                            .clip(RoundedCornerShape(12.dp))
                            .background(if (active) palette.fabBg else Color.Transparent)
                            .clickable {
                                haptic.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                                txType = id
                                categoryId = when (id) {
                                    "income" -> incomeCats.firstOrNull()?.id ?: "inc_gaji"
                                    "saving" -> "sav_tabungan"
                                    else -> ui.db.settings.defaultExpenseCategoryId
                                }
                            }
                            .padding(vertical = 10.dp),
                        contentAlignment = Alignment.Center
                    ) {
                        Text(label, color = if (active) palette.fabFg else palette.textSecondary, fontSize = 12.sp, fontWeight = FontWeight.Bold)
                    }
                }
            }

            // Giant native numeric keyboard Rupiah field
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(18.dp))
                    .background(palette.bgCanvas)
                    .border(1.dp, palette.borderSubtle, RoundedCornerShape(18.dp))
                    .padding(horizontal = 16.dp, vertical = 12.dp)
            ) {
                Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                    Text("Nominal (Rp)", color = palette.textMuted, fontSize = 11.5.sp)
                    if (amountVal > 0L) {
                        Text(
                            "Hapus",
                            color = palette.textMuted,
                            fontSize = 11.5.sp,
                            fontWeight = FontWeight.SemiBold,
                            modifier = Modifier.clickable { digits = "" }
                        )
                    }
                }
                Spacer(Modifier.height(4.dp))
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    Text("Rp", color = palette.textMuted, fontSize = 24.sp, fontWeight = FontWeight.Bold)
                    Box(modifier = Modifier.weight(1f)) {
                        if (digits.isEmpty()) {
                            Text("0", color = palette.textMuted, fontSize = 32.sp, fontWeight = FontWeight.ExtraBold)
                        }
                        BasicTextField(
                            value = if (amountVal > 0L) Formatters.formatNumberOnly(amountVal) else "",
                            onValueChange = { raw ->
                                digits = raw.filter(Char::isDigit).take(12)
                            },
                            singleLine = true,
                            keyboardOptions = KeyboardOptions(
                                keyboardType = KeyboardType.Number,
                                imeAction = ImeAction.Done
                            ),
                            textStyle = TextStyle(
                                color = palette.textPrimary,
                                fontSize = 32.sp,
                                fontWeight = FontWeight.ExtraBold
                            ),
                            cursorBrush = SolidColor(palette.textPrimary),
                            modifier = Modifier
                                .fillMaxWidth()
                                .focusRequester(amountFocus)
                        )
                    }
                }
            }

            // Quick add preset chips
            LazyRow(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                items(listOf(10_000L to "+10rb", 20_000L to "+20rb", 50_000L to "+50rb", 100_000L to "+100rb", 500_000L to "+500rb")) { (delta, label) ->
                    Box(
                        modifier = Modifier
                            .clip(CircleShape)
                            .background(palette.bgSurface2)
                            .clickable {
                                haptic.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                                digits = (amountVal + delta).toString()
                            }
                            .padding(horizontal = 12.dp, vertical = 7.dp)
                    ) {
                        Text(label, color = palette.textPrimary, fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
                    }
                }
            }

            // Category dropdown (zero bank/cash fields!)
            if (txType != "saving") {
                Box(modifier = Modifier.fillMaxWidth()) {
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .clip(RoundedCornerShape(16.dp))
                            .background(palette.bgCanvas)
                            .border(1.dp, palette.borderSubtle, RoundedCornerShape(16.dp))
                            .clickable { catMenuExpanded = true }
                            .padding(12.dp),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                            Box(
                                modifier = Modifier
                                    .size(32.dp)
                                    .clip(RoundedCornerShape(10.dp))
                                    .background(parseHexColor(selectedCat?.color ?: "#2B2E38")),
                                contentAlignment = Alignment.Center
                            ) {
                                Icon(categoryIconVector(selectedCat?.icon ?: "other"), contentDescription = null, tint = Color.White, modifier = Modifier.size(16.dp))
                            }
                            Column {
                                Text(if (txType == "income") "Sumber Pemasukan" else "Kategori", color = palette.textMuted, fontSize = 10.5.sp)
                                Text(selectedCat?.name ?: "Pilih kategori", color = palette.textPrimary, fontSize = 13.5.sp, fontWeight = FontWeight.Bold)
                            }
                        }
                        Text("Ubah", color = palette.safeFg, fontSize = 12.sp, fontWeight = FontWeight.Bold)
                    }

                    DropdownMenu(
                        expanded = catMenuExpanded,
                        onDismissRequest = { catMenuExpanded = false }
                    ) {
                        catsToShow.forEach { cat ->
                            DropdownMenuItem(
                                text = { Text(cat.name) },
                                onClick = {
                                    categoryId = cat.id
                                    catMenuExpanded = false
                                }
                            )
                        }
                    }
                }
            } else if (activeGoals.isNotEmpty()) {
                LazyRow(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    items(activeGoals) { g ->
                        val active = goalId == g.id
                        Box(
                            modifier = Modifier
                                .clip(CircleShape)
                                .background(if (active) palette.safeFg else palette.bgSurface2)
                                .clickable { goalId = if (active) null else g.id }
                                .padding(horizontal = 12.dp, vertical = 7.dp)
                        ) {
                            Text(g.name, color = if (active) Color(0xFF09090B) else palette.textPrimary, fontSize = 12.sp, fontWeight = FontWeight.Bold)
                        }
                    }
                }
            }

            // Note + Date
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                OutlinedTextField(
                    value = note,
                    onValueChange = { note = it },
                    label = { Text("Catatan") },
                    singleLine = true,
                    colors = fieldColors,
                    modifier = Modifier.weight(1.4f)
                )
                OutlinedTextField(
                    value = dateIso,
                    onValueChange = { dateIso = it.take(10) },
                    label = { Text("Tanggal") },
                    singleLine = true,
                    colors = fieldColors,
                    modifier = Modifier.weight(1f)
                )
            }

            // Quick note chips
            if (txType == "expense" && ui.db.settings.quickNotes.isNotEmpty()) {
                LazyRow(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    items(ui.db.settings.quickNotes) { qn ->
                        Box(
                            modifier = Modifier
                                .clip(CircleShape)
                                .background(if (note == qn) palette.fabBg else palette.bgSurface2)
                                .clickable { note = qn }
                                .padding(horizontal = 10.dp, vertical = 6.dp)
                        ) {
                            Text(qn, color = if (note == qn) palette.fabFg else palette.textSecondary, fontSize = 11.5.sp, fontWeight = FontWeight.SemiBold)
                        }
                    }
                }
            }

            if (vnMessage != null) {
                Text(vnMessage!!, color = palette.safeFg, fontSize = 11.5.sp, fontWeight = FontWeight.SemiBold)
            }

            // Sticky 1-handed bottom thumb row: Simpan + Voice Note Mic
            Row(
                modifier = Modifier.fillMaxWidth().padding(bottom = 12.dp),
                horizontalArrangement = Arrangement.spacedBy(10.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                Button(
                    onClick = {
                        if (amountVal <= 0L) return@Button
                        haptic.performHapticFeedback(HapticFeedbackType.LongPress)
                        val finalCatId = if (txType == "saving") "sav_tabungan" else (selectedCat?.id ?: categoryId)
                        onSave(txType, amountVal, dateIso, finalCatId, note, if (txType == "saving") goalId else null, editingTx?.id)
                        onDismiss()
                    },
                    enabled = amountVal > 0L,
                    modifier = Modifier.weight(1f).height(52.dp),
                    shape = RoundedCornerShape(16.dp),
                    colors = ButtonDefaults.buttonColors(containerColor = palette.fabBg, contentColor = palette.fabFg)
                ) {
                    val label = when {
                        editingTx != null -> "Simpan Perubahan"
                        txType == "income" && selectedCat?.isSalaryTrigger == true -> "Catat Gaji & Periode Baru"
                        txType == "income" -> "Simpan Pemasukan"
                        txType == "saving" -> "Simpan ke Tabungan"
                        else -> "Simpan Pengeluaran"
                    }
                    Text(label, fontSize = 14.sp, fontWeight = FontWeight.Bold)
                }

                if (editingTx == null) {
                    Box(
                        modifier = Modifier
                            .size(52.dp)
                            .clip(RoundedCornerShape(16.dp))
                            .background(Color(0xFF157A4C))
                            .clickable {
                                val intent = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).apply {
                                    putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
                                    putExtra(RecognizerIntent.EXTRA_LANGUAGE, "id-ID")
                                    putExtra(RecognizerIntent.EXTRA_PROMPT, "Ucapkan misal: parkir 2rb atau kopi 25rb")
                                }
                                try {
                                    speechLauncher.launch(intent)
                                } catch (_: Exception) {
                                    vnMessage = "Layanan pengenal suara tidak tersedia di HP ini."
                                }
                            },
                        contentAlignment = Alignment.Center
                    ) {
                        Icon(Icons.Outlined.Mic, contentDescription = "Catat lewat suara VN", tint = Color.White, modifier = Modifier.size(22.dp))
                    }
                }
            }
        }
    }
}
