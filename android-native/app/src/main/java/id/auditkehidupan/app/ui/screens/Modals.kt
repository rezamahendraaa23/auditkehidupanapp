package id.auditkehidupan.app.ui.screens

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
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Checkbox
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Text
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import id.auditkehidupan.app.data.AuditUiState
import id.auditkehidupan.app.engine.Formatters
import id.auditkehidupan.app.model.Category
import id.auditkehidupan.app.model.CategoryBudgetProgress
import id.auditkehidupan.app.model.Defaults
import id.auditkehidupan.app.model.RecurringBill
import id.auditkehidupan.app.model.SavingsGoal
import id.auditkehidupan.app.ui.theme.LocalAuditPalette
import id.auditkehidupan.app.ui.theme.categoryIconVector
import id.auditkehidupan.app.ui.theme.parseHexColor

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun FlowBreakdownSheet(
    kind: String, // "income" | "expense" | "saving"
    ui: AuditUiState,
    onDismiss: () -> Unit
) {
    val palette = LocalAuditPalette.current
    val summary = ui.selectedSummary ?: return
    val catMap = remember(ui.db.categories) { ui.db.categories.associateBy { it.id } }

    val rows = remember(kind, summary, catMap) {
        val grouped = HashMap<String, Pair<Long, Int>>()
        for (tx in summary.transactions) {
            if (tx.deletedAt != null || tx.type != kind) continue
            val cur = grouped[tx.categoryId] ?: (0L to 0)
            grouped[tx.categoryId] = (cur.first + tx.amount) to (cur.second + 1)
        }
        grouped.entries
            .map { (catId, pair) -> Triple(catMap[catId], pair.first, pair.second) }
            .sortedByDescending { it.second }
    }
    val grandTotal = rows.sumOf { it.second }.coerceAtLeast(1L)

    ModalBottomSheet(
        onDismissRequest = onDismiss,
        sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true),
        containerColor = palette.bgSurface
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .navigationBarsPadding()
                .verticalScroll(rememberScrollState())
                .padding(horizontal = 16.dp, vertical = 4.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp)
        ) {
            Text(
                text = when (kind) {
                    "income" -> "Rincian Pemasukan"
                    "saving" -> "Rincian Tabungan"
                    else -> "Rincian Pengeluaran"
                },
                color = palette.textPrimary,
                fontSize = 18.sp,
                fontWeight = FontWeight.Bold
            )
            Text(summary.period.label, color = palette.textMuted, fontSize = 12.sp)

            if (rows.isEmpty()) {
                Text("Belum ada transaksi di periode ini.", color = palette.textMuted, fontSize = 13.sp)
            } else {
                rows.forEach { (cat, total, count) ->
                    val pct = (total.toFloat() / grandTotal) * 100f
                    val color = parseHexColor(cat?.color ?: if (kind == "saving") "#157A4C" else "#2B2E38")
                    Column(
                        modifier = Modifier
                            .fillMaxWidth()
                            .clip(RoundedCornerShape(16.dp))
                            .background(palette.bgCanvas)
                            .border(1.dp, palette.borderSubtle, RoundedCornerShape(16.dp))
                            .padding(12.dp),
                        verticalArrangement = Arrangement.spacedBy(6.dp)
                    ) {
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Column {
                                Text(cat?.name ?: if (kind == "saving") "Tabungan" else "Lainnya", color = palette.textPrimary, fontSize = 13.5.sp, fontWeight = FontWeight.Bold)
                                Text("$count transaksi · ${pct.toInt()}%", color = palette.textMuted, fontSize = 11.sp)
                            }
                            Text(Formatters.formatRupiah(total), color = palette.textPrimary, fontSize = 13.5.sp, fontWeight = FontWeight.Bold)
                        }
                        Box(modifier = Modifier.fillMaxWidth().height(5.dp).clip(CircleShape).background(palette.bgSurface2)) {
                            Box(modifier = Modifier.fillMaxWidth((pct / 100f).coerceIn(0.03f, 1f)).height(5.dp).clip(CircleShape).background(color))
                        }
                    }
                }
            }
            Spacer(Modifier.height(16.dp))
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun HomeDeckEditorSheet(
    ui: AuditUiState,
    onSave: (List<String>) -> Unit,
    onDismiss: () -> Unit
) {
    val palette = LocalAuditPalette.current
    var selected by remember {
        mutableStateOf(ui.db.settings.homeDeckCards.ifEmpty { Defaults.DEFAULT_HOME_DECK_CARDS }.take(3))
    }

    val smartOptions = listOf(
        Triple("savings", "Tabungan Periode", "#157A4C"),
        Triple("bills", "Tagihan Rutin", "#1958B8"),
        Triple("top_expense", "Pengeluaran Terbesar", "#8F2D5E"),
        Triple("daily_safe", "Batas Aman Harian", "#0F6E7A"),
        Triple("total_expense", "Total Pengeluaran", "#B82535")
    )
    val catOptions = ui.db.categories
        .filter { it.kind == "expense" && it.deletedAt == null }
        .sortedBy { it.sortOrder }
        .map { Triple("cat:${it.id}", it.name, it.color) }

    fun toggle(id: String) {
        selected = when {
            selected.contains(id) -> selected - id
            selected.size >= 3 -> selected.take(2) + id
            else -> selected + id
        }
    }

    ModalBottomSheet(
        onDismissRequest = onDismiss,
        sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true),
        containerColor = palette.bgSurface
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .navigationBarsPadding()
                .verticalScroll(rememberScrollState())
                .padding(horizontal = 16.dp, vertical = 4.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp)
        ) {
            Text("Atur 3 Kartu Sorotan Depan (${selected.size}/3)", color = palette.textPrimary, fontSize = 17.sp, fontWeight = FontWeight.Bold)
            Text("Pilih hingga 3 kartu favorit untuk tampil di halaman Ringkasan.", color = palette.textMuted, fontSize = 12.sp)

            (smartOptions + catOptions).forEach { (id, title, hex) ->
                val idx = selected.indexOf(id)
                val active = idx >= 0
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .clip(RoundedCornerShape(16.dp))
                        .background(if (active) palette.bgSurface2 else palette.bgCanvas)
                        .border(1.dp, if (active) palette.textPrimary else palette.borderSubtle, RoundedCornerShape(16.dp))
                        .clickable { toggle(id) }
                        .padding(12.dp),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                        Box(modifier = Modifier.size(12.dp).clip(CircleShape).background(parseHexColor(hex)))
                        Text(title, color = palette.textPrimary, fontSize = 13.sp, fontWeight = FontWeight.Bold)
                    }
                    Box(
                        modifier = Modifier
                            .clip(CircleShape)
                            .background(if (active) palette.fabBg else palette.bgSurface2)
                            .padding(horizontal = 10.dp, vertical = 4.dp)
                    ) {
                        Text(
                            if (active) "#${idx + 1}" else "+",
                            color = if (active) palette.fabFg else palette.textMuted,
                            fontSize = 11.sp,
                            fontWeight = FontWeight.Bold
                        )
                    }
                }
            }

            Spacer(Modifier.height(6.dp))
            Button(
                onClick = {
                    if (selected.isNotEmpty()) {
                        onSave(selected.take(3))
                        onDismiss()
                    }
                },
                enabled = selected.isNotEmpty(),
                modifier = Modifier.fillMaxWidth().height(50.dp),
                shape = RoundedCornerShape(16.dp),
                colors = ButtonDefaults.buttonColors(containerColor = palette.fabBg, contentColor = palette.fabFg)
            ) {
                Text("Simpan ${selected.size} Kartu Depan", fontWeight = FontWeight.Bold)
            }
            Spacer(Modifier.height(14.dp))
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun CategorySpendingSheet(
    item: CategoryBudgetProgress,
    ui: AuditUiState,
    onEditCategory: () -> Unit,
    onAddExpense: () -> Unit,
    onDismiss: () -> Unit
) {
    val palette = LocalAuditPalette.current
    val summary = ui.selectedSummary ?: return
    val txs = remember(item, summary) {
        summary.transactions
            .filter { it.deletedAt == null && it.type == "expense" && it.categoryId == item.category.id }
            .sortedByDescending { it.date }
    }

    ModalBottomSheet(
        onDismissRequest = onDismiss,
        sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true),
        containerColor = palette.bgSurface
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .navigationBarsPadding()
                .verticalScroll(rememberScrollState())
                .padding(horizontal = 16.dp, vertical = 4.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp)
        ) {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                Box(
                    modifier = Modifier.size(40.dp).clip(RoundedCornerShape(12.dp)).background(parseHexColor(item.category.color)),
                    contentAlignment = Alignment.Center
                ) {
                    Icon(categoryIconVector(item.category.icon), contentDescription = null, tint = Color.White, modifier = Modifier.size(20.dp))
                }
                Column {
                    Text(item.category.name, color = palette.textPrimary, fontSize = 18.sp, fontWeight = FontWeight.Bold)
                    Text("Terpakai ${Formatters.formatRupiah(item.spent)} (${txs.size} transaksi)", color = palette.textMuted, fontSize = 12.sp)
                }
            }

            if (txs.isEmpty()) {
                Text("Belum ada pengeluaran di kategori ini pada periode ini.", color = palette.textMuted, fontSize = 13.sp)
            } else {
                txs.take(30).forEach { tx ->
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .clip(RoundedCornerShape(14.dp))
                            .background(palette.bgCanvas)
                            .padding(horizontal = 12.dp, vertical = 10.dp),
                        horizontalArrangement = Arrangement.SpaceBetween
                    ) {
                        Column(modifier = Modifier.weight(1f)) {
                            Text(tx.note.ifBlank { item.category.name }, color = palette.textPrimary, fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
                            Text(Formatters.formatMediumDate(tx.date), color = palette.textMuted, fontSize = 11.sp)
                        }
                        Text(Formatters.formatRupiah(tx.amount), color = palette.textPrimary, fontSize = 13.sp, fontWeight = FontWeight.Bold)
                    }
                }
            }

            Row(modifier = Modifier.fillMaxWidth().padding(vertical = 8.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                Button(
                    onClick = { onDismiss(); onEditCategory() },
                    modifier = Modifier.weight(1f).height(48.dp),
                    shape = RoundedCornerShape(14.dp),
                    colors = ButtonDefaults.buttonColors(containerColor = palette.bgSurface2, contentColor = palette.textPrimary)
                ) {
                    Text("Atur Kategori", fontWeight = FontWeight.Bold)
                }
                Button(
                    onClick = { onDismiss(); onAddExpense() },
                    modifier = Modifier.weight(1f).height(48.dp),
                    shape = RoundedCornerShape(14.dp),
                    colors = ButtonDefaults.buttonColors(containerColor = palette.fabBg, contentColor = palette.fabFg)
                ) {
                    Text("+ Catat", fontWeight = FontWeight.Bold)
                }
            }
            Spacer(Modifier.height(10.dp))
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun CategoryEditorSheet(
    editing: Category?,
    defaultExpenseId: String,
    onSave: (Category, isNew: Boolean, makeDefault: Boolean) -> Unit,
    onDismiss: () -> Unit
) {
    val palette = LocalAuditPalette.current
    var name by remember { mutableStateOf(editing?.name ?: "") }
    var budgetType by remember { mutableStateOf(editing?.budgetType ?: "fixed") }
    var budgetValText by remember { mutableStateOf(if ((editing?.budgetValue ?: 0.0) > 0) editing!!.budgetValue.toLong().toString() else "") }
    var colorHex by remember { mutableStateOf(editing?.color ?: Defaults.PASS_COLORS.first()) }
    var dailyTracked by remember { mutableStateOf(editing?.showDailyAllowance ?: false) }
    var makeDefault by remember { mutableStateOf(editing?.id == defaultExpenseId) }
    var keywordsText by remember { mutableStateOf(editing?.keywords?.joinToString(", ") ?: "") }

    val fieldColors = OutlinedTextFieldDefaults.colors(
        focusedBorderColor = palette.textPrimary,
        unfocusedBorderColor = palette.borderStrong,
        focusedTextColor = palette.textPrimary,
        unfocusedTextColor = palette.textPrimary,
        cursorColor = palette.textPrimary
    )

    ModalBottomSheet(
        onDismissRequest = onDismiss,
        sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true),
        containerColor = palette.bgSurface
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .navigationBarsPadding()
                .imePadding()
                .verticalScroll(rememberScrollState())
                .padding(horizontal = 16.dp, vertical = 4.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp)
        ) {
            Text(if (editing != null) "Atur Kategori" else "Tambah Kategori Baru", color = palette.textPrimary, fontSize = 18.sp, fontWeight = FontWeight.Bold)

            OutlinedTextField(
                value = name,
                onValueChange = { name = it },
                label = { Text("Nama Kategori") },
                singleLine = true,
                colors = fieldColors,
                modifier = Modifier.fillMaxWidth()
            )

            Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                listOf("fixed" to "Nominal Tetap", "percentage" to "Persentase %", "unlimited" to "Bebas").forEach { (id, label) ->
                    val active = budgetType == id
                    Box(
                        modifier = Modifier
                            .weight(1f)
                            .clip(RoundedCornerShape(12.dp))
                            .background(if (active) palette.fabBg else palette.bgSurface2)
                            .clickable { budgetType = id }
                            .padding(vertical = 10.dp),
                        contentAlignment = Alignment.Center
                    ) {
                        Text(label, color = if (active) palette.fabFg else palette.textSecondary, fontSize = 11.sp, fontWeight = FontWeight.Bold)
                    }
                }
            }

            if (budgetType != "unlimited") {
                OutlinedTextField(
                    value = budgetValText,
                    onValueChange = { budgetValText = it.filter { c -> c.isDigit() || c == '.' } },
                    label = { Text(if (budgetType == "percentage") "Persentase (%)" else "Batas Nominal (Rp)") },
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                    singleLine = true,
                    colors = fieldColors,
                    modifier = Modifier.fillMaxWidth()
                )
            }

            OutlinedTextField(
                value = keywordsText,
                onValueChange = { keywordsText = it },
                label = { Text("Kata Kunci VN (pisah koma)") },
                singleLine = true,
                colors = fieldColors,
                modifier = Modifier.fillMaxWidth()
            )

            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                Defaults.PASS_COLORS.forEach { hex ->
                    Box(
                        modifier = Modifier
                            .size(32.dp)
                            .clip(CircleShape)
                            .background(parseHexColor(hex))
                            .border(if (colorHex == hex) 2.5.dp else 0.dp, palette.textPrimary, CircleShape)
                            .clickable { colorHex = hex }
                    )
                }
            }

            if (budgetType != "unlimited") {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Checkbox(checked = dailyTracked, onCheckedChange = { dailyTracked = it })
                    Text("Tampilkan sisa budget harian di Ringkasan", color = palette.textSecondary, fontSize = 12.5.sp)
                }
            }

            Row(verticalAlignment = Alignment.CenterVertically) {
                Checkbox(checked = makeDefault, onCheckedChange = { makeDefault = it })
                Text("Jadikan kategori bawaan saat tambah pengeluaran", color = palette.textSecondary, fontSize = 12.5.sp)
            }

            Button(
                onClick = {
                    val cleanName = name.trim()
                    if (cleanName.isEmpty()) return@Button
                    val parsedVal = budgetValText.toDoubleOrNull() ?: 0.0
                    val kws = keywordsText.split(",").map { it.trim().lowercase() }.filter { it.isNotEmpty() }
                    val cat = (editing ?: Category(id = Defaults.generateId("cat"), name = cleanName)).copy(
                        name = cleanName,
                        color = colorHex,
                        budgetType = budgetType,
                        budgetValue = if (budgetType == "unlimited") 0.0 else parsedVal,
                        showDailyAllowance = budgetType != "unlimited" && dailyTracked,
                        keywords = kws
                    )
                    onSave(cat, editing == null, makeDefault)
                    onDismiss()
                },
                modifier = Modifier.fillMaxWidth().height(50.dp),
                shape = RoundedCornerShape(16.dp),
                colors = ButtonDefaults.buttonColors(containerColor = palette.fabBg, contentColor = palette.fabFg)
            ) {
                Text("Simpan Kategori", fontWeight = FontWeight.Bold)
            }
            Spacer(Modifier.height(12.dp))
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun BillEditorSheet(
    editing: RecurringBill?,
    onSave: (RecurringBill, isNew: Boolean) -> Unit,
    onDelete: (String) -> Unit,
    onDismiss: () -> Unit
) {
    val palette = LocalAuditPalette.current
    var name by remember { mutableStateOf(editing?.name ?: "") }
    var amountText by remember { mutableStateOf(editing?.amount?.toString() ?: "") }
    var dueDayText by remember { mutableStateOf((editing?.dueDay ?: 1).toString()) }
    var colorHex by remember { mutableStateOf(editing?.color ?: "#1958B8") }

    val fieldColors = OutlinedTextFieldDefaults.colors(
        focusedBorderColor = palette.textPrimary,
        unfocusedBorderColor = palette.borderStrong,
        focusedTextColor = palette.textPrimary,
        unfocusedTextColor = palette.textPrimary,
        cursorColor = palette.textPrimary
    )

    ModalBottomSheet(
        onDismissRequest = onDismiss,
        sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true),
        containerColor = palette.bgSurface
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .navigationBarsPadding()
                .imePadding()
                .padding(horizontal = 16.dp, vertical = 4.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp)
        ) {
            Text(if (editing != null) "Ubah Tagihan Rutin" else "Tambah Tagihan Rutin", color = palette.textPrimary, fontSize = 18.sp, fontWeight = FontWeight.Bold)
            OutlinedTextField(value = name, onValueChange = { name = it }, label = { Text("Nama Tagihan (misal: Listrik, WiFi)") }, singleLine = true, colors = fieldColors, modifier = Modifier.fillMaxWidth())
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                OutlinedTextField(value = amountText, onValueChange = { amountText = it.filter(Char::isDigit) }, label = { Text("Nominal (Rp)") }, keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number), singleLine = true, colors = fieldColors, modifier = Modifier.weight(1.5f))
                OutlinedTextField(value = dueDayText, onValueChange = { dueDayText = it.filter(Char::isDigit).take(2) }, label = { Text("Tgl (1-31)") }, keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number), singleLine = true, colors = fieldColors, modifier = Modifier.weight(1f))
            }
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                Defaults.PASS_COLORS.forEach { hex ->
                    Box(modifier = Modifier.size(30.dp).clip(CircleShape).background(parseHexColor(hex)).border(if (colorHex == hex) 2.5.dp else 0.dp, palette.textPrimary, CircleShape).clickable { colorHex = hex })
                }
            }
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                if (editing != null) {
                    Button(
                        onClick = { onDelete(editing.id); onDismiss() },
                        modifier = Modifier.height(50.dp),
                        shape = RoundedCornerShape(14.dp),
                        colors = ButtonDefaults.buttonColors(containerColor = palette.dangerBg, contentColor = palette.dangerFg)
                    ) {
                        Text("Hapus", fontWeight = FontWeight.Bold)
                    }
                }
                Button(
                    onClick = {
                        val amt = amountText.toLongOrNull() ?: 0L
                        if (name.isBlank() || amt <= 0L) return@Button
                        val bill = (editing ?: RecurringBill(id = Defaults.generateId("bill"), name = name.trim(), amount = amt)).copy(
                            name = name.trim(),
                            amount = amt,
                            dueDay = (dueDayText.toIntOrNull() ?: 1).coerceIn(1, 31),
                            color = colorHex
                        )
                        onSave(bill, editing == null)
                        onDismiss()
                    },
                    modifier = Modifier.weight(1f).height(50.dp),
                    shape = RoundedCornerShape(14.dp),
                    colors = ButtonDefaults.buttonColors(containerColor = palette.fabBg, contentColor = palette.fabFg)
                ) {
                    Text("Simpan Tagihan", fontWeight = FontWeight.Bold)
                }
            }
            Spacer(Modifier.height(12.dp))
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun GoalEditorSheet(
    editing: SavingsGoal?,
    onSave: (SavingsGoal, isNew: Boolean) -> Unit,
    onDelete: (String) -> Unit,
    onDismiss: () -> Unit
) {
    val palette = LocalAuditPalette.current
    var name by remember { mutableStateOf(editing?.name ?: "") }
    var targetText by remember { mutableStateOf(editing?.targetAmount?.toString() ?: "") }
    var initialText by remember { mutableStateOf((editing?.initialSaved ?: 0L).toString()) }
    var colorHex by remember { mutableStateOf(editing?.color ?: "#157A4C") }

    val fieldColors = OutlinedTextFieldDefaults.colors(
        focusedBorderColor = palette.textPrimary,
        unfocusedBorderColor = palette.borderStrong,
        focusedTextColor = palette.textPrimary,
        unfocusedTextColor = palette.textPrimary,
        cursorColor = palette.textPrimary
    )

    ModalBottomSheet(
        onDismissRequest = onDismiss,
        sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true),
        containerColor = palette.bgSurface
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .navigationBarsPadding()
                .imePadding()
                .padding(horizontal = 16.dp, vertical = 4.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp)
        ) {
            Text(if (editing != null) "Ubah Target Tabungan" else "Target Tabungan Baru", color = palette.textPrimary, fontSize = 18.sp, fontWeight = FontWeight.Bold)
            OutlinedTextField(value = name, onValueChange = { name = it }, label = { Text("Nama Target (misal: Dana Darurat)") }, singleLine = true, colors = fieldColors, modifier = Modifier.fillMaxWidth())
            OutlinedTextField(value = targetText, onValueChange = { targetText = it.filter(Char::isDigit) }, label = { Text("Target Nominal (Rp)") }, keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number), singleLine = true, colors = fieldColors, modifier = Modifier.fillMaxWidth())
            OutlinedTextField(value = initialText, onValueChange = { initialText = it.filter(Char::isDigit) }, label = { Text("Saldo Awal Sudah Terkumpul (Rp)") }, keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number), singleLine = true, colors = fieldColors, modifier = Modifier.fillMaxWidth())
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                Defaults.PASS_COLORS.forEach { hex ->
                    Box(modifier = Modifier.size(30.dp).clip(CircleShape).background(parseHexColor(hex)).border(if (colorHex == hex) 2.5.dp else 0.dp, palette.textPrimary, CircleShape).clickable { colorHex = hex })
                }
            }
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                if (editing != null) {
                    Button(
                        onClick = { onDelete(editing.id); onDismiss() },
                        modifier = Modifier.height(50.dp),
                        shape = RoundedCornerShape(14.dp),
                        colors = ButtonDefaults.buttonColors(containerColor = palette.dangerBg, contentColor = palette.dangerFg)
                    ) {
                        Text("Hapus", fontWeight = FontWeight.Bold)
                    }
                }
                Button(
                    onClick = {
                        val tgt = targetText.toLongOrNull() ?: 0L
                        if (name.isBlank() || tgt <= 0L) return@Button
                        val goal = (editing ?: SavingsGoal(id = Defaults.generateId("goal"), name = name.trim(), targetAmount = tgt)).copy(
                            name = name.trim(),
                            targetAmount = tgt,
                            initialSaved = initialText.toLongOrNull() ?: 0L,
                            color = colorHex
                        )
                        onSave(goal, editing == null)
                        onDismiss()
                    },
                    modifier = Modifier.weight(1f).height(50.dp),
                    shape = RoundedCornerShape(14.dp),
                    colors = ButtonDefaults.buttonColors(containerColor = palette.fabBg, contentColor = palette.fabFg)
                ) {
                    Text("Simpan Target", fontWeight = FontWeight.Bold)
                }
            }
            Spacer(Modifier.height(12.dp))
        }
    }
}
