package id.auditkehidupan.app;

import android.app.Activity;
import android.content.Intent;
import android.nfc.NfcAdapter;
import android.nfc.Tag;
import android.nfc.tech.IsoDep;
import android.nfc.tech.NfcF;
import android.provider.Settings;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.IOException;
import java.text.SimpleDateFormat;
import java.util.Calendar;
import java.util.Locale;
import java.util.TimeZone;

/**
 * Native Android NFC Reader for Indonesian e-Money prepaid cards:
 * - Mandiri e-Money (ISO-DEP)
 * - BCA Flazz Gen 1 & Gen 2 (ISO-DEP)
 * - BNI TapCash (ISO-DEP, including on-chip transaction logs)
 * - BRI BRIZZI (ISO-DEP)
 * - KMT Commuter Line (FeliCa NfcF, including on-chip balance & tap logs)
 *
 * Uses NfcAdapter.enableReaderMode() while the NFC sheet is open so tapping a card
 * reads directly without triggering Android's system app chooser.
 */
@CapacitorPlugin(name = "NfcEmoney")
public class NfcEmoneyPlugin extends Plugin {
    private boolean scanning = false;

    @PluginMethod
    public void getStatus(PluginCall call) {
        NfcAdapter adapter = NfcAdapter.getDefaultAdapter(getContext());
        JSObject ret = new JSObject();
        ret.put("supported", adapter != null);
        ret.put("enabled", adapter != null && adapter.isEnabled());
        ret.put("scanning", scanning);
        call.resolve(ret);
    }

    @PluginMethod
    public void openNfcSettings(PluginCall call) {
        Activity activity = getActivity();
        if (activity == null) {
            call.reject("Activity tidak tersedia.");
            return;
        }
        try {
            Intent intent = new Intent(Settings.ACTION_NFC_SETTINGS);
            activity.startActivity(intent);
            call.resolve();
        } catch (Exception e) {
            call.reject("Gagal membuka pengaturan NFC: " + e.getMessage());
        }
    }

    @PluginMethod
    public void startScan(PluginCall call) {
        Activity activity = getActivity();
        NfcAdapter adapter = NfcAdapter.getDefaultAdapter(getContext());
        if (activity == null || adapter == null) {
            call.reject("Perangkat ini tidak mendukung NFC.");
            return;
        }
        if (!adapter.isEnabled()) {
            call.reject("NFC belum aktif. Aktifkan NFC di pengaturan HP terlebih dahulu.");
            return;
        }

        int flags = NfcAdapter.FLAG_READER_NFC_A
            | NfcAdapter.FLAG_READER_NFC_B
            | NfcAdapter.FLAG_READER_NFC_F
            | NfcAdapter.FLAG_READER_SKIP_NDEF_CHECK;

        activity.runOnUiThread(() -> {
            try {
                adapter.enableReaderMode(activity, this::onTagDiscovered, flags, null);
                scanning = true;
                JSObject ret = new JSObject();
                ret.put("scanning", true);
                call.resolve(ret);
            } catch (Exception e) {
                call.reject("Gagal mengaktifkan mode baca NFC: " + e.getMessage());
            }
        });
    }

    @PluginMethod
    public void stopScan(PluginCall call) {
        disableReaderModeInternal();
        JSObject ret = new JSObject();
        ret.put("scanning", false);
        call.resolve(ret);
    }

    @Override
    protected void handleOnPause() {
        disableReaderModeInternal();
        super.handleOnPause();
    }

    @Override
    protected void handleOnDestroy() {
        disableReaderModeInternal();
        super.handleOnDestroy();
    }

    private void disableReaderModeInternal() {
        scanning = false;
        Activity activity = getActivity();
        NfcAdapter adapter = NfcAdapter.getDefaultAdapter(getContext());
        if (activity != null && adapter != null) {
            activity.runOnUiThread(() -> {
                try {
                    adapter.disableReaderMode(activity);
                } catch (Exception ignored) {
                }
            });
        }
    }

    private void onTagDiscovered(Tag tag) {
        String uidHex = bytesToHex(tag.getId());

        // 1. Try ISO-DEP cards (Mandiri e-Money, BCA Flazz, BNI TapCash, BRI BRIZZI)
        IsoDep isoDep = IsoDep.get(tag);
        if (isoDep != null) {
            try {
                isoDep.connect();
                isoDep.setTimeout(3000);

                JSObject result = tryReadMandiri(isoDep, uidHex);
                if (result == null) result = tryReadBcaFlazz(isoDep, uidHex);
                if (result == null) result = tryReadBniTapCash(isoDep, uidHex);
                if (result == null) result = tryReadBriBrizzi(isoDep, uidHex);

                if (result != null) {
                    notifyListeners("nfcCardRead", result);
                } else {
                    emitError("Kartu terdeteksi (UID " + uidHex + "), namun jenis kartu belum didukung atau terenkripsi.");
                }
            } catch (Exception e) {
                emitError("Kartu terlalu cepat diangkat. Tahan kartu di belakang HP 1-2 detik.");
            } finally {
                try {
                    isoDep.close();
                } catch (IOException ignored) {
                }
            }
            return;
        }

        // 2. Try FeliCa cards (KMT Commuter Line)
        NfcF nfcF = NfcF.get(tag);
        if (nfcF != null) {
            try {
                nfcF.connect();
                nfcF.setTimeout(3000);
                JSObject result = tryReadKmtFelica(nfcF, tag.getId(), uidHex);
                if (result != null) {
                    notifyListeners("nfcCardRead", result);
                } else {
                    emitError("Kartu FeliCa terdeteksi, namun saldo tidak terbaca.");
                }
            } catch (Exception e) {
                emitError("Gagal membaca kartu KMT. Tahan kartu 1-2 detik di belakang HP.");
            } finally {
                try {
                    nfcF.close();
                } catch (IOException ignored) {
                }
            }
            return;
        }

        emitError("Kartu NFC tidak didukung (hanya mendukung e-Money, Flazz, TapCash, BRIZZI, dan KMT).");
    }

    private void emitError(String msg) {
        JSObject err = new JSObject();
        err.put("message", msg);
        notifyListeners("nfcCardError", err);
    }

    // --- 1. MANDIRI E-MONEY ---
    private JSObject tryReadMandiri(IsoDep iso, String uidHex) throws IOException {
        byte[] selectResp = iso.transceive(hexToBytes("00A40400080000000000000001"));
        if (!isSuccess(selectResp)) return null;

        byte[] balResp = iso.transceive(hexToBytes("00B500000A"));
        if (!isSuccess(balResp) || balResp.length < 6) return null;

        long balance = (balResp[0] & 0xFFL)
            | ((balResp[1] & 0xFFL) << 8)
            | ((balResp[2] & 0xFFL) << 16)
            | ((balResp[3] & 0xFFL) << 24);

        String cardNumber = "";
        byte[] infoResp = iso.transceive(hexToBytes("00B300003F"));
        if (isSuccess(infoResp) && infoResp.length >= 10) {
            cardNumber = formatCardNumber(bytesToHex(infoResp, 0, 8));
        }

        JSArray chipHistory = new JSArray();
        // Attempt reading optional unencrypted log records if exposed on this card generation
        for (int rec = 1; rec <= 10; rec++) {
            try {
                byte[] cmd = new byte[]{0x00, (byte) 0xB2, (byte) rec, 0x0C, 0x00};
                byte[] logResp = iso.transceive(cmd);
                if (!isSuccess(logResp) || logResp.length < 18) break;
                long recAmt = (logResp[8] & 0xFFL)
                    | ((logResp[9] & 0xFFL) << 8)
                    | ((logResp[10] & 0xFFL) << 16)
                    | ((logResp[11] & 0xFFL) << 24);
                long recBal = (logResp[12] & 0xFFL)
                    | ((logResp[13] & 0xFFL) << 8)
                    | ((logResp[14] & 0xFFL) << 16)
                    | ((logResp[15] & 0xFFL) << 24);
                if (recAmt > 0 && recAmt < 10_000_000L && recBal >= 0 && recBal < 20_000_000L) {
                    JSObject tx = new JSObject();
                    tx.put("type", "Transaksi Chip");
                    tx.put("amount", recAmt);
                    tx.put("balanceAfter", recBal);
                    tx.put("dateText", "Log #" + rec);
                    chipHistory.put(tx);
                }
            } catch (Exception ignored) {
                break;
            }
        }

        JSObject ret = new JSObject();
        ret.put("ok", true);
        ret.put("brand", "Mandiri e-Money");
        ret.put("cardNumber", cardNumber.isEmpty() ? uidHex : cardNumber);
        ret.put("uidHex", uidHex);
        ret.put("balance", balance);
        ret.put("colorHex", "#143A6B");
        ret.put("chipHistory", chipHistory);
        ret.put("historyNote", chipHistory.length() > 0
            ? "Riwayat chip terbaca langsung dari kartu Mandiri e-Money."
            : "Chip Mandiri e-Money generasi ini mengenkripsi log transaksi mentah. Riwayat pemakaian otomatis dicatat tiap kali kartu ditempel.");
        return ret;
    }

    // --- 2. BCA FLAZZ (GEN 2 & GEN 1) ---
    private JSObject tryReadBcaFlazz(IsoDep iso, String uidHex) throws IOException {
        boolean isGen2 = false;
        byte[] selGen2 = iso.transceive(hexToBytes("00A404000BA0000000180F0000018001"));
        if (isSuccess(selGen2)) {
            isGen2 = true;
        } else {
            byte[] selGen1 = iso.transceive(hexToBytes("00A404000BA000000018000000018001"));
            if (!isSuccess(selGen1)) return null;
        }

        byte[] balResp = iso.transceive(hexToBytes(isGen2 ? "5A00000100" : "5A00000000"));
        if (!isSuccess(balResp) || balResp.length < 5) return null;

        long balance = ((balResp[0] & 0xFFL) << 16)
            | ((balResp[1] & 0xFFL) << 8)
            | (balResp[2] & 0xFFL);

        String cardNumber = "";
        try {
            byte[] numResp = iso.transceive(hexToBytes("5A00000200"));
            if (isSuccess(numResp) && numResp.length >= 10) {
                cardNumber = formatCardNumber(bytesToHex(numResp, 0, 8));
            }
        } catch (Exception ignored) {
        }

        JSObject ret = new JSObject();
        ret.put("ok", true);
        ret.put("brand", isGen2 ? "BCA Flazz Gen 2" : "BCA Flazz");
        ret.put("cardNumber", cardNumber.isEmpty() ? uidHex : cardNumber);
        ret.put("uidHex", uidHex);
        ret.put("balance", balance);
        ret.put("colorHex", "#1958B8");
        ret.put("chipHistory", new JSArray());
        ret.put("historyNote", "Chip BCA Flazz mengenkripsi log transaksi mentah. Audit Kehidupan otomatis mencatat saldo dan selisih pemakaian setiap kali kartu ditempel.");
        return ret;
    }

    // --- 3. BNI TAPCASH (BALANCE + ON-CHIP HISTORY) ---
    private JSObject tryReadBniTapCash(IsoDep iso, String uidHex) throws IOException {
        byte[] sel = iso.transceive(hexToBytes("00A4040008A000424E49100001"));
        if (!isSuccess(sel)) return null;

        byte[] purse = iso.transceive(hexToBytes("9032030000"));
        if (!isSuccess(purse) || purse.length < 18) return null;

        // Signed 24-bit big-endian at bytes 2..4
        int rawBal = ((purse[2] & 0xFF) << 16) | ((purse[3] & 0xFF) << 8) | (purse[4] & 0xFF);
        if ((rawBal & 0x800000) != 0) rawBal |= 0xFF000000;
        long balance = Math.max(0L, rawBal);

        String cardNumber = formatCardNumber(bytesToHex(purse, 8, 8));

        JSArray chipHistory = new JSArray();
        try {
            byte[] logResp = iso.transceive(hexToBytes("9032030001"));
            if (isSuccess(logResp) && logResp.length >= 18) {
                int payloadLen = logResp.length - 2;
                int recordSize = 16;
                SimpleDateFormat sdf = new SimpleDateFormat("dd MMM yyyy HH:mm", new Locale("id", "ID"));
                sdf.setTimeZone(TimeZone.getTimeZone("Asia/Jakarta"));
                Calendar baseCal = Calendar.getInstance(TimeZone.getTimeZone("UTC"));
                baseCal.set(1995, Calendar.JANUARY, 1, 0, 0, 0);
                long baseSec = baseCal.getTimeInMillis() / 1000L;

                for (int off = 0; off + recordSize <= payloadLen; off += recordSize) {
                    int txTypeCode = logResp[off] & 0xFF;
                    int txAmtRaw = ((logResp[off + 1] & 0xFF) << 16)
                        | ((logResp[off + 2] & 0xFF) << 8)
                        | (logResp[off + 3] & 0xFF);
                    if ((txAmtRaw & 0x800000) != 0) txAmtRaw |= 0xFF000000;
                    long txAmt = Math.abs((long) txAmtRaw);
                    long tsOffset = ((logResp[off + 4] & 0xFFL) << 24)
                        | ((logResp[off + 5] & 0xFFL) << 16)
                        | ((logResp[off + 6] & 0xFFL) << 8)
                        | (logResp[off + 7] & 0xFFL);

                    if (txAmt == 0 && tsOffset == 0) continue;

                    String dateText = tsOffset > 0
                        ? sdf.format(new java.util.Date((baseSec + tsOffset) * 1000L))
                        : "Riwayat Chip";
                    String label = (txTypeCode == 0x01 || txAmtRaw > 0) ? "Top Up" : "Pembayaran";

                    JSObject tx = new JSObject();
                    tx.put("type", label);
                    tx.put("amount", txAmt);
                    tx.put("isTopUp", txTypeCode == 0x01 || txAmtRaw > 0);
                    tx.put("dateText", dateText);
                    chipHistory.put(tx);
                }
            }
        } catch (Exception ignored) {
        }

        JSObject ret = new JSObject();
        ret.put("ok", true);
        ret.put("brand", "BNI TapCash");
        ret.put("cardNumber", cardNumber.isEmpty() ? uidHex : cardNumber);
        ret.put("uidHex", uidHex);
        ret.put("balance", balance);
        ret.put("colorHex", "#B34B1D");
        ret.put("chipHistory", chipHistory);
        ret.put("historyNote", chipHistory.length() > 0
            ? "Berhasil membaca " + chipHistory.length() + " riwayat langsung dari chip BNI TapCash."
            : "Saldo BNI TapCash terbaca. Riwayat tap otomatis tersimpan di HP.");
        return ret;
    }

    // --- 4. BRI BRIZZI ---
    private JSObject tryReadBriBrizzi(IsoDep iso, String uidHex) throws IOException {
        byte[] sel = iso.transceive(hexToBytes("00A404000B9000425249000100000001"));
        if (!isSuccess(sel)) return null;

        byte[] balResp = iso.transceive(hexToBytes("5A00000100"));
        if (!isSuccess(balResp) || balResp.length < 5) return null;

        long balance = ((balResp[0] & 0xFFL) << 16)
            | ((balResp[1] & 0xFFL) << 8)
            | (balResp[2] & 0xFFL);

        JSObject ret = new JSObject();
        ret.put("ok", true);
        ret.put("brand", "BRI BRIZZI");
        ret.put("cardNumber", uidHex);
        ret.put("uidHex", uidHex);
        ret.put("balance", balance);
        ret.put("colorHex", "#0F6E7A");
        ret.put("chipHistory", new JSArray());
        ret.put("historyNote", "Saldo BRI BRIZZI terbaca. Riwayat pemakaian otomatis dicatat tiap kali kartu ditempel.");
        return ret;
    }

    // --- 5. KMT COMMUTER LINE (FELICA NFC-F) ---
    private JSObject tryReadKmtFelica(NfcF nfcF, byte[] idm, String uidHex) throws IOException {
        if (idm == null || idm.length < 8) return null;
        // Read Without Encryption command (0x06) for service 0x090F (history), 10 blocks
        int blockCount = 10;
        byte[] cmd = new byte[1 + 1 + 8 + 1 + 2 + 1 + blockCount * 2];
        int p = 0;
        cmd[p++] = (byte) cmd.length;
        cmd[p++] = 0x06; // Read Without Encryption
        System.arraycopy(idm, 0, cmd, p, 8);
        p += 8;
        cmd[p++] = 0x01; // 1 service
        cmd[p++] = 0x0F; // service code 0x090F little-endian
        cmd[p++] = 0x09;
        cmd[p++] = (byte) blockCount;
        for (int i = 0; i < blockCount; i++) {
            cmd[p++] = (byte) 0x80; // 2-byte block list element
            cmd[p++] = (byte) i;
        }

        byte[] resp = nfcF.transceive(cmd);
        if (resp == null || resp.length < 13 || resp[1] != 0x07 || resp[10] != 0x00) {
            return null;
        }

        int numBlocks = resp[12] & 0xFF;
        if (numBlocks <= 0) return null;

        long latestBalance = -1L;
        JSArray chipHistory = new JSArray();

        for (int i = 0; i < numBlocks; i++) {
            int off = 13 + i * 16;
            if (off + 16 > resp.length) break;
            long bal = (resp[off + 10] & 0xFFL) | ((resp[off + 11] & 0xFFL) << 8);
            if (i == 0) latestBalance = bal;

            int dateWord = ((resp[off + 4] & 0xFF) << 8) | (resp[off + 5] & 0xFF);
            int year = 2000 + ((dateWord >> 9) & 0x7F);
            int month = (dateWord >> 5) & 0x0F;
            int day = dateWord & 0x1F;
            String dateText = (month >= 1 && month <= 12 && day >= 1 && day <= 31)
                ? String.format(Locale.US, "%04d-%02d-%02d", year, month, day)
                : "Log #" + (i + 1);

            JSObject tx = new JSObject();
            tx.put("type", "Tap KRL");
            tx.put("balanceAfter", bal);
            tx.put("amount", 0);
            tx.put("dateText", dateText);
            chipHistory.put(tx);
        }

        if (latestBalance < 0L) return null;

        JSObject ret = new JSObject();
        ret.put("ok", true);
        ret.put("brand", "KMT Commuter Line");
        ret.put("cardNumber", formatCardNumber(uidHex));
        ret.put("uidHex", uidHex);
        ret.put("balance", latestBalance);
        ret.put("colorHex", "#B82535");
        ret.put("chipHistory", chipHistory);
        ret.put("historyNote", "Saldo & " + chipHistory.length() + " log tap KMT terbaca langsung dari chip FeliCa.");
        return ret;
    }

    private static boolean isSuccess(byte[] resp) {
        return resp != null
            && resp.length >= 2
            && (resp[resp.length - 2] & 0xFF) == 0x90
            && (resp[resp.length - 1] & 0xFF) == 0x00;
    }

    private static byte[] hexToBytes(String s) {
        int len = s.length();
        byte[] data = new byte[len / 2];
        for (int i = 0; i < len; i += 2) {
            data[i / 2] = (byte) ((Character.digit(s.charAt(i), 16) << 4)
                + Character.digit(s.charAt(i + 1), 16));
        }
        return data;
    }

    private static String bytesToHex(byte[] bytes) {
        if (bytes == null) return "";
        return bytesToHex(bytes, 0, bytes.length);
    }

    private static String bytesToHex(byte[] bytes, int offset, int length) {
        StringBuilder sb = new StringBuilder();
        int end = Math.min(bytes.length, offset + length);
        for (int i = offset; i < end; i++) {
            sb.append(String.format("%02X", bytes[i] & 0xFF));
        }
        return sb.toString();
    }

    private static String formatCardNumber(String raw) {
        String clean = raw.replaceAll("\\s+", "");
        StringBuilder sb = new StringBuilder();
        for (int i = 0; i < clean.length(); i++) {
            if (i > 0 && i % 4 == 0) sb.append(' ');
            sb.append(clean.charAt(i));
        }
        return sb.toString();
    }
}
