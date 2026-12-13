package id.auditkehidupan.app;

import android.content.Intent;
import android.net.Uri;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.net.InetAddress;
import java.net.ServerSocket;
import java.net.Socket;
import java.net.SocketTimeoutException;
import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import java.util.HashMap;
import java.util.Map;

/**
 * Native RFC 8252 loopback OAuth 2.0 helper for Google Apps Script / Sheets API.
 * Opens the real Android browser (Chrome) instead of an embedded WebView, catches
 * the redirect on an ephemeral 127.0.0.1 port, and brings Audit Kehidupan back to front.
 */
@CapacitorPlugin(name = "GoogleOAuth")
public class GoogleOAuthPlugin extends Plugin {

    private volatile ServerSocket activeServer = null;

    @PluginMethod
    public void authorize(PluginCall call) {
        String authBaseUrl = call.getString("authBaseUrl", "https://accounts.google.com/o/oauth2/v2/auth");
        String clientId = call.getString("clientId", "");
        String scope = call.getString("scope", "");
        String state = call.getString("state", "");
        String codeChallenge = call.getString("codeChallenge", "");

        if (clientId == null || clientId.trim().isEmpty()) {
            call.reject("OAuth Client ID tidak boleh kosong.");
            return;
        }

        closeActiveServer();

        new Thread(() -> {
            ServerSocket server = null;
            try {
                server = new ServerSocket(0, 1, InetAddress.getByName("127.0.0.1"));
                server.setSoTimeout(180000); // 3 minutes for user to finish Google login
                activeServer = server;

                int port = server.getLocalPort();
                String redirectUri = "http://127.0.0.1:" + port + "/callback";

                Uri authUri = Uri.parse(authBaseUrl).buildUpon()
                    .appendQueryParameter("client_id", clientId.trim())
                    .appendQueryParameter("redirect_uri", redirectUri)
                    .appendQueryParameter("response_type", "code")
                    .appendQueryParameter("scope", scope)
                    .appendQueryParameter("state", state)
                    .appendQueryParameter("code_challenge", codeChallenge)
                    .appendQueryParameter("code_challenge_method", "S256")
                    .appendQueryParameter("access_type", "offline")
                    .appendQueryParameter("prompt", "consent")
                    .build();

                Intent browserIntent = new Intent(Intent.ACTION_VIEW, authUri);
                browserIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                if (getActivity() != null && !getActivity().isFinishing()) {
                    getActivity().runOnUiThread(() -> getActivity().startActivity(browserIntent));
                } else {
                    getContext().startActivity(browserIntent);
                }

                // Wait for Google redirect to http://127.0.0.1:<port>/callback?code=...
                String receivedCode = null;
                String receivedState = null;
                String receivedError = null;

                while (receivedCode == null && receivedError == null) {
                    try (Socket client = server.accept()) {
                        client.setSoTimeout(5000);
                        BufferedReader reader = new BufferedReader(
                            new InputStreamReader(client.getInputStream(), StandardCharsets.UTF_8)
                        );
                        String requestLine = reader.readLine();
                        if (requestLine == null || requestLine.isEmpty()) {
                            continue;
                        }
                        // Drain remaining HTTP headers
                        String headerLine;
                        while ((headerLine = reader.readLine()) != null && !headerLine.isEmpty()) {
                            // consume
                        }

                        String[] parts = requestLine.split(" ");
                        String rawPath = parts.length > 1 ? parts[1] : "/";
                        if (rawPath.startsWith("/favicon.ico")) {
                            writeHttpResponse(client.getOutputStream(), 404, "text/plain", "Not found");
                            continue;
                        }

                        Map<String, String> query = parseQueryParams(rawPath);
                        receivedCode = query.get("code");
                        receivedState = query.get("state");
                        receivedError = query.get("error");

                        boolean ok = receivedCode != null && !receivedCode.isEmpty();
                        String html = buildResultHtml(ok, receivedError);
                        writeHttpResponse(client.getOutputStream(), 200, "text/html; charset=utf-8", html);
                        break;
                    }
                }

                // Bring Audit Kehidupan back to foreground smoothly
                Intent resumeIntent = new Intent(getContext(), MainActivity.class);
                resumeIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_REORDER_TO_FRONT | Intent.FLAG_ACTIVITY_SINGLE_TOP);
                getContext().startActivity(resumeIntent);

                if (receivedError != null && !receivedError.isEmpty()) {
                    call.reject("Login Google dibatalkan atau ditolak: " + receivedError);
                    return;
                }
                if (receivedCode == null || receivedCode.isEmpty()) {
                    call.reject("Kode otorisasi Google tidak ditemukan.");
                    return;
                }

                JSObject result = new JSObject();
                result.put("code", receivedCode);
                result.put("state", receivedState != null ? receivedState : "");
                result.put("redirectUri", redirectUri);
                call.resolve(result);
            } catch (SocketTimeoutException timeout) {
                call.reject("Waktu login Google habis (3 menit). Silakan coba lagi.");
            } catch (Exception ex) {
                call.reject("Gagal menjalankan login Google: " + ex.getMessage());
            } finally {
                if (server != null) {
                    try {
                        server.close();
                    } catch (Exception ignored) {
                        // ignore
                    }
                }
                if (activeServer == server) {
                    activeServer = null;
                }
            }
        }).start();
    }

    @PluginMethod
    public void cancel(PluginCall call) {
        closeActiveServer();
        call.resolve();
    }

    private void closeActiveServer() {
        ServerSocket prev = activeServer;
        activeServer = null;
        if (prev != null) {
            try {
                prev.close();
            } catch (Exception ignored) {
                // ignore
            }
        }
    }

    private static Map<String, String> parseQueryParams(String rawPath) {
        Map<String, String> map = new HashMap<>();
        int qIdx = rawPath.indexOf('?');
        if (qIdx < 0 || qIdx >= rawPath.length() - 1) return map;
        String queryStr = rawPath.substring(qIdx + 1);
        for (String pair : queryStr.split("&")) {
            int eq = pair.indexOf('=');
            if (eq > 0) {
                try {
                    String k = URLDecoder.decode(pair.substring(0, eq), "UTF-8");
                    String v = URLDecoder.decode(pair.substring(eq + 1), "UTF-8");
                    map.put(k, v);
                } catch (Exception ignored) {
                    // ignore malformed param
                }
            }
        }
        return map;
    }

    private static void writeHttpResponse(OutputStream out, int status, String contentType, String body) throws Exception {
        byte[] bodyBytes = body.getBytes(StandardCharsets.UTF_8);
        String header = "HTTP/1.1 " + status + " OK\r\n"
            + "Content-Type: " + contentType + "\r\n"
            + "Content-Length: " + bodyBytes.length + "\r\n"
            + "Connection: close\r\n\r\n";
        out.write(header.getBytes(StandardCharsets.UTF_8));
        out.write(bodyBytes);
        out.flush();
    }

    private static String buildResultHtml(boolean ok, String error) {
        String title = ok ? "Login Google Berhasil" : "Login Google Dibatalkan";
        String desc = ok
            ? "Silakan kembali ke aplikasi Audit Kehidupan. Tab ini boleh ditutup."
            : "Otorisasi dibatalkan (" + (error != null ? error : "unknown") + "). Kembali ke aplikasi untuk mencoba lagi.";
        String accent = ok ? "#157A4C" : "#B82535";
        return "<!doctype html><html lang=\"id\"><head><meta charset=\"utf-8\">"
            + "<meta name=\"viewport\" content=\"width=device-width,initial-scale=1\">"
            + "<title>" + title + "</title>"
            + "<style>body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;"
            + "background:#09090B;color:#F5F6F8;font-family:system-ui,-apple-system,sans-serif;padding:24px;}"
            + ".card{max-width:360px;width:100%;background:#141418;border:1px solid rgba(255,255,255,.12);"
            + "border-radius:22px;padding:24px;text-align:center;}"
            + ".badge{display:inline-block;padding:6px 12px;border-radius:999px;font-size:12px;font-weight:700;"
            + "background:" + accent + ";color:#fff;margin-bottom:14px;}"
            + "h1{font-size:18px;margin:0 0 8px;}p{font-size:13px;color:#A1A1AA;line-height:1.5;margin:0;}</style>"
            + "</head><body><div class=\"card\"><div class=\"badge\">Audit Kehidupan</div>"
            + "<h1>" + title + "</h1><p>" + desc + "</p></div></body></html>";
    }
}
