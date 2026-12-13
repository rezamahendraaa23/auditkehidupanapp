package id.auditkehidupan.app.ui.components

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.PathEffect
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import id.auditkehidupan.app.engine.Formatters
import id.auditkehidupan.app.model.PeriodSummary
import id.auditkehidupan.app.ui.theme.LocalAuditPalette
import java.time.temporal.ChronoUnit

@Composable
fun SpendingTrendCard(
    current: PeriodSummary,
    previous: PeriodSummary?,
    modifier: Modifier = Modifier
) {
    val palette = LocalAuditPalette.current
    val shape = RoundedCornerShape(22.dp)

    val series = remember(current, previous) {
        fun buildCumulative(sum: PeriodSummary): List<Long> {
            val start = Formatters.parseIso(sum.period.startDate) ?: return emptyList()
            val days = sum.period.elapsedDays.coerceAtLeast(1)
            val daily = LongArray(days)
            for (tx in sum.transactions) {
                if (tx.type != "expense" || tx.deletedAt != null) continue
                val d = Formatters.parseIso(tx.date) ?: continue
                val idx = ChronoUnit.DAYS.between(start, d).toInt()
                if (idx in 0 until days) daily[idx] += tx.amount
            }
            var acc = 0L
            return daily.map { acc += it; acc }
        }
        buildCumulative(current) to (previous?.let { buildCumulative(it) } ?: emptyList())
    }

    val curPoints = series.first
    val prevPoints = series.second
    val maxVal = ((curPoints.maxOrNull() ?: 0L).coerceAtLeast(prevPoints.maxOrNull() ?: 0L)).coerceAtLeast(1L)

    Column(
        modifier = modifier
            .fillMaxWidth()
            .clip(shape)
            .background(palette.bgSurface)
            .border(1.dp, palette.borderSubtle, shape)
            .padding(16.dp)
    ) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically
        ) {
            Column {
                Text(
                    text = "Tren Pengeluaran Kumulatif",
                    color = palette.textPrimary,
                    fontSize = 14.sp,
                    fontWeight = FontWeight.Bold
                )
                Text(
                    text = "Rata-rata ${Formatters.formatRupiah(current.dailyAverageExpense, true)}/hari",
                    color = palette.textMuted,
                    fontSize = 11.sp
                )
            }
            if (previous != null && previous.totalExpense > 0L) {
                val diffPct = (((current.totalExpense - previous.totalExpense).toDouble() / previous.totalExpense) * 100.0).toInt()
                val sign = if (diffPct > 0) "+" else ""
                Text(
                    text = "$sign$diffPct% vs lalu",
                    color = if (diffPct > 10) palette.dangerFg else palette.safeFg,
                    fontSize = 11.5.sp,
                    fontWeight = FontWeight.Bold
                )
            }
        }

        Spacer(Modifier.height(14.dp))

        Canvas(
            modifier = Modifier
                .fillMaxWidth()
                .height(112.dp)
        ) {
            val totalSteps = maxOf(curPoints.size, prevPoints.size, 2) - 1
            val w = size.width
            val h = size.height

            // Subtle baseline
            drawLine(
                color = palette.borderSubtle,
                start = Offset(0f, h - 2f),
                end = Offset(w, h - 2f),
                strokeWidth = 2f
            )

            // Previous period dashed curve
            if (prevPoints.size >= 2) {
                val prevPath = Path()
                prevPoints.forEachIndexed { idx, value ->
                    val x = (idx.toFloat() / totalSteps) * w
                    val y = h - 6f - (value.toFloat() / maxVal) * (h - 16f)
                    if (idx == 0) prevPath.moveTo(x, y) else prevPath.lineTo(x, y)
                }
                drawPath(
                    path = prevPath,
                    color = palette.textMuted.copy(alpha = 0.45f),
                    style = Stroke(
                        width = 3.5f,
                        cap = StrokeCap.Round,
                        join = StrokeJoin.Round,
                        pathEffect = PathEffect.dashPathEffect(floatArrayOf(10f, 8f), 0f)
                    )
                )
            }

            // Current period gradient area + crisp line
            if (curPoints.size >= 2) {
                val linePath = Path()
                val fillPath = Path()
                curPoints.forEachIndexed { idx, value ->
                    val x = (idx.toFloat() / totalSteps) * w
                    val y = h - 6f - (value.toFloat() / maxVal) * (h - 16f)
                    if (idx == 0) {
                        linePath.moveTo(x, y)
                        fillPath.moveTo(x, h)
                        fillPath.lineTo(x, y)
                    } else {
                        linePath.lineTo(x, y)
                        fillPath.lineTo(x, y)
                    }
                    if (idx == curPoints.lastIndex) {
                        fillPath.lineTo(x, h)
                        fillPath.close()
                    }
                }
                drawPath(
                    path = fillPath,
                    brush = Brush.verticalGradient(
                        listOf(palette.trendAccent.copy(alpha = 0.25f), Color.Transparent)
                    )
                )
                drawPath(
                    path = linePath,
                    color = palette.trendAccent,
                    style = Stroke(width = 5f, cap = StrokeCap.Round, join = StrokeJoin.Round)
                )
            }
        }
    }
}
