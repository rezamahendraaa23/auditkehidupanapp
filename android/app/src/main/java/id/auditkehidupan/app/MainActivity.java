package id.auditkehidupan.app;

import android.animation.ValueAnimator;
import android.content.Intent;
import android.nfc.NfcAdapter;
import android.nfc.Tag;
import android.os.Build;
import android.os.Bundle;
import android.os.SystemClock;
import android.view.View;
import android.view.ViewGroup;
import android.view.animation.AccelerateInterpolator;
import android.view.animation.DecelerateInterpolator;
import androidx.core.content.ContextCompat;
import androidx.core.graphics.Insets;
import androidx.core.splashscreen.SplashScreen;
import androidx.core.splashscreen.SplashScreenViewProvider;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowInsetsCompat;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    private static final long SPLASH_INHALE_MS = 170;
    private static final long SPLASH_REVEAL_MS = 320;
    private static final long SPLASH_MAX_WAIT_MS = 4000;
    private static final long SPLASH_HANDOFF_MS = 200;
    private static final long SPLASH_STORY_FAILSAFE_MS = 4500;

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
     * that its first real screen is drawn, so nothing blank or half-loaded is ever shown. Then the
     * opening story plays on Android 12+ (playOpeningStory), or the splash simply fades.
     */
    private void holdSplashUntilAppReady(SplashScreen splash) {
        long shownAt = SystemClock.uptimeMillis();
        splash.setKeepOnScreenCondition(() ->
            !AppSplashPlugin.isAppReady() && SystemClock.uptimeMillis() - shownAt < SPLASH_MAX_WAIT_MS
        );

        splash.setOnExitAnimationListener(provider -> {
            View splashView = provider.getView();
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S && ValueAnimator.areAnimatorsEnabled()) {
                try {
                    if (playOpeningStory(provider, splashView)) return;
                } catch (RuntimeException ignored) {
                    // Fall back to the simple fade below
                }
            }
            fadeOutSplash(provider, splashView);
        });
    }

    /**
     * Android 12+: the opening story (SplashStoryView) is put right under the splash view on the
     * same splash colour, the splash's own icon fades away over it, and the story plays, ending
     * with an iris into Réka's eyes that reveals the app. Returns false if it cannot be set up.
     */
    private boolean playOpeningStory(SplashScreenViewProvider provider, View splashView) {
        if (!(splashView.getParent() instanceof ViewGroup)) return false;
        ViewGroup host = (ViewGroup) splashView.getParent();
        int background = ContextCompat.getColor(this, R.color.splash_background);
        SplashStoryView[] holder = new SplashStoryView[1];
        Runnable[] failsafe = new Runnable[1];
        Runnable detach = () -> {
            if (failsafe[0] != null) host.removeCallbacks(failsafe[0]);
            SplashStoryView v = holder[0];
            if (v != null && v.getParent() == host) host.removeView(v);
        };
        SplashStoryView story = new SplashStoryView(this, background, () -> host.post(detach));
        holder[0] = story;
        try {
            host.addView(
                story,
                Math.max(0, host.indexOfChild(splashView)),
                new ViewGroup.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT)
            );
            splashView.animate()
                .alpha(0f)
                .setDuration(SPLASH_HANDOFF_MS)
                .setInterpolator(new DecelerateInterpolator())
                .withEndAction(provider::remove)
                .start();
        } catch (RuntimeException e) {
            detach.run();
            throw e;
        }
        // Never leave the story over the app, whatever happens to its animators
        failsafe[0] = story::finish;
        host.postDelayed(failsafe[0], SPLASH_STORY_FAILSAFE_MS);
        return true;
    }

    /** Android 11 and older, or animations turned off: the icon breathes in and the splash fades */
    private void fadeOutSplash(SplashScreenViewProvider provider, View splashView) {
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
