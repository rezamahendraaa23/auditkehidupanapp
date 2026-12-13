package id.auditkehidupan.app

import android.os.Build
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.contract.ActivityResultContracts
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
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.pager.HorizontalPager
import androidx.compose.foundation.pager.rememberPagerState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Tune
import androidx.compose.material.icons.outlined.Visibility
import androidx.compose.material.icons.outlined.VisibilityOff
import androidx.compose.material.icons.rounded.KeyboardArrowDown
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.viewmodel.compose.viewModel
import id.auditkehidupan.app.data.AuditStore
import id.auditkehidupan.app.model.Category
import id.auditkehidupan.app.model.CategoryBudgetProgress
import id.auditkehidupan.app.model.RecurringBill
import id.auditkehidupan.app.model.SavingsGoal
import id.auditkehidupan.app.model.Transaction
import id.auditkehidupan.app.ui.components.SplitTactileDock
import id.auditkehidupan.app.ui.screens.AnggaranScreen
import id.auditkehidupan.app.ui.screens.BillEditorSheet
import id.auditkehidupan.app.ui.screens.CategoryEditorSheet
import id.auditkehidupan.app.ui.screens.CategorySpendingSheet
import id.auditkehidupan.app.ui.screens.FlowBreakdownSheet
import id.auditkehidupan.app.ui.screens.GoalEditorSheet
import id.auditkehidupan.app.ui.screens.HomeDeckEditorSheet
import id.auditkehidupan.app.ui.screens.KalenderScreen
import id.auditkehidupan.app.ui.screens.OnboardingScreen
import id.auditkehidupan.app.ui.screens.PengaturanScreen
import id.auditkehidupan.app.ui.screens.QuickAddSheet
import id.auditkehidupan.app.ui.screens.RingkasanScreen
import id.auditkehidupan.app.ui.screens.RiwayatScreen
import id.auditkehidupan.app.ui.theme.AuditTheme
import id.auditkehidupan.app.ui.theme.LocalAuditPalette
import id.auditkehidupan.app.ui.theme.TopographicBackground
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        enableEdgeToEdge()
        super.onCreate(savedInstanceState)

        // Request highest refresh rate (120Hz / 144Hz on Xiaomi 15T HyperOS)
        try {
            val display = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) display else @Suppress("DEPRECATION") windowManager.defaultDisplay
            val highestMode = display?.supportedModes?.maxByOrNull { it.refreshRate }
            if (highestMode != null) {
                val attrs = window.attributes
                attrs.preferredDisplayModeId = highestMode.modeId
                window.attributes = attrs
            }
        } catch (_: Exception) {
            // Ignore on devices that lock display mode
        }

        setContent {
            AuditKehidupanApp()
        }
    }
}

private val TAB_TITLES = listOf("Ringkasan", "Anggaran", "Kalender", "Riwayat")

@Composable
private fun AuditKehidupanApp(store: AuditStore = viewModel()) {
    val ui by store.ui.collectAsState()
    val isDark = ui.db.settings.theme != "light"

    val exportJsonLauncher = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.CreateDocument("application/json")
    ) { uri ->
        if (uri != null) store.exportJsonToUri(uri)
    }

    val importJsonLauncher = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.OpenDocument()
    ) { uri ->
        if (uri != null) store.importJsonFromUri(uri)
    }

    AuditTheme(darkTheme = isDark) {
        val palette = LocalAuditPalette.current
        if (ui.loading) {
            Box(modifier = Modifier.fillMaxSize().background(palette.bgCanvas))
            return@AuditTheme
        }

        if (!ui.db.settings.onboardingCompleted) {
            OnboardingScreen(
                onComplete = { p, pol, sp, sb -> store.completeOnboarding(p, pol, sp, sb) },
                onImportExistingJson = { importJsonLauncher.launch(arrayOf("application/json", "*/*")) }
            )
            return@AuditTheme
        }

        val pagerState = rememberPagerState(initialPage = 0, pageCount = { 4 })
        val scope = rememberCoroutineScope()

        var settingsOpen by remember { mutableStateOf(false) }
        var budgetSubTab by remember { mutableIntStateOf(0) }

        // Sheet states
        var quickAddVisible by remember { mutableStateOf(false) }
        var quickAddType by remember { mutableStateOf("expense") }
        var quickAddCatId by remember { mutableStateOf<String?>(null) }
        var quickAddGoalId by remember { mutableStateOf<String?>(null) }
        var editingTx by remember { mutableStateOf<Transaction?>(null) }

        var flowKind by remember { mutableStateOf<String?>(null) }
        var deckEditorOpen by remember { mutableStateOf(false) }
        var detailCat by remember { mutableStateOf<CategoryBudgetProgress?>(null) }

        var catEditorOpen by remember { mutableStateOf(false) }
        var editingCat by remember { mutableStateOf<Category?>(null) }
        var billEditorOpen by remember { mutableStateOf(false) }
        var editingBill by remember { mutableStateOf<RecurringBill?>(null) }
        var goalEditorOpen by remember { mutableStateOf(false) }
        var editingGoal by remember { mutableStateOf<SavingsGoal?>(null) }

        // Auto-dismiss toast banner
        LaunchedEffect(ui.toast?.id) {
            if (ui.toast != null) {
                delay(3600)
                store.dismissToast()
            }
        }

        Box(modifier = Modifier.fillMaxSize().background(palette.bgCanvas)) {
            TopographicBackground()

            Column(modifier = Modifier.fillMaxSize().statusBarsPadding()) {
                // Pinned Native Top Header
                TopAppHeader(
                    title = if (settingsOpen) "Pengaturan" else TAB_TITLES[pagerState.currentPage],
                    ui = ui,
                    showPeriodSelector = !settingsOpen,
                    onSelectPeriod = { store.selectPeriod(it) },
                    onTogglePrivacy = { store.togglePrivacy() },
                    onOpenSettings = { settingsOpen = !settingsOpen }
                )

                // Main Content: 120Hz Native HorizontalPager (1:1 live peeking!) or Pengaturan
                if (settingsOpen) {
                    PengaturanScreen(
                        ui = ui,
                        store = store,
                        onBack = { settingsOpen = false },
                        onEditCategory = { cat ->
                            editingCat = cat
                            catEditorOpen = true
                        },
                        onRequestExportJson = {
                            exportJsonLauncher.launch("audit-kehidupan-backup-${ui.todayIso}.json")
                        },
                        onRequestImportJson = {
                            importJsonLauncher.launch(arrayOf("application/json", "*/*"))
                        },
                        modifier = Modifier.weight(1f)
                    )
                } else {
                    HorizontalPager(
                        state = pagerState,
                        beyondViewportPageCount = 1,
                        modifier = Modifier.weight(1f).fillMaxWidth()
                    ) { page ->
                        when (page) {
                            0 -> RingkasanScreen(
                                ui = ui,
                                onOpenQuickAdd = { type, catId, goalId ->
                                    editingTx = null
                                    quickAddType = type
                                    quickAddCatId = catId
                                    quickAddGoalId = goalId
                                    quickAddVisible = true
                                },
                                onOpenFlow = { flowKind = it },
                                onOpenDeckEditor = { deckEditorOpen = true },
                                onNavigateBudgetSubTab = { sub ->
                                    budgetSubTab = sub
                                    scope.launch { pagerState.animateScrollToPage(1) }
                                },
                                onOpenCategoryDetail = { detailCat = it }
                            )
                            1 -> AnggaranScreen(
                                ui = ui,
                                subTab = budgetSubTab,
                                onSelectSubTab = { budgetSubTab = it },
                                onOpenQuickAdd = { type, catId, goalId ->
                                    editingTx = null
                                    quickAddType = type
                                    quickAddCatId = catId
                                    quickAddGoalId = goalId
                                    quickAddVisible = true
                                },
                                onEditCategory = { cat ->
                                    editingCat = cat
                                    catEditorOpen = true
                                },
                                onOpenCategoryDetail = { detailCat = it },
                                onEditBill = { bill ->
                                    editingBill = bill
                                    billEditorOpen = true
                                },
                                onToggleBillPaid = { store.toggleBillPaid(it) },
                                onEditGoal = { goal ->
                                    editingGoal = goal
                                    goalEditorOpen = true
                                }
                            )
                            2 -> KalenderScreen(
                                ui = ui,
                                onEditTransaction = { tx ->
                                    editingTx = tx
                                    quickAddVisible = true
                                }
                            )
                            else -> RiwayatScreen(
                                ui = ui,
                                onEditTransaction = { tx ->
                                    editingTx = tx
                                    quickAddVisible = true
                                },
                                onDeleteTransaction = { store.deleteTransaction(it) },
                                onExportCsv = { store.shareCurrentPeriodCsv() }
                            )
                        }
                    }
                }
            }

            // Floating Split Tactile Dock (synced 1:1 with HorizontalPager progress!)
            if (!settingsOpen) {
                SplitTactileDock(
                    currentPage = pagerState.currentPage,
                    pagerProgress = pagerState.currentPage + pagerState.currentPageOffsetFraction,
                    onSelectPage = { idx -> scope.launch { pagerState.animateScrollToPage(idx) } },
                    onQuickAdd = {
                        editingTx = null
                        quickAddType = "expense"
                        quickAddCatId = null
                        quickAddGoalId = null
                        quickAddVisible = true
                    },
                    modifier = Modifier.align(Alignment.BottomCenter)
                )
            }

            // Floating Toast + Undo Snackbar
            val toast = ui.toast
            if (toast != null) {
                Row(
                    modifier = Modifier
                        .align(Alignment.BottomCenter)
                        .navigationBarsPadding()
                        .padding(bottom = if (settingsOpen) 20.dp else 88.dp, start = 20.dp, end = 20.dp)
                        .clip(CircleShape)
                        .background(if (toast.isError) palette.dangerBg else palette.bgSurface3)
                        .border(1.dp, palette.borderStrong, CircleShape)
                        .padding(horizontal = 16.dp, vertical = 10.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(12.dp)
                ) {
                    Text(
                        text = toast.text,
                        color = if (toast.isError) palette.dangerFg else palette.textPrimary,
                        fontSize = 12.5.sp,
                        fontWeight = FontWeight.SemiBold,
                        modifier = Modifier.weight(1f, fill = false)
                    )
                    if (toast.undoTxId != null) {
                        Text(
                            text = "Urungkan",
                            color = palette.safeFg,
                            fontSize = 12.5.sp,
                            fontWeight = FontWeight.Bold,
                            modifier = Modifier.clickable {
                                store.restoreTransaction(toast.undoTxId)
                            }
                        )
                    }
                }
            }

            // Native ModalBottomSheets
            if (quickAddVisible) {
                QuickAddSheet(
                    ui = ui,
                    initialType = quickAddType,
                    initialCategoryId = quickAddCatId,
                    initialGoalId = quickAddGoalId,
                    editingTx = editingTx,
                    onSave = { t, a, d, c, n, g, id -> store.saveTransaction(t, a, d, c, n, g, id) },
                    onDelete = { store.deleteTransaction(it) },
                    onDismiss = { quickAddVisible = false; editingTx = null }
                )
            }
            if (flowKind != null) {
                FlowBreakdownSheet(kind = flowKind!!, ui = ui, onDismiss = { flowKind = null })
            }
            if (deckEditorOpen) {
                HomeDeckEditorSheet(
                    ui = ui,
                    onSave = { cards ->
                        store.updateSettings { it.copy(homeDeckCards = cards) }
                        store.showToast("Susunan 3 kartu depan disimpan.")
                    },
                    onDismiss = { deckEditorOpen = false }
                )
            }
            if (detailCat != null) {
                val item = detailCat!!
                CategorySpendingSheet(
                    item = item,
                    ui = ui,
                    onEditCategory = {
                        editingCat = item.category
                        catEditorOpen = true
                    },
                    onAddExpense = {
                        editingTx = null
                        quickAddType = "expense"
                        quickAddCatId = item.category.id
                        quickAddGoalId = null
                        quickAddVisible = true
                    },
                    onDismiss = { detailCat = null }
                )
            }
            if (catEditorOpen) {
                CategoryEditorSheet(
                    editing = editingCat,
                    defaultExpenseId = ui.db.settings.defaultExpenseCategoryId,
                    onSave = { c, isNew, mkDef -> store.saveCategory(c, isNew, mkDef) },
                    onDismiss = { catEditorOpen = false; editingCat = null }
                )
            }
            if (billEditorOpen) {
                BillEditorSheet(
                    editing = editingBill,
                    onSave = { b, isNew -> store.saveBill(b, isNew) },
                    onDelete = { store.deleteBill(it) },
                    onDismiss = { billEditorOpen = false; editingBill = null }
                )
            }
            if (goalEditorOpen) {
                GoalEditorSheet(
                    editing = editingGoal,
                    onSave = { g, isNew -> store.saveGoal(g, isNew) },
                    onDelete = { store.deleteGoal(it) },
                    onDismiss = { goalEditorOpen = false; editingGoal = null }
                )
            }
        }
    }
}

@Composable
private fun TopAppHeader(
    title: String,
    ui: id.auditkehidupan.app.data.AuditUiState,
    showPeriodSelector: Boolean,
    onSelectPeriod: (String) -> Unit,
    onTogglePrivacy: () -> Unit,
    onOpenSettings: () -> Unit
) {
    val palette = LocalAuditPalette.current
    var periodMenuOpen by remember { mutableStateOf(false) }
    val shortLabel = ui.selectedSummary?.period?.label?.replace(" - ", "–").orEmpty()

    Row(
        modifier = Modifier
            .fillMaxWidth()
            .padding(horizontal = 16.dp, vertical = 12.dp),
        horizontalArrangement = Arrangement.SpaceBetween,
        verticalAlignment = Alignment.CenterVertically
    ) {
        Text(
            text = title,
            color = palette.textPrimary,
            fontSize = 28.sp,
            fontWeight = FontWeight.ExtraBold,
            letterSpacing = (-0.7).sp,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
            modifier = Modifier.weight(1f)
        )

        Row(
            modifier = Modifier
                .clip(CircleShape)
                .background(palette.bgSurface)
                .border(1.dp, palette.borderStrong, CircleShape)
                .padding(horizontal = 4.dp, vertical = 3.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(2.dp)
        ) {
            if (showPeriodSelector && shortLabel.isNotEmpty()) {
                Box {
                    Row(
                        modifier = Modifier
                            .clip(CircleShape)
                            .clickable { periodMenuOpen = true }
                            .padding(horizontal = 10.dp, vertical = 7.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(4.dp)
                    ) {
                        Box(
                            modifier = Modifier
                                .size(6.dp)
                                .clip(CircleShape)
                                .background(
                                    if (ui.db.dirtySinceSync) palette.warnFg else palette.safeFg
                                )
                        )
                        Text(
                            text = shortLabel,
                            color = palette.textPrimary,
                            fontSize = 11.5.sp,
                            fontWeight = FontWeight.SemiBold,
                            maxLines = 1
                        )
                        Icon(
                            Icons.Rounded.KeyboardArrowDown,
                            contentDescription = null,
                            tint = palette.textSecondary,
                            modifier = Modifier.size(15.dp)
                        )
                    }
                    DropdownMenu(
                        expanded = periodMenuOpen,
                        onDismissRequest = { periodMenuOpen = false }
                    ) {
                        ui.periods.forEach { ps ->
                            DropdownMenuItem(
                                text = {
                                    Text(
                                        text = ps.period.label + if (ps.period.isActive) " (Aktif)" else "",
                                        fontWeight = if (ps.period.id == ui.selectedPeriodId) FontWeight.Bold else FontWeight.Normal
                                    )
                                },
                                onClick = {
                                    onSelectPeriod(ps.period.id)
                                    periodMenuOpen = false
                                }
                            )
                        }
                    }
                }
            }

            Box(
                modifier = Modifier
                    .size(34.dp)
                    .clip(CircleShape)
                    .clickable(onClick = onTogglePrivacy),
                contentAlignment = Alignment.Center
            ) {
                Icon(
                    imageVector = if (ui.db.settings.privacyHidden) Icons.Outlined.VisibilityOff else Icons.Outlined.Visibility,
                    contentDescription = "Privasi nominal",
                    tint = palette.textPrimary,
                    modifier = Modifier.size(17.dp)
                )
            }

            Box(
                modifier = Modifier
                    .size(34.dp)
                    .clip(CircleShape)
                    .clickable(onClick = onOpenSettings),
                contentAlignment = Alignment.Center
            ) {
                Icon(
                    imageVector = Icons.Outlined.Tune,
                    contentDescription = "Pengaturan",
                    tint = palette.textPrimary,
                    modifier = Modifier.size(17.dp)
                )
            }
        }
    }
}
