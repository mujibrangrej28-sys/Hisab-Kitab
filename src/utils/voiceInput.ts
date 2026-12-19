import { Capacitor } from '@capacitor/core';
import { SpeechRecognition } from '@capacitor-community/speech-recognition';

export interface NativeSpeechRecognitionPlugin {
  available(): Promise<{ available: boolean }>;
  checkPermissions?(): Promise<{ speechRecognition: string }>;
  requestPermissions(): Promise<{ speechRecognition: string }>;
  start(options: {
    language?: string;
    maxResults?: number;
    prompt?: string;
    partialResults?: boolean;
    popup?: boolean;
  }): Promise<{ matches?: string[] } | void>;
  stop(): Promise<void>;
  addListener(
    eventName: 'partialResults' | 'listeningState',
    listenerFunc: (data: any) => void
  ): Promise<{ remove: () => Promise<void> }>;
  removeAllListeners?(): Promise<void>;
}

export interface VoiceListenOptions {
  language?: string;
  onStarting?: () => void;
  onStart?: () => void;
  onPartialResult?: (partialTranscript: string) => void;
  onResult: (transcript: string) => void;
  onError?: (err: string) => void;
  onFallbackToKeyboard?: () => void;
  onEnd?: () => void;
  preStopAudio?: () => Promise<void>;
  preStartDelayMs?: number;
  retryDelayMs?: number;
  inactivityTimeoutMs?: number;
  maxDurationMs?: number;
}

const DEFAULT_PRE_START_DELAY_MS = 200;
const DEFAULT_RETRY_DELAY_MS = 250;
const DEFAULT_INACTIVITY_TIMEOUT_MS = 8000;
const DEFAULT_MAX_DURATION_MS = 20000;

let testNativePlatformOverride: boolean | null = null;
let testNativePluginOverride: NativeSpeechRecognitionPlugin | null = null;
let activeSessionToken = 0;
let isStartingNativeLock = false;

const CLEANUP_TIMEOUT_MS = 500;
const MIC_PERMISSION_DENIED_MSG =
  'माइक की अनुमति बंद है — Settings > Apps > Hisab Kitab > Permissions में Microphone Allow करें';
const STAGE2_POPUP_PROMPT = 'बोलिए... (जैसे: 2 किलो आलू 60 रुपये)';
export const OFFLINE_VOICE_PACK_GUIDANCE_HI =
  "ऑफलाइन माइक के लिए फोन के Google App → Settings → Voice → Offline speech recognition में 'Hindi (भारत)' और 'English (India)' डाउनलोड करें (या नीचे टाइप करें)।";
export const OFFLINE_VOICE_PACK_GUIDANCE_EN =
  "For offline voice, download 'Hindi (India)' & 'English (India)' in Google App → Settings → Voice → Offline speech recognition (or type below).";

export function isOfflineSpeechErrorMessage(rawMessage: string): boolean {
  const m = String(rawMessage || '').toLowerCase();
  return /(network|timeout|client|error\s*code\s*[:=]?\s*[1257]|code\s*[1257]\b|offline|unavailable|service|no\s*match|failed|speech\s*dialog|not\s*recognized)/i.test(
    m
  );
}

export function formatOfflineVoiceError(rawMessage: string, language = 'hi-IN'): string {
  const isOffline =
    typeof navigator !== 'undefined' && navigator.onLine === false;
  if (isOffline && isOfflineSpeechErrorMessage(rawMessage)) {
    return language.toLowerCase().startsWith('en')
      ? OFFLINE_VOICE_PACK_GUIDANCE_EN
      : OFFLINE_VOICE_PACK_GUIDANCE_HI;
  }
  return rawMessage;
}

function delay(ms: number): Promise<void> {
  if (ms <= 0) return Promise.resolve();
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function withTimeout<T>(promise: Promise<T>, timeoutMs = CLEANUP_TIMEOUT_MS): Promise<void> {
  return Promise.race([
    promise.then(() => undefined, () => undefined),
    new Promise<void>((resolve) => setTimeout(resolve, timeoutMs)),
  ]);
}

function extractErrorMessage(err: unknown, fallback: string): string {
  if (err instanceof Error && err.message.trim()) return err.message.trim();
  if (typeof err === 'string' && err.trim()) return err.trim();
  if (err && typeof err === 'object' && 'message' in err) {
    const msg = String((err as { message?: unknown }).message || '').trim();
    if (msg) return msg;
  }
  return fallback;
}

function isNativePlatformActive(): boolean {
  if (testNativePlatformOverride !== null) {
    return testNativePlatformOverride;
  }
  try {
    return (
      typeof Capacitor !== 'undefined' &&
      typeof Capacitor.isNativePlatform === 'function' &&
      Capacitor.isNativePlatform()
    );
  } catch {
    return false;
  }
}

function getNativeSpeechPlugin(): NativeSpeechRecognitionPlugin {
  return (
    testNativePluginOverride ||
    (SpeechRecognition as unknown as NativeSpeechRecognitionPlugin)
  );
}

export function setVoiceInputOverridesForTest(overrides: {
  isNative?: boolean | null;
  nativePlugin?: NativeSpeechRecognitionPlugin | null;
}): void {
  if (overrides.isNative !== undefined) {
    testNativePlatformOverride = overrides.isNative;
  }
  if (overrides.nativePlugin !== undefined) {
    testNativePluginOverride = overrides.nativePlugin;
  }
}

export function resetVoiceInputForTest(): void {
  testNativePlatformOverride = null;
  testNativePluginOverride = null;
  isStartingNativeLock = false;
  activeSessionToken += 1;
}

/**
 * Bulletproof 2-Stage Native Voice Recognition Controller (Android 11–16 & Web):
 * - Native Android (`@capacitor-community/speech-recognition`):
 *   1. Immediately signals `onStarting` for instant tap feedback.
 *   2. Checks permissions via `checkPermissions()` -> `requestPermissions()` inside `try/catch`;
 *      reports exact Settings path if denied.
 *   3. Checks `available()` for diagnostics ONLY — NEVER hard-aborts on OEM false negatives.
 *   4. Guards ALL pre-start cleanup calls (`preStopAudio`, `stop`, `removeAllListeners`) with a
 *      500ms timeout so hanging native bridges can NEVER freeze the mic button.
 *   5. Stage 1 (Silent In-App): `popup: false, partialResults: true, maxResults: 3`.
 *   6. Stage 2 (Auto Native Dialog Fallback): if Stage 1 throws ANY error, waits 250ms, stops
 *      stale recognizer, and retries with `popup: true, partialResults: false`, submitting
 *      `result.matches[0]` cleanly.
 *   7. If BOTH stages fail, surfaces the exact native error message via `onError`.
 */
export async function startVoiceRecognition(options: VoiceListenOptions): Promise<() => void> {
  const {
    language = 'hi-IN',
    onStarting,
    onStart,
    onPartialResult,
    onResult,
    onError,
    onFallbackToKeyboard,
    onEnd,
    preStopAudio,
    preStartDelayMs = DEFAULT_PRE_START_DELAY_MS,
    retryDelayMs = DEFAULT_RETRY_DELAY_MS,
    inactivityTimeoutMs = DEFAULT_INACTIVITY_TIMEOUT_MS,
    maxDurationMs = DEFAULT_MAX_DURATION_MS,
  } = options;

  if (isNativePlatformActive()) {
    if (isStartingNativeLock) {
      return () => {};
    }
    isStartingNativeLock = true;
    const sessionToken = ++activeSessionToken;
    const plugin = getNativeSpeechPlugin();

    let latestTranscript = '';
    let startedEmitted = false;
    let submitted = false;
    let finalized = false;
    let stopFallbackTimer: ReturnType<typeof setTimeout> | null = null;
    let inactivityTimer: ReturnType<typeof setTimeout> | null = null;
    let maxDurationTimer: ReturnType<typeof setTimeout> | null = null;
    const listenerHandles: Array<{ remove: () => Promise<void> }> = [];

    const clearTimers = () => {
      if (stopFallbackTimer) {
        clearTimeout(stopFallbackTimer);
        stopFallbackTimer = null;
      }
      if (inactivityTimer) {
        clearTimeout(inactivityTimer);
        inactivityTimer = null;
      }
      if (maxDurationTimer) {
        clearTimeout(maxDurationTimer);
        maxDurationTimer = null;
      }
    };

    const cleanupListeners = () => {
      clearTimers();
      while (listenerHandles.length > 0) {
        const handle = listenerHandles.pop();
        try {
          void handle?.remove?.().catch(() => {});
        } catch {
          // ignore cleanup failures
        }
      }
      try {
        void plugin.removeAllListeners?.().catch(() => {});
      } catch {
        // ignore cleanup failures
      }
    };

    const finalize = (rawText?: string) => {
      if (finalized) return;
      finalized = true;
      isStartingNativeLock = false;
      cleanupListeners();

      const clean = (rawText ?? latestTranscript).trim();
      if (clean && !submitted) {
        submitted = true;
        onPartialResult?.(clean);
        onResult(clean);
      }
      onEnd?.();
    };

    const stopAndFinalize = () => {
      if (finalized) return;
      try {
        void plugin.stop().catch(() => {});
      } catch {
        // ignore
      }
      if (stopFallbackTimer) clearTimeout(stopFallbackTimer);
      stopFallbackTimer = setTimeout(() => {
        finalize(latestTranscript);
      }, 220);
    };

    const resetInactivityWatchdog = () => {
      if (finalized) return;
      if (inactivityTimer) clearTimeout(inactivityTimer);
      inactivityTimer = setTimeout(() => {
        if (!finalized) {
          stopAndFinalize();
        }
      }, inactivityTimeoutMs);
    };

    const emitStartedOnce = () => {
      if (finalized || startedEmitted) return;
      startedEmitted = true;
      onStart?.();
      resetInactivityWatchdog();
      if (!maxDurationTimer) {
        maxDurationTimer = setTimeout(() => {
          if (!finalized) {
            stopAndFinalize();
          }
        }, maxDurationMs);
      }
    };

    const isStale = () => sessionToken !== activeSessionToken || finalized;

    try {
      // Immediate feedback on tap before awaiting permissions/cleanup
      onStarting?.();

      // 1. Safe permission check -> request only if not already granted
      let granted = false;
      if (typeof plugin.checkPermissions === 'function') {
        try {
          const checked = await plugin.checkPermissions();
          granted = checked?.speechRecognition === 'granted';
        } catch (permCheckErr) {
          console.warn('[voiceInput] checkPermissions failed:', permCheckErr);
        }
      }
      if (!granted) {
        try {
          const permStatus = await plugin.requestPermissions();
          granted = permStatus?.speechRecognition === 'granted';
        } catch (permReqErr) {
          const msg = extractErrorMessage(permReqErr, MIC_PERMISSION_DENIED_MSG);
          finalized = true;
          onError?.(`${MIC_PERMISSION_DENIED_MSG} (${msg})`);
          onFallbackToKeyboard?.();
          onEnd?.();
          return () => {};
        }
      }
      if (isStale()) {
        return () => {};
      }
      if (!granted) {
        finalized = true;
        onError?.(MIC_PERMISSION_DENIED_MSG);
        onFallbackToKeyboard?.();
        onEnd?.();
        return () => {};
      }

      // 2. Diagnostic availability check ONLY (NEVER hard-abort on OEM false negatives)
      try {
        const avail = await plugin.available();
        if (!avail?.available) {
          console.warn('[voiceInput] SpeechRecognition.available() returned false; attempting start anyway.');
        }
      } catch (availErr) {
        console.warn('[voiceInput] SpeechRecognition.available() threw:', availErr);
      }
      if (isStale()) {
        return () => {};
      }

      // 3. Timeout-guarded cleanup so hanging TTS/recognizer stop promises NEVER freeze the mic
      if (preStopAudio) {
        await withTimeout(Promise.resolve().then(() => preStopAudio()), CLEANUP_TIMEOUT_MS);
      }
      await withTimeout(Promise.resolve().then(() => plugin.stop()), CLEANUP_TIMEOUT_MS);
      await delay(preStartDelayMs);
      if (isStale()) {
        return () => {};
      }

      // 4. Remove old listeners safely (500ms timeout guard) before registering fresh listeners
      if (typeof plugin.removeAllListeners === 'function') {
        await withTimeout(Promise.resolve().then(() => plugin.removeAllListeners!()), CLEANUP_TIMEOUT_MS);
      }

      const partialHandle = await plugin.addListener(
        'partialResults',
        (data: { matches?: string[] }) => {
          const partial = data?.matches?.[0]?.trim() || '';
          if (partial && !finalized) {
            latestTranscript = partial;
            onPartialResult?.(partial);
            resetInactivityWatchdog();
          }
        }
      );
      listenerHandles.push(partialHandle);

      let isRetrying = false;
      const stateHandle = await plugin.addListener(
        'listeningState',
        (data: { status?: 'started' | 'stopped' }) => {
          if (data?.status === 'started') {
            emitStartedOnce();
          } else if (data?.status === 'stopped') {
            if (isRetrying) return;
            finalize(latestTranscript);
          }
        }
      );
      listenerHandles.push(stateHandle);

      // 5. 2-Stage Native Start Strategy
      let startRes: { matches?: string[] } | void;
      let usedPopupFallback = false;
      let stage1Error: unknown = null;

      try {
        // Stage 1: Preferred silent in-app mode
        startRes = await plugin.start({
          language,
          maxResults: 3,
          partialResults: true,
          popup: false,
        });
      } catch (err1) {
        stage1Error = err1;
        console.warn('[voiceInput] Stage 1 (popup:false) failed, falling back to Stage 2 (popup:true):', err1);

        // Stage 2: Automatic native dialog fallback (ignore synthetic stopped event from cleanup stop)
        isRetrying = true;
        await withTimeout(Promise.resolve().then(() => plugin.stop()), CLEANUP_TIMEOUT_MS);
        await delay(retryDelayMs);
        isRetrying = false;

        if (isStale()) {
          cleanupListeners();
          return () => {};
        }

        try {
          usedPopupFallback = true;
          startRes = await plugin.start({
            language,
            maxResults: 3,
            partialResults: false,
            popup: true,
            prompt: STAGE2_POPUP_PROMPT,
          });
        } catch (err2) {
          const msg2 = extractErrorMessage(err2, 'Native speech dialog failed');
          const msg1 = extractErrorMessage(stage1Error, '');
          const combined =
            msg1 && msg1 !== msg2
              ? `माइक शुरू नहीं हो सका: ${msg2} (${msg1})`
              : `माइक शुरू नहीं हो सका: ${msg2}`;
          throw new Error(formatOfflineVoiceError(combined, language));
        }
      }

      if (isStale()) {
        cleanupListeners();
        return () => {};
      }

      // Emit started once if plugin didn't emit listeningState:'started' before resolving
      emitStartedOnce();

      // Capture final matches returned directly on resolve (common for popup: true)
      const returnedMatch = (startRes as { matches?: string[] } | void)?.matches?.[0]?.trim();
      if (usedPopupFallback) {
        finalize(returnedMatch || latestTranscript);
        return () => {};
      }

      if (returnedMatch && !finalized) {
        latestTranscript = returnedMatch;
        onPartialResult?.(returnedMatch);
        resetInactivityWatchdog();
      }

      return () => {
        stopAndFinalize();
      };
    } catch (err: unknown) {
      cleanupListeners();
      finalized = true;
      const errMsg = formatOfflineVoiceError(
        extractErrorMessage(err, 'माइक शुरू नहीं हो सका (Could not start microphone)'),
        language
      );
      onError?.(errMsg);
      onFallbackToKeyboard?.();
      onEnd?.();
      return () => {};
    } finally {
      isStartingNativeLock = false;
    }
  }

  // Web Browser Speech Recognition fallback (Desktop / Mobile Chrome)
  const WebSpeechRecognition =
    typeof window !== 'undefined'
      ? (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition
      : null;

  if (!WebSpeechRecognition) {
    onError?.('इस ब्राउज़र में वॉइस इनपुट उपलब्ध नहीं है (Voice recognition not supported)');
    onFallbackToKeyboard?.();
    onEnd?.();
    return () => {};
  }

  try {
    onStarting?.();
    if (preStopAudio) {
      await withTimeout(Promise.resolve().then(() => preStopAudio()), CLEANUP_TIMEOUT_MS);
    }

    const recognition = new WebSpeechRecognition();
    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.lang = language;

    let accumulatedTranscript = '';
    let pauseTimer: ReturnType<typeof setTimeout> | null = null;
    let maxDurationTimer: ReturnType<typeof setTimeout> | null = null;
    let submitted = false;
    let finalized = false;

    const clearTimers = () => {
      if (pauseTimer) {
        clearTimeout(pauseTimer);
        pauseTimer = null;
      }
      if (maxDurationTimer) {
        clearTimeout(maxDurationTimer);
        maxDurationTimer = null;
      }
    };

    const finalizeSpeech = () => {
      if (finalized) return;
      finalized = true;
      clearTimers();
      try {
        recognition.stop();
      } catch {
        // ignore
      }
      const clean = accumulatedTranscript.trim();
      if (clean && !submitted) {
        submitted = true;
        onResult(clean);
      } else if (!clean) {
        onFallbackToKeyboard?.();
      }
      onEnd?.();
    };

    const resetPauseTimer = () => {
      if (pauseTimer) clearTimeout(pauseTimer);
      pauseTimer = setTimeout(() => {
        finalizeSpeech();
      }, inactivityTimeoutMs);
    };

    recognition.onstart = () => {
      onStart?.();
      resetPauseTimer();
      maxDurationTimer = setTimeout(() => {
        finalizeSpeech();
      }, maxDurationMs);
    };

    recognition.onresult = (event: any) => {
      let fullText = '';
      for (let i = 0; i < (event?.results?.length || 0); i++) {
        const piece = event.results[i]?.[0]?.transcript || '';
        fullText += piece + ' ';
      }
      const trimmed = fullText.trim();
      if (trimmed) {
        accumulatedTranscript = trimmed;
        onPartialResult?.(trimmed);
      }
      resetPauseTimer();
    };

    recognition.onerror = (ev: any) => {
      clearTimers();
      if (accumulatedTranscript.trim()) {
        finalizeSpeech();
      } else if (!finalized) {
        finalized = true;
        const code = String(ev?.error || '');
        if (code === 'not-allowed' || code === 'service-not-allowed') {
          onError?.(MIC_PERMISSION_DENIED_MSG);
        } else if (code === 'audio-capture') {
          onError?.('माइक उपलब्ध नहीं है या किसी दूसरे ऐप में चल रहा है (No microphone found)');
        } else if (code === 'network') {
          onError?.(
            typeof navigator !== 'undefined' && navigator.onLine === false
              ? formatOfflineVoiceError('network', language)
              : 'वॉइस पहचान के लिए इंटरनेट कनेक्शन चेक करें (Network error)'
          );
        } else if (code && code !== 'aborted' && code !== 'no-speech') {
          onError?.(formatOfflineVoiceError(`माइक एरर: ${code}`, language));
        }
        onFallbackToKeyboard?.();
        onEnd?.();
      }
    };

    recognition.onend = () => {
      if (!finalized) {
        if (accumulatedTranscript.trim()) {
          finalizeSpeech();
        } else {
          finalized = true;
          clearTimers();
          onEnd?.();
        }
      }
    };

    recognition.start();

    return () => {
      clearTimers();
      if (!finalized) {
        if (accumulatedTranscript.trim()) {
          finalizeSpeech();
        } else {
          finalized = true;
          try {
            recognition.stop();
          } catch {
            // ignore
          }
          onEnd?.();
        }
      }
    };
  } catch (err) {
    onError?.(extractErrorMessage(err, 'माइक शुरू नहीं हो सका (Could not start microphone)'));
    onFallbackToKeyboard?.();
    onEnd?.();
    return () => {};
  }
}
