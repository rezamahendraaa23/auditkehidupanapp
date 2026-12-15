package id.auditkehidupan.app;

import android.Manifest;
import android.content.Intent;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.speech.RecognitionListener;
import android.speech.RecognizerIntent;
import android.speech.SpeechRecognizer;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import java.text.Normalizer;
import java.util.ArrayList;
import java.util.Locale;

/**
 * Live speech-to-text for the Reka assistant using Android's own SpeechRecognizer. The WebView has
 * no speech recognition, so words would otherwise only be known after the whole voice
 * note reached Gemini. Streams to the web app:
 *   "partial" {text}   words so far, while the user is still talking
 *   "level"   {level}  loudness in dB (about -2..10) for the wave animation
 *   "final"   {text}   the finished sentence; the recognizer ends by itself on a pause
 *   "error"   {code, reason}
 *   "wake"    {}         "Halo Réka" was heard by the wake-word loop
 *   "wakeError" {reason} the wake-word loop gave up
 *
 * The wake-word loop ("Halo Réka" while the app is open) runs short recognition rounds
 * one after another, only while the app is in the foreground, and steps aside whenever
 * the panel's own listening starts.
 */
@CapacitorPlugin(
    name = "SpeechListener",
    permissions = { @Permission(strings = { Manifest.permission.RECORD_AUDIO }, alias = "microphone") }
)
public class SpeechListenerPlugin extends Plugin {

    private SpeechRecognizer recognizer;
    /** Some recognizers answer a manual stop with ERROR_CLIENT instead of results */
    private boolean stopRequested = false;
    /**
     * When the last recognizer (ours or the wake one) was torn down. A new one started right
     * after that often fails with BUSY or CLIENT, so the next start waits a moment.
     */
    private long lastRecognizerEndAt = 0;
    private static final long RESTART_GAP_MS = 350;
    /** A start waiting out that gap; dropped on cancel or shutdown */
    private Runnable pendingStart;

    private SpeechRecognizer wakeRecognizer;
    private volatile boolean wakeWanted = false;
    private volatile boolean appPaused = false;
    private String[] wakePhrases = new String[0];
    private int wakeErrors = 0;
    /** Rounds in a row that ended within a second and a half, without hearing anyone */
    private int wakeQuickEnds = 0;
    private long wakeRoundStartedAt = 0;
    private final Handler wakeHandler = new Handler(Looper.getMainLooper());
    private final Runnable wakeRestart = this::runWakeCycle;

    @PluginMethod
    public void available(PluginCall call) {
        JSObject res = new JSObject();
        res.put("available", SpeechRecognizer.isRecognitionAvailable(getContext()));
        call.resolve(res);
    }

    @PluginMethod
    public void start(PluginCall call) {
        if (getPermissionState("microphone") != PermissionState.GRANTED) {
            requestPermissionForAlias("microphone", call, "microphonePermissionCallback");
            return;
        }
        startListening(call);
    }

    @PermissionCallback
    private void microphonePermissionCallback(PluginCall call) {
        if (getPermissionState("microphone") == PermissionState.GRANTED) {
            startListening(call);
        } else {
            call.reject("Izin mikrofon ditolak.", "NotAllowedError");
        }
    }

    private void startListening(PluginCall call) {
        final String language = call.getString("language", "id-ID");
        getActivity().runOnUiThread(() -> {
            destroyWakeRecognizer();
            destroyRecognizer();
            long wait = RESTART_GAP_MS - (android.os.SystemClock.uptimeMillis() - lastRecognizerEndAt);
            clearPendingStart();
            if (wait > 0) {
                pendingStart = () -> {
                    pendingStart = null;
                    beginListening(call, language);
                };
                wakeHandler.postDelayed(pendingStart, wait);
            } else beginListening(call, language);
        });
    }

    private void clearPendingStart() {
        if (pendingStart != null) {
            wakeHandler.removeCallbacks(pendingStart);
            pendingStart = null;
        }
    }

    private void beginListening(PluginCall call, String language) {
        {
            // A wake round may have started during the wait: only one recognizer at a time
            destroyWakeRecognizer();
            destroyRecognizer();
            stopRequested = false;
            if (!SpeechRecognizer.isRecognitionAvailable(getContext())) {
                call.reject("Pengenal suara tidak tersedia di HP ini.", "Unavailable");
                return;
            }
            try {
                recognizer = SpeechRecognizer.createSpeechRecognizer(getContext());
                recognizer.setRecognitionListener(new Listener(recognizer));
                Intent intent = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH);
                intent.putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM);
                intent.putExtra(RecognizerIntent.EXTRA_LANGUAGE, language);
                intent.putExtra(RecognizerIntent.EXTRA_LANGUAGE_PREFERENCE, language);
                intent.putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true);
                intent.putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 1);
                intent.putExtra(RecognizerIntent.EXTRA_CALLING_PACKAGE, getContext().getPackageName());
                // A short pause ends the sentence (some recognizers ignore these hints)
                intent.putExtra(RecognizerIntent.EXTRA_SPEECH_INPUT_COMPLETE_SILENCE_LENGTH_MILLIS, 1400L);
                intent.putExtra(RecognizerIntent.EXTRA_SPEECH_INPUT_POSSIBLY_COMPLETE_SILENCE_LENGTH_MILLIS, 1400L);
                recognizer.startListening(intent);
                call.resolve();
            } catch (Exception e) {
                destroyRecognizer();
                call.reject("Gagal memulai pengenal suara.", "StartFailed");
            }
        }
    }

    /** Stop listening now; the words heard so far come back as "final". */
    @PluginMethod
    public void stop(PluginCall call) {
        getActivity().runOnUiThread(() -> {
            stopRequested = true;
            if (recognizer != null) recognizer.stopListening();
            call.resolve();
        });
    }

    /** Stop and throw away what was heard. */
    @PluginMethod
    public void cancel(PluginCall call) {
        getActivity().runOnUiThread(() -> {
            clearPendingStart();
            destroyRecognizer();
            call.resolve();
        });
    }

    @Override
    protected void handleOnDestroy() {
        wakeWanted = false;
        clearPendingStart();
        destroyWakeRecognizer();
        destroyRecognizer();
        super.handleOnDestroy();
    }

    // ---- "Halo Réka" while the app is open ----

    @PluginMethod
    public void startWake(PluginCall call) {
        if (getPermissionState("microphone") != PermissionState.GRANTED) {
            requestPermissionForAlias("microphone", call, "wakePermissionCallback");
            return;
        }
        beginWake(call);
    }

    @PermissionCallback
    private void wakePermissionCallback(PluginCall call) {
        if (getPermissionState("microphone") == PermissionState.GRANTED) beginWake(call);
        else call.reject("Izin mikrofon ditolak.", "NotAllowedError");
    }

    private void beginWake(PluginCall call) {
        com.getcapacitor.JSArray phrases = call.getArray("phrases");
        ArrayList<String> list = new ArrayList<>();
        if (phrases != null) {
            for (int i = 0; i < phrases.length(); i++) {
                String p = normalize(phrases.optString(i, ""));
                if (!p.isEmpty()) list.add(p);
            }
        }
        wakePhrases = list.toArray(new String[0]);
        wakeWanted = wakePhrases.length > 0;
        wakeErrors = 0;
        wakeQuickEnds = 0;
        getActivity().runOnUiThread(() -> {
            wakeHandler.removeCallbacks(wakeRestart);
            runWakeCycle();
        });
        call.resolve();
    }

    @PluginMethod
    public void stopWake(PluginCall call) {
        wakeWanted = false;
        getActivity().runOnUiThread(() -> {
            destroyWakeRecognizer();
            call.resolve();
        });
    }

    @Override
    protected void handleOnPause() {
        appPaused = true;
        getActivity().runOnUiThread(this::destroyWakeRecognizer);
        super.handleOnPause();
    }

    @Override
    protected void handleOnResume() {
        super.handleOnResume();
        appPaused = false;
        if (wakeWanted) wakeHandler.postDelayed(wakeRestart, 700);
    }

    /** One short listening round; the listener schedules the next one */
    private void runWakeCycle() {
        if (!wakeWanted || appPaused || recognizer != null) return;
        destroyWakeRecognizer();
        if (!SpeechRecognizer.isRecognitionAvailable(getContext())) {
            stopWakeWithError("unavailable");
            return;
        }
        try {
            wakeRecognizer = SpeechRecognizer.createSpeechRecognizer(getContext());
            wakeRecognizer.setRecognitionListener(new WakeListener(wakeRecognizer));
            Intent intent = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH);
            intent.putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM);
            intent.putExtra(RecognizerIntent.EXTRA_LANGUAGE, "id-ID");
            intent.putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true);
            intent.putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 3);
            intent.putExtra(RecognizerIntent.EXTRA_PREFER_OFFLINE, true);
            intent.putExtra(RecognizerIntent.EXTRA_CALLING_PACKAGE, getContext().getPackageName());
            wakeRoundStartedAt = android.os.SystemClock.uptimeMillis();
            wakeRecognizer.startListening(intent);
        } catch (Exception e) {
            destroyWakeRecognizer();
            scheduleWake(2000);
        }
    }

    /** Next round after a quiet one: right away normally, slower if rounds keep ending at once */
    private void scheduleNextQuietRound() {
        long lasted = android.os.SystemClock.uptimeMillis() - wakeRoundStartedAt;
        if (lasted < 1500) wakeQuickEnds++;
        else wakeQuickEnds = 0;
        long delay = wakeQuickEnds <= 1 ? 200 : Math.min(10_000L, 250L << Math.min(6, wakeQuickEnds));
        scheduleWake(delay);
    }

    private void scheduleWake(long delayMs) {
        wakeHandler.removeCallbacks(wakeRestart);
        if (wakeWanted && !appPaused) wakeHandler.postDelayed(wakeRestart, delayMs);
    }

    private void stopWakeWithError(String reason) {
        wakeWanted = false;
        destroyWakeRecognizer();
        JSObject data = new JSObject();
        data.put("reason", reason);
        notifyListeners("wakeError", data);
    }

    private void destroyWakeRecognizer() {
        wakeHandler.removeCallbacks(wakeRestart);
        if (wakeRecognizer != null) {
            try {
                wakeRecognizer.cancel();
                wakeRecognizer.destroy();
            } catch (Exception ignored) {
                // Already gone
            }
            wakeRecognizer = null;
            lastRecognizerEndAt = android.os.SystemClock.uptimeMillis();
        }
    }

    /** Lower case, no accents or punctuation: "Halo, Réka!" -> "halo reka" */
    private static String normalize(String s) {
        String n = Normalizer.normalize(s.toLowerCase(Locale.ROOT), Normalizer.Form.NFD);
        return n.replaceAll("\\p{M}", "").replaceAll("[^a-z ]", " ").replaceAll("\\s+", " ").trim();
    }

    private boolean heardWakePhrase(Bundle bundle) {
        if (bundle == null) return false;
        ArrayList<String> list = bundle.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION);
        if (list == null) return false;
        for (String heard : list) {
            String h = " " + normalize(heard == null ? "" : heard) + " ";
            for (String p : wakePhrases) {
                if (h.contains(" " + p + " ")) return true;
            }
        }
        return false;
    }

    private class WakeListener implements RecognitionListener {
        /** A torn-down wake round can still call back late; it must not touch the next one */
        private final SpeechRecognizer owner;

        WakeListener(SpeechRecognizer owner) {
            this.owner = owner;
        }
        @Override public void onReadyForSpeech(Bundle params) {}
        @Override public void onBeginningOfSpeech() {}
        @Override public void onRmsChanged(float rmsdB) {}
        @Override public void onBufferReceived(byte[] buffer) {}
        @Override public void onEndOfSpeech() {}
        @Override public void onEvent(int eventType, Bundle params) {}

        private boolean checkAndFire(Bundle b) {
            if (!wakeWanted || !heardWakePhrase(b)) return false;
            wakeWanted = false;
            destroyWakeRecognizer();
            notifyListeners("wake", new JSObject());
            return true;
        }

        @Override
        public void onPartialResults(Bundle partialResults) {
            if (owner != wakeRecognizer) return;
            checkAndFire(partialResults);
        }

        @Override
        public void onResults(Bundle results) {
            if (owner != wakeRecognizer) return;
            wakeErrors = 0;
            if (!checkAndFire(results)) {
                destroyWakeRecognizer();
                scheduleNextQuietRound();
            }
        }

        @Override
        public void onError(int error) {
            if (owner != wakeRecognizer) return;
            destroyWakeRecognizer();
            switch (error) {
                case SpeechRecognizer.ERROR_NO_MATCH:
                case SpeechRecognizer.ERROR_SPEECH_TIMEOUT:
                    wakeErrors = 0;
                    scheduleNextQuietRound();
                    break;
                case SpeechRecognizer.ERROR_RECOGNIZER_BUSY:
                    scheduleWake(1200);
                    break;
                case SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS:
                    stopWakeWithError("permission");
                    break;
                default:
                    if (++wakeErrors >= 6) stopWakeWithError("other");
                    else scheduleWake(2500);
            }
        }
    }

    private void destroyRecognizer() {
        if (recognizer != null) {
            try {
                recognizer.cancel();
                recognizer.destroy();
            } catch (Exception ignored) {
                // Already gone
            }
            recognizer = null;
            lastRecognizerEndAt = android.os.SystemClock.uptimeMillis();
        }
    }

    private static String firstResult(Bundle bundle) {
        if (bundle == null) return "";
        ArrayList<String> list = bundle.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION);
        return list != null && !list.isEmpty() && list.get(0) != null ? list.get(0) : "";
    }

    private class Listener implements RecognitionListener {
        private String lastPartial = "";
        /** The recognizer this listener belongs to: a torn-down one can still call back late */
        private final SpeechRecognizer owner;

        Listener(SpeechRecognizer owner) {
            this.owner = owner;
        }

        private boolean stale() {
            return owner != recognizer;
        }

        @Override public void onReadyForSpeech(Bundle params) {}
        @Override public void onBeginningOfSpeech() {}
        @Override public void onBufferReceived(byte[] buffer) {}
        @Override public void onEndOfSpeech() {}
        @Override public void onEvent(int eventType, Bundle params) {}

        @Override
        public void onRmsChanged(float rmsdB) {
            if (stale()) return;
            JSObject data = new JSObject();
            data.put("level", rmsdB);
            notifyListeners("level", data);
        }

        @Override
        public void onPartialResults(Bundle partialResults) {
            if (stale()) return;
            String text = firstResult(partialResults);
            if (text.isEmpty()) return;
            lastPartial = text;
            JSObject data = new JSObject();
            data.put("text", text);
            notifyListeners("partial", data);
        }

        @Override
        public void onResults(Bundle results) {
            if (stale()) return;
            String text = firstResult(results);
            if (text.isEmpty()) text = lastPartial;
            JSObject data = new JSObject();
            data.put("text", text);
            notifyListeners("final", data);
            destroyRecognizer();
        }

        @Override
        public void onError(int error) {
            if (stale()) return;
            // Stopped by hand after some words: treat what was heard as the result
            boolean quietEnd = error == SpeechRecognizer.ERROR_NO_MATCH
                || error == SpeechRecognizer.ERROR_SPEECH_TIMEOUT
                || (error == SpeechRecognizer.ERROR_CLIENT && stopRequested);
            if (quietEnd && !lastPartial.isEmpty()) {
                onResults(null);
                return;
            }
            String reason;
            if (quietEnd) {
                reason = "no_speech";
            } else switch (error) {
                case SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS:
                    reason = "permission";
                    break;
                case SpeechRecognizer.ERROR_NETWORK:
                case SpeechRecognizer.ERROR_NETWORK_TIMEOUT:
                case SpeechRecognizer.ERROR_SERVER:
                    reason = "network";
                    break;
                case SpeechRecognizer.ERROR_RECOGNIZER_BUSY:
                case SpeechRecognizer.ERROR_CLIENT:
                    // CLIENT here (not after a stop) is the service still releasing the
                    // previous session: worth another try, not a broken recognizer
                    reason = "busy";
                    break;
                default:
                    // Includes missing language packs and broken recognition services:
                    // the web app falls back to recording the voice note
                    reason = "other";
            }
            JSObject data = new JSObject();
            data.put("code", error);
            data.put("reason", reason);
            notifyListeners("error", data);
            destroyRecognizer();
        }
    }
}
