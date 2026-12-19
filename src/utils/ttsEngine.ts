/**
 * Unified Native Android + Web Text-to-Speech Engine (`src/utils/ttsEngine.ts`)
 * - Native Android APK: registers `@capacitor-community/text-to-speech` safely via
 *   `registerPlugin('TextToSpeech')` (no hard static import that could break Web Preview).
 * - Web Browser / Preview: uses `window.speechSynthesis` with `onvoiceschanged`,
 *   `hi-IN` vs `en-IN` script matching, and prosody controls.
 * - Permanent Voice Language (`hisab_bot_voice_lang`: 'auto' | 'hi' | 'en', default 'hi')
 *   and Gender (`hisab_bot_voice_gender`: 'female' | 'male', default 'female') toggles
 *   with automatic Male/Female voice matching OR pitch/rate fallback when only 1 voice exists.
 */
import { Capacitor, registerPlugin } from '@capacitor/core';
import {
  cleanTextForSpeech,
  detectSpeechLang,
  initSpeechVoices,
  selectBestVoiceForLang,
  unlockSpeechSynthesis,
} from './botSpeech';

export type BotVoiceLang = 'auto' | 'hi' | 'en';
export type BotVoiceGender = 'female' | 'male';

export const HISAB_BOT_VOICE_LANG_KEY = 'hisab_bot_voice_lang';
export const HISAB_BOT_VOICE_GENDER_KEY = 'hisab_bot_voice_gender';

export interface NativeVoiceDescriptor {
  name?: string;
  lang?: string;
  voiceURI?: string;
  localService?: boolean;
  default?: boolean;
}

export interface NativeTextToSpeechPlugin {
  speak(options: {
    text: string;
    lang?: string;
    rate?: number;
    pitch?: number;
    volume?: number;
    category?: string;
    voice?: number;
  }): Promise<void>;
  stop(): Promise<void>;
  getSupportedVoices?(): Promise<{ voices?: NativeVoiceDescriptor[] }>;
}

const defaultNativeTTS = registerPlugin<NativeTextToSpeechPlugin>('TextToSpeech');

export interface SpeakTextOptions {
  onStart?: () => void;
  onEnd?: () => void;
  onError?: (err: string) => void;
  preferredVoiceId?: string;
  forceLang?: 'hi-IN' | 'en-IN';
  voiceLang?: BotVoiceLang;
  voiceGender?: BotVoiceGender;
}

let inMemoryVoiceLang: BotVoiceLang | null = null;
let inMemoryVoiceGender: BotVoiceGender | null = null;
let testNativePlatformOverride: boolean | null = null;
let testNativePluginOverride: NativeTextToSpeechPlugin | null = null;
let activePlaybackToken = 0;
let activeWebFallbackTimer: ReturnType<typeof setTimeout> | null = null;
let isCurrentlySpeaking = false;

export function isTtsSpeaking(): boolean {
  if (isCurrentlySpeaking) return true;
  try {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      return Boolean(window.speechSynthesis.speaking);
    }
  } catch {
    // ignore
  }
  return false;
}

export function getBotVoiceLang(): BotVoiceLang {
  if (inMemoryVoiceLang) return inMemoryVoiceLang;
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const raw = window.localStorage.getItem(HISAB_BOT_VOICE_LANG_KEY);
      if (raw === 'auto' || raw === 'hi' || raw === 'en') {
        inMemoryVoiceLang = raw;
        return raw;
      }
    }
  } catch {
    // ignore storage errors
  }
  return 'hi';
}

export function saveBotVoiceLang(lang: BotVoiceLang): BotVoiceLang {
  const clean: BotVoiceLang = lang === 'auto' || lang === 'en' ? lang : 'hi';
  inMemoryVoiceLang = clean;
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(HISAB_BOT_VOICE_LANG_KEY, clean);
    }
  } catch {
    // ignore storage errors
  }
  return clean;
}

export function getBotVoiceGender(): BotVoiceGender {
  if (inMemoryVoiceGender) return inMemoryVoiceGender;
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const raw = window.localStorage.getItem(HISAB_BOT_VOICE_GENDER_KEY);
      if (raw === 'male' || raw === 'female') {
        inMemoryVoiceGender = raw;
        return raw;
      }
    }
  } catch {
    // ignore storage errors
  }
  return 'female';
}

export function saveBotVoiceGender(gender: BotVoiceGender): BotVoiceGender {
  const clean: BotVoiceGender = gender === 'male' ? 'male' : 'female';
  inMemoryVoiceGender = clean;
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(HISAB_BOT_VOICE_GENDER_KEY, clean);
    }
  } catch {
    // ignore storage errors
  }
  return clean;
}

export function resolveTargetSpeechLang(
  cleanText: string,
  langPref: BotVoiceLang = getBotVoiceLang(),
  forceLang?: 'hi-IN' | 'en-IN'
): 'hi-IN' | 'en-IN' {
  if (forceLang) return forceLang;
  if (langPref === 'hi') return 'hi-IN';
  if (langPref === 'en') return 'en-IN';
  return detectSpeechLang(cleanText);
}

function normalizeLangTag(lang: string | undefined): string {
  return String(lang || '')
    .trim()
    .replace(/_/g, '-')
    .toLowerCase();
}

function voiceMatchesTargetLang(voiceLang: string | undefined, targetLang: 'hi-IN' | 'en-IN'): boolean {
  const l = normalizeLangTag(voiceLang);
  if (targetLang === 'hi-IN') {
    return l === 'hi-in' || l.startsWith('hi-') || l === 'hi';
  }
  return l === 'en-in' || l.startsWith('en-') || l === 'en';
}

function inferVoiceGenderFromMetadata(
  voice: { name?: string; voiceURI?: string } | undefined
): 'female' | 'male' | null {
  if (!voice) return null;
  const label = `${voice.name || ''} ${voice.voiceURI || ''}`.toLowerCase();
  if (!label.trim()) return null;

  // Check female hints before male because "female" contains "male"
  if (
    /\bfemale\b|woman|mahila|swara|kalpana|heera|lekha|veena|aditi|kavya|priya|ananya|zira|samantha|victoria|karen|tessa|fiona|moira|x-hia|x-hic|x-ene-female/i.test(
      label
    )
  ) {
    return 'female';
  }
  if (
    /\bmale\b|man|purush|hemant|madhur|prabhat|ravi|arjun|kabir|rishi|david|daniel|alex|mark|george|thomas|x-hid|x-hie|x-ene-male/i.test(
      label
    )
  ) {
    return 'male';
  }
  return null;
}

export interface GenderProsodyResolution<T> {
  matchedVoice: T | null;
  matchedVoiceIndex: number;
  pitch: number;
  rate: number;
  usedPitchFallback: boolean;
}

export function resolveGenderVoiceAndProsody<
  T extends { name?: string; lang?: string; voiceURI?: string }
>(
  voices: T[],
  targetLang: 'hi-IN' | 'en-IN',
  gender: BotVoiceGender,
  baseRate: number
): GenderProsodyResolution<T> {
  const langVoicesWithIdx = voices
    .map((v, idx) => ({ voice: v, idx }))
    .filter(({ voice }) => voiceMatchesTargetLang(voice.lang, targetLang));

  // Prefer exact locale match (en-IN over generic en) when filtering English
  const exactLocale =
    targetLang === 'en-IN'
      ? langVoicesWithIdx.filter(({ voice }) => normalizeLangTag(voice.lang) === 'en-in')
      : langVoicesWithIdx.filter(({ voice }) => normalizeLangTag(voice.lang) === 'hi-in');
  const pool = exactLocale.length > 0 ? exactLocale : langVoicesWithIdx;

  // Only bypass pitch/rate fallback if >1 voices exist for that language AND one explicitly matches the requested gender
  const hasMultipleLangVoices = pool.length >= 2;
  const genderMatched = hasMultipleLangVoices
    ? pool.find(({ voice }) => inferVoiceGenderFromMetadata(voice) === gender)
    : undefined;

  if (genderMatched) {
    return {
      matchedVoice: genderMatched.voice,
      matchedVoiceIndex: genderMatched.idx,
      pitch: 1.0,
      rate: baseRate,
      usedPitchFallback: false,
    };
  }

  return {
    matchedVoice: pool[0]?.voice || null,
    matchedVoiceIndex: pool[0]?.idx ?? -1,
    pitch: gender === 'male' ? 0.78 : 1.14,
    rate: gender === 'male' ? 0.92 : 0.96,
    usedPitchFallback: true,
  };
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
  inMemoryVoiceLang = null;
  inMemoryVoiceGender = null;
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
  isCurrentlySpeaking = false;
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

export async function stopSpeakingAsync(): Promise<void> {
  activePlaybackToken += 1;
  isCurrentlySpeaking = false;
  clearWebFallbackTimer();

  if (isNativePlatformActive()) {
    try {
      await getNativeTtsPlugin().stop();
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
  gender: BotVoiceGender,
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
    const genderResolution = resolveGenderVoiceAndProsody(voices, lang, gender, 0.95);
    const fallbackBest = selectBestVoiceForLang(lang, voices, options?.preferredVoiceId);
    const selectedVoice = genderResolution.usedPitchFallback
      ? fallbackBest || genderResolution.matchedVoice
      : genderResolution.matchedVoice || fallbackBest;

    const utterance = new SpeechSynthesisUtterance(cleanText);
    utterance.lang = lang;
    if (selectedVoice) {
      utterance.voice = selectedVoice;
      if (selectedVoice.lang) {
        utterance.lang = selectedVoice.lang;
      }
    }
    utterance.rate = genderResolution.rate;
    utterance.pitch = genderResolution.pitch;

    let finished = false;
    const finish = () => {
      if (finished) return;
      finished = true;
      clearWebFallbackTimer();
      if (token === activePlaybackToken) {
        isCurrentlySpeaking = false;
        options?.onEnd?.();
      }
    };

    utterance.onstart = () => {
      if (token === activePlaybackToken) {
        isCurrentlySpeaking = true;
        options?.onStart?.();
      }
    };
    utterance.onend = finish;
    utterance.onerror = (ev: Event & { error?: string }) => {
      if (
        token === activePlaybackToken &&
        ev?.error &&
        ev.error !== 'interrupted' &&
        ev.error !== 'canceled'
      ) {
        options?.onError?.(`Web Speech error: ${ev.error}`);
      }
      finish();
    };

    isCurrentlySpeaking = true;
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

  const langPref = options?.voiceLang ?? getBotVoiceLang();
  const genderPref = options?.voiceGender ?? getBotVoiceGender();
  const lang = resolveTargetSpeechLang(cleanText, langPref, options?.forceLang);

  if (isNativePlatformActive()) {
    const nativePlugin = getNativeTtsPlugin();
    await nativePlugin.stop().catch(() => {});
    if (token !== activePlaybackToken) {
      return false;
    }

    let nativeVoices: NativeVoiceDescriptor[] = [];
    try {
      if (typeof nativePlugin.getSupportedVoices === 'function') {
        const res = await nativePlugin.getSupportedVoices();
        if (Array.isArray(res?.voices)) {
          nativeVoices = res.voices;
        }
      }
    } catch {
      nativeVoices = [];
    }
    if (token !== activePlaybackToken) {
      return false;
    }

    const genderResolution = resolveGenderVoiceAndProsody(
      nativeVoices,
      lang,
      genderPref,
      0.95
    );

    isCurrentlySpeaking = true;
    options?.onStart?.();

    try {
      const speakPayload: Parameters<NativeTextToSpeechPlugin['speak']>[0] = {
        text: cleanText,
        lang,
        rate: genderResolution.rate,
        pitch: genderResolution.pitch,
        volume: 1.0,
        category: 'ambient',
      };
      if (!genderResolution.usedPitchFallback && genderResolution.matchedVoiceIndex >= 0) {
        speakPayload.voice = genderResolution.matchedVoiceIndex;
      }

      await nativePlugin.speak(speakPayload);
      if (token === activePlaybackToken) {
        isCurrentlySpeaking = false;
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
        return speakWithWebSpeech(cleanText, lang, genderPref, token, options);
      }
      if (token === activePlaybackToken) {
        options?.onEnd?.();
      }
      return false;
    }
  }

  unlockSpeechSynthesis();
  return speakWithWebSpeech(cleanText, lang, genderPref, token, options);
}
