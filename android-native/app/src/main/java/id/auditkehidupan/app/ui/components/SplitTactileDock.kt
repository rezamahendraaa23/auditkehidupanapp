package id.auditkehidupan.app.ui.components

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.detectHorizontalDragGestures
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.AccountBalanceWallet
import androidx.compose.material.icons.filled.CalendarMonth
import androidx.compose.material.icons.filled.GridView
import androidx.compose.material.icons.filled.History
import androidx.compose.material.icons.outlined.AccountBalanceWallet
import androidx.compose.material.icons.outlined.CalendarMonth
import androidx.compose.material.icons.outlined.GridView
import androidx.compose.material.icons.outlined.History
import androidx.compose.material.icons.rounded.Add
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import id.auditkehidupan.app.ui.theme.LocalAuditPalette
import kotlin.math.roundToInt

private data class DockItem(
    val label: String,
    val outlined: ImageVector,
    val filled: ImageVector
)

private val DOCK_ITEMS = listOf(
    DockItem("Ringkasan", Icons.Outlined.GridView, Icons.Filled.GridView),
    DockItem("Anggaran", Icons.Outlined.AccountBalanceWallet, Icons.Filled.AccountBalanceWallet),
    DockItem("Kalender", Icons.Outlined.CalendarMonth, Icons.Filled.CalendarMonth),
    DockItem("Riwayat", Icons.Outlined.History, Icons.Filled.History)
)

/**
 * Split Tactile Dock (Option A + Option B Emerald Dot):
 * - Left frosted obsidian capsule with 4 minimalist icons
 * - Live-interpolated glass pill tracking HorizontalPager progress at 120Hz
 * - Glowing emerald indicator dot beneath the active tab
 * - Detached circular porcelain "+" orb on the right for effortless 1-handed reach
 */
@Composable
fun SplitTactileDock(
    currentPage: Int,
    pagerProgress: Float,
    onSelectPage: (Int) -> Unit,
    onQuickAdd: () -> Unit,
    modifier: Modifier = Modifier
) {
    val palette = LocalAuditPalette.current
    val haptic = LocalHapticFeedback.current

    Row(
        modifier = modifier
            .fillMaxWidth()
            .navigationBarsPadding()
            .padding(horizontal = 14.dp, vertical = 10.dp),
        horizontalArrangement = Arrangement.spacedBy(10.dp),
        verticalAlignment = Alignment.CenterVertically
    ) {
        BoxWithConstraints(
            modifier = Modifier
                .weight(1f)
                .height(62.dp)
                .shadow(elevation = 16.dp, shape = CircleShape, clip = false)
                .clip(CircleShape)
                .background(palette.navBg)
                .border(1.dp, palette.borderStrong, CircleShape)
                .padding(5.dp)
                .pointerInput(currentPage) {
                    var lastIdx = currentPage
                    detectHorizontalDragGestures(
                        onDragStart = { lastIdx = currentPage },
                        onHorizontalDrag = { change, _ ->
                            val w = size.width.toFloat().coerceAtLeast(1f)
                            val idx = ((change.position.x / w) * 4f).toInt().coerceIn(0, 3)
                            if (idx != lastIdx) {
                                lastIdx = idx
                                haptic.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                                onSelectPage(idx)
                            }
                        }
                    )
                }
        ) {
            val slotWidthPx = constraints.maxWidth / 4f
            val clampedProgress = pagerProgress.coerceIn(0f, 3f)

            // Live-synced sliding frosted glass pill
            Box(
                modifier = Modifier
                    .offset { IntOffset((clampedProgress * slotWidthPx).roundToInt(), 0) }
                    .width(maxWidth / 4)
                    .fillMaxHeight()
                    .clip(CircleShape)
                    .background(palette.navPillGlass)
                    .border(1.dp, palette.navPillBorder, CircleShape)
            )

            Row(modifier = Modifier.fillMaxSize()) {
                DOCK_ITEMS.forEachIndexed { idx, item ->
                    val isActive = idx == currentPage
                    val tint = if (isActive) palette.textPrimary else palette.textMuted
                    Column(
                        modifier = Modifier
                            .weight(1f)
                            .fillMaxHeight()
                            .clip(CircleShape)
                            .clickable(
                                interactionSource = remember { MutableInteractionSource() },
                                indication = null
                            ) {
                                if (!isActive) {
                                    haptic.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                                    onSelectPage(idx)
                                }
                            },
                        horizontalAlignment = Alignment.CenterHorizontally,
                        verticalArrangement = Arrangement.Center
                    ) {
                        Icon(
                            imageVector = if (isActive) item.filled else item.outlined,
                            contentDescription = item.label,
                            tint = tint,
                            modifier = Modifier.size(19.dp)
                        )
                        Spacer(Modifier.height(2.dp))
                        Text(
                            text = item.label,
                            color = tint,
                            fontSize = 10.sp,
                            fontWeight = if (isActive) FontWeight.Bold else FontWeight.Medium,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                            lineHeight = 11.sp
                        )
                        Spacer(Modifier.height(2.dp))
                        Box(
                            modifier = Modifier
                                .size(if (isActive) 4.dp else 0.dp)
                                .clip(CircleShape)
                                .background(palette.safeFg)
                        )
                    }
                }
            }
        }

        // Detached circular porcelain "+" orb
        Box(
            modifier = Modifier
                .size(60.dp)
                .shadow(elevation = 14.dp, shape = CircleShape, clip = false)
                .clip(CircleShape)
                .background(palette.fabBg)
                .clickable {
                    haptic.performHapticFeedback(HapticFeedbackType.LongPress)
                    onQuickAdd()
                },
            contentAlignment = Alignment.Center
        ) {
            Icon(
                imageVector = Icons.Rounded.Add,
                contentDescription = "Catat transaksi baru",
                tint = palette.fabFg,
                modifier = Modifier.size(28.dp)
            )
        }
    }
}
