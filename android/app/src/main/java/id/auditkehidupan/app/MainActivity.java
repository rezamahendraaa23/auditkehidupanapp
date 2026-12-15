package id.auditkehidupan.app;

import android.content.Intent;
import android.nfc.NfcAdapter;
import android.nfc.Tag;
import android.os.Build;
import android.os.Bundle;
import android.view.View;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowInsetsCompat;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(ApkUpdaterPlugin.class);
        registerPlugin(GoogleOAuthPlugin.class);
        registerPlugin(NfcEmoneyPlugin.class);
        super.onCreate(savedInstanceState);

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
