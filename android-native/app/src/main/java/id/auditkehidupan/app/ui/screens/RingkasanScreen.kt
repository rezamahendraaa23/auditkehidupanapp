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
import androidx.compose.material.icons.outlined.Tune
import androidx.compose.material.icons.rounded.Add
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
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
import id.auditkehidupan.app.model.AuditRecommendation
import id.auditkehidupan.app.model.CategoryBudgetProgress
import id.auditkehidupan.app.model.Defaults
import id.auditkehidupan.app.ui.components.DeckCardData
import id.auditkehidupan.app.ui.components.HeroBalanceCard
import id.auditkehidupan.app.ui.components.SpendingTrendCard
import id.auditkehidupan.app.ui.components.SwipeCardDeck3D
import id.auditkehidupan.app.ui.theme.LocalAuditPalette
import id.auditkehidupan.app.ui.theme.categoryIconVector
import id.auditkehidupan.app.ui.theme.parseHexColor
import kotlin.math.abs

@Composable
fun RingkasanScreen(
    ui: AuditUiState,
    onOpenQuickAdd: (type: String, categoryId: String?, goalId: String?) -> Unit,
    onOpenFlow: (String) -> Unit,
    onOpenDeckEditor: () -> Unit,
    onNavigateBudgetSubTab: (Int) -> Unit,
    onOpenCategoryDetail: (CategoryBudgetProgress) -> Unit,
    modifier: Modifier = Modifier
) {
    val palette = LocalAuditPalette.current
    val summary = ui.selectedSummary ?: return
    val privacyHidden = ui.db.settings.privacyHidden
    var deckIdx by rememberSaveable { mutableIntStateOf(0) }

    val deckItems = remember(ui.selectedSummary, ui.activeBills, ui.goalsProgress, ui.db.settings.homeDeckCards) {
        val chosenIds = ui.db.settings.homeDeckCards.ifEmpty { Defaults.DEFAULT_HOME_DECK_CARDS }.take(3)
        chosenIds.mapNotNull { cardId ->
            when {
                cardId == "savings" -> {
                    val primaryGoal = ui.goalsProgress.firstOrNull()
                    if (primaryGoal != null) {
                        DeckCardData(
                            id = "savings",
                            eyebrow = "Target Tabungan",
                            title = primaryGoal.goal.name,
                            subtitle = "Dari target ${Formatters.formatRupiah(primaryGoal.goal.targetAmount)}",
                            amount = primaryGoal.savedTotal,
                            badge = "${primaryGoal.percent.toInt()}%",
                            progressPct = primaryGoal.percent.toFloat(),
                            rightBottomText = "Sisa ${Formatters.formatRupiah(primaryGoal.remaining, true)}",
                            colorHex = primaryGoal.goal.color,
                            iconName = primaryGoal.goal.icon,
                            actionLabel = "+ Setor",
                            onAction = { onOpenQuickAdd("saving", "sav_tabungan", primaryGoal.goal.id) }
                        )
                    } else {
                        val pct = summary.savingsRatePercent.toFloat().coerceIn(0f, 100f)
                        DeckCardData(
                            id = "savings",
                            eyebrow = "Pos Tabungan Periode",
                            title = "Target ${ui.db.settings.savingsTargetPercent.toInt()}% Masuk",
                            subtitle = "Terkumpul periode ini",
                            amount = summary.totalSavings,
                            badge = "${pct.toInt()}%",
                            progressPct = pct,
                            rightBottomText = "Target ${Formatters.formatRupiah(summary.savingsTargetAmount, true)}",
                            colorHex = "#157A4C",
                            iconName = "saving",
                            actionLabel = "+ Setor",
                            onAction = { onOpenQuickAdd("saving", "sav_tabungan", null) }
                        )
                    }
                }
                cardId == "bills" -> {
                    val unpaid = ui.activeBills.filter { !it.isPaid }
                    val unpaidTotal = unpaid.sumOf { it.bill.amount }
                    val paidCount = ui.activeBills.size - unpaid.size
                    val pct = if (ui.activeBills.isNotEmpty()) (paidCount * 100f / ui.activeBills.size) else 100f
                    DeckCardData(
                        id = "bills",
                        eyebrow = "Tagihan Rutin",
                        title = if (unpaid.isEmpty()) "Semua Tagihan Lunas" else "${unpaid.size} Tagihan Belum Lunas",
                        subtitle = if (unpaid.isEmpty()) "Aman untuk periode ini" else "Berikutnya: ${unpaid.first().bill.name}",
                        amount = unpaidTotal,
                        badge = "$paidCount/${ui.activeBills.size}",
                        progressPct = pct,
                        rightBottomText = "Lihat Tagihan",
                        colorHex = "#1958B8",
                        iconName = "bill",
                        actionLabel = "Tagihan",
                        onAction = { onNavigateBudgetSubTab(1) }
                    )
                }
                cardId == "top_expense" -> {
                    val top = summary.categories.maxByOrNull { it.spent }
                    if (top != null) {
                        DeckCardData(
                            id = "top_expense",
                            eyebrow = "Pengeluaran Terbesar",
                            title = top.category.name,
                            subtitle = "${top.transactionCount} transaksi periode ini",
                            amount = top.spent,
                            badge = top.percentUsed?.let { "${it.toInt()}%" },
                            progressPct = top.percentUsed?.toFloat()?.coerceIn(0f, 100f),
                            rightBottomText = top.limit?.let { "Batas ${Formatters.formatRupiah(it, true)}" },
                            colorHex = top.category.color,
                            iconName = top.category.icon,
                            actionLabel = "+ Catat",
                            onAction = { onOpenQuickAdd("expense", top.category.id, null) },
                            onCardClick = { onOpenCategoryDetail(top) }
                        )
                    } else null
                }
                cardId == "daily_safe" -> {
                    DeckCardData(
                        id = "daily_safe",
                        eyebrow = "Batas Aman Harian",
                        title = "Sisa ${summary.period.remainingDays} Hari Lagi",
                        subtitle = "Rata-rata keluar ${Formatters.formatRupiah(summary.dailyAverageExpense, true)}/hr",
                        amount = summary.dailySafeSpend,
                        colorHex = "#0F6E7A",
                        iconName = "calendar"
                    )
                }
                cardId == "total_expense" -> {
                    DeckCardData(
                        id = "total_expense",
                        eyebrow = "Total Pengeluaran",
                        title = summary.period.label,
                        subtitle = "${summary.transactions.count { it.type == "expense" }} transaksi keluar",
                        amount = summary.totalExpense,
                        colorHex = "#B82535",
                        iconName = "history",
                        actionLabel = "Rincian",
                        onAction = { onOpenFlow("expense") }
                    )
                }
                cardId.startsWith("cat:") -> {
                    val catId = cardId.removePrefix("cat:")
                    val item = summary.categories.firstOrNull { it.category.id == catId }
                    if (item != null) {
                        DeckCardData(
                            id = cardId,
                            eyebrow = "Pos Anggaran",
                            title = item.category.name,
                            subtitle = "Terpakai ${Formatters.formatRupiah(item.spent, true)}",
                            amount = item.remaining?.let { abs(it) } ?: item.spent,
                            badge = item.percentUsed?.let { "${it.toInt()}%" },
                            progressPct = item.percentUsed?.toFloat()?.coerceIn(0f, 100f),
                            rightBottomText = item.limit?.let { "Batas ${Formatters.formatRupiah(it, true)}" },
                            colorHex = item.category.color,
                            iconName = item.category.icon,
                            actionLabel = "+ Catat",
                            onAction = { onOpenQuickAdd("expense", item.category.id, null) },
                            onCardClick = { onOpenCategoryDetail(item) }
                        )
                    } else null
                }
                cardId.startsWith("goal:") -> {
                    val goalId = cardId.removePrefix("goal:")
                    val gp = ui.goalsProgress.firstOrNull { it.goal.id == goalId }
                    if (gp != null) {
                        DeckCardData(
                            id = cardId,
                            eyebrow = "Target Tabungan",
                            title = gp.goal.name,
                            subtitle = "Target ${Formatters.formatRupiah(gp.goal.targetAmount)}",
                            amount = gp.savedTotal,
                            badge = "${gp.percent.toInt()}%",
                            progressPct = gp.percent.toFloat(),
                            rightBottomText = "Sisa ${Formatters.formatRupiah(gp.remaining, true)}",
                            colorHex = gp.goal.color,
                            iconName = gp.goal.icon,
                            actionLabel = "+ Setor",
                            onAction = { onOpenQuickAdd("saving", "sav_tabungan", gp.goal.id) }
                        )
                    } else null
                }
                else -> null
            }
        }
    }

    val dailyTracked = remember(summary) {
        if (!summary.period.isActive) emptyList()
        else summary.categories.filter {
            it.category.showDailyAllowance && it.dailyBudgetLimit != null && it.dailyBudgetRemaining != null
        }
    }

    val flaggedCategories = remember(summary) {
        summary.categories
            .filter { it.status == "exceeded" || it.status == "warning" }
            .sortedByDescending { it.percentUsed ?: 0.0 }
    }

    LazyColumn(
        modifier = modifier.fillMaxSize(),
        contentPadding = PaddingValues(start = 16.dp, end = 16.dp, top = 4.dp, bottom = 112.dp),
        verticalArrangement = Arrangement.spacedBy(14.dp)
    ) {
        item(key = "hero") {
            HeroBalanceCard(
                summary = summary,
                privacyHidden = privacyHidden,
                onOpenFlow = onOpenFlow,
                onQuickAddSalary = { onOpenQuickAdd("income", "inc_gaji", null) }
            )
        }

        if (deckItems.isNotEmpty()) {
            item(key = "deck") {
                Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Text(
                            text = "Kartu Sorotan",
                            color = palette.textSecondary,
                            fontSize = 12.5.sp,
                            fontWeight = FontWeight.Bold
                        )
                        Row(
                            modifier = Modifier
                                .clip(CircleShape)
                                .background(palette.bgSurface)
                                .border(1.dp, palette.borderSubtle, CircleShape)
                                .clickable(onClick = onOpenDeckEditor)
                                .padding(horizontal = 10.dp, vertical = 5.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(4.dp)
                        ) {
                            Icon(
                                imageVector = Icons.Outlined.Tune,
                                contentDescription = null,
                                tint = palette.textSecondary,
                                modifier = Modifier.size(13.dp)
                            )
                            Text(
                                text = "Atur Kartu",
                                color = palette.textSecondary,
                                fontSize = 11.sp,
                                fontWeight = FontWeight.SemiBold
                            )
                        }
                    }
                    SwipeCardDeck3D(
                        items = deckItems,
                        activeIndex = deckIdx,
                        onIndexChange = { deckIdx = it },
                        privacyHidden = privacyHidden
                    )
                }
            }
        }

        // Daily Remaining Budget Strips (e.g. Konsumsi)
        items(dailyTracked, key = { "daily_${it.category.id}" }) { item ->
            val remToday = item.dailyBudgetRemaining ?: 0L
            val dailyCap = item.dailyBudgetLimit ?: 0L
            val isOver = remToday < 0L
            val isLow = !isOver && dailyCap > 0L && remToday <= dailyCap / 4L
            val shape = RoundedCornerShape(20.dp)
            val blurMod = if (privacyHidden) Modifier.blur(6.dp) else Modifier

            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(shape)
                    .background(palette.bgSurface)
                    .border(1.dp, if (isOver) palette.dangerFg else palette.borderSubtle, shape)
                    .clickable { onOpenCategoryDetail(item) }
                    .padding(horizontal = 14.dp, vertical = 12.dp),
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
                            text = "Sisa Harian · ${item.category.name}",
                            color = palette.textPrimary,
                            fontSize = 12.5.sp,
                            fontWeight = FontWeight.Bold,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis
                        )
                        Text(
                            text = "Hari ini ${Formatters.formatRupiah(item.spentToday, true)} / ${Formatters.formatRupiah(dailyCap, true)}",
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
                    Column(horizontalAlignment = Alignment.End) {
                        Text(
                            text = (if (isOver) "-" else "") + Formatters.formatRupiah(abs(remToday)),
                            color = when {
                                isOver -> palette.dangerFg
                                isLow -> palette.warnFg
                                else -> palette.safeFg
                            },
                            fontSize = 14.sp,
                            fontWeight = FontWeight.ExtraBold,
                            modifier = blurMod
                        )
                        Text(
                            text = if (isOver) "Lewat jatah" else "Sisa hari ini",
                            color = palette.textMuted,
                            fontSize = 10.sp
                        )
                    }
                    Box(
                        modifier = Modifier
                            .size(36.dp)
                            .clip(RoundedCornerShape(12.dp))
                            .background(palette.fabBg)
                            .clickable { onOpenQuickAdd("expense", item.category.id, null) },
                        contentAlignment = Alignment.Center
                    ) {
                        Icon(
                            imageVector = Icons.Rounded.Add,
                            contentDescription = "Catat ${item.category.name}",
                            tint = palette.fabFg,
                            modifier = Modifier.size(18.dp)
                        )
                    }
                }
            }
        }

        // Cumulative Spending Trend Chart
        if (summary.transactions.isNotEmpty()) {
            item(key = "trend") {
                SpendingTrendCard(current = summary, previous = ui.previousSummary)
            }
        }

        // Flagged Categories
        if (flaggedCategories.isNotEmpty()) {
            item(key = "flagged_header") {
                Text(
                    text = "Pos Perlu Perhatian",
                    color = palette.textPrimary,
                    fontSize = 15.sp,
                    fontWeight = FontWeight.Bold
                )
            }
            items(flaggedCategories, key = { "flag_${it.category.id}" }) { item ->
                val isOver = item.status == "exceeded"
                val shape = RoundedCornerShape(18.dp)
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
                                fontWeight = FontWeight.Bold
                            )
                            Text(
                                text = "${Formatters.formatRupiah(item.spent, true)} / ${Formatters.formatRupiah(item.limit ?: 0L, true)}",
                                color = palette.textSecondary,
                                fontSize = 11.5.sp
                            )
                        }
                    }
                    Box(
                        modifier = Modifier
                            .clip(CircleShape)
                            .background(if (isOver) palette.dangerBg else palette.warnBg)
                            .padding(horizontal = 10.dp, vertical = 4.dp)
                    ) {
                        Text(
                            text = if (isOver) "Melebihi" else "Hampir habis",
                            color = if (isOver) palette.dangerFg else palette.warnFg,
                            fontSize = 11.sp,
                            fontWeight = FontWeight.Bold
                        )
                    }
                }
            }
        }

        // Plain-language Audit Recommendations
        if (ui.recommendations.isNotEmpty()) {
            item(key = "rec_header") {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Text(
                        text = "Audit & Saran Perbaikan",
                        color = palette.textPrimary,
                        fontSize = 15.sp,
                        fontWeight = FontWeight.Bold
                    )
                    Text(
                        text = "${ui.recommendations.size} temuan",
                        color = palette.textMuted,
                        fontSize = 11.5.sp
                    )
                }
            }
            items(ui.recommendations, key = { it.id }) { rec ->
                RecommendationTile(rec)
            }
        }
    }
}

@Composable
private fun RecommendationTile(rec: AuditRecommendation) {
    val palette = LocalAuditPalette.current
    val (bg, fg) = when (rec.severity) {
        "danger" -> palette.dangerBg to palette.dangerFg
        "warning" -> palette.warnBg to palette.warnFg
        "positive" -> palette.safeBg to palette.safeFg
        else -> palette.infoBg to palette.infoFg
    }
    val shape = RoundedCornerShape(18.dp)

    Column(
        modifier = Modifier
            .fillMaxWidth()
            .clip(shape)
            .background(palette.bgSurface)
            .border(1.dp, palette.borderSubtle, shape)
            .padding(14.dp),
        verticalArrangement = Arrangement.spacedBy(5.dp)
    ) {
        Row(
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(8.dp)
        ) {
            Box(
                modifier = Modifier
                    .size(8.dp)
                    .clip(CircleShape)
                    .background(fg)
            )
            Text(
                text = rec.title,
                color = palette.textPrimary,
                fontSize = 13.5.sp,
                fontWeight = FontWeight.Bold
            )
        }
        Text(
            text = rec.message,
            color = palette.textSecondary,
            fontSize = 12.sp,
            lineHeight = 17.sp
        )
        Box(
            modifier = Modifier
                .padding(top = 2.dp)
                .clip(RoundedCornerShape(10.dp))
                .background(bg)
                .padding(horizontal = 10.dp, vertical = 5.dp)
        ) {
            Text(
                text = rec.actionHint,
                color = fg,
                fontSize = 11.sp,
                fontWeight = FontWeight.SemiBold
            )
        }
    }
}
