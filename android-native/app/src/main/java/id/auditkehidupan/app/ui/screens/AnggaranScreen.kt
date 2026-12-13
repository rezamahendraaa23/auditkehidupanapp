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
import androidx.compose.material.icons.rounded.Add
import androidx.compose.material.icons.rounded.Check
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
import id.auditkehidupan.app.model.BillPeriodStatus
import id.auditkehidupan.app.model.Category
import id.auditkehidupan.app.model.CategoryBudgetProgress
import id.auditkehidupan.app.model.RecurringBill
import id.auditkehidupan.app.model.SavingsGoal
import id.auditkehidupan.app.ui.components.DeckCardData
import id.auditkehidupan.app.ui.components.SwipeCardDeck3D
import id.auditkehidupan.app.ui.theme.LocalAuditPalette
import id.auditkehidupan.app.ui.theme.categoryIconVector
import id.auditkehidupan.app.ui.theme.parseHexColor
import kotlin.math.abs

@Composable
fun AnggaranScreen(
    ui: AuditUiState,
    subTab: Int,
    onSelectSubTab: (Int) -> Unit,
    onOpenQuickAdd: (type: String, categoryId: String?, goalId: String?) -> Unit,
    onEditCategory: (Category?) -> Unit,
    onOpenCategoryDetail: (CategoryBudgetProgress) -> Unit,
    onEditBill: (RecurringBill?) -> Unit,
    onToggleBillPaid: (BillPeriodStatus) -> Unit,
    onEditGoal: (SavingsGoal?) -> Unit,
    modifier: Modifier = Modifier
) {
    val palette = LocalAuditPalette.current
    val summary = ui.selectedSummary ?: return
    val privacyHidden = ui.db.settings.privacyHidden
    val blurMod = if (privacyHidden) Modifier.blur(6.dp) else Modifier

    var deckView by rememberSaveable { mutableStateOf(true) }
    var catDeckIdx by rememberSaveable { mutableIntStateOf(0) }

    val unpaidCount = ui.activeBills.count { !it.isPaid }
    val subTabs = listOf(
        "Kategori",
        if (unpaidCount > 0) "Tagihan ($unpaidCount)" else "Tagihan",
        "Tabungan"
    )

    val catDeckItems = remember(summary.categories, ui.db.settings.defaultExpenseCategoryId) {
        summary.categories.map { item ->
            val isDefault = item.category.id == ui.db.settings.defaultExpenseCategoryId
            val statusLabel = when (item.status) {
                "exceeded" -> "Melebihi"
                "warning" -> "Hampir habis"
                "safe" -> "Aman"
                else -> "Bebas"
            }
            DeckCardData(
                id = item.category.id,
                eyebrow = (if (isDefault) "★ Bawaan · " else "") + when (item.category.budgetType) {
                    "fixed" -> "Batas ${Formatters.formatRupiah(item.limit ?: 0L, true)}"
                    "percentage" -> "${item.category.budgetValue}% Masuk"
                    else -> "Tanpa batas"
                },
                title = item.category.name,
                subtitle = "Terpakai ${Formatters.formatRupiah(item.spent, true)} · ${item.transactionCount} transaksi",
                amount = item.remaining?.let { abs(it) } ?: item.spent,
                badge = statusLabel,
                progressPct = item.percentUsed?.toFloat()?.coerceIn(0f, 100f),
                rightBottomText = item.dailyBudgetRemaining?.let {
                    "Sisa hari ini ${Formatters.formatRupiah(it, true)}"
                },
                colorHex = item.category.color,
                iconName = item.category.icon,
                actionLabel = "+ Catat",
                onAction = { onOpenQuickAdd("expense", item.category.id, null) },
                onCardClick = { onOpenCategoryDetail(item) }
            )
        }
    }

    LazyColumn(
        modifier = modifier.fillMaxSize(),
        contentPadding = PaddingValues(start = 16.dp, end = 16.dp, top = 4.dp, bottom = 112.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp)
    ) {
        // 3-tab segmented switcher: Kategori / Tagihan / Tabungan
        item(key = "subtabs") {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(18.dp))
                    .background(palette.bgSurface)
                    .border(1.dp, palette.borderSubtle, RoundedCornerShape(18.dp))
                    .padding(4.dp),
                horizontalArrangement = Arrangement.spacedBy(4.dp)
            ) {
                subTabs.forEachIndexed { idx, label ->
                    val active = idx == subTab
                    Box(
                        modifier = Modifier
                            .weight(1f)
                            .clip(RoundedCornerShape(14.dp))
                            .background(if (active) palette.fabBg else Color.Transparent)
                            .clickable { onSelectSubTab(idx) }
                            .padding(vertical = 10.dp),
                        contentAlignment = Alignment.Center
                    ) {
                        Text(
                            text = label,
                            color = if (active) palette.fabFg else palette.textSecondary,
                            fontSize = 12.sp,
                            fontWeight = FontWeight.Bold,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis
                        )
                    }
                }
            }
        }

        when (subTab) {
            0 -> {
                // KATEGORI
                item(key = "cat_header") {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Row(
                            modifier = Modifier
                                .clip(CircleShape)
                                .background(palette.bgSurface)
                                .border(1.dp, palette.borderSubtle, CircleShape)
                                .padding(3.dp),
                            horizontalArrangement = Arrangement.spacedBy(4.dp)
                        ) {
                            listOf(true to "Kartu 3D", false to "Daftar").forEach { (isDeck, label) ->
                                Box(
                                    modifier = Modifier
                                        .clip(CircleShape)
                                        .background(if (deckView == isDeck) palette.fabBg else Color.Transparent)
                                        .clickable { deckView = isDeck }
                                        .padding(horizontal = 12.dp, vertical = 6.dp)
                                ) {
                                    Text(
                                        text = label,
                                        color = if (deckView == isDeck) palette.fabFg else palette.textSecondary,
                                        fontSize = 11.5.sp,
                                        fontWeight = FontWeight.Bold
                                    )
                                }
                            }
                        }

                        Row(
                            modifier = Modifier
                                .clip(CircleShape)
                                .background(palette.fabBg)
                                .clickable { onEditCategory(null) }
                                .padding(horizontal = 12.dp, vertical = 7.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(4.dp)
                        ) {
                            Icon(Icons.Rounded.Add, contentDescription = null, tint = palette.fabFg, modifier = Modifier.size(15.dp))
                            Text("Pos Baru", color = palette.fabFg, fontSize = 11.5.sp, fontWeight = FontWeight.Bold)
                        }
                    }
                }

                if (deckView && catDeckItems.isNotEmpty()) {
                    item(key = "cat_deck") {
                        SwipeCardDeck3D(
                            items = catDeckItems,
                            activeIndex = catDeckIdx,
                            onIndexChange = { catDeckIdx = it },
                            privacyHidden = privacyHidden
                        )
                    }
                }

                items(summary.categories, key = { "cat_row_${it.category.id}" }) { item ->
                    val shape = RoundedCornerShape(18.dp)
                    val dotColor = when (item.status) {
                        "exceeded" -> palette.dangerFg
                        "warning" -> palette.warnFg
                        "safe" -> palette.safeFg
                        else -> palette.textMuted
                    }
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .clip(shape)
                            .background(palette.bgSurface)
                            .border(1.dp, palette.borderSubtle, shape)
                            .clickable { onOpenCategoryDetail(item) }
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
                                    .background(parseHexColor(item.category.color)),
                                contentAlignment = Alignment.Center
                            ) {
                                Icon(
                                    imageVector = categoryIconVector(item.category.icon),
                                    contentDescription = null,
                                    tint = Color.White,
                                    modifier = Modifier.size(18.dp)
                                )
                            }
                            Column(modifier = Modifier.weight(1f)) {
                                Text(
                                    text = item.category.name,
                                    color = palette.textPrimary,
                                    fontSize = 13.5.sp,
                                    fontWeight = FontWeight.Bold,
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis
                                )
                                val subText = when {
                                    item.dailyBudgetRemaining != null ->
                                        "Sisa harian ${Formatters.formatRupiah(item.dailyBudgetRemaining, true)}"
                                    item.limit != null ->
                                        "Terpakai ${Formatters.formatRupiah(item.spent, true)} / ${Formatters.formatRupiah(item.limit, true)}"
                                    else ->
                                        "Terpakai ${Formatters.formatRupiah(item.spent, true)} · Bebas"
                                }
                                Text(
                                    text = subText,
                                    color = palette.textMuted,
                                    fontSize = 11.sp,
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis
                                )
                            }
                        }
                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(8.dp)
                        ) {
                            Text(
                                text = Formatters.formatRupiah(item.spent, true),
                                color = palette.textPrimary,
                                fontSize = 13.sp,
                                fontWeight = FontWeight.Bold,
                                modifier = blurMod
                            )
                            Box(
                                modifier = Modifier
                                    .size(8.dp)
                                    .clip(CircleShape)
                                    .background(dotColor)
                            )
                        }
                    }
                }
            }

            1 -> {
                // TAGIHAN RUTIN
                item(key = "bill_header") {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Text(
                            text = "Tagihan Rutin (${ui.activeBills.size})",
                            color = palette.textPrimary,
                            fontSize = 15.sp,
                            fontWeight = FontWeight.Bold
                        )
                        Row(
                            modifier = Modifier
                                .clip(CircleShape)
                                .background(palette.fabBg)
                                .clickable { onEditBill(null) }
                                .padding(horizontal = 12.dp, vertical = 7.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(4.dp)
                        ) {
                            Icon(Icons.Rounded.Add, contentDescription = null, tint = palette.fabFg, modifier = Modifier.size(15.dp))
                            Text("Tagihan", color = palette.fabFg, fontSize = 11.5.sp, fontWeight = FontWeight.Bold)
                        }
                    }
                }

                if (ui.activeBills.isEmpty()) {
                    item(key = "bill_empty") {
                        EmptyCard("Belum ada tagihan rutin", "Tambahkan listrik, internet, kos, atau langganan agar pengingat jatuh tempo selalu rapi.")
                    }
                } else {
                    items(ui.activeBills, key = { it.bill.id }) { st ->
                        val shape = RoundedCornerShape(18.dp)
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .clip(shape)
                                .background(palette.bgSurface)
                                .border(1.dp, if (st.isOverdue) palette.dangerFg else palette.borderSubtle, shape)
                                .clickable { onEditBill(st.bill) }
                                .padding(14.dp),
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
                                        .background(parseHexColor(st.bill.color)),
                                    contentAlignment = Alignment.Center
                                ) {
                                    Icon(
                                        imageVector = categoryIconVector(st.bill.icon),
                                        contentDescription = null,
                                        tint = Color.White,
                                        modifier = Modifier.size(18.dp)
                                    )
                                }
                                Column(modifier = Modifier.weight(1f)) {
                                    Text(
                                        text = st.bill.name,
                                        color = palette.textPrimary,
                                        fontSize = 14.sp,
                                        fontWeight = FontWeight.Bold
                                    )
                                    Text(
                                        text = "Jatuh tempo tgl ${st.bill.dueDay} · ${Formatters.formatRupiah(st.bill.amount)}",
                                        color = if (st.isOverdue) palette.dangerFg else palette.textMuted,
                                        fontSize = 11.5.sp,
                                        modifier = blurMod
                                    )
                                }
                            }
                            Row(
                                modifier = Modifier
                                    .clip(CircleShape)
                                    .background(if (st.isPaid) palette.safeBg else palette.bgSurface2)
                                    .clickable { onToggleBillPaid(st) }
                                    .padding(horizontal = 12.dp, vertical = 7.dp),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(4.dp)
                            ) {
                                if (st.isPaid) {
                                    Icon(Icons.Rounded.Check, contentDescription = null, tint = palette.safeFg, modifier = Modifier.size(14.dp))
                                }
                                Text(
                                    text = if (st.isPaid) "Lunas" else "Bayar",
                                    color = if (st.isPaid) palette.safeFg else palette.textPrimary,
                                    fontSize = 11.5.sp,
                                    fontWeight = FontWeight.Bold
                                )
                            }
                        }
                    }
                }
            }

            else -> {
                // TABUNGAN
                item(key = "goal_header") {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Column {
                            Text(
                                text = "Pos & Target Tabungan",
                                color = palette.textPrimary,
                                fontSize = 15.sp,
                                fontWeight = FontWeight.Bold
                            )
                            Text(
                                text = "Periode ini: ${Formatters.formatRupiah(summary.totalSavings)} (${String.format("%.1f", summary.savingsRatePercent)}%)",
                                color = palette.safeFg,
                                fontSize = 11.5.sp,
                                fontWeight = FontWeight.SemiBold,
                                modifier = blurMod
                            )
                        }
                        Row(
                            modifier = Modifier
                                .clip(CircleShape)
                                .background(palette.fabBg)
                                .clickable { onEditGoal(null) }
                                .padding(horizontal = 12.dp, vertical = 7.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(4.dp)
                        ) {
                            Icon(Icons.Rounded.Add, contentDescription = null, tint = palette.fabFg, modifier = Modifier.size(15.dp))
                            Text("Target", color = palette.fabFg, fontSize = 11.5.sp, fontWeight = FontWeight.Bold)
                        }
                    }
                }

                if (ui.goalsProgress.isEmpty()) {
                    item(key = "goal_empty") {
                        EmptyCard("Belum ada target tabungan", "Buat pos seperti Dana Darurat 6 Bulan atau DP Rumah agar progres tabungan terlihat jelas.")
                    }
                } else {
                    items(ui.goalsProgress, key = { it.goal.id }) { gp ->
                        val shape = RoundedCornerShape(20.dp)
                        Column(
                            modifier = Modifier
                                .fillMaxWidth()
                                .clip(shape)
                                .background(palette.bgSurface)
                                .border(1.dp, palette.borderSubtle, shape)
                                .clickable { onEditGoal(gp.goal) }
                                .padding(14.dp),
                            verticalArrangement = Arrangement.spacedBy(10.dp)
                        ) {
                            Row(
                                modifier = Modifier.fillMaxWidth(),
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
                                            .background(parseHexColor(gp.goal.color)),
                                        contentAlignment = Alignment.Center
                                    ) {
                                        Icon(
                                            imageVector = categoryIconVector(gp.goal.icon),
                                            contentDescription = null,
                                            tint = Color.White,
                                            modifier = Modifier.size(18.dp)
                                        )
                                    }
                                    Column(modifier = Modifier.weight(1f)) {
                                        Text(gp.goal.name, color = palette.textPrimary, fontSize = 14.sp, fontWeight = FontWeight.Bold)
                                        Text(
                                            "${Formatters.formatRupiah(gp.savedTotal)} / ${Formatters.formatRupiah(gp.goal.targetAmount)}",
                                            color = palette.textMuted,
                                            fontSize = 11.5.sp,
                                            modifier = blurMod
                                        )
                                    }
                                }
                                Box(
                                    modifier = Modifier
                                        .clip(CircleShape)
                                        .background(palette.fabBg)
                                        .clickable { onOpenQuickAdd("saving", "sav_tabungan", gp.goal.id) }
                                        .padding(horizontal = 12.dp, vertical = 6.dp)
                                ) {
                                    Text("+ Setor", color = palette.fabFg, fontSize = 11.5.sp, fontWeight = FontWeight.Bold)
                                }
                            }
                            Box(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .height(7.dp)
                                    .clip(CircleShape)
                                    .background(palette.bgSurface2)
                            ) {
                                Box(
                                    modifier = Modifier
                                        .fillMaxWidth((gp.percent.toFloat() / 100f).coerceIn(0.03f, 1f))
                                        .height(7.dp)
                                        .clip(CircleShape)
                                        .background(parseHexColor(gp.goal.color))
                                )
                            }
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.SpaceBetween
                            ) {
                                Text("${gp.percent.toInt()}% tercapai", color = palette.safeFg, fontSize = 11.sp, fontWeight = FontWeight.Bold)
                                Text("Sisa ${Formatters.formatRupiah(gp.remaining, true)}", color = palette.textMuted, fontSize = 11.sp)
                            }
                        }
                    }
                }
            }
        }
    }
}

@Composable
internal fun EmptyCard(title: String, desc: String) {
    val palette = LocalAuditPalette.current
    val shape = RoundedCornerShape(20.dp)
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .clip(shape)
            .background(palette.bgSurface)
            .border(1.dp, palette.borderSubtle, shape)
            .padding(20.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(6.dp)
    ) {
        Text(title, color = palette.textPrimary, fontSize = 14.sp, fontWeight = FontWeight.Bold)
        Text(desc, color = palette.textMuted, fontSize = 12.sp)
    }
}
