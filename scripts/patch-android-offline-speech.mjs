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
import android.speech.RecognizerIntent;
import android.speech.SpeechRecognizer;
import androidx.core.content.ContextCompat;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import java.util.ArrayList;

@CapacitorPlugin(
    name = "OfflineSpeech",
    permissions = {
        @Permission(alias = "microphone", strings = { Manifest.permission.RECORD_AUDIO })
    }
)
public class OfflineSpeechPlugin extends Plugin {
    private SpeechRecognizer activeRecognizer = null;
    private boolean isCancelledByUser = false;
    private boolean hasRetriedFallback = false;
    private boolean usingOnDeviceRecognizer = false;
    private String currentLanguage = "hi-IN";
    private boolean currentPreferOffline = true;
    private final Handler mainHandler = new Handler(Looper.getMainLooper());

    @Override
    protected void handleOnDestroy() {
        super.handleOnDestroy();
        runOnUi(() -> {
            isCancelledByUser = true;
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

    private void destroyActiveRecognizer() {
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

    private Intent buildRecognitionIntent(String language, boolean preferOffline) {
        Intent intent = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH);
        intent.putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM);
        intent.putExtra(RecognizerIntent.EXTRA_LANGUAGE, language);
        intent.putExtra(RecognizerIntent.EXTRA_LANGUAGE_PREFERENCE, language);
        intent.putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true);
        intent.putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 3);
        intent.putExtra(RecognizerIntent.EXTRA_CALLING_PACKAGE, getContext().getPackageName());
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

    private void emitSpeechError(int code, String message) {
        JSObject obj = new JSObject();
        obj.put("code", code);
        obj.put("message", message);
        notifyListeners("speechError", obj);
    }

    private void startRecognizerInternal(boolean useOnDevice) {
        Context context = getContext();
        destroyActiveRecognizer();
        usingOnDeviceRecognizer = useOnDevice;

        SpeechRecognizer recognizer;
        try {
            if (useOnDevice && Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                recognizer = SpeechRecognizer.createOnDeviceSpeechRecognizer(context);
            } else {
                recognizer = SpeechRecognizer.createSpeechRecognizer(context);
            }
        } catch (Throwable t) {
            if (useOnDevice && !hasRetriedFallback && currentPreferOffline && !isCancelledByUser) {
                hasRetriedFallback = true;
                startRecognizerInternal(false);
                return;
            }
            emitSpeechError(SpeechRecognizer.ERROR_CLIENT, "Could not create recognizer: " + t.getMessage());
            emitState("stopped");
            return;
        }

        activeRecognizer = recognizer;
        recognizer.setRecognitionListener(new RecognitionListener() {
            @Override
            public void onReadyForSpeech(Bundle params) {
                if (isCancelledByUser) return;
                emitState("started");
            }

            @Override
            public void onBeginningOfSpeech() {}

            @Override
            public void onRmsChanged(float rmsdB) {}

            @Override
            public void onBufferReceived(byte[] buffer) {}

            @Override
            public void onEndOfSpeech() {}

            @Override
            public void onError(int error) {
                if (isCancelledByUser) {
                    return;
                }

                // Cancel-safe single fallback retry from On-Device to standard recognizer with EXTRA_PREFER_OFFLINE
                boolean retryableOfflineError =
                    error == 12 ||
                    error == 13 ||
                    error == SpeechRecognizer.ERROR_CLIENT ||
                    error == SpeechRecognizer.ERROR_NETWORK;

                if (!hasRetriedFallback && currentPreferOffline && usingOnDeviceRecognizer && retryableOfflineError) {
                    hasRetriedFallback = true;
                    destroyActiveRecognizer();
                    startRecognizerInternal(false);
                    return;
                }

                destroyActiveRecognizer();
                emitSpeechError(error, readableErrorReason(error));
                emitState("stopped");
            }

            @Override
            public void onResults(Bundle results) {
                if (isCancelledByUser) {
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
                JSObject payload = new JSObject();
                payload.put("text", best);
                notifyListeners("finalResults", payload);
                emitState("stopped");
            }

            @Override
            public void onPartialResults(Bundle partialResults) {
                if (isCancelledByUser) return;
                ArrayList<String> matches = partialResults != null
                    ? partialResults.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)
                    : null;
                String best = (matches != null && !matches.isEmpty() && matches.get(0) != null)
                    ? matches.get(0).trim()
                    : "";
                if (!best.isEmpty()) {
                    JSObject payload = new JSObject();
                    payload.put("text", best);
                    notifyListeners("partialResults", payload);
                }
            }

            @Override
            public void onEvent(int eventType, Bundle params) {}
        });

        Intent intent = buildRecognitionIntent(currentLanguage, currentPreferOffline);
        try {
            recognizer.startListening(intent);
        } catch (Throwable t) {
            if (useOnDevice && !hasRetriedFallback && currentPreferOffline && !isCancelledByUser) {
                hasRetriedFallback = true;
                destroyActiveRecognizer();
                startRecognizerInternal(false);
                return;
            }
            destroyActiveRecognizer();
            emitSpeechError(SpeechRecognizer.ERROR_CLIENT, "startListening failed: " + t.getMessage());
            emitState("stopped");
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
        final boolean preferOffline = call.getBoolean("preferOffline", true);

        runOnUi(() -> {
            isCancelledByUser = false;
            hasRetriedFallback = false;
            currentLanguage = (language != null && !language.trim().isEmpty()) ? language.trim() : "hi-IN";
            currentPreferOffline = preferOffline;

            boolean canTryOnDevice =
                preferOffline &&
                Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU &&
                SpeechRecognizer.isOnDeviceRecognitionAvailable(context);

            startRecognizerInternal(canTryOnDevice);
            call.resolve();
        });
    }

    @PluginMethod
    public void stopListening(PluginCall call) {
        runOnUi(() -> {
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
            destroyActiveRecognizer();
            emitState("stopped");
            call.resolve();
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
                    mainHandler.postDelayed(() -> {
                        try {
                            tempRecognizer.destroy();
                        } catch (Throwable ignored) {}
                    }, 4000);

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
