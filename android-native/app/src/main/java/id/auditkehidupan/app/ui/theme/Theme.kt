package id.auditkehidupan.app.ui.theme

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.AccountBalanceWallet
import androidx.compose.material.icons.outlined.AttachMoney
import androidx.compose.material.icons.outlined.Bolt
import androidx.compose.material.icons.outlined.CalendarMonth
import androidx.compose.material.icons.outlined.CardGiftcard
import androidx.compose.material.icons.outlined.Coffee
import androidx.compose.material.icons.outlined.DirectionsCar
import androidx.compose.material.icons.outlined.FavoriteBorder
import androidx.compose.material.icons.outlined.GridView
import androidx.compose.material.icons.outlined.History
import androidx.compose.material.icons.outlined.Home
import androidx.compose.material.icons.outlined.LaptopMac
import androidx.compose.material.icons.outlined.LocalHospital
import androidx.compose.material.icons.outlined.Restaurant
import androidx.compose.material.icons.outlined.Savings
import androidx.compose.material.icons.outlined.Shield
import androidx.compose.material.icons.outlined.ShoppingBag
import androidx.compose.material.icons.outlined.Subscriptions
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.Immutable
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.vector.ImageVector

@Immutable
data class AuditPalette(
    val isDark: Boolean,
    val bgCanvas: Color,
    val bgSurface: Color,
    val bgSurface2: Color,
    val bgSurface3: Color,
    val heroSlab: Color,
    val heroTrack: Color,
    val textOnHero: Color,
    val textOnHeroMuted: Color,
    val textPrimary: Color,
    val textSecondary: Color,
    val textMuted: Color,
    val borderSubtle: Color,
    val borderStrong: Color,
    val navBg: Color,
    val navPillGlass: Color,
    val navPillBorder: Color,
    val fabBg: Color,
    val fabFg: Color,
    val safeBg: Color,
    val safeFg: Color,
    val warnBg: Color,
    val warnFg: Color,
    val dangerBg: Color,
    val dangerFg: Color,
    val infoBg: Color,
    val infoFg: Color,
    val trendAccent: Color,
    val contourAlpha: Float
)

val DarkAuditPalette = AuditPalette(
    isDark = true,
    bgCanvas = Color(0xFF050507),
    bgSurface = Color(0xFF121216),
    bgSurface2 = Color(0xFF1B1B21),
    bgSurface3 = Color(0xFF24242C),
    heroSlab = Color(0xFFF4F4F6),
    heroTrack = Color(0xFF18181D),
    textOnHero = Color(0xFF09090B),
    textOnHeroMuted = Color(0xFF4A4A52),
    textPrimary = Color(0xFFF7F7FA),
    textSecondary = Color(0xFFA6A6B0),
    textMuted = Color(0xFF8E8E99),
    borderSubtle = Color(0x14FFFFFF),
    borderStrong = Color(0x26FFFFFF),
    navBg = Color(0xF2101014),
    navPillGlass = Color(0x17FFFFFF),
    navPillBorder = Color(0x24FFFFFF),
    fabBg = Color(0xFFF7F7FA),
    fabFg = Color(0xFF09090B),
    safeBg = Color(0xFF0D291F),
    safeFg = Color(0xFF34D399),
    warnBg = Color(0xFF2D2108),
    warnFg = Color(0xFFFBBF24),
    dangerBg = Color(0xFF321118),
    dangerFg = Color(0xFFFB7185),
    infoBg = Color(0xFF11223E),
    infoFg = Color(0xFF7CB3FF),
    trendAccent = Color(0xFFDE5B95),
    contourAlpha = 0.055f
)

val LightAuditPalette = AuditPalette(
    isDark = false,
    bgCanvas = Color(0xFFF3F4F7),
    bgSurface = Color(0xFFFFFFFF),
    bgSurface2 = Color(0xFFECEEF2),
    bgSurface3 = Color(0xFFDFE2E9),
    heroSlab = Color(0xFF111622),
    heroTrack = Color(0xFF252C3D),
    textOnHero = Color(0xFFFFFFFF),
    textOnHeroMuted = Color(0xFFBFC7D8),
    textPrimary = Color(0xFF111318),
    textSecondary = Color(0xFF4B505C),
    textMuted = Color(0xFF595F6D),
    borderSubtle = Color(0x14111318),
    borderStrong = Color(0x28111318),
    navBg = Color(0xF5FFFFFF),
    navPillGlass = Color(0x12111622),
    navPillBorder = Color(0x1E111622),
    fabBg = Color(0xFF111622),
    fabFg = Color(0xFFFFFFFF),
    safeBg = Color(0xFFE6F6EF),
    safeFg = Color(0xFF047857),
    warnBg = Color(0xFFFEF3C7),
    warnFg = Color(0xFF92400E),
    dangerBg = Color(0xFFFFE4E6),
    dangerFg = Color(0xFFBE123C),
    infoBg = Color(0xFFE8F0FE),
    infoFg = Color(0xFF1D4ED8),
    trendAccent = Color(0xFFBE185D),
    contourAlpha = 0.045f
)

val LocalAuditPalette = staticCompositionLocalOf { DarkAuditPalette }

@Composable
fun AuditTheme(darkTheme: Boolean, content: @Composable () -> Unit) {
    val palette = if (darkTheme) DarkAuditPalette else LightAuditPalette
    val scheme = if (darkTheme) {
        darkColorScheme(
            primary = palette.fabBg,
            onPrimary = palette.fabFg,
            background = palette.bgCanvas,
            surface = palette.bgSurface,
            onBackground = palette.textPrimary,
            onSurface = palette.textPrimary
        )
    } else {
        lightColorScheme(
            primary = palette.fabBg,
            onPrimary = palette.fabFg,
            background = palette.bgCanvas,
            surface = palette.bgSurface,
            onBackground = palette.textPrimary,
            onSurface = palette.textPrimary
        )
    }
    CompositionLocalProvider(LocalAuditPalette provides palette) {
        MaterialTheme(colorScheme = scheme, content = content)
    }
}

fun parseHexColor(hex: String, fallback: Color = Color(0xFF2B2E38)): Color = try {
    Color(android.graphics.Color.parseColor(hex))
} catch (_: Exception) {
    fallback
}

fun categoryIconVector(name: String): ImageVector = when (name) {
    "food" -> Icons.Outlined.Restaurant
    "charity" -> Icons.Outlined.FavoriteBorder
    "snack" -> Icons.Outlined.Coffee
    "transport" -> Icons.Outlined.DirectionsCar
    "bill" -> Icons.Outlined.Bolt
    "home" -> Icons.Outlined.Home
    "health" -> Icons.Outlined.LocalHospital
    "shopping" -> Icons.Outlined.ShoppingBag
    "subscription" -> Icons.Outlined.Subscriptions
    "salary" -> Icons.Outlined.AttachMoney
    "bonus" -> Icons.Outlined.CardGiftcard
    "freelance" -> Icons.Outlined.LaptopMac
    "saving" -> Icons.Outlined.Savings
    "shield" -> Icons.Outlined.Shield
    "calendar" -> Icons.Outlined.CalendarMonth
    "history" -> Icons.Outlined.History
    "wallet-budget" -> Icons.Outlined.AccountBalanceWallet
    else -> Icons.Outlined.GridView
}

@Composable
fun TopographicBackground(modifier: Modifier = Modifier) {
    val palette = LocalAuditPalette.current
    Canvas(modifier = modifier.fillMaxSize()) {
        val strokeColor = Color(0xFF9A9AA6).copy(alpha = palette.contourAlpha)
        val step = 62f
        var y = 30f
        while (y < size.height + 80f) {
            val path = Path().apply {
                moveTo(-40f, y)
                cubicTo(
                    size.width * 0.28f, y - 28f,
                    size.width * 0.68f, y + 32f,
                    size.width + 40f, y - 10f
                )
            }
            drawPath(path = path, color = strokeColor, style = Stroke(width = 1.6f))
            y += step
        }
    }
}
