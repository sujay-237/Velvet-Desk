package com.velvetdesk.mobile;

import android.Manifest;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.speech.RecognitionListener;
import android.speech.RecognizerIntent;
import android.speech.SpeechRecognizer;
import android.speech.tts.TextToSpeech;
import android.speech.tts.UtteranceProgressListener;
import androidx.core.content.ContextCompat;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import java.util.ArrayList;
import java.util.Locale;

@CapacitorPlugin(
    name = "HydroVoice",
    permissions = {
        @Permission(alias = "mic", strings = { Manifest.permission.RECORD_AUDIO })
    }
)
public class HydroVoicePlugin extends Plugin {
    private SpeechRecognizer recognizer;
    private TextToSpeech tts;
    private boolean ttsReady = false;
    private boolean activeListening = false;
    private final Handler mainHandler = new Handler(Looper.getMainLooper());

    @Override
    public void load() {
        super.load();
        mainHandler.post(() -> {
            tts = new TextToSpeech(getContext(), status -> {
                if (status == TextToSpeech.SUCCESS) {
                    tts.setLanguage(Locale.US);
                    ttsReady = true;
                    tts.setOnUtteranceProgressListener(new UtteranceProgressListener() {
                        @Override
                        public void onStart(String utteranceId) {
                            JSObject ev = new JSObject();
                            notifyListeners("ttsStart", ev);
                        }

                        @Override
                        public void onDone(String utteranceId) {
                            JSObject ev = new JSObject();
                            notifyListeners("ttsDone", ev);
                        }

                        @Override
                        public void onError(String utteranceId) {
                            JSObject ev = new JSObject();
                            notifyListeners("ttsDone", ev);
                        }
                    });
                }
            });
        });
    }

    @PluginMethod
    public void isAvailable(PluginCall call) {
        boolean hasMic = ContextCompat.checkSelfPermission(
            getContext(),
            Manifest.permission.RECORD_AUDIO
        ) == PackageManager.PERMISSION_GRANTED;
        boolean srAvail = SpeechRecognizer.isRecognitionAvailable(getContext());

        JSObject ret = new JSObject();
        ret.put("speechRecognizer", srAvail);
        ret.put("hasPermission", hasMic);
        ret.put("ttsReady", ttsReady);
        call.resolve(ret);
    }

    @PluginMethod
    public void requestMicPermission(PluginCall call) {
        if (getPermissionState("mic") == PermissionState.GRANTED) {
            JSObject ret = new JSObject();
            ret.put("granted", true);
            call.resolve(ret);
            return;
        }
        requestPermissionForAlias("mic", call, "micPermsResult");
    }

    @PermissionCallback
    private void micPermsResult(PluginCall call) {
        boolean granted = getPermissionState("mic") == PermissionState.GRANTED;
        JSObject ret = new JSObject();
        ret.put("granted", granted);
        call.resolve(ret);
    }

    @PluginMethod
    public void startListening(PluginCall call) {
        if (getPermissionState("mic") != PermissionState.GRANTED) {
            requestPermissionForAlias("mic", call, "startAfterPerms");
            return;
        }
        beginRecognition(call);
    }

    @PermissionCallback
    private void startAfterPerms(PluginCall call) {
        if (getPermissionState("mic") == PermissionState.GRANTED) {
            beginRecognition(call);
        } else {
            call.reject("Microphone permission denied");
        }
    }

    private void beginRecognition(PluginCall call) {
        mainHandler.post(() -> {
            if (!SpeechRecognizer.isRecognitionAvailable(getContext())) {
                JSObject ret = new JSObject();
                ret.put("started", false);
                ret.put("unsupported", true);
                call.resolve(ret);
                return;
            }

            destroyRecognizerInternal();
            activeListening = true;

            recognizer = SpeechRecognizer.createSpeechRecognizer(getContext());
            recognizer.setRecognitionListener(new RecognitionListener() {
                @Override
                public void onReadyForSpeech(Bundle params) {
                    JSObject ev = new JSObject();
                    ev.put("state", "ready");
                    notifyListeners("state", ev);
                }

                @Override public void onBeginningOfSpeech() {}
                @Override public void onRmsChanged(float rmsdB) {}
                @Override public void onBufferReceived(byte[] buffer) {}
                @Override public void onEndOfSpeech() {}

                @Override
                public void onError(int error) {
                    activeListening = false;
                    JSObject ev = new JSObject();
                    ev.put("code", error);
                    notifyListeners("error", ev);
                }

                @Override
                public void onResults(Bundle results) {
                    activeListening = false;
                    ArrayList<String> matches = results.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION);
                    String text = (matches != null && !matches.isEmpty()) ? matches.get(0) : "";
                    JSObject ev = new JSObject();
                    ev.put("text", text);
                    notifyListeners("result", ev);
                }

                @Override
                public void onPartialResults(Bundle partialResults) {
                    ArrayList<String> matches = partialResults.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION);
                    if (matches != null && !matches.isEmpty()) {
                        JSObject ev = new JSObject();
                        ev.put("text", matches.get(0));
                        notifyListeners("partial", ev);
                    }
                }

                @Override public void onEvent(int eventType, Bundle params) {}
            });

            Intent intent = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH);
            intent.putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM);
            intent.putExtra(RecognizerIntent.EXTRA_LANGUAGE, "en-US");
            intent.putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true);
            intent.putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 1);

            try {
                recognizer.startListening(intent);
                JSObject ret = new JSObject();
                ret.put("started", true);
                call.resolve(ret);
            } catch (Exception ex) {
                activeListening = false;
                JSObject ret = new JSObject();
                ret.put("started", false);
                ret.put("error", ex.getMessage());
                call.resolve(ret);
            }
        });
    }

    @PluginMethod
    public void stopListening(PluginCall call) {
        mainHandler.post(() -> {
            activeListening = false;
            destroyRecognizerInternal();
            call.resolve();
        });
    }

    private void destroyRecognizerInternal() {
        if (recognizer != null) {
            try {
                recognizer.cancel();
                recognizer.destroy();
            } catch (Exception ignored) {}
            recognizer = null;
        }
    }

    @PluginMethod
    public void speak(PluginCall call) {
        String text = call.getString("text", "");
        if (text == null || text.trim().isEmpty() || tts == null || !ttsReady) {
            JSObject ret = new JSObject();
            ret.put("spoken", false);
            call.resolve(ret);
            return;
        }
        mainHandler.post(() -> {
            tts.setSpeechRate(1.03f);
            tts.speak(text, TextToSpeech.QUEUE_FLUSH, null, "hydro_" + System.currentTimeMillis());
            JSObject ret = new JSObject();
            ret.put("spoken", true);
            call.resolve(ret);
        });
    }

    @PluginMethod
    public void stopSpeaking(PluginCall call) {
        mainHandler.post(() -> {
            if (tts != null) {
                tts.stop();
            }
            JSObject ev = new JSObject();
            notifyListeners("ttsDone", ev);
            call.resolve();
        });
    }

    @Override
    protected void handleOnDestroy() {
        mainHandler.post(() -> {
            destroyRecognizerInternal();
            if (tts != null) {
                try {
                    tts.stop();
                    tts.shutdown();
                } catch (Exception ignored) {}
            }
        });
        super.handleOnDestroy();
    }
}
