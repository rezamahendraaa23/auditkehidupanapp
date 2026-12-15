package id.auditkehidupan.app;

import android.content.Intent;
import android.nfc.NfcAdapter;
import android.nfc.Tag;
import android.os.Build;
import android.os.Bundle;
import android.os.SystemClock;
import android.view.View;
import android.view.animation.AccelerateInterpolator;
import android.view.animation.DecelerateInterpolator;
import androidx.core.graphics.Insets;
import androidx.core.splashscreen.SplashScreen;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowInsetsCompat;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    private static final long SPLASH_INHALE_MS = 170;
    private static final long SPLASH_REVEAL_MS = 320;
    private static final long SPLASH_MAX_WAIT_MS = 4000;

    @Override
    public void onCreate(Bundle savedInstanceState) {
        SplashScreen splash = SplashScreen.installSplashScreen(this);
        // A relaunch reloads the page, which must report ready again
        AppSplashPlugin.reset();
        registerPlugin(ApkUpdaterPlugin.class);
        registerPlugin(GoogleOAuthPlugin.class);
        registerPlugin(NfcEmoneyPlugin.class);
        registerPlugin(AppSplashPlugin.class);
        registerPlugin(SpeechListenerPlugin.class);
        registerPlugin(PaymentNotificationsPlugin.class);
        super.onCreate(savedInstanceState);
        holdSplashUntilAppReady(splash);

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
        dispatchSuggestionIfPresent(getIntent());
    }

    /**
     * The native splash is the only splash: it stays until the web app reports (AppSplash.ready)
     * that its first real screen is drawn, so nothing blank or half-loaded is ever shown. Then
     * the icon takes a small breath in, bursts towards the viewer and fades while the backdrop
     * turns see-through, revealing the app that is already underneath.
     */
    private void holdSplashUntilAppReady(SplashScreen splash) {
        long shownAt = SystemClock.uptimeMillis();
        splash.setKeepOnScreenCondition(() ->
            !AppSplashPlugin.isAppReady() && SystemClock.uptimeMillis() - shownAt < SPLASH_MAX_WAIT_MS
        );

        splash.setOnExitAnimationListener(provider -> {
            View splashView = provider.getView();
            View icon = null;
            try {
                icon = provider.getIconView();
            } catch (RuntimeException ignored) {
                // Some launch paths give a splash without an icon view
            }
            Runnable reveal = () -> splashView.animate()
                .alpha(0f)
                .setDuration(SPLASH_REVEAL_MS)
                .setInterpolator(new DecelerateInterpolator())
                .withEndAction(provider::remove)
                .start();
            if (icon == null) {
                reveal.run();
                return;
            }
            View iconView = icon;
            iconView.animate()
                .scaleX(0.9f).scaleY(0.9f)
                .setDuration(SPLASH_INHALE_MS)
                .setInterpolator(new DecelerateInterpolator())
                .withEndAction(() -> {
                    iconView.animate()
                        .scaleX(1.5f).scaleY(1.5f).alpha(0f)
                        .setDuration(SPLASH_REVEAL_MS)
                        .setInterpolator(new AccelerateInterpolator())
                        .start();
                    reveal.run();
                })
                .start();
        });
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        dispatchNfcIntentIfPresent(intent);
        dispatchSuggestionIfPresent(intent);
    }

    /** Opened by tapping RÉKA's "Catat?" notification: tell the web app which one */
    private void dispatchSuggestionIfPresent(Intent intent) {
        if (intent == null) return;
        String id = intent.getStringExtra(PaymentNotificationService.EXTRA_SUGGESTION_ID);
        if (id == null) return;
        if ((intent.getFlags() & Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY) != 0) return;
        intent.removeExtra(PaymentNotificationService.EXTRA_SUGGESTION_ID);
        PaymentNotificationsPlugin.handleLaunch(id);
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
