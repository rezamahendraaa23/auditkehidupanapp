package id.auditkehidupan.app.ui.components

import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.Spring
import androidx.compose.animation.core.spring
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.detectHorizontalDragGestures
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.blur
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import id.auditkehidupan.app.engine.Formatters
import id.auditkehidupan.app.ui.theme.LocalAuditPalette
import id.auditkehidupan.app.ui.theme.categoryIconVector
import id.auditkehidupan.app.ui.theme.parseHexColor
import kotlinx.coroutines.launch
import kotlin.math.abs

data class DeckCardData(
    val id: String,
    val eyebrow: String,
    val title: String,
    val subtitle: String,
    val amount: Long,
    val badge: String? = null,
    val progressPct: Float? = null,
    val rightBottomText: String? = null,
    val colorHex: String = "#157A4C",
    val iconName: String = "saving",
    val actionLabel: String? = null,
    val onAction: (() -> Unit)? = null,
    val onCardClick: (() -> Unit)? = null
)

@Composable
fun SwipeCardDeck3D(
    items: List<DeckCardData>,
    activeIndex: Int,
    onIndexChange: (Int) -> Unit,
    privacyHidden: Boolean,
    modifier: Modifier = Modifier
) {
    if (items.isEmpty()) return
    val safeIndex = activeIndex.coerceIn(0, items.lastIndex)
    val topCard = items[safeIndex]
    val nextIdx = (safeIndex + 1) % items.size
    val prevIdx = (safeIndex - 1 + items.size) % items.size

    val dragX = remember { Animatable(0f) }
    val scope = rememberCoroutineScope()
    val haptic = LocalHapticFeedback.current
    val palette = LocalAuditPalette.current

    val underCard = if (items.size > 1) {
        items[if (dragX.value > 0f) prevIdx else nextIdx]
    } else null

    val dragProgress = (abs(dragX.value) / 280f).coerceIn(0f, 1f)

    Column(modifier = modifier.fillMaxWidth()) {
        Box(
            modifier = Modifier
                .fillMaxWidth()
                .padding(top = 12.dp)
        ) {
            // Underneath live card (scales smoothly up to 1.0 as top card drags away)
            if (underCard != null) {
                DeckCardSurface(
                    card = underCard,
                    privacyHidden = privacyHidden,
                    interactive = false,
                    modifier = Modifier
                        .fillMaxWidth()
                        .graphicsLayer {
                            val s = 0.94f + 0.06f * dragProgress
                            scaleX = s
                            scaleY = s
                            translationY = -22f * (1f - dragProgress)
                            alpha = 0.68f + 0.32f * dragProgress
                        }
                )
            }

            // Top interactive 3D card
            DeckCardSurface(
                card = topCard,
                privacyHidden = privacyHidden,
                interactive = true,
                modifier = Modifier
                    .fillMaxWidth()
                    .graphicsLayer {
                        translationX = dragX.value
                        rotationZ = (dragX.value / 28f).coerceIn(-10f, 10f)
                    }
                    .pointerInput(items.size, safeIndex) {
                        if (items.size <= 1) return@pointerInput
                        detectHorizontalDragGestures(
                            onHorizontalDrag = { change, dragAmount ->
                                change.consume()
                                scope.launch {
                                    dragX.snapTo((dragX.value + dragAmount).coerceIn(-460f, 460f))
                                }
                            },
                            onDragEnd = {
                                val current = dragX.value
                                scope.launch {
                                    if (abs(current) > 110f) {
                                        val dir = if (current < 0f) -1f else 1f
                                        haptic.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                                        dragX.animateTo(
                                            targetValue = dir * 560f,
                                            animationSpec = spring(stiffness = Spring.StiffnessMediumLow)
                                        )
                                        onIndexChange(if (dir < 0f) nextIdx else prevIdx)
                                        dragX.snapTo(0f)
                                    } else {
                                        dragX.animateTo(
                                            targetValue = 0f,
                                            animationSpec = spring(
                                                dampingRatio = Spring.DampingRatioMediumBouncy,
                                                stiffness = Spring.StiffnessMedium
                                            )
                                        )
                                    }
                                }
                            },
                            onDragCancel = {
                                scope.launch { dragX.animateTo(0f) }
                            }
                        )
                    }
            )
        }

        if (items.size > 1) {
            Spacer(Modifier.height(10.dp))
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Row(horizontalArrangement = Arrangement.spacedBy(5.dp)) {
                    items.indices.forEach { idx ->
                        val active = idx == safeIndex
                        Box(
                            modifier = Modifier
                                .height(6.dp)
                                .width(if (active) 20.dp else 6.dp)
                                .clip(CircleShape)
                                .background(
                                    if (active) palette.textPrimary else palette.borderStrong
                                )
                                .clickable { onIndexChange(idx) }
                        )
                    }
                }
                Text(
                    text = "Geser kartu kiri/kanan",
                    color = palette.textMuted,
                    fontSize = 11.sp
                )
            }
        }
    }
}

@Composable
private fun DeckCardSurface(
    card: DeckCardData,
    privacyHidden: Boolean,
    interactive: Boolean,
    modifier: Modifier = Modifier
) {
    val baseColor = parseHexColor(card.colorHex)
    val topGrad = Color(
        red = (baseColor.red * 1.12f).coerceAtMost(1f),
        green = (baseColor.green * 1.12f).coerceAtMost(1f),
        blue = (baseColor.blue * 1.12f).coerceAtMost(1f),
        alpha = 1f
    )
    val bottomGrad = Color(
        red = baseColor.red * 0.82f,
        green = baseColor.green * 0.82f,
        blue = baseColor.blue * 0.82f,
        alpha = 1f
    )
    val shape = RoundedCornerShape(24.dp)
    val blurMod = if (privacyHidden) Modifier.blur(8.dp) else Modifier

    Column(
        modifier = modifier
            .clip(shape)
            .background(Brush.verticalGradient(listOf(topGrad, bottomGrad)))
            .border(1.dp, Color.White.copy(alpha = 0.22f), shape)
            .then(
                if (interactive && card.onCardClick != null) Modifier.clickable { card.onCardClick.invoke() }
                else Modifier
            )
            .padding(16.dp)
    ) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.Top
        ) {
            Row(
                modifier = Modifier.weight(1f),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(10.dp)
            ) {
                Box(
                    modifier = Modifier
                        .size(38.dp)
                        .clip(RoundedCornerShape(13.dp))
                        .background(Color.Black.copy(alpha = 0.18f))
                        .border(1.dp, Color.White.copy(alpha = 0.22f), RoundedCornerShape(13.dp)),
                    contentAlignment = Alignment.Center
                ) {
                    Icon(
                        imageVector = categoryIconVector(card.iconName),
                        contentDescription = null,
                        tint = Color.White,
                        modifier = Modifier.size(19.dp)
                    )
                }
                Column(modifier = Modifier.weight(1f)) {
                    Text(
                        text = card.eyebrow.uppercase(),
                        color = Color.White.copy(alpha = 0.82f),
                        fontSize = 10.sp,
                        fontWeight = FontWeight.Bold,
                        letterSpacing = 0.6.sp,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis
                    )
                    Text(
                        text = card.title,
                        color = Color.White,
                        fontSize = 16.sp,
                        fontWeight = FontWeight.Bold,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis
                    )
                }
            }
            if (card.badge != null) {
                Box(
                    modifier = Modifier
                        .clip(CircleShape)
                        .background(Color.Black.copy(alpha = 0.28f))
                        .padding(horizontal = 10.dp, vertical = 4.dp)
                ) {
                    Text(
                        text = card.badge,
                        color = Color.White,
                        fontSize = 11.sp,
                        fontWeight = FontWeight.Bold
                    )
                }
            }
        }

        Spacer(Modifier.height(14.dp))

        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.Bottom
        ) {
            Column(modifier = Modifier.weight(1f)) {
                Text(
                    text = Formatters.formatRupiah(card.amount),
                    color = Color.White,
                    fontSize = 25.sp,
                    fontWeight = FontWeight.ExtraBold,
                    letterSpacing = (-0.6).sp,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                    modifier = blurMod
                )
                Spacer(Modifier.height(2.dp))
                Text(
                    text = card.subtitle,
                    color = Color.White.copy(alpha = 0.86f),
                    fontSize = 11.5.sp,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis
                )
            }

            if (card.actionLabel != null && card.onAction != null) {
                Box(
                    modifier = Modifier
                        .padding(start = 8.dp)
                        .clip(CircleShape)
                        .background(Color.White)
                        .then(if (interactive) Modifier.clickable { card.onAction.invoke() } else Modifier)
                        .padding(horizontal = 14.dp, vertical = 7.dp)
                ) {
                    Text(
                        text = card.actionLabel,
                        color = Color(0xFF09090B),
                        fontSize = 12.sp,
                        fontWeight = FontWeight.Bold
                    )
                }
            }
        }

        if (card.progressPct != null) {
            Spacer(Modifier.height(12.dp))
            Box(
                modifier = Modifier
                    .fillMaxWidth()
                    .height(7.dp)
                    .clip(CircleShape)
                    .background(Color.Black.copy(alpha = 0.24f))
            ) {
                Box(
                    modifier = Modifier
                        .fillMaxWidth((card.progressPct / 100f).coerceIn(0.04f, 1f))
                        .height(7.dp)
                        .clip(CircleShape)
                        .background(Color.White)
                )
            }
            if (card.rightBottomText != null) {
                Spacer(Modifier.height(5.dp))
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween
                ) {
                    Text(
                        text = "${card.progressPct.toInt()}%",
                        color = Color.White.copy(alpha = 0.9f),
                        fontSize = 11.sp,
                        fontWeight = FontWeight.SemiBold
                    )
                    Text(
                        text = card.rightBottomText,
                        color = Color.White.copy(alpha = 0.9f),
                        fontSize = 11.sp,
                        fontWeight = FontWeight.SemiBold,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis
                    )
                }
            }
        }
    }
}
