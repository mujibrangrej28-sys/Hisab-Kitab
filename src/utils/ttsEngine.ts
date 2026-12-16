/**
 * Unified Native Android + Web Text-to-Speech Engine (`src/utils/ttsEngine.ts`)
 * - Native Android APK: registers `@capacitor-community/text-to-speech` safely via
 *   `registerPlugin('TextToSpeech')` (no hard static import that could break Web Preview).
 * - Web Browser / Preview: uses `window.speechSynthesis` with `onvoiceschanged`,
 *   `hi-IN` vs `en-IN` script matching, and `rate: 0.94`.
 */
import { Capacitor, registerPlugin } from '@capacitor/core';
import {
  cleanTextForSpeech,
  detectSpeechLang,
  initSpeechVoices,
  selectBestVoiceForLang,
  unlockSpeechSynthesis,
} from './botSpeech';

export interface NativeTextToSpeechPlugin {
  speak(options: {
    text: string;
    lang?: string;
    rate?: number;
    pitch?: number;
    volume?: number;
    category?: string;
  }): Promise<void>;
  stop(): Promise<void>;
}

const defaultNativeTTS = registerPlugin<NativeTextToSpeechPlugin>('TextToSpeech');

export interface SpeakTextOptions {
  onStart?: () => void;
  onEnd?: () => void;
  onError?: (err: string) => void;
  preferredVoiceId?: string;
  forceLang?: 'hi-IN' | 'en-IN';
}

let testNativePlatformOverride: boolean | null = null;
let testNativePluginOverride: NativeTextToSpeechPlugin | null = null;
let activePlaybackToken = 0;
let activeWebFallbackTimer: ReturnType<typeof setTimeout> | null = null;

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

function getNativeTtsPlugin(): NativeTextToSpeechPlugin {
  return testNativePluginOverride || defaultNativeTTS;
}

export function setTtsEngineOverridesForTest(overrides: {
  isNative?: boolean | null;
  nativePlugin?: NativeTextToSpeechPlugin | null;
}): void {
  if (overrides.isNative !== undefined) {
    testNativePlatformOverride = overrides.isNative;
  }
  if (overrides.nativePlugin !== undefined) {
    testNativePluginOverride = overrides.nativePlugin;
  }
}

export function resetTtsEngineForTest(): void {
  testNativePlatformOverride = null;
  testNativePluginOverride = null;
  activePlaybackToken += 1;
  if (activeWebFallbackTimer) {
    clearTimeout(activeWebFallbackTimer);
    activeWebFallbackTimer = null;
  }
}

export function getTtsEngineLabel(): 'Native Android TTS' | 'Web Speech API' {
  return isNativePlatformActive() ? 'Native Android TTS' : 'Web Speech API';
}

function clearWebFallbackTimer(): void {
  if (activeWebFallbackTimer) {
    clearTimeout(activeWebFallbackTimer);
    activeWebFallbackTimer = null;
  }
}

export function stopSpeaking(): void {
  activePlaybackToken += 1;
  clearWebFallbackTimer();

  if (isNativePlatformActive()) {
    try {
      void getNativeTtsPlugin()
        .stop()
        .catch(() => {});
    } catch {
      // ignore native stop failures
    }
  }

  try {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
  } catch {
    // ignore web cancel failures
  }
}

function speakWithWebSpeech(
  cleanText: string,
  lang: 'hi-IN' | 'en-IN',
  token: number,
  options?: SpeakTextOptions
): boolean {
  if (
    typeof window === 'undefined' ||
    !('speechSynthesis' in window) ||
    typeof SpeechSynthesisUtterance === 'undefined'
  ) {
    options?.onError?.('Web Speech API is not supported on this browser/device.');
    options?.onEnd?.();
    return false;
  }

  try {
    initSpeechVoices();
    const synth = window.speechSynthesis;
    const voices = synth.getVoices?.() || [];
    const selectedVoice = selectBestVoiceForLang(
      lang,
      voices,
      options?.preferredVoiceId
    );

    const utterance = new SpeechSynthesisUtterance(cleanText);
    utterance.lang = lang;
    if (selectedVoice) {
      utterance.voice = selectedVoice;
      if (selectedVoice.lang) {
        utterance.lang = selectedVoice.lang;
      }
    }
    utterance.rate = 0.94;
    utterance.pitch = 1.0;

    let finished = false;
    const finish = () => {
      if (finished) return;
      finished = true;
      clearWebFallbackTimer();
      if (token === activePlaybackToken) {
        options?.onEnd?.();
      }
    };

    utterance.onstart = () => {
      if (token === activePlaybackToken) {
        options?.onStart?.();
      }
    };
    utterance.onend = finish;
    utterance.onerror = (ev: Event & { error?: string }) => {
      if (token === activePlaybackToken && ev?.error && ev.error !== 'interrupted' && ev.error !== 'canceled') {
        options?.onError?.(`Web Speech error: ${ev.error}`);
      }
      finish();
    };

    options?.onStart?.();
    synth.cancel();
    synth.resume?.();
    synth.speak(utterance);

    // Safety timer in case Android WebView skips onend
    const estMs = Math.min(20000, Math.max(2400, cleanText.length * 105));
    activeWebFallbackTimer = setTimeout(finish, estMs);
    return true;
  } catch (err: unknown) {
    const msg =
      err instanceof Error ? err.message : String(err || 'Web Speech playback failed');
    options?.onError?.(msg);
    if (token === activePlaybackToken) {
      options?.onEnd?.();
    }
    return false;
  }
}

export async function speakText(
  rawText: string,
  options?: SpeakTextOptions
): Promise<boolean> {
  const cleanText = cleanTextForSpeech(rawText);
  if (!cleanText) {
    options?.onEnd?.();
    return false;
  }

  // Stop any previous utterance and acquire a fresh playback token
  stopSpeaking();
  const token = activePlaybackToken;
  const lang = options?.forceLang || detectSpeechLang(cleanText);

  if (isNativePlatformActive()) {
    const nativePlugin = getNativeTtsPlugin();
    await nativePlugin.stop().catch(() => {});
    if (token !== activePlaybackToken) {
      return false;
    }

    options?.onStart?.();

    try {
      await nativePlugin.speak({
        text: cleanText,
        lang,
        rate: 0.95,
        pitch: 1.0,
        volume: 1.0,
        category: 'ambient',
      });
      if (token === activePlaybackToken) {
        options?.onEnd?.();
      }
      return true;
    } catch (err: unknown) {
      const errMsg =
        err instanceof Error
          ? err.message
          : typeof err === 'string'
          ? err
          : 'Native TTS playback failed';
      if (token === activePlaybackToken) {
        options?.onError?.(errMsg);
      }
      // Secondary fallback to Web Speech API if native plugin fails
      if (
        typeof window !== 'undefined' &&
        'speechSynthesis' in window &&
        typeof SpeechSynthesisUtterance !== 'undefined'
      ) {
        return speakWithWebSpeech(cleanText, lang, token, options);
      }
      if (token === activePlaybackToken) {
        options?.onEnd?.();
      }
      return false;
    }
  }

  unlockSpeechSynthesis();
  return speakWithWebSpeech(cleanText, lang, token, options);
}
