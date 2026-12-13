package id.auditkehidupan.app.ui.screens

import androidx.compose.animation.core.Animatable
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.detectHorizontalDragGestures
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.DeleteOutline
import androidx.compose.material.icons.outlined.Edit
import androidx.compose.material.icons.outlined.FileDownload
import androidx.compose.material.icons.outlined.Search
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.blur
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import id.auditkehidupan.app.data.AuditUiState
import id.auditkehidupan.app.engine.Formatters
import id.auditkehidupan.app.model.Category
import id.auditkehidupan.app.model.Transaction
import id.auditkehidupan.app.ui.theme.LocalAuditPalette
import id.auditkehidupan.app.ui.theme.categoryIconVector
import id.auditkehidupan.app.ui.theme.parseHexColor
import kotlinx.coroutines.launch
import kotlin.math.roundToInt

/**
 * Ultra-fast 120Hz LazyColumn transaction history with:
 * - Instant search & type/scope filters + CSV export
 * - Bidirectional native swipe: Swipe LEFT -> Delete (Red + Undo), Swipe RIGHT -> Edit (Cobalt)
 */
@Composable
fun RiwayatScreen(
    ui: AuditUiState,
    onEditTransaction: (Transaction) -> Unit,
    onDeleteTransaction: (String) -> Unit,
    onExportCsv: () -> Unit,
    modifier: Modifier = Modifier
) {
    val palette = LocalAuditPalette.current
    val privacyHidden = ui.db.settings.privacyHidden
    val blurMod = if (privacyHidden) Modifier.blur(6.dp) else Modifier

    var query by rememberSaveable { mutableStateOf("") }
    var typeFilter by rememberSaveable { mutableStateOf("all") } // all | expense | income | saving
    var scopeFilter by rememberSaveable { mutableStateOf("period") } // period | all

    val catMap = remember(ui.db.categories) { ui.db.categories.associateBy { it.id } }

    val grouped = remember(ui.db.transactions, ui.selectedSummary, query, typeFilter, scopeFilter, catMap) {
        val base = if (scopeFilter == "all") {
            ui.db.transactions.filter { it.deletedAt == null }
        } else {
            ui.selectedSummary?.transactions ?: emptyList()
        }
        val q = query.trim().lowercase()
        val filtered = base.filter { tx ->
            if (typeFilter != "all" && tx.type != typeFilter) return@filter false
            if (q.isNotEmpty()) {
                val catName = if (tx.type == "saving") "tabungan" else (catMap[tx.categoryId]?.name ?: "").lowercase()
                if (!tx.note.lowercase().contains(q) && !catName.contains(q)) return@filter false
            }
            true
        }.sortedWith(compareByDescending<Transaction> { it.date }.thenByDescending { it.createdAt })

        val map = LinkedHashMap<String, MutableList<Transaction>>()
        for (tx in filtered) {
            map.getOrPut(tx.date) { mutableListOf() }.add(tx)
        }
        map.entries.map { (date, list) ->
            Triple(date, list.filter { it.type == "expense" }.sumOf { it.amount }, list.toList())
        }
    }

    LazyColumn(
        modifier = modifier.fillMaxSize(),
        contentPadding = PaddingValues(start = 16.dp, end = 16.dp, top = 4.dp, bottom = 112.dp),
        verticalArrangement = Arrangement.spacedBy(10.dp)
    ) {
        // Search + CSV button
        item(key = "search_bar") {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(8.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                Row(
                    modifier = Modifier
                        .weight(1f)
                        .clip(RoundedCornerShape(16.dp))
                        .background(palette.bgSurface)
                        .border(1.dp, palette.borderSubtle, RoundedCornerShape(16.dp))
                        .padding(horizontal = 12.dp, vertical = 12.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    Icon(Icons.Outlined.Search, contentDescription = null, tint = palette.textMuted, modifier = Modifier.size(18.dp))
                    Box(modifier = Modifier.weight(1f)) {
                        if (query.isEmpty()) {
                            Text("Cari catatan atau kategori...", color = palette.textMuted, fontSize = 13.sp)
                        }
                        BasicTextField(
                            value = query,
                            onValueChange = { query = it },
                            singleLine = true,
                            textStyle = TextStyle(color = palette.textPrimary, fontSize = 13.sp),
                            cursorBrush = SolidColor(palette.textPrimary),
                            modifier = Modifier.fillMaxWidth()
                        )
                    }
                }
                Box(
                    modifier = Modifier
                        .size(44.dp)
                        .clip(RoundedCornerShape(16.dp))
                        .background(palette.bgSurface)
                        .border(1.dp, palette.borderSubtle, RoundedCornerShape(16.dp))
                        .clickable(onClick = onExportCsv),
                    contentAlignment = Alignment.Center
                ) {
                    Icon(Icons.Outlined.FileDownload, contentDescription = "Ekspor CSV", tint = palette.textPrimary, modifier = Modifier.size(19.dp))
                }
            }
        }

        // Filter chips
        item(key = "filters") {
            LazyRow(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                item {
                    FilterPill(
                        label = if (scopeFilter == "period") "Periode ini" else "Semua waktu",
                        active = scopeFilter == "all",
                        onClick = { scopeFilter = if (scopeFilter == "period") "all" else "period" }
                    )
                }
                items(
                    listOf(
                        "all" to "Semua",
                        "expense" to "Keluar",
                        "income" to "Masuk",
                        "saving" to "Tabungan"
                    )
                ) { (id, label) ->
                    FilterPill(label = label, active = typeFilter == id, onClick = { typeFilter = id })
                }
            }
        }

        item(key = "swipe_hint") {
            Text(
                text = "Geser kiri untuk Hapus · Geser kanan untuk Edit",
                color = palette.textMuted,
                fontSize = 11.sp
            )
        }

        if (grouped.isEmpty()) {
            item(key = "empty") {
                EmptyCard("Belum ada transaksi", "Coba ubah filter atau tekan tombol + di bawah untuk mencatat transaksi baru.")
            }
        } else {
            grouped.forEach { (date, dayExpense, txs) ->
                item(key = "hdr_$date") {
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(top = 4.dp),
                        horizontalArrangement = Arrangement.SpaceBetween
                    ) {
                        Text(
                            text = Formatters.formatDayGroupLabel(date, ui.todayIso),
                            color = palette.textSecondary,
                            fontSize = 12.sp,
                            fontWeight = FontWeight.Bold
                        )
                        if (dayExpense > 0L) {
                            Text(
                                text = "-${Formatters.formatRupiah(dayExpense)}",
                                color = palette.textMuted,
                                fontSize = 12.sp,
                                fontWeight = FontWeight.SemiBold,
                                modifier = blurMod
                            )
                        }
                    }
                }

                items(txs, key = { it.id }) { tx ->
                    BidirectionalSwipeTxRow(
                        tx = tx,
                        category = catMap[tx.categoryId],
                        blurMod = blurMod,
                        onEdit = { onEditTransaction(tx) },
                        onDelete = { onDeleteTransaction(tx.id) }
                    )
                }
            }
        }
    }
}

@Composable
private fun FilterPill(label: String, active: Boolean, onClick: () -> Unit) {
    val palette = LocalAuditPalette.current
    Box(
        modifier = Modifier
            .clip(CircleShape)
            .background(if (active) palette.fabBg else palette.bgSurface)
            .border(1.dp, if (active) palette.fabBg else palette.borderSubtle, CircleShape)
            .clickable(onClick = onClick)
            .padding(horizontal = 12.dp, vertical = 7.dp)
    ) {
        Text(
            text = label,
            color = if (active) palette.fabFg else palette.textSecondary,
            fontSize = 11.5.sp,
            fontWeight = FontWeight.SemiBold
        )
    }
}

@Composable
private fun BidirectionalSwipeTxRow(
    tx: Transaction,
    category: Category?,
    blurMod: Modifier,
    onEdit: () -> Unit,
    onDelete: () -> Unit
) {
    val palette = LocalAuditPalette.current
    val haptic = LocalHapticFeedback.current
    val scope = rememberCoroutineScope()
    val offsetX = remember { Animatable(0f) }
    val shape = RoundedCornerShape(16.dp)

    Box(
        modifier = Modifier
            .fillMaxWidth()
            .clip(shape)
    ) {
        // Right swipe reveal: Edit (Cobalt)
        if (offsetX.value > 4f) {
            Row(
                modifier = Modifier
                    .matchParentSize()
                    .background(Color(0xFF1958B8))
                    .padding(start = 18.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(6.dp)
            ) {
                Icon(Icons.Outlined.Edit, contentDescription = null, tint = Color.White, modifier = Modifier.size(16.dp))
                Text("Edit", color = Color.White, fontSize = 12.sp, fontWeight = FontWeight.Bold)
            }
        }

        // Left swipe reveal: Delete (Crimson)
        if (offsetX.value < -4f) {
            Row(
                modifier = Modifier
                    .matchParentSize()
                    .background(Color(0xFFB82535))
                    .padding(end = 18.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.End
            ) {
                Icon(Icons.Outlined.DeleteOutline, contentDescription = null, tint = Color.White, modifier = Modifier.size(16.dp))
                Text(" Hapus", color = Color.White, fontSize = 12.sp, fontWeight = FontWeight.Bold)
            }
        }

        // Foreground transaction row
        Row(
            modifier = Modifier
                .offset { IntOffset(offsetX.value.roundToInt(), 0) }
                .fillMaxWidth()
                .clip(shape)
                .background(palette.bgSurface)
                .border(1.dp, palette.borderSubtle, shape)
                .pointerInput(tx.id) {
                    var armed = false
                    detectHorizontalDragGestures(
                        onHorizontalDrag = { change, dragAmount ->
                            change.consume()
                            val next = (offsetX.value + dragAmount).coerceIn(-260f, 180f)
                            if (!armed && (next < -150f || next > 110f)) {
                                armed = true
                                haptic.performHapticFeedback(HapticFeedbackType.LongPress)
                            } else if (armed && next in -130f..90f) {
                                armed = false
                            }
                            scope.launch { offsetX.snapTo(next) }
                        },
                        onDragEnd = {
                            val cur = offsetX.value
                            scope.launch {
                                when {
                                    cur < -150f -> {
                                        offsetX.animateTo(-420f)
                                        onDelete()
                                    }
                                    cur > 110f -> {
                                        offsetX.animateTo(0f)
                                        onEdit()
                                    }
                                    else -> offsetX.animateTo(0f)
                                }
                            }
                        },
                        onDragCancel = {
                            scope.launch { offsetX.animateTo(0f) }
                        }
                    )
                }
                .clickable(onClick = onEdit)
                .padding(12.dp),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically
        ) {
            Row(
                modifier = Modifier.weight(1f),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(10.dp)
            ) {
                Box(
                    modifier = Modifier
                        .size(38.dp)
                        .clip(RoundedCornerShape(12.dp))
                        .background(parseHexColor(category?.color ?: if (tx.type == "saving") "#157A4C" else "#2B2E38")),
                    contentAlignment = Alignment.Center
                ) {
                    Icon(
                        imageVector = categoryIconVector(category?.icon ?: if (tx.type == "saving") "saving" else "other"),
                        contentDescription = null,
                        tint = Color.White,
                        modifier = Modifier.size(18.dp)
                    )
                }
                Column(modifier = Modifier.weight(1f)) {
                    Text(
                        text = tx.note.ifBlank { category?.name ?: "Transaksi" },
                        color = palette.textPrimary,
                        fontSize = 13.5.sp,
                        fontWeight = FontWeight.Bold,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis
                    )
                    Text(
                        text = if (tx.type == "saving") "Tabungan" else (category?.name ?: tx.categoryId),
                        color = palette.textMuted,
                        fontSize = 11.sp
                    )
                }
            }
            val sign = when (tx.type) {
                "income" -> "+"
                "expense" -> "-"
                else -> ""
            }
            val amtColor = when (tx.type) {
                "income" -> palette.infoFg
                "saving" -> palette.safeFg
                else -> palette.textPrimary
            }
            Text(
                text = "$sign${Formatters.formatRupiah(tx.amount)}",
                color = amtColor,
                fontSize = 13.5.sp,
                fontWeight = FontWeight.Bold,
                modifier = blurMod
            )
        }
    }
}
