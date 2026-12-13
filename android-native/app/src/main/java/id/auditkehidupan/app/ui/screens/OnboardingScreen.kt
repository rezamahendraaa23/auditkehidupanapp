package id.auditkehidupan.app.ui.screens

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
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import id.auditkehidupan.app.ui.theme.LocalAuditPalette

@Composable
fun OnboardingScreen(
    onComplete: (payday: Int, policy: String, savingsPct: Double, savingsBase: String) -> Unit,
    onImportExistingJson: () -> Unit
) {
    val palette = LocalAuditPalette.current
    var payday by remember { mutableStateOf("28") }
    var policy by remember { mutableStateOf("previous_workday") }
    var savingsPct by remember { mutableStateOf("20") }
    var savingsBase by remember { mutableStateOf("all_income") }

    val fieldColors = OutlinedTextFieldDefaults.colors(
        focusedBorderColor = palette.textPrimary,
        unfocusedBorderColor = palette.borderStrong,
        focusedTextColor = palette.textPrimary,
        unfocusedTextColor = palette.textPrimary,
        cursorColor = palette.textPrimary
    )

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(palette.bgCanvas)
            .statusBarsPadding()
            .navigationBarsPadding()
            .verticalScroll(rememberScrollState())
            .padding(20.dp),
        verticalArrangement = Arrangement.spacedBy(16.dp)
    ) {
        Text("Audit Kehidupan v2", color = palette.safeFg, fontSize = 12.sp, fontWeight = FontWeight.Bold)
        Text(
            "Atur Siklus Gajianmu",
            color = palette.textPrimary,
            fontSize = 28.sp,
            fontWeight = FontWeight.ExtraBold,
            lineHeight = 32.sp
        )
        Text(
            "Semua data tersimpan lokal di HP (100% offline & native 120Hz). Sudah punya cadangan JSON dari versi sebelumnya? Langsung impor di bawah.",
            color = palette.textSecondary,
            fontSize = 13.sp,
            lineHeight = 19.sp
        )

        OutlinedButton(
            onClick = onImportExistingJson,
            modifier = Modifier.fillMaxWidth().height(50.dp),
            shape = RoundedCornerShape(16.dp)
        ) {
            Text("Impor Cadangan JSON yang Sudah Ada", color = palette.safeFg, fontWeight = FontWeight.Bold)
        }

        Column(
            modifier = Modifier
                .fillMaxWidth()
                .clip(RoundedCornerShape(22.dp))
                .background(palette.bgSurface)
                .border(1.dp, palette.borderSubtle, RoundedCornerShape(22.dp))
                .padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            OutlinedTextField(
                value = payday,
                onValueChange = { payday = it.filter(Char::isDigit).take(2) },
                label = { Text("Tanggal Gajian Bawaan (1-31)") },
                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                singleLine = true,
                colors = fieldColors,
                modifier = Modifier.fillMaxWidth()
            )

            Text("Kalau jatuh di akhir pekan / hari libur:", color = palette.textSecondary, fontSize = 12.sp)
            Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                listOf(
                    "previous_workday" to "Majukan",
                    "next_workday" to "Undurkan",
                    "none" to "Tetap"
                ).forEach { (id, label) ->
                    val active = policy == id
                    Box(
                        modifier = Modifier
                            .weight(1f)
                            .clip(RoundedCornerShape(12.dp))
                            .background(if (active) palette.fabBg else palette.bgSurface2)
                            .clickable { policy = id }
                            .padding(vertical = 10.dp),
                        contentAlignment = Alignment.Center
                    ) {
                        Text(label, color = if (active) palette.fabFg else palette.textSecondary, fontSize = 12.sp, fontWeight = FontWeight.Bold)
                    }
                }
            }

            OutlinedTextField(
                value = savingsPct,
                onValueChange = { savingsPct = it.filter(Char::isDigit).take(2) },
                label = { Text("Target Tabungan per Periode (%)") },
                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                singleLine = true,
                colors = fieldColors,
                modifier = Modifier.fillMaxWidth()
            )

            Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                listOf("all_income" to "Dari Semua Pemasukan", "salary_only" to "Dari Gaji Saja").forEach { (id, label) ->
                    val active = savingsBase == id
                    Box(
                        modifier = Modifier
                            .weight(1f)
                            .clip(RoundedCornerShape(12.dp))
                            .background(if (active) palette.fabBg else palette.bgSurface2)
                            .clickable { savingsBase = id }
                            .padding(vertical = 10.dp),
                        contentAlignment = Alignment.Center
                    ) {
                        Text(label, color = if (active) palette.fabFg else palette.textSecondary, fontSize = 11.5.sp, fontWeight = FontWeight.Bold)
                    }
                }
            }
        }

        Spacer(Modifier.height(6.dp))
        Button(
            onClick = {
                onComplete(
                    (payday.toIntOrNull() ?: 28).coerceIn(1, 31),
                    policy,
                    (savingsPct.toDoubleOrNull() ?: 20.0).coerceIn(0.0, 90.0),
                    savingsBase
                )
            },
            modifier = Modifier.fillMaxWidth().height(54.dp),
            shape = RoundedCornerShape(16.dp),
            colors = ButtonDefaults.buttonColors(containerColor = palette.fabBg, contentColor = palette.fabFg)
        ) {
            Text("Mulai Audit Kehidupan", fontSize = 15.sp, fontWeight = FontWeight.Bold)
        }
    }
}
