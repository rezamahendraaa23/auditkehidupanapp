package id.auditkehidupan.app;

import android.content.Intent;
import android.nfc.NfcAdapter;
import android.nfc.Tag;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.view.View;
import android.view.animation.DecelerateInterpolator;
import android.webkit.WebView;
import androidx.core.graphics.Insets;
import androidx.core.splashscreen.SplashScreen;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowInsetsCompat;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.WebViewListener;

public class MainActivity extends BridgeActivity {
    private static final long SPLASH_HANDOFF_MS = 220;
    private static final long SPLASH_MAX_WAIT_MS = 2500;

    private volatile boolean webSplashPainted = false;

    @Override
    public void onCreate(Bundle savedInstanceState) {
        SplashScreen splash = SplashScreen.installSplashScreen(this);
        registerPlugin(ApkUpdaterPlugin.class);
        registerPlugin(GoogleOAuthPlugin.class);
        registerPlugin(NfcEmoneyPlugin.class);
        super.onCreate(savedInstanceState);
        holdSplashUntilWebPainted(splash);

        // Enforce safe system-bar + IME insets on Android 13-16 edge-to-edge screens
        // so the top clock/status bar never overlaps app content while scrolling
        // and the soft keyboard lifts inputs cleanly.
        View rootView = findViewById(android.R.id.content);
        if (rootView != null) {
            ViewCompat.setOnApplyWindowInsetsListener(rootView, (v, insets) -> {
                Insets bars = insets.getInsets(
                    WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.displayCutout()
                );
                Insets ime = insets.getInsets(WindowInsetsCompat.Type.ime());
                v.setPadding(bars.left, bars.top, bars.right, Math.max(bars.bottom, ime.bottom));
                return WindowInsetsCompat.CONSUMED;
            });
            ViewCompat.requestApplyInsets(rootView);
        }

        dispatchNfcIntentIfPresent(getIntent());
    }

    /**
     * Keeps the native splash up until the page (whose own splash shows the same icon) has
     * loaded, then cross-fades to it. The WebView sits inside the system-bar padding, so its
     * centre is (top - bottom) / 2 lower than the screen's: the native icon glides there while
     * fading, which makes the two icons line up exactly.
     */
    private void holdSplashUntilWebPainted(SplashScreen splash) {
        splash.setKeepOnScreenCondition(() -> !webSplashPainted);
        Handler main = new Handler(Looper.getMainLooper());
        main.postDelayed(() -> webSplashPainted = true, SPLASH_MAX_WAIT_MS);
        if (bridge != null) {
            bridge.addWebViewListener(new WebViewListener() {
                @Override
                public void onPageLoaded(WebView webView) {
                    // One more frame so the loaded page has been drawn, not only parsed
                    webView.postDelayed(() -> webSplashPainted = true, 32);
                }
            });
        }

        splash.setOnExitAnimationListener(provider -> {
            View splashView = provider.getView();
            float dy = 0f;
            View content = findViewById(android.R.id.content);
            WindowInsetsCompat insets = content != null ? ViewCompat.getRootWindowInsets(content) : null;
            if (insets != null) {
                Insets bars = insets.getInsets(
                    WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.displayCutout()
                );
                dy = (bars.top - bars.bottom) / 2f;
            }
            try {
                View icon = provider.getIconView();
                icon.animate().translationY(dy).setDuration(SPLASH_HANDOFF_MS)
                    .setInterpolator(new DecelerateInterpolator()).start();
            } catch (RuntimeException ignored) {
                // Some launch paths give a splash without an icon view
            }
            splashView.animate().alpha(0f).setDuration(SPLASH_HANDOFF_MS)
                .withEndAction(provider::remove).start();
        });
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        dispatchNfcIntentIfPresent(intent);
    }

    private void dispatchNfcIntentIfPresent(Intent intent) {
        if (intent == null) return;
        String action = intent.getAction();
        if (!NfcAdapter.ACTION_TECH_DISCOVERED.equals(action)
            && !NfcAdapter.ACTION_TAG_DISCOVERED.equals(action)
            && !NfcAdapter.ACTION_NDEF_DISCOVERED.equals(action)) {
            return;
        }
        Tag tag = Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU
            ? intent.getParcelableExtra(NfcAdapter.EXTRA_TAG, Tag.class)
            : intent.getParcelableExtra(NfcAdapter.EXTRA_TAG);
        if (tag != null) {
            NfcEmoneyPlugin.handleExternalTag(tag);
        }
    }
}
