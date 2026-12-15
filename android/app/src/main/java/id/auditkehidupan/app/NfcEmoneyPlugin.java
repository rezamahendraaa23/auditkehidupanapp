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
import java.nio.charset.StandardCharsets;
import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Calendar;
import java.util.Collections;
import java.util.Date;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.TimeZone;

/**
 * Always-ready Native Android NFC Reader for Indonesian e-Money prepaid cards:
 * - Automatically listens whenever the app is in foreground (no button tap needed).
 * - Handles cold/warm launches from Android's TECH_DISCOVERED intent when tapping
 *   a card from the home screen or lock screen.
 * - Supports Mandiri e-Money, BCA Flazz (Gen 1 & Gen 2), BNI TapCash, BRI BRIZZI,
 *   and KMT Commuter Line (FeliCa) with on-chip transaction history.
 *
 * APDU protocol sequences for Mandiri e-Money, BCA Flazz, and BRI BRIZZI reference
 * OSP KUE Reader (https://github.com/muhakmal/osp-kue-reader), Apache License 2.0.
 */
@CapacitorPlugin(name = "NfcEmoney")
public class NfcEmoneyPlugin extends Plugin {
    private static volatile NfcEmoneyPlugin activeInstance;
    private static volatile JSObject pendingCardRead;
    private static volatile String pendingCardError;

    private boolean scanning = false;

    @Override
    public void load() {
        super.load();
        activeInstance = this;
        enableReaderModeInternal();
    }

    @Override
    protected void handleOnResume() {
        super.handleOnResume();
        activeInstance = this;
        enableReaderModeInternal();
    }

    @Override
    protected void handleOnPause() {
        disableReaderModeInternal();
        super.handleOnPause();
    }

    @Override
    protected void handleOnDestroy() {
        disableReaderModeInternal();
        if (activeInstance == this) {
            activeInstance = null;
        }
        super.handleOnDestroy();
    }

    /**
     * Called from MainActivity.onCreate / onNewIntent when user taps a card
     * outside the app and picks Audit Kehidupan from Android's NFC chooser.
     */
    public static void handleExternalTag(Tag tag) {
        if (tag == null) return;
        new Thread(() -> {
            ReadOutcome outcome = readTagBlocking(tag);
            NfcEmoneyPlugin inst = activeInstance;
            if (outcome.card != null) {
                pendingCardRead = outcome.card;
                pendingCardError = null;
                if (inst != null) {
                    inst.notifyListeners("nfcCardRead", outcome.card);
                }
            } else if (outcome.error != null) {
                pendingCardError = outcome.error;
                if (inst != null) {
                    JSObject err = new JSObject();
                    err.put("message", outcome.error);
                    inst.notifyListeners("nfcCardError", err);
                }
            }
        }).start();
    }

    @PluginMethod
    public void consumePendingRead(PluginCall call) {
        JSObject ret = new JSObject();
        if (pendingCardRead != null) {
            ret.put("card", pendingCardRead);
            pendingCardRead = null;
        }
        if (pendingCardError != null) {
            ret.put("error", pendingCardError);
            pendingCardError = null;
        }
        call.resolve(ret);
    }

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
        enableReaderModeInternal();
        JSObject ret = new JSObject();
        ret.put("scanning", scanning);
        call.resolve(ret);
    }

    @PluginMethod
    public void stopScan(PluginCall call) {
        // Keep foreground reader active while app is open; only report state
        JSObject ret = new JSObject();
        ret.put("scanning", scanning);
        call.resolve(ret);
    }

    private void enableReaderModeInternal() {
        Activity activity = getActivity();
        NfcAdapter adapter = NfcAdapter.getDefaultAdapter(getContext());
        if (activity == null || adapter == null || !adapter.isEnabled()) {
            scanning = false;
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
            } catch (Exception ignored) {
                scanning = false;
            }
        });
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
        ReadOutcome outcome = readTagBlocking(tag);
        if (outcome.card != null) {
            pendingCardRead = null;
            pendingCardError = null;
            notifyListeners("nfcCardRead", outcome.card);
        } else if (outcome.error != null) {
            JSObject err = new JSObject();
            err.put("message", outcome.error);
            notifyListeners("nfcCardError", err);
        }
    }

    private static class ReadOutcome {
        final JSObject card;
        final String error;

        ReadOutcome(JSObject card, String error) {
            this.card = card;
            this.error = error;
        }
    }

    private static ReadOutcome readTagBlocking(Tag tag) {
        String uidHex = bytesToHex(tag.getId());

        // 1. ISO-DEP cards (Mandiri e-Money, BCA Flazz, BNI TapCash, BRI BRIZZI)
        IsoDep isoDep = IsoDep.get(tag);
        if (isoDep != null) {
            try {
                isoDep.connect();
                isoDep.setTimeout(3500);

                JSObject result = tryReadMandiri(isoDep, uidHex);
                if (result == null) result = tryReadBcaFlazz(isoDep, uidHex);
                if (result == null) result = tryReadBniTapCash(isoDep, uidHex);
                if (result == null) result = tryReadBriBrizzi(isoDep, uidHex);

                if (result != null) {
                    return new ReadOutcome(result, null);
                }
                return new ReadOutcome(
                    null,
                    "Kartu terdeteksi (UID " + uidHex + "), namun jenis kartu belum didukung atau terenkripsi."
                );
            } catch (Exception e) {
                return new ReadOutcome(
                    null,
                    "Kartu terlalu cepat diangkat. Tahan kartu di belakang HP 1-2 detik."
                );
            } finally {
                try {
                    isoDep.close();
                } catch (IOException ignored) {
                }
            }
        }

        // 2. FeliCa cards (KMT Commuter Line)
        NfcF nfcF = NfcF.get(tag);
        if (nfcF != null) {
            try {
                nfcF.connect();
                nfcF.setTimeout(3500);
                JSObject result = tryReadKmtFelica(nfcF, tag.getId(), uidHex);
                if (result != null) {
                    return new ReadOutcome(result, null);
                }
                return new ReadOutcome(null, "Kartu FeliCa terdeteksi, namun saldo tidak terbaca.");
            } catch (Exception e) {
                return new ReadOutcome(null, "Gagal membaca kartu KMT. Tahan kartu 1-2 detik di belakang HP.");
            } finally {
                try {
                    nfcF.close();
                } catch (IOException ignored) {
                }
            }
        }

        return new ReadOutcome(
            null,
            "Kartu NFC tidak didukung (mendukung Mandiri e-Money, BCA Flazz, BNI TapCash, BRI BRIZZI, dan KMT)."
        );
    }

    // --- 1. MANDIRI E-MONEY (BALANCE + ON-CHIP HISTORY) ---
    private static JSObject tryReadMandiri(IsoDep iso, String uidHex) throws IOException {
        byte[] selStd = iso.transceive(hexToBytes("00A4040008A000000018300001"));
        if (!isSuccess(selStd)) {
            byte[] selFallback = iso.transceive(hexToBytes("00A40400080000000000000001"));
            if (!isSuccess(selFallback)) return null;
        }

        long balance = -1L;
        try {
            byte[] rec1 = iso.transceive(hexToBytes("00B2010400"));
            if (isSuccess(rec1) && rec1.length >= 18) {
                balance = ((rec1[12] & 0xFFL) << 24)
                    | ((rec1[13] & 0xFFL) << 16)
                    | ((rec1[14] & 0xFFL) << 8)
                    | (rec1[15] & 0xFFL);
            }
        } catch (Exception ignored) {
        }

        if (balance < 0L) {
            byte[] balResp = iso.transceive(hexToBytes("00B500000A"));
            if (!isSuccess(balResp) || balResp.length < 6) return null;
            balance = (balResp[0] & 0xFFL)
                | ((balResp[1] & 0xFFL) << 8)
                | ((balResp[2] & 0xFFL) << 16)
                | ((balResp[3] & 0xFFL) << 24);
        }

        String cardNumber = "";
        try {
            byte[] infoResp = iso.transceive(hexToBytes("00B300003F"));
            if (isSuccess(infoResp) && infoResp.length >= 10) {
                cardNumber = formatCardNumber(bytesToHex(infoResp, 0, 8));
            }
        } catch (Exception ignored) {
        }

        List<ParsedTx> parsedList = new ArrayList<>();
        Set<String> seen = new HashSet<>();

        // Format baru Mandiri e-Money: 00 D1 <i> 00 00 (24-byte / 48-hex-char records)
        try {
            StringBuilder rawHex = new StringBuilder();
            for (int i = 0; i < 32; i++) {
                byte[] cmdNew = new byte[]{0x00, (byte) 0xD1, (byte) i, 0x00, 0x00};
                byte[] resp = iso.transceive(cmdNew);
                if (!isSuccess(resp) || resp.length <= 2) break;
                int payloadLen = resp.length - 2;
                boolean allZero = true;
                for (int k = 0; k < payloadLen; k++) {
                    if (resp[k] != 0) {
                        allZero = false;
                        break;
                    }
                }
                if (allZero) break;
                rawHex.append(bytesToHex(resp, 0, payloadLen));
            }

            String logStr = rawHex.toString();
            if (logStr.length() >= 48 && logStr.length() % 48 == 0) {
                for (int j = 0; j + 48 <= logStr.length(); j += 48) {
                    String rec = logStr.substring(j, j + 48);
                    Date dt = parseDdMmYyHhMmSs(rec.substring(0, 6), rec.substring(6, 12));
                    if (dt == null) continue;

                    String termHex = rec.substring(14, 28);
                    String termAscii = cleanAscii(hexToBytes(termHex));
                    String location = termAscii.length() >= 3 ? termAscii : "";

                    int typeInt = parseIntSafe(rec.substring(28, 32), 0);
                    boolean isTopUp = typeInt == 100;
                    long amount = parseHexLongSafe(reverseHexPairs(rec.substring(32, 40)), 0L);
                    if (amount <= 0L) continue;

                    String dateText = formatWibDate(dt);
                    String dedupKey = dateText + "_" + amount;
                    if (!seen.add(dedupKey)) continue;

                    parsedList.add(new ParsedTx(
                        isTopUp ? "Top Up" : "Pembayaran",
                        amount,
                        isTopUp,
                        dt.getTime(),
                        dateText,
                        formatWibDateHeader(dt),
                        formatWibTime(dt),
                        location,
                        termHex
                    ));
                }
            }
        } catch (Exception ignored) {
        }

        // Format lama Mandiri e-Money fallback: 00 B2 <i> 00 00
        if (parsedList.isEmpty()) {
            for (int i = 0; i <= 9; i++) {
                try {
                    byte[] cmdOld = new byte[]{0x00, (byte) 0xB2, (byte) i, 0x00, 0x00};
                    byte[] resp = iso.transceive(cmdOld);
                    if (!isSuccess(resp) || resp.length < 32) continue;

                    int yy = parseIntSafe(bytesToHex(resp, 0, 1), -1);
                    int mm = parseIntSafe(bytesToHex(resp, 1, 1), -1);
                    int dd = parseIntSafe(bytesToHex(resp, 2, 1), -1);
                    int hh = parseIntSafe(bytesToHex(resp, 3, 1), 0);
                    int mi = parseIntSafe(bytesToHex(resp, 4, 1), 0);
                    int ss = parseIntSafe(bytesToHex(resp, 5, 1), 0);
                    if (yy < 0 || mm < 1 || mm > 12 || dd < 1 || dd > 31) continue;

                    long amount = ((resp[10] & 0xFFL) << 24)
                        | ((resp[11] & 0xFFL) << 16)
                        | ((resp[12] & 0xFFL) << 8)
                        | (resp[13] & 0xFFL);
                    if (amount <= 0L) continue;

                    boolean isTopUp = bytesToHex(resp, 18, 12).contains("64");
                    Calendar cal = Calendar.getInstance(TimeZone.getTimeZone("Asia/Jakarta"));
                    cal.set(2000 + yy, mm - 1, dd, hh, mi, ss);
                    cal.set(Calendar.MILLISECOND, 0);
                    Date dt = cal.getTime();
                    String dateText = formatWibDate(dt);
                    String dedupKey = dateText + "_" + amount;
                    if (!seen.add(dedupKey)) continue;

                    String termHex = bytesToHex(resp, 14, 4);
                    parsedList.add(new ParsedTx(
                        isTopUp ? "Top Up" : "Pembayaran",
                        amount,
                        isTopUp,
                        dt.getTime(),
                        dateText,
                        formatWibDateHeader(dt),
                        formatWibTime(dt),
                        "",
                        termHex
                    ));
                } catch (Exception ignored) {
                }
            }
        }

        JSArray chipHistory = buildSortedHistoryWithRunningBalance(parsedList, balance);

        JSObject ret = new JSObject();
        ret.put("ok", true);
        ret.put("brand", "Mandiri e-Money");
        ret.put("cardNumber", cardNumber.isEmpty() ? uidHex : cardNumber);
        ret.put("uidHex", uidHex);
        ret.put("balance", balance);
        ret.put("colorHex", "#143A6B");
        ret.put("chipHistory", chipHistory);
        ret.put("historyNote", chipHistory.length() > 0
            ? "Berhasil membaca " + chipHistory.length() + " riwayat langsung dari chip Mandiri e-Money."
            : "Saldo Mandiri e-Money terbaca, belum ada log transaksi pada chip kartu ini.");
        return ret;
    }

    // --- 2. BCA FLAZZ (GEN 2 & GEN 1, BALANCE + ON-CHIP HISTORY) ---
    private static JSObject tryReadBcaFlazz(IsoDep iso, String uidHex) throws IOException {
        byte[] selGen2 = iso.transceive(hexToBytes("00A404000BA0000000180F0000018001"));
        if (!isSuccess(selGen2)) {
            return null;
        }

        // Select DF 0200 -> Read EF 81 (card metadata + card number) -> Read balance 80 32 00 03 04 00 00 00 00
        byte[] respDf = iso.transceive(hexToBytes("00A40100020200"));
        if (!isSuccess(respDf)) {
            return null;
        }

        byte[] respInfo = iso.transceive(hexToBytes("00B081008E"));
        if (!isSuccess(respInfo)) {
            return null;
        }

        byte[] respBal = iso.transceive(hexToBytes("803200030400000000"));
        if (respBal == null || respBal.length < 5) {
            return null;
        }

        long balance = ((respBal[1] & 0xFFL) << 16)
            | ((respBal[2] & 0xFFL) << 8)
            | (respBal[3] & 0xFFL);

        boolean isGen2 = respInfo.length > 4 && respInfo[3] == 0x00;
        String cardNumber = extractDigits16(respInfo);
        if (cardNumber.isEmpty()) {
            try {
                byte[] numResp = iso.transceive(hexToBytes("00B2010C00"));
                if (isSuccess(numResp) && numResp.length >= 10) {
                    String hexNum = bytesToHex(numResp, 0, 8);
                    if (hexNum.matches("\\d{16}")) {
                        cardNumber = formatCardNumber(hexNum);
                    }
                }
            } catch (Exception ignored) {
            }
        }

        List<ParsedTx> parsedList = new ArrayList<>();
        Set<String> seen = new HashSet<>();
        try {
            // Prepare history read & iterate EF 84 and EF 85 (60-byte records)
            iso.transceive(hexToBytes("0000400B000004020000"));

            byte[] fileIds = new byte[]{(byte) 0x84, (byte) 0x85};
            for (byte fid : fileIds) {
                for (int i = 0; i < 16; i++) {
                    byte[] cmd = new byte[]{0x00, (byte) 0xB0, fid, (byte) (i * 15), 0x3C};
                    byte[] resp = iso.transceive(cmd);
                    if (!isSuccess(resp) || resp.length < 62) break;

                    int typeInt = ((resp[0] & 0xFF) << 8) | (resp[1] & 0xFF);
                    boolean isPayment = typeInt == 1024;
                    boolean isTopUp = !isPayment;

                    long amount = ((resp[6] & 0xFFL) << 16)
                        | ((resp[7] & 0xFFL) << 8)
                        | (resp[8] & 0xFFL);
                    if (amount <= 0L) continue;

                    long timeSecs = ((resp[38] & 0xFFL) << 24)
                        | ((resp[39] & 0xFFL) << 16)
                        | ((resp[40] & 0xFFL) << 8)
                        | (resp[41] & 0xFFL);
                    Date dt = timeSecs > 0L ? new Date(timeSecs * 1000L) : null;
                    String dateText = dt != null ? formatWibDate(dt) : "Riwayat Chip";
                    String dateHeader = dt != null ? formatWibDateHeader(dt) : "Riwayat Chip";
                    String timeText = dt != null ? formatWibTime(dt) : "";

                    byte[] locSlice = new byte[8];
                    System.arraycopy(resp, 30, locSlice, 0, 8);
                    String termHex = bytesToHex(locSlice);
                    String location = cleanAscii(locSlice);

                    String dedupKey = dateText + "_" + amount;
                    if (!seen.add(dedupKey)) continue;

                    parsedList.add(new ParsedTx(
                        isTopUp ? "Top Up" : "Pembayaran",
                        amount,
                        isTopUp,
                        dt != null ? dt.getTime() : 0L,
                        dateText,
                        dateHeader,
                        timeText,
                        location.length() >= 2 ? location : "",
                        termHex
                    ));
                }
            }
        } catch (Exception ignored) {
        }

        JSArray chipHistory = buildSortedHistoryWithRunningBalance(parsedList, balance);

        JSObject ret = new JSObject();
        ret.put("ok", true);
        ret.put("brand", isGen2 ? "BCA Flazz Gen 2" : "BCA Flazz");
        ret.put("cardNumber", cardNumber.isEmpty() ? uidHex : cardNumber);
        ret.put("uidHex", uidHex);
        ret.put("balance", balance);
        ret.put("colorHex", "#1958B8");
        ret.put("chipHistory", chipHistory);
        ret.put("historyNote", chipHistory.length() > 0
            ? "Berhasil membaca " + chipHistory.length() + " riwayat langsung dari chip BCA Flazz."
            : "Saldo BCA Flazz terbaca, belum ada log transaksi pada chip kartu ini.");
        return ret;
    }

    // --- 3. BNI TAPCASH (BALANCE + ON-CHIP HISTORY) ---
    private static JSObject tryReadBniTapCash(IsoDep iso, String uidHex) throws IOException {
        byte[] sel = iso.transceive(hexToBytes("00A4040008A000424E49100001"));
        if (!isSuccess(sel)) return null;

        byte[] purse = iso.transceive(hexToBytes("9032030000"));
        if (!isSuccess(purse) || purse.length < 18) return null;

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

    // --- 4. BRI BRIZZI (DESFIRE BALANCE + ON-CHIP HISTORY) ---
    private static JSObject tryReadBriBrizzi(IsoDep iso, String uidHex) throws IOException {
        byte[] sel = iso.transceive(hexToBytes("905A00000301000000"));
        if (!isDesfireSuccess(sel) && !isSuccess(sel)) return null;

        byte[] balResp = iso.transceive(hexToBytes("906C0000010000"));
        if (!isDesfireSuccess(balResp) || balResp.length < 6) return null;

        long balance = (balResp[0] & 0xFFL)
            | ((balResp[1] & 0xFFL) << 8)
            | ((balResp[2] & 0xFFL) << 16)
            | ((balResp[3] & 0xFFL) << 24);

        List<ParsedTx> parsedList = new ArrayList<>();
        try {
            byte[] logStart = iso.transceive(hexToBytes("90BB0000070100000000000000"));
            StringBuilder sb = new StringBuilder();
            if (isDesfireSuccess(logStart) || hasStatus(logStart, 0x91, 0xAF)) {
                sb.append(bytesToHex(logStart, 0, logStart.length - 2));
                boolean more = hasStatus(logStart, 0x91, 0xAF);
                int guard = 0;
                while (more && guard++ < 32) {
                    byte[] nextResp = iso.transceive(hexToBytes("90AF000000"));
                    if (nextResp != null && nextResp.length >= 2 && (nextResp[nextResp.length - 2] & 0xFF) == 0x91) {
                        more = hasStatus(nextResp, 0x91, 0xAF);
                        sb.append(bytesToHex(nextResp, 0, nextResp.length - 2));
                    } else {
                        break;
                    }
                }
            }

            String rawLog = sb.toString();
            if (rawLog.length() >= 64 && rawLog.length() % 64 == 0) {
                for (int i = 0; i + 64 <= rawLog.length(); i += 64) {
                    String rec = rawLog.substring(i, i + 64);
                    String timeHex = rec.substring(32, 38);
                    String dateHex = rec.substring(38, 44);
                    String typeHex = rec.substring(44, 46);
                    String amtHex = rec.substring(46, 52);

                    Date dt = parseBrizziHexDate(dateHex, timeHex);
                    if (dt == null) continue;
                    long amount = parseHexLongSafe(reverseHexPairs(amtHex), 0L);
                    if (amount <= 0L) continue;

                    boolean isTopUp = "EC".equalsIgnoreCase(typeHex) || "ED".equalsIgnoreCase(typeHex);
                    parsedList.add(new ParsedTx(
                        isTopUp ? "Top Up" : "Pembayaran",
                        amount,
                        isTopUp,
                        dt.getTime(),
                        formatWibDate(dt),
                        formatWibDateHeader(dt),
                        formatWibTime(dt),
                        "",
                        rec.substring(0, 16)
                    ));
                }
            }
        } catch (Exception ignored) {
        }

        JSArray chipHistory = buildSortedHistoryWithRunningBalance(parsedList, balance);

        JSObject ret = new JSObject();
        ret.put("ok", true);
        ret.put("brand", "BRI BRIZZI");
        ret.put("cardNumber", uidHex);
        ret.put("uidHex", uidHex);
        ret.put("balance", balance);
        ret.put("colorHex", "#0F6E7A");
        ret.put("chipHistory", chipHistory);
        ret.put("historyNote", chipHistory.length() > 0
            ? "Berhasil membaca " + chipHistory.length() + " riwayat langsung dari chip BRI BRIZZI."
            : "Saldo BRI BRIZZI terbaca, belum ada log transaksi pada chip kartu ini.");
        return ret;
    }

    // --- 5. KMT COMMUTER LINE (FELICA NFC-F) ---
    private static JSObject tryReadKmtFelica(NfcF nfcF, byte[] idm, String uidHex) throws IOException {
        if (idm == null || idm.length < 8) return null;
        int blockCount = 10;
        byte[] cmd = new byte[1 + 1 + 8 + 1 + 2 + 1 + blockCount * 2];
        int p = 0;
        cmd[p++] = (byte) cmd.length;
        cmd[p++] = 0x06;
        System.arraycopy(idm, 0, cmd, p, 8);
        p += 8;
        cmd[p++] = 0x01;
        cmd[p++] = 0x0F;
        cmd[p++] = 0x09;
        cmd[p++] = (byte) blockCount;
        for (int i = 0; i < blockCount; i++) {
            cmd[p++] = (byte) 0x80;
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
        return hasStatus(resp, 0x90, 0x00);
    }

    private static boolean isDesfireSuccess(byte[] resp) {
        return hasStatus(resp, 0x91, 0x00);
    }

    private static boolean hasStatus(byte[] resp, int sw1, int sw2) {
        return resp != null
            && resp.length >= 2
            && (resp[resp.length - 2] & 0xFF) == sw1
            && (resp[resp.length - 1] & 0xFF) == sw2;
    }

    private static class ParsedTx {
        final String type;
        final long amount;
        final boolean isTopUp;
        final long timestampMs;
        final String dateText;
        final String dateHeader;
        final String timeText;
        final String location;
        final String terminalId;

        ParsedTx(
            String type,
            long amount,
            boolean isTopUp,
            long timestampMs,
            String dateText,
            String dateHeader,
            String timeText,
            String location,
            String terminalId
        ) {
            this.type = type;
            this.amount = amount;
            this.isTopUp = isTopUp;
            this.timestampMs = timestampMs;
            this.dateText = dateText;
            this.dateHeader = dateHeader;
            this.timeText = timeText;
            this.location = location;
            this.terminalId = terminalId;
        }
    }

    private static JSArray buildSortedHistoryWithRunningBalance(List<ParsedTx> list, long currentBalance) {
        Collections.sort(list, (a, b) -> Long.compare(b.timestampMs, a.timestampMs));
        JSArray arr = new JSArray();
        long runningBal = currentBalance;
        for (ParsedTx item : list) {
            JSObject tx = new JSObject();
            tx.put("type", item.type);
            tx.put("amount", item.amount);
            tx.put("isTopUp", item.isTopUp);
            tx.put("dateText", item.dateText);
            tx.put("dateHeader", item.dateHeader);
            tx.put("timeText", item.timeText);
            if (runningBal >= 0L) {
                tx.put("balanceAfter", runningBal);
            }
            if (item.location != null && !item.location.isEmpty()) {
                tx.put("location", item.location);
            }
            if (item.terminalId != null && !item.terminalId.isEmpty()) {
                tx.put("terminalId", item.terminalId);
            }
            arr.put(tx);
            // Step backward to compute balance after the previous (older) transaction
            runningBal = item.isTopUp ? (runningBal - item.amount) : (runningBal + item.amount);
        }
        return arr;
    }

    private static String formatWibDate(Date dt) {
        SimpleDateFormat sdf = new SimpleDateFormat("dd MMM yyyy, HH:mm", new Locale("id", "ID"));
        sdf.setTimeZone(TimeZone.getTimeZone("Asia/Jakarta"));
        return sdf.format(dt);
    }

    private static String formatWibDateHeader(Date dt) {
        SimpleDateFormat sdf = new SimpleDateFormat("dd MMMM yyyy", new Locale("id", "ID"));
        sdf.setTimeZone(TimeZone.getTimeZone("Asia/Jakarta"));
        return sdf.format(dt);
    }

    private static String formatWibTime(Date dt) {
        SimpleDateFormat sdf = new SimpleDateFormat("HH:mm", new Locale("id", "ID"));
        sdf.setTimeZone(TimeZone.getTimeZone("Asia/Jakarta"));
        return sdf.format(dt);
    }

    private static Date parseDdMmYyHhMmSs(String dateHex, String timeHex) {
        try {
            int d = Integer.parseInt(dateHex.substring(0, 2), 10);
            int m = Integer.parseInt(dateHex.substring(2, 4), 10) - 1;
            int y = Integer.parseInt(dateHex.substring(4, 6), 10) + 2000;
            int h = Integer.parseInt(timeHex.substring(0, 2), 10);
            int mi = Integer.parseInt(timeHex.substring(2, 4), 10);
            int s = Integer.parseInt(timeHex.substring(4, 6), 10);
            if (m < 0 || m > 11 || d < 1 || d > 31) return null;
            Calendar cal = Calendar.getInstance(TimeZone.getTimeZone("Asia/Jakarta"));
            cal.set(y, m, d, h, mi, s);
            cal.set(Calendar.MILLISECOND, 0);
            return cal.getTime();
        } catch (Exception e) {
            return null;
        }
    }

    private static Date parseBrizziHexDate(String dateHex, String timeHex) {
        try {
            int d = Integer.parseInt(dateHex.substring(0, 2), 16);
            int m = Integer.parseInt(dateHex.substring(2, 4), 16) - 1;
            int y = Integer.parseInt(dateHex.substring(4, 6), 16) + 2000;
            int h = Integer.parseInt(timeHex.substring(0, 2), 16);
            int mi = Integer.parseInt(timeHex.substring(2, 4), 16);
            int s = Integer.parseInt(timeHex.substring(4, 6), 16);
            if (m < 0 || m > 11 || d < 1 || d > 31) return null;
            Calendar cal = Calendar.getInstance(TimeZone.getTimeZone("Asia/Jakarta"));
            cal.set(y, m, d, h, mi, s);
            cal.set(Calendar.MILLISECOND, 0);
            return cal.getTime();
        } catch (Exception e) {
            return null;
        }
    }

    private static String reverseHexPairs(String hex) {
        StringBuilder sb = new StringBuilder(hex.length());
        for (int i = hex.length() - 2; i >= 0; i -= 2) {
            sb.append(hex, i, i + 2);
        }
        return sb.toString();
    }

    private static int parseIntSafe(String s, int fallback) {
        try {
            return Integer.parseInt(s, 10);
        } catch (Exception e) {
            return fallback;
        }
    }

    private static long parseHexLongSafe(String s, long fallback) {
        try {
            return Long.parseLong(s, 16);
        } catch (Exception e) {
            return fallback;
        }
    }

    private static String cleanAscii(byte[] bytes) {
        if (bytes == null || bytes.length == 0) return "";
        String raw = new String(bytes, StandardCharsets.US_ASCII);
        return raw.replaceAll("[^\\x20-\\x7E]", "").trim();
    }

    private static String extractDigits16(byte[] resp) {
        if (resp == null || resp.length < 10) return "";
        String hex = bytesToHex(resp, 0, resp.length - 2);
        // BCA Flazz card numbers start with 0145 / 6013 / 5212 or 16 consecutive BCD digits
        for (int i = 0; i + 16 <= hex.length(); i += 2) {
            String sub = hex.substring(i, i + 16);
            if (sub.matches("(?:0145|6013|5212)\\d{12}")) {
                return formatCardNumber(sub);
            }
        }
        return "";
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
