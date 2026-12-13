package id.auditkehidupan.app.ui.components

import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.blur
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawWithContent
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.drawscope.clipRect
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import id.auditkehidupan.app.engine.Formatters
import id.auditkehidupan.app.model.PeriodSummary
import id.auditkehidupan.app.ui.theme.LocalAuditPalette
import kotlin.math.roundToInt

/**
 * Battery-Drain Hero Balance Card:
 * - Full exact Rupiah precision (e.g. Rp2.000.000)
 * - Dual-layer pixel-mirrored contrast across the battery fill edge
 * - Privacy blur mode & interactive Masuk / Keluar / Tabungan tiles
 */
@Composable
fun HeroBalanceCard(
    summary: PeriodSummary,
    privacyHidden: Boolean,
    onOpenFlow: (String) -> Unit,
    onQuickAddSalary: () -> Unit,
    modifier: Modifier = Modifier
) {
    val palette = LocalAuditPalette.current
    val shape = RoundedCornerShape(24.dp)

    val rawRemainingRatio = if (summary.totalIncome > 0L) {
        (summary.netAvailable.toFloat() / summary.totalIncome.toFloat()).coerceIn(0f, 1f)
    } else 0f

    val fillRatio by animateFloatAsState(
        targetValue = rawRemainingRatio,
        animationSpec = tween(durationMillis = 420, easing = FastOutSlowInEasing),
        label = "battery_fill"
    )

    val remainingPct = (rawRemainingRatio * 100f).roundToInt()
    val usedPct = (100 - remainingPct).coerceIn(0, 100)
    val amountText = Formatters.formatRupiah(summary.netAvailable, compact = false)
    val subtitleText = if (summary.period.isActive) {
        "Sisa dana · ${summary.period.remainingDays} hr ke ${Formatters.formatShortDate(summary.period.endDate)}"
    } else {
        "Sisa dana · ${summary.period.label}"
    }

    val blurMod = if (privacyHidden) Modifier.blur(8.dp) else Modifier

    Column(
        modifier = modifier
            .fillMaxWidth()
            .clip(shape)
            .background(palette.bgSurface)
            .border(1.dp, palette.borderStrong, shape)
    ) {
        // Top Battery-Drain Slab with dual-layer mirrored text contrast
        Box(
            modifier = Modifier
                .fillMaxWidth()
                .height(118.dp)
                .background(palette.heroTrack)
                .clickable(enabled = summary.totalIncome == 0L) { onQuickAddSalary() }
        ) {
            // Subtle diagonal hatch in the drained background
            Canvas(modifier = Modifier.fillMaxSize()) {
                val stripeColor = Color.White.copy(alpha = if (palette.isDark) 0.045f else 0.06f)
                val step = 22f
                var x = -size.height
                while (x < size.width + size.height) {
                    drawLine(
                        color = stripeColor,
                        start = Offset(x, size.height),
                        end = Offset(x + size.height, 0f),
                        strokeWidth = 3f
                    )
                    x += step
                }
            }

            // Base layer: text over drained dark track (light ink)
            HeroSlabTextLayer(
                subtitle = subtitleText,
                amountText = amountText,
                remainingPct = remainingPct,
                usedPct = usedPct,
                primaryInk = Color.White,
                mutedInk = Color(0xFFB4B4C0),
                blurMod = blurMod
            )

            // Clipped fill layer: solid battery slab + mirrored dark ink
            Box(
                modifier = Modifier
                    .fillMaxSize()
                    .drawWithContent {
                        val splitX = size.width * fillRatio
                        clipRect(left = 0f, top = 0f, right = splitX, bottom = size.height) {
                            drawRect(color = palette.heroSlab)
                            this@drawWithContent.drawContent()
                        }
                    }
            ) {
                HeroSlabTextLayer(
                    subtitle = subtitleText,
                    amountText = amountText,
                    remainingPct = remainingPct,
                    usedPct = usedPct,
                    primaryInk = palette.textOnHero,
                    mutedInk = palette.textOnHeroMuted,
                    blurMod = blurMod
                )
            }
        }

        // Bottom 3-column flow strip: Masuk / Keluar / Tabungan
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 14.dp, vertical = 12.dp),
            verticalAlignment = Alignment.CenterVertically
        ) {
            FlowStatCell(
                label = "Masuk",
                amount = Formatters.formatRupiah(summary.totalIncome, compact = true),
                color = palette.infoFg,
                blurMod = blurMod,
                onClick = { onOpenFlow("income") },
                modifier = Modifier.weight(1f)
            )
            Box(
                modifier = Modifier
                    .width(1.dp)
                    .height(28.dp)
                    .background(palette.borderSubtle)
            )
            FlowStatCell(
                label = "Keluar",
                amount = Formatters.formatRupiah(summary.totalExpense, compact = true),
                color = palette.dangerFg,
                blurMod = blurMod,
                onClick = { onOpenFlow("expense") },
                modifier = Modifier
                    .weight(1f)
                    .padding(start = 10.dp)
            )
            Box(
                modifier = Modifier
                    .width(1.dp)
                    .height(28.dp)
                    .background(palette.borderSubtle)
            )
            FlowStatCell(
                label = "Tabungan",
                amount = Formatters.formatRupiah(summary.totalSavings, compact = true),
                color = palette.safeFg,
                blurMod = blurMod,
                onClick = { onOpenFlow("saving") },
                modifier = Modifier
                    .weight(1f)
                    .padding(start = 10.dp)
            )
        }
    }
}

@Composable
private fun HeroSlabTextLayer(
    subtitle: String,
    amountText: String,
    remainingPct: Int,
    usedPct: Int,
    primaryInk: Color,
    mutedInk: Color,
    blurMod: Modifier
) {
    Box(
        modifier = Modifier
            .fillMaxSize()
            .padding(horizontal = 16.dp, vertical = 14.dp)
    ) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .align(Alignment.TopStart),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically
        ) {
            Text(
                text = subtitle,
                color = mutedInk,
                fontSize = 11.5.sp,
                fontWeight = FontWeight.Medium,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
                modifier = Modifier.weight(1f)
            )
            Text(
                text = "$remainingPct% sisa",
                color = primaryInk,
                fontSize = 11.5.sp,
                fontWeight = FontWeight.Bold
            )
        }

        Row(
            modifier = Modifier
                .fillMaxWidth()
                .align(Alignment.BottomStart),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.Bottom
        ) {
            Text(
                text = amountText,
                color = primaryInk,
                fontSize = 28.sp,
                fontWeight = FontWeight.ExtraBold,
                letterSpacing = (-0.8).sp,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
                modifier = Modifier
                    .weight(1f)
                    .then(blurMod)
            )
            Text(
                text = "-$usedPct% pakai",
                color = mutedInk,
                fontSize = 11.sp,
                fontWeight = FontWeight.SemiBold,
                modifier = Modifier.padding(start = 8.dp, bottom = 3.dp)
            )
        }
    }
}

@Composable
private fun FlowStatCell(
    label: String,
    amount: String,
    color: Color,
    blurMod: Modifier,
    onClick: () -> Unit,
    modifier: Modifier = Modifier
) {
    Column(
        modifier = modifier
            .clip(RoundedCornerShape(10.dp))
            .clickable(onClick = onClick)
            .padding(vertical = 2.dp)
    ) {
        Text(
            text = label,
            color = LocalAuditPalette.current.textMuted,
            fontSize = 11.sp,
            fontWeight = FontWeight.Medium
        )
        Spacer(Modifier.height(2.dp))
        Text(
            text = amount,
            color = color,
            fontSize = 14.sp,
            fontWeight = FontWeight.Bold,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
            modifier = blurMod
        )
    }
}
