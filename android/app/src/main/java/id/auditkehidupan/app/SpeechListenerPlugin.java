package id.auditkehidupan.app;

import android.Manifest;
import android.content.Intent;
import android.os.Bundle;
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
import java.util.ArrayList;

/**
 * Live speech-to-text for the Reka assistant using Android's own SpeechRecognizer. The WebView has
 * no speech recognition, so words would otherwise only be known after the whole voice
 * note reached Gemini. Streams to the web app:
 *   "partial" {text}   words so far, while the user is still talking
 *   "level"   {level}  loudness in dB (about -2..10) for the wave animation
 *   "final"   {text}   the finished sentence; the recognizer ends by itself on a pause
 *   "error"   {code, reason}
 */
@CapacitorPlugin(
    name = "SpeechListener",
    permissions = { @Permission(strings = { Manifest.permission.RECORD_AUDIO }, alias = "microphone") }
)
public class SpeechListenerPlugin extends Plugin {

    private SpeechRecognizer recognizer;
    /** Some recognizers answer a manual stop with ERROR_CLIENT instead of results */
    private boolean stopRequested = false;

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
            destroyRecognizer();
            stopRequested = false;
            if (!SpeechRecognizer.isRecognitionAvailable(getContext())) {
                call.reject("Pengenal suara tidak tersedia di HP ini.", "Unavailable");
                return;
            }
            try {
                recognizer = SpeechRecognizer.createSpeechRecognizer(getContext());
                recognizer.setRecognitionListener(new Listener());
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
        });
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
            destroyRecognizer();
            call.resolve();
        });
    }

    @Override
    protected void handleOnDestroy() {
        destroyRecognizer();
        super.handleOnDestroy();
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
        }
    }

    private static String firstResult(Bundle bundle) {
        if (bundle == null) return "";
        ArrayList<String> list = bundle.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION);
        return list != null && !list.isEmpty() && list.get(0) != null ? list.get(0) : "";
    }

    private class Listener implements RecognitionListener {
        private String lastPartial = "";

        @Override public void onReadyForSpeech(Bundle params) {}
        @Override public void onBeginningOfSpeech() {}
        @Override public void onBufferReceived(byte[] buffer) {}
        @Override public void onEndOfSpeech() {}
        @Override public void onEvent(int eventType, Bundle params) {}

        @Override
        public void onRmsChanged(float rmsdB) {
            JSObject data = new JSObject();
            data.put("level", rmsdB);
            notifyListeners("level", data);
        }

        @Override
        public void onPartialResults(Bundle partialResults) {
            String text = firstResult(partialResults);
            if (text.isEmpty()) return;
            lastPartial = text;
            JSObject data = new JSObject();
            data.put("text", text);
            notifyListeners("partial", data);
        }

        @Override
        public void onResults(Bundle results) {
            String text = firstResult(results);
            if (text.isEmpty()) text = lastPartial;
            JSObject data = new JSObject();
            data.put("text", text);
            notifyListeners("final", data);
            destroyRecognizer();
        }

        @Override
        public void onError(int error) {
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
