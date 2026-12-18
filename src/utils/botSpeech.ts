/**
 * Client-side SpeechSynthesis helper for Automatic Voice Replies
 * - Async voice loader (`onvoiceschanged` + cached voices)
 * - Script-aware `hi-IN` vs `en-IN` matching & priority voice selection
 * - Hindi TTS text normalizer (`cleanTextForSpeech`)
 * - Saved voice preference (`hisab_bot_voice`)
 * - Android WebView audio unlock & echo prevention
 */

export const HISAB_BOT_VOICE_KEY = 'hisab_bot_voice';

let cachedVoices: SpeechSynthesisVoice[] = [];
let voicesListenerAttached = false;
const voiceListeners = new Set<(voices: SpeechSynthesisVoice[]) => void>();
let inMemorySavedVoice: string | null = null;
let testVoicesOverride: SpeechSynthesisVoice[] | null = null;

function normalizeLangTag(lang: string | undefined): string {
  return String(lang || '')
    .trim()
    .replace(/_/g, '-')
    .toLowerCase();
}

export function isDevanagariText(text: string): boolean {
  return /[\u0900-\u097F]/.test(text);
}

/**
 * Rule 1: Script-aware language detection.
 * - Contains Devanagari (`/[\u0900-\u097F]/`) -> `'hi-IN'`
 * - Pure English/Latin without Devanagari -> `'en-IN'` (prevents Hindi TTS from slurring English phonetically)
 */
export function detectSpeechLang(text: string): 'hi-IN' | 'en-IN' {
  return isDevanagariText(text) ? 'hi-IN' : 'en-IN';
}

/**
 * Rule 2: Hindi & English TTS Text Normalizer (`cleanTextForSpeech`).
 * Normalizes ₹ / Rs. amounts, slashes, markdown/brackets/emojis/[[CMD:...]] tags,
 * and replaces mixed English/short words inside Hindi replies with Devanagari phonetics.
 */
export function cleanTextForSpeech(rawText: string): string {
  if (!rawText) return '';

  // 1. Strip [[CMD:...]] tags (complete or partial streaming fragments) & emojis
  let text = rawText
    .replace(/\[\[CMD:[\s\S]*$/g, '')
    .replace(/\[\[(?:C(?:M(?:D)?)?)?$/gi, '')
    .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE00}-\u{FE0F}\u{200D}]/gu, ' ');

  // 2. Strip markdown syntax and brackets cleanly
  text = text
    .replace(/[*_`#>~]/g, ' ')
    .replace(/[()[\]{}]/g, ' ');

  const isHindiContext = isDevanagariText(text);

  // 3. Normalize currency symbols and amounts (₹500 / Rs. 500 / ₹1,200)
  const rupeeWord = isHindiContext ? 'रुपये' : 'rupees';
  text = text
    .replace(
      /(?:₹|\b(?:Rs\.?|INR))\s*(\d[\d,]*(?:\.\d+)?)/gi,
      (_match, numStr: string) => ` ${numStr.replace(/,/g, '')} ${rupeeWord} `
    )
    .replace(/₹/g, ` ${rupeeWord} `)
    .replace(/\b(?:Rs\.?|INR)\b/gi, ` ${rupeeWord} `);

  // 4. Normalize per-unit rates, math operators, separators & slashes so TTS pauses naturally
  text = text
    .replace(/\/kg\b/gi, isHindiContext ? ' प्रति किलो ' : ' per kg ')
    .replace(/\/ltr\b/gi, isHindiContext ? ' प्रति लीटर ' : ' per litre ')
    .replace(/×/g, isHindiContext ? ' गुणा ' : ' times ')
    .replace(/÷/g, isHindiContext ? ' भाग ' : ' divided by ')
    .replace(/=/g, isHindiContext ? ' बराबर ' : ' equals ')
    .replace(/\//g, isHindiContext ? ' या ' : ' or ')
    .replace(/[·•—–|]/g, ', ');

  // 5. Replace common mixed English/short words inside Hindi replies with natural Devanagari phonetics
  if (isHindiContext) {
    const phoneticReplacements: Array<[RegExp, string]> = [
      [/\bupi\b/gi, 'यू पी आई'],
      [/\bcash\b/gi, 'कैश'],
      [/\bbank\b/gi, 'बैंक'],
      [/(?:\b|(?<=\d))kgs?\b/gi, ' किलो'],
      [/(?:\b|(?<=\d))(?:gm|gms|gram|grams)\b/gi, ' ग्राम'],
      [/(?:\b|(?<=\d))(?:ltr|ltrs|liter|liters|litre|litres)\b/gi, ' लीटर'],
      [/(?:\b|(?<=\d))(?:pcs|pc|piece|pieces)\b/gi, ' पीस'],
      [/\bbills?\b/gi, 'बिल'],
      [/\bbalance\b/gi, 'बैलेंस'],
      [/\budhaar\b|\budhar\b/gi, 'उधार'],
      [/\brecords?\b/gi, 'रिकॉर्ड'],
      [/\bentries\b|\bentry\b/gi, 'एंट्री'],
      [/\bscanner\b|\bscan\b/gi, 'स्कैन'],
    ];

    for (const [pattern, replacement] of phoneticReplacements) {
      text = text.replace(pattern, replacement);
    }
  }

  return text
    .replace(/\s*,\s*/g, ', ')
    .replace(/(?:,\s*){2,}/g, ', ')
    .replace(/\s+/g, ' ')
    .replace(/^[,.\s]+|[,.\s]+$/g, '')
    .trim();
}

export const sanitizeTextForSpeech = cleanTextForSpeech;

export function getSavedBotVoice(): string {
  if (inMemorySavedVoice !== null) return inMemorySavedVoice;
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const val = window.localStorage.getItem(HISAB_BOT_VOICE_KEY) || '';
      inMemorySavedVoice = val;
      return val;
    }
  } catch {
    // ignore storage errors
  }
  return '';
}

export function saveBotVoice(voiceId: string): string {
  const clean = String(voiceId || '').trim();
  const normalized = clean === 'auto' ? '' : clean;
  inMemorySavedVoice = normalized;
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      if (normalized) {
        window.localStorage.setItem(HISAB_BOT_VOICE_KEY, normalized);
      } else {
        window.localStorage.removeItem(HISAB_BOT_VOICE_KEY);
      }
    }
  } catch {
    // ignore storage errors
  }
  return normalized;
}

export function getVoiceId(voice: Pick<SpeechSynthesisVoice, 'voiceURI' | 'name'>): string {
  return voice.voiceURI || voice.name;
}

function readSystemVoices(): SpeechSynthesisVoice[] {
  if (testVoicesOverride !== null) {
    return testVoicesOverride;
  }
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
    return cachedVoices;
  }
  try {
    const fresh = window.speechSynthesis.getVoices?.() || [];
    if (fresh.length > 0) {
      cachedVoices = fresh;
    }
  } catch {
    // ignore
  }
  return cachedVoices;
}

function notifyVoiceListeners(): void {
  const selectable = getSelectableBotVoices();
  voiceListeners.forEach((cb) => {
    try {
      cb(selectable);
    } catch {
      // ignore listener error
    }
  });
}

function ensureVoiceListenerAttached(): void {
  if (voicesListenerAttached) return;
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
  try {
    const synth = window.speechSynthesis;
    const handleVoicesChanged = () => {
      readSystemVoices();
      notifyVoiceListeners();
    };
    if (typeof synth.addEventListener === 'function') {
      synth.addEventListener('voiceschanged', handleVoicesChanged);
    }
    // Always wire onvoiceschanged too for Android WebView compatibility
    const prevHandler = synth.onvoiceschanged;
    synth.onvoiceschanged = (ev: Event) => {
      if (typeof prevHandler === 'function') {
        prevHandler.call(synth, ev);
      }
      handleVoicesChanged();
    };
    voicesListenerAttached = true;
    readSystemVoices();
  } catch {
    // ignore
  }
}

/**
 * Rule 1: Async voice loader — attaches `onvoiceschanged`, caches `getVoices()`,
 * and notifies subscribers when voices populate on mobile/WebView.
 */
export function initSpeechVoices(
  onVoicesUpdated?: (voices: SpeechSynthesisVoice[]) => void
): () => void {
  ensureVoiceListenerAttached();
  if (onVoicesUpdated) {
    voiceListeners.add(onVoicesUpdated);
    onVoicesUpdated(getSelectableBotVoices());
  }
  return () => {
    if (onVoicesUpdated) {
      voiceListeners.delete(onVoicesUpdated);
    }
  };
}

/**
 * Returns available `hi-IN` / `hi` and `en-IN` voices sorted cleanly for the UI dropdown.
 */
export function getSelectableBotVoices(): SpeechSynthesisVoice[] {
  ensureVoiceListenerAttached();
  const all = readSystemVoices();
  const filtered = all.filter((v) => {
    const lang = normalizeLangTag(v.lang);
    return lang === 'hi-in' || lang.startsWith('hi-') || lang === 'hi' || lang === 'en-in';
  });

  const seen = new Set<string>();
  const unique = filtered.filter((v) => {
    const id = getVoiceId(v);
    if (!id || seen.has(id)) return false;
    seen.add(id);
    return true;
  });

  return unique.sort((a, b) => {
    const aLang = normalizeLangTag(a.lang);
    const bLang = normalizeLangTag(b.lang);
    const aHi = aLang.startsWith('hi') ? 0 : 1;
    const bHi = bLang.startsWith('hi') ? 0 : 1;
    if (aHi !== bHi) return aHi - bHi;
    const aGoogle = /google/i.test(a.name) ? 0 : 1;
    const bGoogle = /google/i.test(b.name) ? 0 : 1;
    if (aGoogle !== bGoogle) return aGoogle - bGoogle;
    return a.name.localeCompare(b.name);
  });
}

/**
 * Rule 1 & Rule 4: Priority Voice Matcher
 * - Respects saved `hisab_bot_voice` when compatible with detected script
 * - Otherwise picks best `hi-IN` voice: Google हिन्दी (`hi-IN` + Google/Hindi) -> any `hi-IN`
 * - Or best `en-IN` voice: Google/India `en-IN` -> any `en-IN` -> fallback `en`
 */
export function selectBestVoiceForLang(
  targetLang: 'hi-IN' | 'en-IN',
  voicesInput?: SpeechSynthesisVoice[],
  preferredVoiceId?: string
): SpeechSynthesisVoice | null {
  const voices = voicesInput ?? readSystemVoices();
  if (!voices || voices.length === 0) return null;

  const targetPrefix = targetLang === 'hi-IN' ? 'hi' : 'en';
  const pref = preferredVoiceId !== undefined ? preferredVoiceId : getSavedBotVoice();

  if (pref && pref !== 'auto') {
    const exactMatch = voices.find(
      (v) => getVoiceId(v) === pref || v.name === pref
    );
    if (exactMatch) {
      const exactLang = normalizeLangTag(exactMatch.lang);
      if (!exactLang || exactLang.startsWith(targetPrefix)) {
        return exactMatch;
      }
    }
  }

  if (targetLang === 'hi-IN') {
    const hiVoices = voices.filter((v) => {
      const l = normalizeLangTag(v.lang);
      return l === 'hi-in' || l.startsWith('hi-') || l === 'hi';
    });
    if (hiVoices.length === 0) return null;

    // Priority 1: hi-IN with name containing Google AND Hindi/हिन्दी
    const googleHindi = hiVoices.find(
      (v) => /google/i.test(v.name) && /(hindi|हिन्दी)/i.test(v.name)
    );
    if (googleHindi) return googleHindi;

    // Priority 2: hi-IN with name containing Google or Hindi
    const googleOrHindi = hiVoices.find(
      (v) => /google|hindi|हिन्दी/i.test(v.name)
    );
    if (googleOrHindi) return googleOrHindi;

    // Priority 3: exact hi-IN over generic hi
    const exactHiIn = hiVoices.find((v) => normalizeLangTag(v.lang) === 'hi-in');
    return exactHiIn || hiVoices[0];
  }

  // English -> prefer Indian English (`en-IN`) so Hindi TTS never reads English letters phonetically
  const enInVoices = voices.filter((v) => normalizeLangTag(v.lang) === 'en-in');
  if (enInVoices.length > 0) {
    const googleEnIn = enInVoices.find((v) => /google|india/i.test(v.name));
    return googleEnIn || enInVoices[0];
  }

  const anyEn = voices.find((v) => normalizeLangTag(v.lang).startsWith('en'));
  return anyEn || null;
}

export function setVoicesForTest(voices: SpeechSynthesisVoice[] | null): void {
  testVoicesOverride = voices;
  cachedVoices = voices ? [...voices] : [];
}

export function resetBotSpeechForTest(): void {
  testVoicesOverride = null;
  cachedVoices = [];
  inMemorySavedVoice = null;
  voicesListenerAttached = false;
  voiceListeners.clear();
}

let speechUnlocked = false;

/**
 * Call directly inside a user tap handler (Send button or Mic tap)
 * so Android WebView / mobile Chrome allows subsequent async TTS playback.
 */
export function unlockSpeechSynthesis(): void {
  ensureVoiceListenerAttached();
  if (speechUnlocked) return;
  try {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    window.speechSynthesis.resume?.();
    const prime = new SpeechSynthesisUtterance(' ');
    prime.volume = 0;
    prime.rate = 2;
    window.speechSynthesis.speak(prime);
    speechUnlocked = true;
  } catch {
    // ignore speech synthesis unlock failures
  }
}

let activeFallbackTimer: ReturnType<typeof setTimeout> | null = null;

export function stopAllSpeech(): void {
  if (activeFallbackTimer) {
    clearTimeout(activeFallbackTimer);
    activeFallbackTimer = null;
  }
  try {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
  } catch {
    // ignore
  }
}

export function speakBotReply(
  rawText: string,
  callbacks?: {
    onStart?: () => void;
    onEnd?: () => void;
    preferredVoiceId?: string;
    forceLang?: 'hi-IN' | 'en-IN';
  }
): boolean {
  stopAllSpeech();
  ensureVoiceListenerAttached();

  const cleanText = cleanTextForSpeech(rawText);
  if (!cleanText) {
    callbacks?.onEnd?.();
    return false;
  }

  if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
    callbacks?.onEnd?.();
    return false;
  }

  try {
    const targetLang = callbacks?.forceLang || detectSpeechLang(cleanText);
    const voices = readSystemVoices();
    const selectedVoice = selectBestVoiceForLang(
      targetLang,
      voices,
      callbacks?.preferredVoiceId
    );

    const utterance = new SpeechSynthesisUtterance(cleanText);
    utterance.lang = targetLang;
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
      if (activeFallbackTimer) {
        clearTimeout(activeFallbackTimer);
        activeFallbackTimer = null;
      }
      callbacks?.onEnd?.();
    };

    utterance.onstart = () => {
      callbacks?.onStart?.();
    };
    utterance.onend = finish;
    utterance.onerror = finish;

    callbacks?.onStart?.();
    window.speechSynthesis.resume?.();
    window.speechSynthesis.speak(utterance);

    // Safety timer in case Android WebView skips onend
    const estMs = Math.min(20000, Math.max(2400, cleanText.length * 105));
    activeFallbackTimer = setTimeout(finish, estMs);
    return true;
  } catch {
    callbacks?.onEnd?.();
    return false;
  }
}
