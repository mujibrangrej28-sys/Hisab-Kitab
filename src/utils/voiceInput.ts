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

function delay(ms: number): Promise<void> {
  if (ms <= 0) return Promise.resolve();
  return new Promise((resolve) => setTimeout(resolve, ms));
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
 * Unified Silent In-App Voice Recognition Controller:
 * - Native Android APK (`@capacitor-community/speech-recognition`, strictly `popup: false`, `partialResults: true`, `maxResults: 3`):
 *   1. Checks hardware availability & permissions (`checkPermissions` -> `requestPermissions`).
 *   2. Stops active TTS & stale recognizer, waits 200ms to release audio focus cleanly.
 *   3. Removes old listeners before registering `partialResults` & `listeningState`.
 *   4. Transitions to `onStart` ONLY when `listeningState: 'started'` or `start()` resolves.
 *   5. Retries once (`stop()` -> 250ms -> `start()`) if the recognizer is busy.
 *   6. Enforces an 8s inactivity watchdog (reset on every partial result) + 20s hard cap.
 *   7. Protects transcript submission with a strict single-submit guard per session.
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
      void plugin.stop().catch(() => {});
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
      // 1. Check hardware availability first
      const avail = await plugin.available();
      if (isStale()) {
        isStartingNativeLock = false;
        return () => {};
      }
      if (!avail?.available) {
        isStartingNativeLock = false;
        onError?.('इस फोन में Google Voice उपलब्ध नहीं है (Google Voice unavailable)');
        onFallbackToKeyboard?.();
        onEnd?.();
        return () => {};
      }

      // 2. Check existing permissions, then request only if not granted
      let granted = false;
      if (typeof plugin.checkPermissions === 'function') {
        const checked = await plugin.checkPermissions().catch(() => ({ speechRecognition: '' }));
        granted = checked?.speechRecognition === 'granted';
      }
      if (!granted) {
        const permStatus = await plugin.requestPermissions();
        granted = permStatus?.speechRecognition === 'granted';
      }
      if (isStale()) {
        isStartingNativeLock = false;
        return () => {};
      }
      if (!granted) {
        isStartingNativeLock = false;
        onError?.('माइक की अनुमति दें (Allow Mic Permission)');
        onFallbackToKeyboard?.();
        onEnd?.();
        return () => {};
      }

      // Signal brief "Starting..." state before touching audio focus
      onStarting?.();

      // 3. Release TTS audio focus & stop any stale recognizer session cleanly
      if (preStopAudio) {
        await preStopAudio().catch(() => {});
      }
      await plugin.stop().catch(() => {});
      await delay(preStartDelayMs);
      if (isStale()) {
        isStartingNativeLock = false;
        return () => {};
      }

      // 4. Remove old listeners BEFORE registering fresh listeners
      await plugin.removeAllListeners?.().catch(() => {});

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

      // 5. Start native headless recognizer with 1 automatic retry if busy
      const invokeStart = () =>
        plugin.start({
          language,
          maxResults: 3,
          partialResults: true,
          popup: false,
        });

      let startRes: { matches?: string[] } | void;
      try {
        startRes = await invokeStart();
      } catch {
        // One clean automatic retry on busy recognizer — ignore synthetic stopped event from cleanup stop()
        isRetrying = true;
        await plugin.stop().catch(() => {});
        await delay(retryDelayMs);
        isRetrying = false;
        if (isStale()) {
          cleanupListeners();
          isStartingNativeLock = false;
          return () => {};
        }
        startRes = await invokeStart();
      }

      isStartingNativeLock = false;
      if (isStale()) {
        cleanupListeners();
        return () => {};
      }

      // Emit started once if plugin didn't emit listeningState:'started' before resolving
      emitStartedOnce();

      // Fallback capture if device returns final matches directly on resolve
      const returnedMatch = (startRes as { matches?: string[] } | void)?.matches?.[0]?.trim();
      if (returnedMatch && !finalized) {
        latestTranscript = returnedMatch;
        onPartialResult?.(returnedMatch);
        resetInactivityWatchdog();
      }

      return () => {
        stopAndFinalize();
      };
    } catch (err: unknown) {
      isStartingNativeLock = false;
      cleanupListeners();
      finalized = true;
      const errMsg =
        err instanceof Error
          ? err.message
          : typeof err === 'string'
          ? err
          : 'माइक शुरू नहीं हो सका (Could not start microphone)';
      onError?.(errMsg);
      onFallbackToKeyboard?.();
      onEnd?.();
      return () => {};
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
    if (preStopAudio) {
      await preStopAudio().catch(() => {});
    }
    onStarting?.();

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
        if (ev?.error === 'not-allowed' || ev?.error === 'service-not-allowed') {
          onError?.('माइक की अनुमति दें (Allow Mic Permission)');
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
  } catch {
    onError?.('माइक शुरू नहीं हो सका (Could not start microphone)');
    onFallbackToKeyboard?.();
    onEnd?.();
    return () => {};
  }
}
