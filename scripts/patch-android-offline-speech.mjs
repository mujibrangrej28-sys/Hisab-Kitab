import fs from 'node:fs';
import path from 'node:path';

const PROJECT_ROOT = process.cwd();
const CAP_CONFIG_PATH = path.resolve(
  process.env.CAPACITOR_CONFIG_PATH || path.join(PROJECT_ROOT, 'capacitor.config.json')
);
const ANDROID_APP_DIR = path.resolve(
  process.env.ANDROID_APP_DIR || path.join(PROJECT_ROOT, 'android/app')
);
const JAVA_ROOT = path.join(ANDROID_APP_DIR, 'src/main/java');

function fail(msg) {
  console.error(`[patch-android-offline-speech] ERROR: ${msg}`);
  process.exit(1);
}

function findMainActivityRecursive(dir) {
  if (!fs.existsSync(dir)) return null;
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      const found = findMainActivityRecursive(full);
      if (found) return found;
    } else if (entry.isFile() && entry.name === 'MainActivity.java') {
      return full;
    }
  }
  return null;
}

function readAppId() {
  if (!fs.existsSync(CAP_CONFIG_PATH)) {
    return 'com.hisabkitab.app';
  }
  try {
    const parsed = JSON.parse(fs.readFileSync(CAP_CONFIG_PATH, 'utf8'));
    return String(parsed?.appId || '').trim() || 'com.hisabkitab.app';
  } catch {
    return 'com.hisabkitab.app';
  }
}

function buildOfflineSpeechPluginJava(packageName) {
  return `package ${packageName};

import android.Manifest;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.provider.Settings;
import android.speech.RecognitionListener;
import android.speech.RecognitionSupport;
import android.speech.RecognitionSupportCallback;
import android.speech.RecognizerIntent;
import android.speech.SpeechRecognizer;
import androidx.core.content.ContextCompat;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicBoolean;

@CapacitorPlugin(
    name = "OfflineSpeech",
    permissions = {
        @Permission(alias = "microphone", strings = { Manifest.permission.RECORD_AUDIO })
    }
)
public class OfflineSpeechPlugin extends Plugin {
    private static final long RETRY_RELEASE_DELAY_MS = 150L;
    private static final long BUSY_RETRY_DELAY_MS = 300L;
    private static final long READY_WATCHDOG_MS = 3500L;
    private static final long RMS_THROTTLE_MS = 140L;
    private static final long SUPPORT_CHECK_TIMEOUT_MS = 3000L;

    private SpeechRecognizer activeRecognizer = null;
    private boolean isCancelledByUser = false;
    private boolean hasCapturedPartial = false;
    private boolean didReceiveReady = false;
    private boolean emittedStarted = false;
    private boolean hasRetriedBusy = false;
    private int activeSessionId = 0;
    private int fallbackStage = 0; // 0 = onDevice(primary), 1 = standard+preferOffline(primary), 2 = standard+preferOffline(fallbackLang)
    private long lastRmsEmitTimeMs = 0L;
    private String primaryLanguage = "hi-IN";
    private String fallbackLanguage = "en-IN";
    private boolean currentPreferOffline = true;
    private final Handler mainHandler = new Handler(Looper.getMainLooper());
    private Runnable readyWatchdogRunnable = null;

    @Override
    protected void handleOnDestroy() {
        super.handleOnDestroy();
        runOnUi(() -> {
            isCancelledByUser = true;
            activeSessionId += 1;
            clearReadyWatchdog();
            destroyActiveRecognizer();
        });
    }

    private void runOnUi(Runnable task) {
        if (getActivity() != null) {
            getActivity().runOnUiThread(task);
        } else {
            mainHandler.post(task);
        }
    }

    private void clearReadyWatchdog() {
        if (readyWatchdogRunnable != null) {
            mainHandler.removeCallbacks(readyWatchdogRunnable);
            readyWatchdogRunnable = null;
        }
    }

    private void destroyActiveRecognizer() {
        clearReadyWatchdog();
        if (activeRecognizer != null) {
            try {
                activeRecognizer.cancel();
            } catch (Throwable ignored) {}
            try {
                activeRecognizer.destroy();
            } catch (Throwable ignored) {}
            activeRecognizer = null;
        }
    }

    private Intent buildRecognitionIntent(String targetLang, boolean preferOffline) {
        Intent intent = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH);
        intent.putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM);
        intent.putExtra(RecognizerIntent.EXTRA_LANGUAGE, targetLang);
        intent.putExtra(RecognizerIntent.EXTRA_LANGUAGE_PREFERENCE, targetLang);
        intent.putExtra(RecognizerIntent.EXTRA_CALLING_PACKAGE, getContext().getPackageName());
        intent.putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true);
        intent.putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 3);
        intent.putExtra(RecognizerIntent.EXTRA_SPEECH_INPUT_MINIMUM_LENGTH_MILLIS, 4500L);
        intent.putExtra(RecognizerIntent.EXTRA_SPEECH_INPUT_COMPLETE_SILENCE_LENGTH_MILLIS, 2800L);
        intent.putExtra(RecognizerIntent.EXTRA_SPEECH_INPUT_POSSIBLY_COMPLETE_SILENCE_LENGTH_MILLIS, 2200L);
        if (preferOffline) {
            intent.putExtra(RecognizerIntent.EXTRA_PREFER_OFFLINE, true);
        }
        return intent;
    }

    private String readableErrorReason(int code) {
        switch (code) {
            case SpeechRecognizer.ERROR_NETWORK_TIMEOUT:
                return "Network timeout";
            case SpeechRecognizer.ERROR_NETWORK:
                return "Network error";
            case SpeechRecognizer.ERROR_AUDIO:
                return "Audio recording error";
            case SpeechRecognizer.ERROR_SERVER:
                return "Server error";
            case SpeechRecognizer.ERROR_CLIENT:
                return "Client error";
            case SpeechRecognizer.ERROR_SPEECH_TIMEOUT:
                return "No speech input detected";
            case SpeechRecognizer.ERROR_NO_MATCH:
                return "No speech match found";
            case SpeechRecognizer.ERROR_RECOGNIZER_BUSY:
                return "Recognizer busy";
            case SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS:
                return "Microphone permission denied";
            case 12:
                return "Language not supported offline";
            case 13:
                return "Offline language pack unavailable";
            default:
                return "Speech recognition error (" + code + ")";
        }
    }

    private void emitState(String status) {
        JSObject obj = new JSObject();
        obj.put("status", status);
        notifyListeners("listeningState", obj);
    }

    private void emitStartedOnce(final int mySessionId) {
        if (mySessionId != activeSessionId || isCancelledByUser) return;
        didReceiveReady = true;
        clearReadyWatchdog();
        if (!emittedStarted) {
            emittedStarted = true;
            emitState("started");
        }
    }

    private void emitSpeechError(int code, String message) {
        JSObject obj = new JSObject();
        obj.put("code", code);
        obj.put("message", message);
        notifyListeners("speechError", obj);
    }

    private void emitMatchesEvent(String eventName, String best, ArrayList<String> allMatches) {
        JSObject payload = new JSObject();
        payload.put("text", best);
        JSArray arr = new JSArray();
        if (allMatches != null && !allMatches.isEmpty()) {
            for (String m : allMatches) {
                if (m != null && !m.trim().isEmpty()) {
                    arr.put(m.trim());
                }
            }
        } else if (!best.isEmpty()) {
            arr.put(best);
        }
        payload.put("matches", arr);
        notifyListeners(eventName, payload);
    }

    private void scheduleStageFallback(final int mySessionId, final int nextStage, final boolean useOnDevice, final String targetLang) {
        clearReadyWatchdog();
        destroyActiveRecognizer();
        mainHandler.postDelayed(() -> {
            if (mySessionId != activeSessionId || isCancelledByUser) {
                return;
            }
            fallbackStage = nextStage;
            startRecognizerStage(mySessionId, useOnDevice, targetLang);
        }, RETRY_RELEASE_DELAY_MS);
    }

    private void scheduleBusyRetry(final int mySessionId, final boolean useOnDevice, final String targetLang) {
        clearReadyWatchdog();
        destroyActiveRecognizer();
        mainHandler.postDelayed(() -> {
            if (mySessionId != activeSessionId || isCancelledByUser) {
                return;
            }
            startRecognizerStage(mySessionId, useOnDevice, targetLang);
        }, BUSY_RETRY_DELAY_MS);
    }

    private void scheduleReadyWatchdog(final int mySessionId, final boolean useOnDevice, final String targetLang) {
        clearReadyWatchdog();
        readyWatchdogRunnable = () -> {
            readyWatchdogRunnable = null;
            if (mySessionId != activeSessionId || isCancelledByUser || didReceiveReady) {
                return;
            }
            if (!hasRetriedBusy) {
                hasRetriedBusy = true;
                scheduleBusyRetry(mySessionId, useOnDevice, targetLang);
            } else {
                destroyActiveRecognizer();
                emitSpeechError(SpeechRecognizer.ERROR_RECOGNIZER_BUSY, "Microphone busy — please tap again");
                emitState("stopped");
            }
        };
        mainHandler.postDelayed(readyWatchdogRunnable, READY_WATCHDOG_MS);
    }

    private void handleStageFailure(
        final int mySessionId,
        final boolean useOnDevice,
        final String targetLang,
        final int errorCode,
        final String errorMessage
    ) {
        clearReadyWatchdog();
        if (mySessionId != activeSessionId || isCancelledByUser) {
            return;
        }

        // Single clean retry on ERROR_RECOGNIZER_BUSY (8) or ERROR_AUDIO (3) before emitting any error
        if (
            !hasRetriedBusy &&
            (errorCode == SpeechRecognizer.ERROR_RECOGNIZER_BUSY || errorCode == SpeechRecognizer.ERROR_AUDIO)
        ) {
            hasRetriedBusy = true;
            scheduleBusyRetry(mySessionId, useOnDevice, targetLang);
            return;
        }

        // Only advance fallback stages when zero partial words were captured and offline preference is active
        if (currentPreferOffline && !hasCapturedPartial) {
            boolean canAdvanceFromStage0 =
                errorCode == 12 ||
                errorCode == 13 ||
                errorCode == SpeechRecognizer.ERROR_CLIENT ||
                errorCode == SpeechRecognizer.ERROR_NETWORK ||
                errorCode == SpeechRecognizer.ERROR_NO_MATCH;

            if (fallbackStage == 0 && canAdvanceFromStage0) {
                // Stage 0 -> Stage 1: standard recognizer with EXTRA_PREFER_OFFLINE + primary language
                scheduleStageFallback(mySessionId, 1, false, primaryLanguage);
                return;
            }

            boolean canAdvanceFromStage1 =
                errorCode == 12 ||
                errorCode == 13 ||
                errorCode == SpeechRecognizer.ERROR_NO_MATCH;

            boolean hasDifferentFallbackLang =
                fallbackLanguage != null &&
                !fallbackLanguage.trim().isEmpty() &&
                !fallbackLanguage.equalsIgnoreCase(primaryLanguage);

            if (fallbackStage == 1 && canAdvanceFromStage1 && hasDifferentFallbackLang) {
                // Stage 1 -> Stage 2: standard recognizer with EXTRA_PREFER_OFFLINE + fallbackLanguage (en-IN)
                scheduleStageFallback(mySessionId, 2, false, fallbackLanguage);
                return;
            }
        }

        destroyActiveRecognizer();
        emitSpeechError(errorCode, errorMessage != null ? errorMessage : readableErrorReason(errorCode));
        emitState("stopped");
    }

    private void startRecognizerStage(final int mySessionId, final boolean useOnDevice, final String targetLang) {
        if (mySessionId != activeSessionId || isCancelledByUser) {
            return;
        }

        Context context = getContext();
        destroyActiveRecognizer();

        SpeechRecognizer recognizer;
        try {
            if (currentPreferOffline && useOnDevice && Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                recognizer = SpeechRecognizer.createOnDeviceSpeechRecognizer(context);
            } else {
                recognizer = SpeechRecognizer.createSpeechRecognizer(context);
            }
        } catch (Throwable t) {
            if (useOnDevice && fallbackStage == 0 && currentPreferOffline && !isCancelledByUser) {
                scheduleStageFallback(mySessionId, 1, false, primaryLanguage);
                return;
            }
            emitSpeechError(SpeechRecognizer.ERROR_CLIENT, "Could not create recognizer: " + t.getMessage());
            emitState("stopped");
            return;
        }

        activeRecognizer = recognizer;
        didReceiveReady = false;
        recognizer.setRecognitionListener(new RecognitionListener() {
            @Override
            public void onReadyForSpeech(Bundle params) {
                clearReadyWatchdog();
                if (mySessionId != activeSessionId || isCancelledByUser) return;
                emitStartedOnce(mySessionId);
            }

            @Override
            public void onBeginningOfSpeech() {
                clearReadyWatchdog();
                if (mySessionId != activeSessionId || isCancelledByUser) return;
                // Safety fallback if an OEM fires onBeginningOfSpeech before onReadyForSpeech
                emitStartedOnce(mySessionId);
            }

            @Override
            public void onRmsChanged(float rmsdB) {
                if (mySessionId != activeSessionId || isCancelledByUser) return;
                long now = System.currentTimeMillis();
                if (now - lastRmsEmitTimeMs < RMS_THROTTLE_MS) return;
                lastRmsEmitTimeMs = now;
                JSObject payload = new JSObject();
                payload.put("rms", rmsdB);
                notifyListeners("rmsLevel", payload);
            }

            @Override
            public void onBufferReceived(byte[] buffer) {}

            @Override
            public void onEndOfSpeech() {}

            @Override
            public void onError(int error) {
                clearReadyWatchdog();
                if (mySessionId != activeSessionId || isCancelledByUser) return;
                handleStageFailure(mySessionId, useOnDevice, targetLang, error, readableErrorReason(error));
            }

            @Override
            public void onResults(Bundle results) {
                clearReadyWatchdog();
                if (mySessionId != activeSessionId || isCancelledByUser) {
                    destroyActiveRecognizer();
                    return;
                }
                ArrayList<String> matches = results != null
                    ? results.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)
                    : null;
                String best = (matches != null && !matches.isEmpty() && matches.get(0) != null)
                    ? matches.get(0).trim()
                    : "";
                destroyActiveRecognizer();
                emitMatchesEvent("finalResults", best, matches);
                emitState("stopped");
            }

            @Override
            public void onPartialResults(Bundle partialResults) {
                clearReadyWatchdog();
                if (mySessionId != activeSessionId || isCancelledByUser) return;
                ArrayList<String> matches = partialResults != null
                    ? partialResults.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)
                    : null;
                String best = (matches != null && !matches.isEmpty() && matches.get(0) != null)
                    ? matches.get(0).trim()
                    : "";
                if (!best.isEmpty()) {
                    emitStartedOnce(mySessionId);
                    hasCapturedPartial = true;
                    emitMatchesEvent("partialResults", best, matches);
                }
            }

            @Override
            public void onEvent(int eventType, Bundle params) {}
        });

        Intent intent = buildRecognitionIntent(targetLang, currentPreferOffline);
        try {
            recognizer.startListening(intent);
            // Do NOT emit "started" here — wait strictly for hardware onReadyForSpeech
            scheduleReadyWatchdog(mySessionId, useOnDevice, targetLang);
        } catch (Throwable t) {
            clearReadyWatchdog();
            if (mySessionId != activeSessionId || isCancelledByUser) {
                destroyActiveRecognizer();
                return;
            }
            handleStageFailure(mySessionId, useOnDevice, targetLang, SpeechRecognizer.ERROR_CLIENT, "startListening failed: " + t.getMessage());
        }
    }

    @PluginMethod
    public void startListening(PluginCall call) {
        Context context = getContext();
        int perm = ContextCompat.checkSelfPermission(context, Manifest.permission.RECORD_AUDIO);
        if (perm != PackageManager.PERMISSION_GRANTED) {
            call.reject("PERMISSION_DENIED");
            return;
        }

        final String language = call.getString("language", "hi-IN");
        final String fbLang = call.getString("fallbackLanguage", "en-IN");
        final boolean preferOffline = call.getBoolean("preferOffline", true);

        runOnUi(() -> {
            clearReadyWatchdog();
            isCancelledByUser = false;
            hasCapturedPartial = false;
            didReceiveReady = false;
            emittedStarted = false;
            hasRetriedBusy = false;
            lastRmsEmitTimeMs = 0L;
            final int mySessionId = ++activeSessionId;

            primaryLanguage = (language != null && !language.trim().isEmpty()) ? language.trim() : "hi-IN";
            fallbackLanguage = (fbLang != null && !fbLang.trim().isEmpty()) ? fbLang.trim() : "en-IN";
            currentPreferOffline = preferOffline;

            boolean canTryOnDevice =
                preferOffline &&
                Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU &&
                SpeechRecognizer.isOnDeviceRecognitionAvailable(context);

            fallbackStage = canTryOnDevice ? 0 : 1;
            startRecognizerStage(mySessionId, canTryOnDevice, primaryLanguage);
            call.resolve();
        });
    }

    @PluginMethod
    public void stopListening(PluginCall call) {
        runOnUi(() -> {
            clearReadyWatchdog();
            if (activeRecognizer != null) {
                try {
                    activeRecognizer.stopListening();
                } catch (Throwable ignored) {}
            }
            call.resolve();
        });
    }

    @PluginMethod
    public void cancelListening(PluginCall call) {
        runOnUi(() -> {
            isCancelledByUser = true;
            activeSessionId += 1;
            clearReadyWatchdog();
            destroyActiveRecognizer();
            emitState("stopped");
            call.resolve();
        });
    }

    private boolean matchesLangPrefix(List<String> langs, String target) {
        if (langs == null || target == null) return false;
        String lowerTarget = target.toLowerCase(Locale.ROOT);
        for (String item : langs) {
            if (item == null) continue;
            String norm = item.trim().toLowerCase(Locale.ROOT).replace('_', '-');
            if (lowerTarget.equals("hi")) {
                if (norm.equals("hi") || norm.startsWith("hi-")) return true;
            } else if (lowerTarget.equals("en")) {
                if (norm.equals("en") || norm.startsWith("en-in") || norm.startsWith("en-us") || norm.startsWith("en-")) {
                    return true;
                }
            }
        }
        return false;
    }

    private JSArray toJSArray(List<String> list) {
        JSArray arr = new JSArray();
        if (list != null) {
            for (String s : list) {
                if (s != null) arr.put(s);
            }
        }
        return arr;
    }

    @PluginMethod
    public void checkOfflineSupport(PluginCall call) {
        final Context context = getContext();
        final boolean isApi33Plus = Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU;
        final boolean onDeviceAvailable = isApi33Plus && SpeechRecognizer.isOnDeviceRecognitionAvailable(context);

        if (!isApi33Plus || !onDeviceAvailable) {
            JSObject res = new JSObject();
            res.put("onDeviceAvailable", false);
            res.put("installedLanguages", new JSArray());
            res.put("supportedLanguages", new JSArray());
            res.put("hiInstalled", false);
            res.put("enInstalled", false);
            call.resolve(res);
            return;
        }

        final AtomicBoolean resolved = new AtomicBoolean(false);
        final ExecutorService executor = Executors.newSingleThreadExecutor();
        final SpeechRecognizer[] tempHolder = new SpeechRecognizer[1];

        final Runnable cleanupTempOnUi = () -> runOnUi(() -> {
            if (tempHolder[0] != null) {
                try {
                    tempHolder[0].destroy();
                } catch (Throwable ignored) {}
                tempHolder[0] = null;
            }
        });

        final Runnable timeoutWatchdog = () -> {
            if (resolved.compareAndSet(false, true)) {
                cleanupTempOnUi.run();
                executor.shutdown();
                JSObject res = new JSObject();
                res.put("onDeviceAvailable", true);
                res.put("installedLanguages", new JSArray());
                res.put("supportedLanguages", new JSArray());
                res.put("hiInstalled", false);
                res.put("enInstalled", false);
                call.resolve(res);
            }
        };

        mainHandler.postDelayed(timeoutWatchdog, SUPPORT_CHECK_TIMEOUT_MS);

        runOnUi(() -> {
            try {
                final SpeechRecognizer tempRecognizer = SpeechRecognizer.createOnDeviceSpeechRecognizer(context);
                tempHolder[0] = tempRecognizer;
                Intent intent = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH);
                intent.putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM);
                intent.putExtra(RecognizerIntent.EXTRA_CALLING_PACKAGE, context.getPackageName());

                tempRecognizer.checkRecognitionSupport(intent, executor, new RecognitionSupportCallback() {
                    @Override
                    public void onSupportResult(RecognitionSupport recognitionSupport) {
                        if (resolved.compareAndSet(false, true)) {
                            mainHandler.removeCallbacks(timeoutWatchdog);
                            List<String> installed = recognitionSupport != null
                                ? recognitionSupport.getInstalledOnDeviceLanguages()
                                : new ArrayList<>();
                            List<String> supported = recognitionSupport != null
                                ? recognitionSupport.getSupportedOnDeviceLanguages()
                                : new ArrayList<>();
                            cleanupTempOnUi.run();
                            executor.shutdown();

                            JSObject res = new JSObject();
                            res.put("onDeviceAvailable", true);
                            res.put("installedLanguages", toJSArray(installed));
                            res.put("supportedLanguages", toJSArray(supported));
                            res.put("hiInstalled", matchesLangPrefix(installed, "hi"));
                            res.put("enInstalled", matchesLangPrefix(installed, "en"));
                            call.resolve(res);
                        }
                    }

                    @Override
                    public void onError(int error) {
                        if (resolved.compareAndSet(false, true)) {
                            mainHandler.removeCallbacks(timeoutWatchdog);
                            cleanupTempOnUi.run();
                            executor.shutdown();

                            JSObject res = new JSObject();
                            res.put("onDeviceAvailable", true);
                            res.put("installedLanguages", new JSArray());
                            res.put("supportedLanguages", new JSArray());
                            res.put("hiInstalled", false);
                            res.put("enInstalled", false);
                            call.resolve(res);
                        }
                    }
                });
            } catch (Throwable ignored) {
                if (resolved.compareAndSet(false, true)) {
                    mainHandler.removeCallbacks(timeoutWatchdog);
                    cleanupTempOnUi.run();
                    executor.shutdown();

                    JSObject res = new JSObject();
                    res.put("onDeviceAvailable", false);
                    res.put("installedLanguages", new JSArray());
                    res.put("supportedLanguages", new JSArray());
                    res.put("hiInstalled", false);
                    res.put("enInstalled", false);
                    call.resolve(res);
                }
            }
        });
    }

    private void openSystemVoiceSettingsInternal() {
        Context context = getContext();
        String[] actions = new String[] {
            Settings.ACTION_VOICE_INPUT_SETTINGS,
            Settings.ACTION_INPUT_METHOD_SETTINGS,
            Settings.ACTION_SETTINGS
        };
        for (String action : actions) {
            try {
                Intent intent = new Intent(action);
                intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                context.startActivity(intent);
                return;
            } catch (Throwable ignored) {}
        }
    }

    @PluginMethod
    public void downloadOfflineModel(PluginCall call) {
        final String language = call.getString("language", "hi-IN");
        Context context = getContext();
        runOnUi(() -> {
            try {
                if (
                    Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU &&
                    SpeechRecognizer.isOnDeviceRecognitionAvailable(context)
                ) {
                    final SpeechRecognizer tempRecognizer = SpeechRecognizer.createOnDeviceSpeechRecognizer(context);
                    Intent intent = buildRecognitionIntent(
                        (language != null && !language.trim().isEmpty()) ? language.trim() : "hi-IN",
                        true
                    );
                    tempRecognizer.triggerModelDownload(intent);
                    mainHandler.postDelayed(() -> runOnUi(() -> {
                        try {
                            tempRecognizer.destroy();
                        } catch (Throwable ignored) {}
                    }), 4000);

                    JSObject res = new JSObject();
                    res.put("triggered", true);
                    call.resolve(res);
                    return;
                }
            } catch (Throwable ignored) {}

            openSystemVoiceSettingsInternal();
            JSObject res = new JSObject();
            res.put("triggered", false);
            res.put("openedSettings", true);
            call.resolve(res);
        });
    }

    @PluginMethod
    public void openVoiceSettings(PluginCall call) {
        runOnUi(() -> {
            openSystemVoiceSettingsInternal();
            call.resolve();
        });
    }
}
`;
}

function patchMainActivity(mainActivityPath) {
  let content = fs.readFileSync(mainActivityPath, 'utf8');
  if (content.includes('registerPlugin(OfflineSpeechPlugin.class)')) {
    return false;
  }

  // Case 1: MainActivity already overrides onCreate(Bundle savedInstanceState) (e.g. from patch-android-mlkit.mjs)
  const superOnCreateRegex = /super\.onCreate\s*\(\s*savedInstanceState\s*\)\s*;/;
  if (superOnCreateRegex.test(content)) {
    content = content.replace(
      superOnCreateRegex,
      'registerPlugin(OfflineSpeechPlugin.class);\n        super.onCreate(savedInstanceState);'
    );
    fs.writeFileSync(mainActivityPath, content, 'utf8');
    return true;
  }

  // Case 2: Default empty Capacitor MainActivity extends BridgeActivity {}
  if (!/import\s+android\.os\.Bundle\s*;/.test(content)) {
    content = content.replace(
      /(package\s+[^;]+;\s*)/,
      '$1\nimport android.os.Bundle;\n'
    );
  }

  const classOpenRegex = /(public\s+class\s+MainActivity\s+extends\s+BridgeActivity\s*\{)/;
  if (!classOpenRegex.test(content)) {
    fail(`Unsupported MainActivity.java structure at ${mainActivityPath}`);
  }

  const onCreateSnippet = `
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(OfflineSpeechPlugin.class);
        super.onCreate(savedInstanceState);
    }
`;
  content = content.replace(classOpenRegex, `$1${onCreateSnippet}`);
  fs.writeFileSync(mainActivityPath, content, 'utf8');
  return true;
}

const appId = readAppId();
const appIdPath = path.join(JAVA_ROOT, ...appId.split('.'), 'MainActivity.java');
const mainActivityPath =
  findMainActivityRecursive(JAVA_ROOT) || (fs.existsSync(appIdPath) ? appIdPath : null);

if (!mainActivityPath) {
  fail(`MainActivity.java not found under ${JAVA_ROOT} (appId: ${appId})`);
}

const mainActivitySrc = fs.readFileSync(mainActivityPath, 'utf8');
const pkgMatch = mainActivitySrc.match(/^\s*package\s+([a-zA-Z0-9_.]+)\s*;/m);
const packageName = pkgMatch?.[1] || appId;

const changes = [];
const pluginPath = path.join(path.dirname(mainActivityPath), 'OfflineSpeechPlugin.java');
const pluginSource = buildOfflineSpeechPluginJava(packageName);
if (!fs.existsSync(pluginPath) || fs.readFileSync(pluginPath, 'utf8') !== pluginSource) {
  fs.writeFileSync(pluginPath, pluginSource, 'utf8');
  changes.push(`Wrote ${pluginPath} (package ${packageName})`);
}

if (patchMainActivity(mainActivityPath)) {
  changes.push(`Registered OfflineSpeechPlugin in ${mainActivityPath}`);
}

if (changes.length > 0) {
  console.log(`[patch-android-offline-speech] Applied patches:\n  - ${changes.join('\n  - ')}`);
} else {
  console.log(`[patch-android-offline-speech] Verified: OfflineSpeechPlugin.java and MainActivity registration already present.`);
}
