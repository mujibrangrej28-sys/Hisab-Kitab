import fs from 'node:fs';
import path from 'node:path';

const PROJECT_ROOT = process.cwd();
const CAP_CONFIG_PATH = path.resolve(
  process.env.CAPACITOR_CONFIG_PATH || path.join(PROJECT_ROOT, 'capacitor.config.json')
);
const ANDROID_APP_DIR = path.resolve(
  process.env.ANDROID_APP_DIR || path.join(PROJECT_ROOT, 'android/app')
);
const BUILD_GRADLE_PATH = path.join(ANDROID_APP_DIR, 'build.gradle');
const JAVA_ROOT = path.join(ANDROID_APP_DIR, 'src/main/java');

const MLKIT_DEPS = [
  "implementation 'com.google.mlkit:text-recognition:16.0.1'",
  "implementation 'com.google.mlkit:text-recognition-devanagari:16.0.1'",
];

function fail(msg) {
  console.error(`[patch-android-mlkit] ERROR: ${msg}`);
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
    fail(`capacitor.config.json not found at ${CAP_CONFIG_PATH}`);
  }
  const parsed = JSON.parse(fs.readFileSync(CAP_CONFIG_PATH, 'utf8'));
  const appId = String(parsed?.appId || '').trim();
  if (!appId) {
    fail(`appId missing in ${CAP_CONFIG_PATH}`);
  }
  return appId;
}

function patchBuildGradle(gradlePath) {
  if (!fs.existsSync(gradlePath)) {
    fail(`build.gradle not found at ${gradlePath}`);
  }

  let content = fs.readFileSync(gradlePath, 'utf8');
  const changes = [];

  const missingDeps = MLKIT_DEPS.filter((dep) => {
    const artifact = dep.match(/'([^']+)'/)?.[1] || dep;
    return !content.includes(artifact);
  });

  if (missingDeps.length === 0) {
    return changes;
  }

  // Locate the top-level `dependencies { ... }` block using brace depth matching
  const depsMatch = content.match(/^dependencies\s*\{/m);
  if (!depsMatch || typeof depsMatch.index !== 'number') {
    fail(`Could not locate top-level dependencies { } block in ${gradlePath}`);
  }

  const openBraceIdx = content.indexOf('{', depsMatch.index);
  let depth = 0;
  let closeBraceIdx = -1;
  for (let i = openBraceIdx; i < content.length; i++) {
    const ch = content[i];
    if (ch === '{') depth++;
    else if (ch === '}') {
      depth--;
      if (depth === 0) {
        closeBraceIdx = i;
        break;
      }
    }
  }

  if (closeBraceIdx === -1) {
    fail(`Unbalanced dependencies { } block in ${gradlePath}`);
  }

  const insertion = missingDeps.map((d) => `    ${d}`).join('\n') + '\n';
  const before = content.slice(0, closeBraceIdx);
  const after = content.slice(closeBraceIdx);
  const prefixNewline = before.endsWith('\n') ? '' : '\n';

  content = `${before}${prefixNewline}${insertion}${after}`;
  fs.writeFileSync(gradlePath, content, 'utf8');
  changes.push(`Added ML Kit deps: ${missingDeps.join(', ')}`);
  return changes;
}

function buildOfflineBillOcrPluginJava(packageName) {
  return `package ${packageName};

import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.util.Base64;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.google.mlkit.vision.common.InputImage;
import com.google.mlkit.vision.text.Text;
import com.google.mlkit.vision.text.TextRecognition;
import com.google.mlkit.vision.text.TextRecognizer;
import com.google.mlkit.vision.text.devanagari.DevanagariTextRecognizerOptions;
import com.google.mlkit.vision.text.latin.TextRecognizerOptions;
import java.util.concurrent.atomic.AtomicBoolean;

@CapacitorPlugin(name = "OfflineBillOcr")
public class OfflineBillOcrPlugin extends Plugin {
    private static final int MAX_DIMENSION_PX = 1600;

    @PluginMethod
    public void recognizeText(PluginCall call) {
        String rawBase64 = call.getString("base64Image", "");
        if (rawBase64 == null || rawBase64.trim().isEmpty()) {
            call.reject("base64Image is required");
            return;
        }

        String cleanBase64 = rawBase64.trim();
        int commaIdx = cleanBase64.indexOf(',');
        if (cleanBase64.startsWith("data:") && commaIdx >= 0) {
            cleanBase64 = cleanBase64.substring(commaIdx + 1);
        }

        final byte[] imageBytes;
        try {
            imageBytes = Base64.decode(cleanBase64, Base64.DEFAULT);
        } catch (IllegalArgumentException e) {
            call.reject("Invalid base64 image data: " + e.getMessage());
            return;
        }

        Bitmap decodedBitmap = null;
        try {
            BitmapFactory.Options boundsOpts = new BitmapFactory.Options();
            boundsOpts.inJustDecodeBounds = true;
            BitmapFactory.decodeByteArray(imageBytes, 0, imageBytes.length, boundsOpts);

            if (boundsOpts.outWidth <= 0 || boundsOpts.outHeight <= 0) {
                call.reject("Could not read image dimensions");
                return;
            }

            BitmapFactory.Options decodeOpts = new BitmapFactory.Options();
            decodeOpts.inSampleSize = calculateInSampleSize(
                boundsOpts.outWidth,
                boundsOpts.outHeight,
                MAX_DIMENSION_PX
            );
            decodeOpts.inPreferredConfig = Bitmap.Config.ARGB_8888;
            decodedBitmap = BitmapFactory.decodeByteArray(imageBytes, 0, imageBytes.length, decodeOpts);
        } catch (OutOfMemoryError oom) {
            call.reject("Image is too large to decode on device");
            return;
        } catch (Exception e) {
            call.reject("Failed to decode image: " + e.getMessage());
            return;
        }

        if (decodedBitmap == null) {
            call.reject("Failed to decode bitmap from image data");
            return;
        }

        final Bitmap bitmap = decodedBitmap;
        final AtomicBoolean recycled = new AtomicBoolean(false);
        final Runnable safeRecycle = () -> {
            if (recycled.compareAndSet(false, true) && !bitmap.isRecycled()) {
                bitmap.recycle();
            }
        };

        final InputImage inputImage = InputImage.fromBitmap(bitmap, 0);
        final TextRecognizer devanagariRecognizer = TextRecognition.getClient(
            new DevanagariTextRecognizerOptions.Builder().build()
        );

        devanagariRecognizer
            .process(inputImage)
            .addOnSuccessListener(devResult -> {
                String devText = devResult != null && devResult.getText() != null
                    ? devResult.getText().trim()
                    : "";
                if (!devText.isEmpty()) {
                    JSObject payload = buildResultPayload(devResult);
                    safeRecycle.run();
                    devanagariRecognizer.close();
                    call.resolve(payload);
                    return;
                }

                // Fallback to Latin recognizer when Devanagari model returns empty text
                final TextRecognizer latinRecognizer = TextRecognition.getClient(
                    TextRecognizerOptions.DEFAULT_OPTIONS
                );
                latinRecognizer
                    .process(inputImage)
                    .addOnSuccessListener(latinResult -> {
                        JSObject payload = buildResultPayload(latinResult);
                        call.resolve(payload);
                    })
                    .addOnFailureListener(e -> {
                        call.reject("Offline OCR failed (Latin): " + e.getMessage());
                    })
                    .addOnCompleteListener(task -> {
                        safeRecycle.run();
                        devanagariRecognizer.close();
                        latinRecognizer.close();
                    });
            })
            .addOnFailureListener(e -> {
                safeRecycle.run();
                devanagariRecognizer.close();
                call.reject("Offline OCR failed (Devanagari): " + e.getMessage());
            });
    }

    private int calculateInSampleSize(int width, int height, int maxDimension) {
        int inSampleSize = 1;
        int longest = Math.max(width, height);
        while ((longest / inSampleSize) > maxDimension) {
            inSampleSize *= 2;
        }
        return inSampleSize;
    }

    private JSObject buildResultPayload(Text visionText) {
        JSObject ret = new JSObject();
        JSArray blocksArray = new JSArray();
        String fullText = visionText != null && visionText.getText() != null
            ? visionText.getText()
            : "";

        if (visionText != null) {
            for (Text.TextBlock block : visionText.getTextBlocks()) {
                JSObject blockObj = new JSObject();
                blockObj.put("text", block.getText());
                JSArray linesArray = new JSArray();
                for (Text.Line line : block.getLines()) {
                    linesArray.put(line.getText());
                }
                blockObj.put("lines", linesArray);
                blocksArray.put(blockObj);
            }
        }

        ret.put("text", fullText);
        ret.put("blocks", blocksArray);
        return ret;
    }
}
`;
}

function patchMainActivity(mainActivityPath) {
  let content = fs.readFileSync(mainActivityPath, 'utf8');
  if (content.includes('registerPlugin(OfflineBillOcrPlugin.class)')) {
    return false;
  }

  // Case 1: MainActivity already overrides onCreate(...)
  const superOnCreateRegex = /super\.onCreate\s*\(\s*savedInstanceState\s*\)\s*;/;
  if (superOnCreateRegex.test(content)) {
    content = content.replace(
      superOnCreateRegex,
      'registerPlugin(OfflineBillOcrPlugin.class);\n        super.onCreate(savedInstanceState);'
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
        registerPlugin(OfflineBillOcrPlugin.class);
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
changes.push(...patchBuildGradle(BUILD_GRADLE_PATH));

const pluginPath = path.join(path.dirname(mainActivityPath), 'OfflineBillOcrPlugin.java');
const pluginSource = buildOfflineBillOcrPluginJava(packageName);
if (!fs.existsSync(pluginPath) || fs.readFileSync(pluginPath, 'utf8') !== pluginSource) {
  fs.writeFileSync(pluginPath, pluginSource, 'utf8');
  changes.push(`Wrote ${pluginPath} (package ${packageName})`);
}

if (patchMainActivity(mainActivityPath)) {
  changes.push(`Registered OfflineBillOcrPlugin in ${mainActivityPath}`);
}

if (changes.length > 0) {
  console.log(`[patch-android-mlkit] Applied patches:\n  - ${changes.join('\n  - ')}`);
} else {
  console.log(`[patch-android-mlkit] Verified: ML Kit dependencies, OfflineBillOcrPlugin.java, and MainActivity registration already present.`);
}
