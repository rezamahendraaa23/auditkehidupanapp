package id.auditkehidupan.app;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.ApplicationInfo;
import android.content.pm.PackageManager;
import android.os.Build;
import android.os.Bundle;
import android.service.notification.NotificationListenerService;
import android.service.notification.StatusBarNotification;
import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;
import org.json.JSONArray;
import org.json.JSONObject;
import java.util.Arrays;
import java.util.HashSet;
import java.util.Locale;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Reads payment notifications from any app (QRIS, e-wallets, banks, SMS) so RÉKA can
 * offer to record them. Everything stays on the phone: a notification that looks like a
 * payment is kept in a small local queue, and RÉKA posts its own "Catat?" notification.
 * The web app does the detailed reading (merchant, category) when the user opens it.
 * Chat apps are skipped so a friend's "bayar 20rb ya" is never taken for a payment.
 */
public class PaymentNotificationService extends NotificationListenerService {

    static final String PREFS = "reka_payment_suggestions";
    static final String KEY_QUEUE = "queue";
    static final String KEY_SEEN = "seen";
    static final String CHANNEL_ID = "reka_payment_suggest";
    static final String EXTRA_SUGGESTION_ID = "reka_suggestion_id";
    private static final int MAX_QUEUE = 30;
    private static final long DEDUP_MS = 15 * 60 * 1000L;

    private static final Set<String> SKIPPED_PACKAGES = new HashSet<>(Arrays.asList(
        "com.whatsapp", "com.whatsapp.w4b", "org.telegram.messenger", "org.thunderdog.challegram",
        "jp.naver.line.android", "com.instagram.android", "com.facebook.orca", "com.facebook.katana",
        "com.discord", "com.twitter.android", "com.zhiliaoapp.musically", "com.ss.android.ugc.trill",
        "com.snapchat.android", "com.viber.voip"
    ));

    private static final Pattern AMOUNT = Pattern.compile("(?i)(rp\\.?|idr)\\s?[0-9][0-9.,]*");
    // Same rules as src/engine/paymentNotification.ts, so every "Catat?" leads to a draft
    private static final Pattern OUTGOING = Pattern.compile(
        "(?i)\\b(qris|bayar|membayar|pembayaran|dibayar|transaksi|pembelian|membeli|belanja|purchase|"
            + "payment|paid|debit|tarik tunai|transfer ke|kirim ke|kirim uang)\\b"
    );
    private static final Pattern INCOMING = Pattern.compile(
        "(?i)\\b(menerima|kamu terima|anda terima|diterima|dana masuk|uang masuk|saldo masuk|transfer masuk|"
            + "dikreditkan|kredit ke rekening|refund|pengembalian dana|gaji)\\b"
    );
    private static final Pattern OWN_TRANSFER = Pattern.compile("(?i)\\b(top ?up|isi saldo)\\b");
    private static final Pattern NOT_PAID = Pattern.compile(
        "(?i)\\b(kode otp|otp|kode verifikasi|jangan berikan|jatuh tempo|tagihan akan|segera bayar|"
            + "menunggu pembayaran|belum dibayar|gagal|dibatalkan|ditolak)\\b"
    );
    private static final Pattern PROMO = Pattern.compile(
        "(?i)\\b(promo|diskon|voucher|kupon|klaim|cashback|gratis|minimal|hingga|penawaran|hemat|dapatkan)\\b"
            + "|\\bmin\\.|\\bs\\.d\\.|\\bs/d\\b"
    );
    private static final Pattern COMPLETED = Pattern.compile("(?i)\\b(berhasil|sukses|lunas|telah dibayar|sudah dibayar)\\b");
    private static final Pattern TO_SELF = Pattern.compile("(?i)\\b(ke|kepada)\\s+rekening\\s+(anda|kamu)\\b");
    private static final Pattern TO_SOMEONE = Pattern.compile("(?i)\\b(ke|kepada)\\s");

    @Override
    public void onNotificationPosted(StatusBarNotification sbn) {
        try {
            handle(sbn);
        } catch (Exception ignored) {
            // A notification we cannot read is simply skipped
        }
    }

    private void handle(StatusBarNotification sbn) throws Exception {
        String pkg = sbn.getPackageName();
        if (pkg == null || pkg.equals(getPackageName()) || SKIPPED_PACKAGES.contains(pkg)) return;
        Notification n = sbn.getNotification();
        if (n == null || sbn.isOngoing() || (n.flags & Notification.FLAG_GROUP_SUMMARY) != 0) return;

        Bundle extras = n.extras;
        String title = text(extras, Notification.EXTRA_TITLE);
        String body = text(extras, Notification.EXTRA_BIG_TEXT);
        if (body.isEmpty()) body = text(extras, Notification.EXTRA_TEXT);
        String all = (title + " " + body).trim();
        if (all.length() < 6) return;

        Matcher amount = AMOUNT.matcher(all);
        if (!amount.find() || NOT_PAID.matcher(all).find() || OWN_TRANSFER.matcher(all).find()) return;
        if (PROMO.matcher(all).find() && !COMPLETED.matcher(all).find()) return;
        // Same as the web app: "ke rekening Anda" is money in, "ke Budi" is money out
        String beforeFrom = all.replaceAll("(?i)dari\\s.*$", "");
        boolean incoming = INCOMING.matcher(all).find()
            && (TO_SELF.matcher(all).find() || !TO_SOMEONE.matcher(beforeFrom).find());
        if (!incoming && !OUTGOING.matcher(all).find()) return;
        String amountText = amount.group().replaceAll("(?i)idr", "Rp").replaceAll("\\s", "");

        SharedPreferences prefs = getSharedPreferences(PREFS, MODE_PRIVATE);
        String key = pkg + "|" + all.toLowerCase(Locale.ROOT).replaceAll("\\s+", " ");
        if (seenRecently(prefs, key)) return;

        String appName = appLabel(pkg);
        String id = Long.toString(System.currentTimeMillis(), 36) + Integer.toString(Math.abs(key.hashCode()) % 1296, 36);
        JSONObject item = new JSONObject();
        item.put("id", id);
        item.put("pkg", pkg);
        item.put("app", appName);
        item.put("title", title);
        item.put("text", body);
        item.put("postedAt", sbn.getPostTime());

        synchronized (PaymentNotificationService.class) {
            JSONArray queue = new JSONArray(prefs.getString(KEY_QUEUE, "[]"));
            JSONArray next = new JSONArray();
            int start = Math.max(0, queue.length() - (MAX_QUEUE - 1));
            for (int i = start; i < queue.length(); i++) next.put(queue.get(i));
            next.put(item);
            prefs.edit().putString(KEY_QUEUE, next.toString()).apply();
        }

        PaymentNotificationsPlugin.emitNew(item);
        postSuggestion(this, id, amountText, appName);
    }

    private static String text(Bundle extras, String key) {
        if (extras == null) return "";
        CharSequence cs = extras.getCharSequence(key);
        return cs == null ? "" : cs.toString().trim();
    }

    private String appLabel(String pkg) {
        try {
            PackageManager pm = getPackageManager();
            ApplicationInfo info = pm.getApplicationInfo(pkg, 0);
            return pm.getApplicationLabel(info).toString();
        } catch (Exception e) {
            return pkg;
        }
    }

    /** The same text from the same app within 15 minutes is the same payment */
    private static boolean seenRecently(SharedPreferences prefs, String key) throws Exception {
        long now = System.currentTimeMillis();
        JSONObject seen = new JSONObject(prefs.getString(KEY_SEEN, "{}"));
        JSONObject kept = new JSONObject();
        java.util.Iterator<String> it = seen.keys();
        while (it.hasNext()) {
            String k = it.next();
            long at = seen.optLong(k, 0);
            if (now - at < DEDUP_MS) kept.put(k, at);
        }
        boolean dup = kept.has(key);
        kept.put(key, now);
        prefs.edit().putString(KEY_SEEN, kept.toString()).apply();
        return dup;
    }

    static int notificationIdFor(String suggestionId) {
        return 41000 + Math.abs(suggestionId.hashCode() % 100000);
    }

    /** RÉKA's own notification: tap to open the draft, or dismiss it */
    static void postSuggestion(Context ctx, String id, String amountText, String appName) {
        if (!NotificationManagerCompat.from(ctx).areNotificationsEnabled()) return;
        NotificationManager nm = (NotificationManager) ctx.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm == null) return;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && nm.getNotificationChannel(CHANNEL_ID) == null) {
            NotificationChannel ch = new NotificationChannel(
                CHANNEL_ID, "Saran pencatatan", NotificationManager.IMPORTANCE_DEFAULT
            );
            ch.setDescription("Pembayaran dari notifikasi lain yang bisa dicatat di RÉKA");
            nm.createNotificationChannel(ch);
        }

        int flags = PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE;
        Intent open = new Intent(ctx, MainActivity.class);
        open.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        open.putExtra(EXTRA_SUGGESTION_ID, id);
        PendingIntent openPi = PendingIntent.getActivity(ctx, notificationIdFor(id), open, flags);

        Intent dismiss = new Intent(ctx, SuggestionActionReceiver.class);
        dismiss.setAction(SuggestionActionReceiver.ACTION_DISMISS);
        dismiss.putExtra(EXTRA_SUGGESTION_ID, id);
        PendingIntent dismissPi = PendingIntent.getBroadcast(ctx, notificationIdFor(id) + 1, dismiss, flags);

        NotificationCompat.Builder b = new NotificationCompat.Builder(ctx, CHANNEL_ID)
            .setSmallIcon(R.drawable.ic_stat_reka)
            .setContentTitle(amountText + " lewat " + appName)
            .setContentText("Catat sebagai pengeluaran? Ketuk untuk cek lalu simpan.")
            .setContentIntent(openPi)
            .setAutoCancel(true)
            .addAction(0, "Abaikan", dismissPi);
        nm.notify(notificationIdFor(id), b.build());
    }

    /** Removes suggestions by id from the local queue */
    static void removeFromQueue(Context ctx, Set<String> ids) {
        synchronized (PaymentNotificationService.class) {
            SharedPreferences prefs = ctx.getSharedPreferences(PREFS, MODE_PRIVATE);
            try {
                JSONArray queue = new JSONArray(prefs.getString(KEY_QUEUE, "[]"));
                JSONArray next = new JSONArray();
                for (int i = 0; i < queue.length(); i++) {
                    JSONObject o = queue.getJSONObject(i);
                    if (!ids.contains(o.optString("id"))) next.put(o);
                }
                prefs.edit().putString(KEY_QUEUE, next.toString()).apply();
            } catch (Exception ignored) {
                prefs.edit().putString(KEY_QUEUE, "[]").apply();
            }
        }
        NotificationManager nm = (NotificationManager) ctx.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm != null) for (String id : ids) nm.cancel(notificationIdFor(id));
    }
}
