import { Capacitor } from '@capacitor/core';
import { SpeechRecognition } from '@capacitor-community/speech-recognition';

export interface NativeSpeechRecognitionPlugin {
  available(): Promise<{ available: boolean }>;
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
  onStart?: () => void;
  onPartialResult?: (partialTranscript: string) => void;
  onResult: (transcript: string) => void;
  onError?: (err: string) => void;
  onFallbackToKeyboard?: () => void;
  onEnd?: () => void;
}

let testNativePlatformOverride: boolean | null = null;
let testNativePluginOverride: NativeSpeechRecognitionPlugin | null = null;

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
}

/**
 * Unified Silent In-App Voice Recognition helper:
 * - Native Android APK: strictly uses headless inline SpeechRecognition
 *   (`popup: false`, `partialResults: true`, `maxResults: 1`) so the black Google
 *   Voice popup dialog NEVER appears. Streams partial words via `partialResults`
 *   and auto-submits when `listeningState` becomes `'stopped'` or user taps Stop.
 * - Never falls back to `popup: true`. Shows clear inline `onError` if mic
 *   permission is denied or recognition service is unavailable.
 */
export async function startVoiceRecognition(options: VoiceListenOptions): Promise<() => void> {
  const {
    language = 'hi-IN',
    onStart,
    onPartialResult,
    onResult,
    onError,
    onFallbackToKeyboard,
    onEnd,
  } = options;

  if (isNativePlatformActive()) {
    const plugin = getNativeSpeechPlugin();
    let latestTranscript = '';
    let finalized = false;
    let stopFallbackTimer: ReturnType<typeof setTimeout> | null = null;
    const listenerHandles: Array<{ remove: () => Promise<void> }> = [];

    const cleanupListeners = () => {
      if (stopFallbackTimer) {
        clearTimeout(stopFallbackTimer);
        stopFallbackTimer = null;
      }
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
      cleanupListeners();
      const clean = (rawText ?? latestTranscript).trim();
      if (clean) {
        onPartialResult?.(clean);
        onResult(clean);
      }
      onEnd?.();
    };

    try {
      const { available } = await plugin.available();
      if (!available) {
        onError?.('Voice recognition is unavailable on this device.');
        onFallbackToKeyboard?.();
        onEnd?.();
        return () => {};
      }

      const permStatus = await plugin.requestPermissions();
      if (permStatus?.speechRecognition !== 'granted') {
        onError?.('Microphone permission denied. Please enable Microphone access in Settings.');
        onFallbackToKeyboard?.();
        onEnd?.();
        return () => {};
      }

      await plugin.removeAllListeners?.().catch(() => {});

      const partialHandle = await plugin.addListener(
        'partialResults',
        (data: { matches?: string[] }) => {
          const partial = data?.matches?.[0]?.trim() || '';
          if (partial && !finalized) {
            latestTranscript = partial;
            onPartialResult?.(partial);
          }
        }
      );
      listenerHandles.push(partialHandle);

      const stateHandle = await plugin.addListener(
        'listeningState',
        (data: { status?: 'started' | 'stopped' }) => {
          if (data?.status === 'stopped') {
            finalize(latestTranscript);
          }
        }
      );
      listenerHandles.push(stateHandle);

      onStart?.();

      const startRes = await plugin.start({
        language,
        partialResults: true,
        popup: false,
        maxResults: 1,
      });

      const returnedMatch = (startRes as { matches?: string[] } | void)?.matches?.[0]?.trim();
      if (returnedMatch && !finalized) {
        latestTranscript = returnedMatch;
        onPartialResult?.(returnedMatch);
      }

      return () => {
        void plugin.stop().catch(() => {});
        if (!finalized) {
          if (stopFallbackTimer) clearTimeout(stopFallbackTimer);
          stopFallbackTimer = setTimeout(() => {
            finalize(latestTranscript);
          }, 200);
        }
      };
    } catch (err: unknown) {
      cleanupListeners();
      const errMsg =
        err instanceof Error
          ? err.message
          : typeof err === 'string'
          ? err
          : 'Silent voice recognition could not start on this device.';
      onError?.(errMsg);
      onFallbackToKeyboard?.();
      onEnd?.();
      return () => {};
    }
  }

  // Web Browser Speech Recognition (Desktop / Mobile Chrome) with 3-second pause tolerance
  const WebSpeechRecognition =
    typeof window !== 'undefined'
      ? (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition
      : null;

  if (!WebSpeechRecognition) {
    onError?.('Voice recognition is not supported in this browser.');
    onFallbackToKeyboard?.();
    onEnd?.();
    return () => {};
  }

  try {
    const recognition = new WebSpeechRecognition();
    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.lang = language;

    let accumulatedTranscript = '';
    let pauseTimer: ReturnType<typeof setTimeout> | null = null;
    let finalized = false;

    const finalizeSpeech = () => {
      if (finalized) return;
      finalized = true;
      if (pauseTimer) {
        clearTimeout(pauseTimer);
        pauseTimer = null;
      }
      try {
        recognition.stop();
      } catch {
        // ignore
      }
      const clean = accumulatedTranscript.trim();
      if (clean) {
        onResult(clean);
      } else {
        onFallbackToKeyboard?.();
      }
      onEnd?.();
    };

    recognition.onstart = () => {
      onStart?.();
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

      // 3-second pause tolerance before auto-finalizing
      if (pauseTimer) clearTimeout(pauseTimer);
      pauseTimer = setTimeout(() => {
        finalizeSpeech();
      }, 3000);
    };

    recognition.onerror = (ev: any) => {
      if (pauseTimer) clearTimeout(pauseTimer);
      if (accumulatedTranscript.trim()) {
        finalizeSpeech();
      } else {
        if (ev?.error === 'not-allowed' || ev?.error === 'service-not-allowed') {
          onError?.('Microphone permission denied. Please enable Microphone access.');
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
          onEnd?.();
        }
      }
    };

    recognition.start();

    return () => {
      if (pauseTimer) clearTimeout(pauseTimer);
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
    onFallbackToKeyboard?.();
    onEnd?.();
    return () => {};
  }
}
