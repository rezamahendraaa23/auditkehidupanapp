package id.auditkehidupan.app.ui.screens

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.ChevronLeft
import androidx.compose.material.icons.rounded.ChevronRight
import androidx.compose.material3.Icon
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
import androidx.compose.ui.draw.blur
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import id.auditkehidupan.app.data.AuditUiState
import id.auditkehidupan.app.engine.Formatters
import id.auditkehidupan.app.model.Transaction
import id.auditkehidupan.app.ui.theme.LocalAuditPalette
import id.auditkehidupan.app.ui.theme.categoryIconVector
import id.auditkehidupan.app.ui.theme.parseHexColor
import java.time.LocalDate
import java.time.YearMonth

@Composable
fun KalenderScreen(
    ui: AuditUiState,
    onEditTransaction: (Transaction) -> Unit,
    modifier: Modifier = Modifier
) {
    val palette = LocalAuditPalette.current
    val privacyHidden = ui.db.settings.privacyHidden
    val blurMod = if (privacyHidden) Modifier.blur(6.dp) else Modifier

    var modeTab by rememberSaveable { mutableIntStateOf(0) } // 0 = Kalender Harian, 1 = Audit Periode
    val today = remember(ui.todayIso) { Formatters.parseIso(ui.todayIso) ?: LocalDate.now() }
    var viewYear by rememberSaveable { mutableIntStateOf(today.year) }
    var viewMonth by rememberSaveable { mutableIntStateOf(today.monthValue) }
    var selectedDateIso by rememberSaveable { mutableStateOf(ui.todayIso) }

    val activeTxs = remember(ui.db.transactions) { ui.db.transactions.filter { it.deletedAt == null } }
    val catMap = remember(ui.db.categories) { ui.db.categories.associateBy { it.id } }

    val expenseByDate = remember(activeTxs) {
        val m = HashMap<String, Long>()
        for (tx in activeTxs) {
            if (tx.type == "expense") m[tx.date] = (m[tx.date] ?: 0L) + tx.amount
        }
        m
    }

    val salaryDates = remember(activeTxs, ui.db.categories) {
        val salaryIds = ui.db.categories.filter { it.isSalaryTrigger }.map { it.id }.toSet()
        activeTxs.filter { it.type == "income" && salaryIds.contains(it.categoryId) }.map { it.date }.toSet()
    }

    val ym = remember(viewYear, viewMonth) { YearMonth.of(viewYear, viewMonth) }
    val monthTotalExpense = remember(ym, expenseByDate) {
        val prefix = String.format("%04d-%02d-", ym.year, ym.monthValue)
        expenseByDate.entries.filter { it.key.startsWith(prefix) }.sumOf { it.value }
    }
    val maxDayExpense = remember(ym, expenseByDate) {
        val prefix = String.format("%04d-%02d-", ym.year, ym.monthValue)
        expenseByDate.entries.filter { it.key.startsWith(prefix) }.maxOfOrNull { it.value } ?: 1L
    }

    val selectedDayTxs = remember(activeTxs, selectedDateIso) {
        activeTxs.filter { it.date == selectedDateIso }.sortedByDescending { it.createdAt }
    }

    LazyColumn(
        modifier = modifier.fillMaxSize(),
        contentPadding = PaddingValues(start = 16.dp, end = 16.dp, top = 4.dp, bottom = 112.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp)
    ) {
        // Switcher: Kalender Harian vs Audit Periode
        item(key = "kal_tabs") {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(18.dp))
                    .background(palette.bgSurface)
                    .border(1.dp, palette.borderSubtle, RoundedCornerShape(18.dp))
                    .padding(4.dp),
                horizontalArrangement = Arrangement.spacedBy(4.dp)
            ) {
                listOf("Kalender Harian", "Audit Periode").forEachIndexed { idx, label ->
                    val active = idx == modeTab
                    Box(
                        modifier = Modifier
                            .weight(1f)
                            .clip(RoundedCornerShape(14.dp))
                            .background(if (active) palette.fabBg else Color.Transparent)
                            .clickable { modeTab = idx }
                            .padding(vertical = 10.dp),
                        contentAlignment = Alignment.Center
                    ) {
                        Text(
                            text = label,
                            color = if (active) palette.fabFg else palette.textSecondary,
                            fontSize = 12.sp,
                            fontWeight = FontWeight.Bold
                        )
                    }
                }
            }
        }

        if (modeTab == 0) {
            // Heatmap Month Calendar Card
            item(key = "cal_card") {
                val shape = RoundedCornerShape(22.dp)
                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .clip(shape)
                        .background(palette.bgSurface)
                        .border(1.dp, palette.borderSubtle, shape)
                        .padding(14.dp),
                    verticalArrangement = Arrangement.spacedBy(10.dp)
                ) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(8.dp)
                        ) {
                            Box(
                                modifier = Modifier
                                    .size(34.dp)
                                    .clip(CircleShape)
                                    .background(palette.bgSurface2)
                                    .clickable {
                                        val prev = ym.minusMonths(1)
                                        viewYear = prev.year
                                        viewMonth = prev.monthValue
                                    },
                                contentAlignment = Alignment.Center
                            ) {
                                Icon(Icons.Rounded.ChevronLeft, contentDescription = "Bulan lalu", tint = palette.textPrimary, modifier = Modifier.size(18.dp))
                            }
                            Text(
                                text = Formatters.formatMonthYear(viewYear, viewMonth),
                                color = palette.textPrimary,
                                fontSize = 15.sp,
                                fontWeight = FontWeight.Bold
                            )
                            Box(
                                modifier = Modifier
                                    .size(34.dp)
                                    .clip(CircleShape)
                                    .background(palette.bgSurface2)
                                    .clickable {
                                        val next = ym.plusMonths(1)
                                        viewYear = next.year
                                        viewMonth = next.monthValue
                                    },
                                contentAlignment = Alignment.Center
                            ) {
                                Icon(Icons.Rounded.ChevronRight, contentDescription = "Bulan depan", tint = palette.textPrimary, modifier = Modifier.size(18.dp))
                            }
                        }
                        Text(
                            text = Formatters.formatRupiah(monthTotalExpense, true),
                            color = palette.dangerFg,
                            fontSize = 13.sp,
                            fontWeight = FontWeight.Bold,
                            modifier = blurMod
                        )
                    }

                    // Day-of-week header
                    Row(modifier = Modifier.fillMaxWidth()) {
                        listOf("Sen", "Sel", "Rab", "Kam", "Jum", "Sab", "Min").forEach { d ->
                            Box(modifier = Modifier.weight(1f), contentAlignment = Alignment.Center) {
                                Text(d, color = palette.textMuted, fontSize = 10.5.sp, fontWeight = FontWeight.SemiBold)
                            }
                        }
                    }

                    // Heatmap cells
                    val firstDowOffset = ym.atDay(1).dayOfWeek.value - 1 // 0 = Mon
                    val totalDays = ym.lengthOfMonth()
                    val totalCells = ((firstDowOffset + totalDays + 6) / 7) * 7
                    val rows = totalCells / 7

                    Column(verticalArrangement = Arrangement.spacedBy(5.dp)) {
                        for (r in 0 until rows) {
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.spacedBy(5.dp)
                            ) {
                                for (c in 0 until 7) {
                                    val dayNum = r * 7 + c - firstDowOffset + 1
                                    if (dayNum !in 1..totalDays) {
                                        Spacer(Modifier.weight(1f).aspectRatio(1f))
                                    } else {
                                        val iso = ym.atDay(dayNum).toString()
                                        val exp = expenseByDate[iso] ?: 0L
                                        val isSelected = iso == selectedDateIso
                                        val isSalary = salaryDates.contains(iso)
                                        val ratio = if (exp > 0L) (exp.toFloat() / maxDayExpense).coerceIn(0f, 1f) else 0f

                                        val cellBg = when {
                                            exp <= 0L -> palette.bgSurface2
                                            palette.isDark -> when {
                                                ratio > 0.72f -> Color(0xFFEDEDF2)
                                                ratio > 0.45f -> Color(0xFFA9A9B5)
                                                ratio > 0.2f -> Color(0xFF5D5D6A)
                                                else -> Color(0xFF34343E)
                                            }
                                            else -> when {
                                                ratio > 0.72f -> Color(0xFF111622)
                                                ratio > 0.45f -> Color(0xFF525A6B)
                                                ratio > 0.2f -> Color(0xFF9EA6B8)
                                                else -> Color(0xFFD3D8E3)
                                            }
                                        }
                                        val numColor = when {
                                            exp <= 0L -> palette.textSecondary
                                            palette.isDark && ratio > 0.45f -> Color(0xFF09090B)
                                            !palette.isDark && ratio > 0.45f -> Color.White
                                            else -> palette.textPrimary
                                        }

                                        Box(
                                            modifier = Modifier
                                                .weight(1f)
                                                .aspectRatio(1f)
                                                .clip(RoundedCornerShape(10.dp))
                                                .background(cellBg)
                                                .border(
                                                    width = if (isSelected) 2.dp else 0.dp,
                                                    color = if (isSelected) palette.textPrimary else Color.Transparent,
                                                    shape = RoundedCornerShape(10.dp)
                                                )
                                                .clickable { selectedDateIso = iso },
                                            contentAlignment = Alignment.Center
                                        ) {
                                            Text(
                                                text = "$dayNum",
                                                color = numColor,
                                                fontSize = 11.5.sp,
                                                fontWeight = FontWeight.Bold
                                            )
                                            if (isSalary) {
                                                Box(
                                                    modifier = Modifier
                                                        .align(Alignment.TopEnd)
                                                        .padding(3.dp)
                                                        .size(5.dp)
                                                        .clip(CircleShape)
                                                        .background(palette.safeFg)
                                                )
                                            }
                                        }
                                    }
                                }
                            }
                        }
                    }
                }
            }

            // Selected Day Detail
            item(key = "day_header") {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Text(
                        text = Formatters.formatDayGroupLabel(selectedDateIso, ui.todayIso),
                        color = palette.textPrimary,
                        fontSize = 14.sp,
                        fontWeight = FontWeight.Bold
                    )
                    Text(
                        text = Formatters.formatRupiah(expenseByDate[selectedDateIso] ?: 0L),
                        color = palette.dangerFg,
                        fontSize = 13.sp,
                        fontWeight = FontWeight.Bold,
                        modifier = blurMod
                    )
                }
            }

            if (selectedDayTxs.isEmpty()) {
                item(key = "day_empty") {
                    EmptyCard("Tidak ada transaksi di tanggal ini", "Ketuk tanggal lain pada heatmap untuk melihat rincian pengeluarannya.")
                }
            } else {
                items(selectedDayTxs, key = { it.id }) { tx ->
                    val cat = catMap[tx.categoryId]
                    val shape = RoundedCornerShape(16.dp)
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .clip(shape)
                            .background(palette.bgSurface)
                            .border(1.dp, palette.borderSubtle, shape)
                            .clickable { onEditTransaction(tx) }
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
                                    .size(36.dp)
                                    .clip(RoundedCornerShape(11.dp))
                                    .background(parseHexColor(cat?.color ?: if (tx.type == "saving") "#157A4C" else "#2B2E38")),
                                contentAlignment = Alignment.Center
                            ) {
                                Icon(
                                    imageVector = categoryIconVector(cat?.icon ?: if (tx.type == "saving") "saving" else "other"),
                                    contentDescription = null,
                                    tint = Color.White,
                                    modifier = Modifier.size(17.dp)
                                )
                            }
                            Column(modifier = Modifier.weight(1f)) {
                                Text(
                                    text = tx.note.ifBlank { cat?.name ?: "Transaksi" },
                                    color = palette.textPrimary,
                                    fontSize = 13.sp,
                                    fontWeight = FontWeight.Bold,
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis
                                )
                                Text(
                                    text = if (tx.type == "saving") "Tabungan" else (cat?.name ?: tx.categoryId),
                                    color = palette.textMuted,
                                    fontSize = 11.sp
                                )
                            }
                        }
                        val sign = if (tx.type == "income") "+" else if (tx.type == "expense") "-" else ""
                        val amtColor = when (tx.type) {
                            "income" -> palette.infoFg
                            "saving" -> palette.safeFg
                            else -> palette.textPrimary
                        }
                        Text(
                            text = "$sign${Formatters.formatRupiah(tx.amount)}",
                            color = amtColor,
                            fontSize = 13.sp,
                            fontWeight = FontWeight.Bold,
                            modifier = blurMod
                        )
                    }
                }
            }
        } else {
            // AUDIT PERIODE (Comparison across all payday cycles)
            items(ui.periods, key = { it.period.id }) { ps ->
                val shape = RoundedCornerShape(20.dp)
                val topCat = ps.categories.maxByOrNull { it.spent }
                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .clip(shape)
                        .background(palette.bgSurface)
                        .border(1.dp, if (ps.period.isActive) palette.safeFg else palette.borderSubtle, shape)
                        .padding(14.dp),
                    verticalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Text(ps.period.label, color = palette.textPrimary, fontSize = 14.sp, fontWeight = FontWeight.Bold)
                        if (ps.period.isActive) {
                            Box(
                                modifier = Modifier
                                    .clip(CircleShape)
                                    .background(palette.safeBg)
                                    .padding(horizontal = 8.dp, vertical = 3.dp)
                            ) {
                                Text("Aktif", color = palette.safeFg, fontSize = 10.sp, fontWeight = FontWeight.Bold)
                            }
                        }
                    }
                    Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                        Column {
                            Text("Masuk", color = palette.textMuted, fontSize = 10.5.sp)
                            Text(Formatters.formatRupiah(ps.totalIncome, true), color = palette.infoFg, fontSize = 13.sp, fontWeight = FontWeight.Bold, modifier = blurMod)
                        }
                        Column {
                            Text("Keluar", color = palette.textMuted, fontSize = 10.5.sp)
                            Text(Formatters.formatRupiah(ps.totalExpense, true), color = palette.dangerFg, fontSize = 13.sp, fontWeight = FontWeight.Bold, modifier = blurMod)
                        }
                        Column(horizontalAlignment = Alignment.End) {
                            Text("Tabungan", color = palette.textMuted, fontSize = 10.5.sp)
                            Text("${String.format("%.1f", ps.savingsRatePercent)}%", color = palette.safeFg, fontSize = 13.sp, fontWeight = FontWeight.Bold)
                        }
                    }
                    if (topCat != null && topCat.spent > 0L) {
                        Text(
                            text = "Pos terbesar: ${topCat.category.name} (${Formatters.formatRupiah(topCat.spent, true)})",
                            color = palette.textSecondary,
                            fontSize = 11.5.sp
                        )
                    }
                }
            }
        }
    }
}
