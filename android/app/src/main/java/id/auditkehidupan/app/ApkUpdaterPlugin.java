package id.auditkehidupan.app;

import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.provider.Settings;
import androidx.core.content.FileProvider;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;

/**
 * Native in-app APK downloader & Android installer launcher for Audit Kehidupan.
 * Streams live download progress directly to the app UI and triggers Android's
 * native package installer without bouncing out to an external browser.
 */
@CapacitorPlugin(name = "ApkUpdater")
public class ApkUpdaterPlugin extends Plugin {

    private volatile boolean isDownloading = false;

    @PluginMethod
    public void downloadAndInstall(PluginCall call) {
        String downloadUrl = call.getString("url");
        String fileName = call.getString("fileName", "AuditKehidupan-update.apk");

        if (downloadUrl == null || !downloadUrl.startsWith("https://")) {
            call.reject("URL unduhan APK tidak valid (harus HTTPS).");
            return;
        }
        if (isDownloading) {
            call.reject("Unduhan pembaruan sedang berjalan.");
            return;
        }

        // Verify permission to install unknown apps on Android 8+
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            if (!getContext().getPackageManager().canRequestPackageInstalls()) {
                Intent permIntent = new Intent(
                    Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                    Uri.parse("package:" + getContext().getPackageName())
                );
                permIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                getActivity().startActivity(permIntent);
                JSObject res = new JSObject();
                res.put("status", "permission_required");
                res.put("message", "Aktifkan izin 'Izinkan dari sumber ini' untuk Audit Kehidupan, lalu ketuk Unduh & Pasang sekali lagi.");
                call.resolve(res);
                return;
            }
        }

        isDownloading = true;
        new Thread(() -> {
            HttpURLConnection conn = null;
            try {
                // Follow up to 5 HTTP redirects (GitHub Releases redirects to objects.githubusercontent.com)
                String currentUrl = downloadUrl;
                int redirects = 0;
                while (redirects < 6) {
                    URL url = new URL(currentUrl);
                    conn = (HttpURLConnection) url.openConnection();
                    conn.setInstanceFollowRedirects(false);
                    conn.setConnectTimeout(15000);
                    conn.setReadTimeout(30000);
                    conn.setRequestProperty("User-Agent", "AuditKehidupan-Android");
                    int code = conn.getResponseCode();
                    if (code == HttpURLConnection.HTTP_MOVED_TEMP
                        || code == HttpURLConnection.HTTP_MOVED_PERM
                        || code == HttpURLConnection.HTTP_SEE_OTHER
                        || code == 307
                        || code == 308) {
                        String next = conn.getHeaderField("Location");
                        conn.disconnect();
                        if (next == null || next.isEmpty()) {
                            throw new RuntimeException("Redirect URL kosong.");
                        }
                        currentUrl = next;
                        redirects++;
                    } else {
                        break;
                    }
                }

                if (conn == null || conn.getResponseCode() < 200 || conn.getResponseCode() >= 300) {
                    int statusCode = conn != null ? conn.getResponseCode() : -1;
                    throw new RuntimeException("Server menolak unduhan (HTTP " + statusCode + ").");
                }

                long totalBytes = conn.getContentLengthLong();
                File targetDir = getContext().getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS);
                if (targetDir == null) {
                    targetDir = getContext().getFilesDir();
                }
                if (!targetDir.exists()) {
                    targetDir.mkdirs();
                }

                String safeName = fileName.replaceAll("[^a-zA-Z0-9._-]", "_");
                if (!safeName.endsWith(".apk")) {
                    safeName = safeName + ".apk";
                }
                File outFile = new File(targetDir, safeName);
                if (outFile.exists()) {
                    outFile.delete();
                }

                try (InputStream in = conn.getInputStream();
                     FileOutputStream out = new FileOutputStream(outFile)) {
                    byte[] buffer = new byte[16384];
                    long downloaded = 0;
                    int lastReportedPct = -1;
                    int read;
                    while ((read = in.read(buffer)) != -1) {
                        out.write(buffer, 0, read);
                        downloaded += read;
                        int pct = totalBytes > 0 ? (int) Math.min(100, (downloaded * 100) / totalBytes) : -1;
                        if (pct != lastReportedPct || (totalBytes <= 0 && downloaded % 131072 < 16384)) {
                            lastReportedPct = pct;
                            JSObject ev = new JSObject();
                            ev.put("percent", pct);
                            ev.put("downloadedBytes", downloaded);
                            ev.put("totalBytes", totalBytes);
                            notifyListeners("downloadProgress", ev);
                        }
                    }
                    out.flush();
                }

                // Launch native Android package installer via FileProvider
                Uri apkUri = FileProvider.getUriForFile(
                    getContext(),
                    getContext().getPackageName() + ".fileprovider",
                    outFile
                );
                Intent installIntent = new Intent(Intent.ACTION_VIEW);
                installIntent.setDataAndType(apkUri, "application/vnd.android.package-archive");
                installIntent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                installIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);

                if (getActivity() != null && !getActivity().isFinishing()) {
                    getActivity().runOnUiThread(() -> getActivity().startActivity(installIntent));
                } else {
                    getContext().startActivity(installIntent);
                }

                JSObject res = new JSObject();
                res.put("status", "installing");
                res.put("path", outFile.getAbsolutePath());
                res.put("message", "APK selesai diunduh. Ketuk Pasang / Perbarui pada layar Android.");
                call.resolve(res);
            } catch (Exception ex) {
                call.reject("Gagal mengunduh APK: " + ex.getMessage());
            } finally {
                isDownloading = false;
                if (conn != null) {
                    conn.disconnect();
                }
            }
        }).start();
    }
}
