import { Capacitor, registerPlugin } from '@capacitor/core';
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

export interface OfflineSupportInfo {
  onDeviceAvailable: boolean;
  installedLanguages: string[];
  supportedLanguages: string[];
  hiInstalled: boolean;
  enInstalled: boolean;
}

export interface OfflineSpeechNativePlugin {
  startListening(options: {
    language?: string;
    fallbackLanguage?: string;
    preferOffline?: boolean;
  }): Promise<void>;
  stopListening(): Promise<void>;
  cancelListening(): Promise<void>;
  checkOfflineSupport(): Promise<OfflineSupportInfo>;
  downloadOfflineModel(options: { language?: string }): Promise<{ started?: boolean; triggered?: boolean; openedSettings?: boolean; method?: string } | void>;
  openVoiceSettings(): Promise<void>;
  addListener(
    eventName: 'listeningState' | 'partialResults' | 'finalResults' | 'speechError' | 'rmsLevel',
    listenerFunc: (data: any) => void
  ): Promise<{ remove: () => Promise<void> }>;
  removeAllListeners?(): Promise<void>;
}

export const OfflineSpeech = registerPlugin<OfflineSpeechNativePlugin>('OfflineSpeech');

export interface VoiceErrorMeta {
  offlinePackNeeded?: boolean;
  code?: number;
}

export interface VoiceListenOptions {
  language?: string;
  onStarting?: () => void;
  onStart?: () => void;
  onPartialResult?: (partialTranscript: string) => void;
  onRmsChange?: (rmsDb: number) => void;
  onResult: (transcript: string) => void;
  onError?: (err: string, meta?: VoiceErrorMeta) => void;
  onFallbackToKeyboard?: () => void;
  onEnd?: () => void;
  preStopAudio?: () => Promise<boolean | void> | boolean | void;
  preStartDelayMs?: number;
  retryDelayMs?: number;
  inactivityTimeoutMs?: number;
  maxDurationMs?: number;
  offlineZeroPartialTimeoutMs?: number;
}

const DEFAULT_PRE_START_DELAY_MS = 200;
const DEFAULT_RETRY_DELAY_MS = 250;
const DEFAULT_INACTIVITY_TIMEOUT_MS = 8000;
const DEFAULT_MAX_DURATION_MS = 20000;
const DEFAULT_OFFLINE_ZERO_PARTIAL_TIMEOUT_MS = 7000;

let testNativePlatformOverride: boolean | null = null;
let testNativePluginOverride: NativeSpeechRecognitionPlugin | null = null;
let testOfflinePluginOverride: OfflineSpeechNativePlugin | null = null;
let testOfflineSupportOverride: OfflineSupportInfo | null = null;
let lastKnownOfflineSupport: OfflineSupportInfo | null = null;
let activeSessionToken = 0;
let isStartingNativeLock = false;
let activeCancelHandler: (() => void) | null = null;

export function cancelActiveVoiceRecognition(): void {
  activeSessionToken += 1;
  isStartingNativeLock = false;
  const handler = activeCancelHandler;
  activeCancelHandler = null;
  if (handler) {
    try {
      handler();
    } catch {
      // ignore cancel errors
    }
  }
}

const CLEANUP_TIMEOUT_MS = 500;
const MIC_PERMISSION_DENIED_MSG_HI =
  'माइक की अनुमति बंद है — Settings > Apps > Hisab Kitab > Permissions में Microphone चालू करें।';
const MIC_PERMISSION_DENIED_MSG_EN =
  'Microphone permission is off — allow Microphone in Settings > Apps > Hisab Kitab > Permissions.';
const MIC_PERMISSION_DENIED_MSG = MIC_PERMISSION_DENIED_MSG_HI;
const STAGE2_POPUP_PROMPT = 'बोलिए... (जैसे: 2 किलो आलू 60 रुपये)';
export const OFFLINE_VOICE_PACK_GUIDANCE_HI =
  "ऑफलाइन माइक के लिए फोन में 'Hindi (भारत)' ऑफलाइन पैक डाउनलोड होना ज़रूरी है (1 बार नेट चालू करके डाउनलोड करें) — या नीचे टाइप करें।";
export const OFFLINE_VOICE_PACK_GUIDANCE_EN =
  "To use offline voice, download the 'Hindi (India)' offline pack once while online — or type below.";
export const OFFLINE_NO_SPEECH_MATCH_HI =
  'आवाज़ साफ़ नहीं सुनी गई — माइक के पास थोड़ा ज़ोर से बोलें या नीचे टाइप करें।';
export const OFFLINE_NO_SPEECH_MATCH_EN =
  "Couldn't catch your voice — speak a bit louder or type below.";

export function getOfflineVoiceErrorPayload(
  code: number,
  language = 'hi-IN',
  hiInstalled = false
): { message: string; offlinePackNeeded: boolean } {
  const isEn = language.toLowerCase().startsWith('en');
  if (code === 7 || code === 6) {
    return {
      message: isEn ? OFFLINE_NO_SPEECH_MATCH_EN : OFFLINE_NO_SPEECH_MATCH_HI,
      offlinePackNeeded: !hiInstalled,
    };
  }
  if (code === 12 || code === 13 || code === 1 || code === 2) {
    return {
      message: isEn ? OFFLINE_VOICE_PACK_GUIDANCE_EN : OFFLINE_VOICE_PACK_GUIDANCE_HI,
      offlinePackNeeded: true,
    };
  }
  return {
    message: isEn ? OFFLINE_NO_SPEECH_MATCH_EN : OFFLINE_NO_SPEECH_MATCH_HI,
    offlinePackNeeded: !hiInstalled,
  };
}

export function isOfflineSpeechErrorMessage(rawMessage: string): boolean {
  const m = String(rawMessage || '').toLowerCase();
  return /(network|timeout|client|error\s*code\s*[:=]?\s*[1257]|code\s*(?:1|2|5|7|12|13)\b|offline|unavailable|language|service|no\s*match|failed|speech\s*dialog|not\s*recognized)/i.test(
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

export function isNativeOfflineSpeechAvailable(): boolean {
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

export async function checkOfflineSpeechSupport(): Promise<OfflineSupportInfo> {
  if (testOfflineSupportOverride) {
    lastKnownOfflineSupport = testOfflineSupportOverride;
    return testOfflineSupportOverride;
  }
  const fallback: OfflineSupportInfo = {
    onDeviceAvailable: false,
    installedLanguages: [],
    supportedLanguages: [],
    hiInstalled: false,
    enInstalled: false,
  };
  if (!isNativeOfflineSpeechAvailable() && !testOfflinePluginOverride) {
    lastKnownOfflineSupport = fallback;
    return fallback;
  }
  try {
    const plugin = getOfflineSpeechPlugin();
    if (typeof plugin.checkOfflineSupport !== 'function') {
      lastKnownOfflineSupport = fallback;
      return fallback;
    }
    const info = await plugin.checkOfflineSupport();
    const normalized: OfflineSupportInfo = {
      onDeviceAvailable: Boolean(info?.onDeviceAvailable),
      installedLanguages: Array.isArray(info?.installedLanguages) ? info.installedLanguages : [],
      supportedLanguages: Array.isArray(info?.supportedLanguages) ? info.supportedLanguages : [],
      hiInstalled: Boolean(info?.hiInstalled),
      enInstalled: Boolean(info?.enInstalled),
    };
    lastKnownOfflineSupport = normalized;
    return normalized;
  } catch {
    lastKnownOfflineSupport = fallback;
    return fallback;
  }
}

export function getLastKnownOfflineSupport(): OfflineSupportInfo | null {
  return testOfflineSupportOverride || lastKnownOfflineSupport;
}

export async function downloadOfflineVoiceModel(
  language = 'hi-IN'
): Promise<{ ok: boolean; triggered?: boolean; openedSettings?: boolean; method?: string; message?: string }> {
  const isEn = language.toLowerCase().startsWith('en');
  if (!isNativeOfflineSpeechAvailable()) {
    return {
      ok: false,
      message: isEn
        ? 'Offline Hindi pack download works inside the Android APK app.'
        : 'ऑफलाइन हिंदी पैक डाउनलोड Android APK ऐप में काम करता है।',
    };
  }
  try {
    const res = await OfflineSpeech.downloadOfflineModel({ language });
    return {
      ok: true,
      triggered: res?.triggered,
      openedSettings: res?.openedSettings,
      method: res?.method,
    };
  } catch (err) {
    return {
      ok: false,
      message: extractErrorMessage(
        err,
        isEn
          ? 'Could not start offline voice pack download.'
          : 'ऑफलाइन पैक डाउनलोड शुरू नहीं हो सका।'
      ),
    };
  }
}

export async function openAndroidVoiceSettings(): Promise<boolean> {
  if (!isNativeOfflineSpeechAvailable()) return false;
  try {
    await OfflineSpeech.openVoiceSettings();
    return true;
  } catch {
    return false;
  }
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

function getOfflineSpeechPlugin(): OfflineSpeechNativePlugin {
  return testOfflinePluginOverride || OfflineSpeech;
}

export function setVoiceInputOverridesForTest(overrides: {
  isNative?: boolean | null;
  nativePlugin?: NativeSpeechRecognitionPlugin | null;
  offlinePlugin?: OfflineSpeechNativePlugin | null;
  offlineSupport?: OfflineSupportInfo | null;
}): void {
  if (overrides.isNative !== undefined) {
    testNativePlatformOverride = overrides.isNative;
  }
  if (overrides.nativePlugin !== undefined) {
    testNativePluginOverride = overrides.nativePlugin;
  }
  if (overrides.offlinePlugin !== undefined) {
    testOfflinePluginOverride = overrides.offlinePlugin;
  }
  if (overrides.offlineSupport !== undefined) {
    testOfflineSupportOverride = overrides.offlineSupport;
    lastKnownOfflineSupport = overrides.offlineSupport;
  }
}

export function resetVoiceInputForTest(): void {
  testNativePlatformOverride = null;
  testNativePluginOverride = null;
  testOfflinePluginOverride = null;
  testOfflineSupportOverride = null;
  lastKnownOfflineSupport = null;
  isStartingNativeLock = false;
  activeCancelHandler = null;
  activeSessionToken += 1;
}

/**
 * Permission-Safe Hybrid Voice Recognition Controller (Android 11–16 & Web):
 * - Native Android:
 *   1. Immediately signals `onStarting` and ALWAYS checks/requests RECORD_AUDIO permission first.
 *   2. Offline (`navigator.onLine === false`): routes to pure-native `OfflineSpeech` plugin with
 *      session-safe multi-tier fallback (on-device hi-IN -> standard hi-IN -> en-IN), throttled
 *      `rmsLevel` live mic levels, and accurate `checkOfflineSupport()` error messaging.
 *   3. Online: keeps the proven 2-stage `@capacitor-community/speech-recognition` flow intact.
 * - Cancel semantics: `cancelActiveVoiceRecognition()` immediately aborts hardware/listeners and
 *   discards partial audio so stray noise is never submitted when the user taps the text box.
 */
export async function startVoiceRecognition(options: VoiceListenOptions): Promise<() => void> {
  const {
    language = 'hi-IN',
    onStarting,
    onStart,
    onPartialResult,
    onRmsChange,
    onResult,
    onError,
    onFallbackToKeyboard,
    onEnd,
    preStopAudio,
    preStartDelayMs = DEFAULT_PRE_START_DELAY_MS,
    retryDelayMs = DEFAULT_RETRY_DELAY_MS,
    inactivityTimeoutMs = DEFAULT_INACTIVITY_TIMEOUT_MS,
    maxDurationMs = DEFAULT_MAX_DURATION_MS,
    offlineZeroPartialTimeoutMs = DEFAULT_OFFLINE_ZERO_PARTIAL_TIMEOUT_MS,
  } = options;

  if (isNativePlatformActive()) {
    if (isStartingNativeLock) {
      return () => {};
    }
    isStartingNativeLock = true;
    const sessionToken = ++activeSessionToken;
    const plugin = getNativeSpeechPlugin();
    const isOfflineNow =
      typeof navigator !== 'undefined' && navigator.onLine === false;
    // Unify BOTH Online (preferOffline: false) and Offline (preferOffline: true) on OfflineSpeechPlugin.
    // Preserve unit-test override behavior when a test injects ONLY testNativePluginOverride.
    const shouldUseOfflineNative =
      Boolean(testOfflinePluginOverride) || !testNativePluginOverride;
    const preferOfflineFlag = isOfflineNow;

    let latestTranscript = '';
    let startedEmitted = false;
    let submitted = false;
    let finalized = false;
    let cancelledByUser = false;
    let stopFallbackTimer: ReturnType<typeof setTimeout> | null = null;
    let inactivityTimer: ReturnType<typeof setTimeout> | null = null;
    let maxDurationTimer: ReturnType<typeof setTimeout> | null = null;
    let zeroPartialTimer: ReturnType<typeof setTimeout> | null = null;
    const listenerHandles: Array<{ remove: () => Promise<void> }> = [];
    const offlinePlugin = shouldUseOfflineNative ? getOfflineSpeechPlugin() : null;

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
      if (zeroPartialTimer) {
        clearTimeout(zeroPartialTimer);
        zeroPartialTimer = null;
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
        void (offlinePlugin ? offlinePlugin.removeAllListeners?.() : plugin.removeAllListeners?.())?.catch?.(() => {});
      } catch {
        // ignore cleanup failures
      }
    };

    const finalize = (rawText?: string) => {
      if (finalized) return;
      finalized = true;
      isStartingNativeLock = false;
      activeCancelHandler = null;
      cleanupListeners();

      const clean = cancelledByUser ? '' : (rawText ?? latestTranscript).trim();
      if (clean && !submitted) {
        submitted = true;
        onPartialResult?.(clean);
        onResult(clean);
      }
      onEnd?.();
    };

    const cancelImmediately = () => {
      if (finalized) return;
      cancelledByUser = true;
      latestTranscript = '';
      finalized = true;
      isStartingNativeLock = false;
      activeCancelHandler = null;
      cleanupListeners();
      try {
        if (offlinePlugin) {
          void offlinePlugin.cancelListening().catch(() => {});
        } else {
          void plugin.stop().catch(() => {});
        }
      } catch {
        // ignore cancel errors
      }
      onEnd?.();
    };

    activeCancelHandler = cancelImmediately;

    const stopAndFinalize = () => {
      if (finalized) return;
      try {
        if (offlinePlugin) {
          void offlinePlugin.stopListening().catch(() => {});
        } else {
          void plugin.stop().catch(() => {});
        }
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
        activeCancelHandler = null;
        onError?.(MIC_PERMISSION_DENIED_MSG);
        onFallbackToKeyboard?.();
        onEnd?.();
        return () => {};
      }

      // 1b. Unified pure-native SpeechRecognizer branch (BOTH Online & Offline on Android APK)
      if (offlinePlugin) {
        if (preStopAudio) {
          let wasSpeaking = false;
          try {
            const ret = await Promise.race([
              Promise.resolve().then(() => preStopAudio()),
              new Promise<void>((resolve) => setTimeout(resolve, CLEANUP_TIMEOUT_MS)),
            ]);
            wasSpeaking = ret === true;
          } catch {
            wasSpeaking = false;
          }
          // Smart TTS audio-focus release: wait 350ms ONLY if TTS was actively speaking
          if (wasSpeaking) {
            await delay(350);
          }
        }
        await withTimeout(Promise.resolve().then(() => offlinePlugin.cancelListening()), CLEANUP_TIMEOUT_MS);
        if (isStale() || cancelledByUser) return () => {};
        if (typeof offlinePlugin.removeAllListeners === 'function') {
          await withTimeout(Promise.resolve().then(() => offlinePlugin.removeAllListeners!()), CLEANUP_TIMEOUT_MS);
        }

        // Refresh support info quickly (bounded) when offline so error 7 knows whether Hindi pack is installed
        const supportInfo = preferOfflineFlag
          ? getLastKnownOfflineSupport() ||
            (await Promise.race([
              checkOfflineSpeechSupport(),
              new Promise<OfflineSupportInfo | null>((resolve) =>
                setTimeout(() => resolve(null), 600)
              ),
            ]))
          : getLastKnownOfflineSupport();
        const hiInstalled = Boolean(supportInfo?.hiInstalled);
        const isEn = language.toLowerCase().startsWith('en');
        const permDeniedMsg = isEn ? MIC_PERMISSION_DENIED_MSG_EN : MIC_PERMISSION_DENIED_MSG_HI;
        const extractBestText = (data: { matches?: string[]; text?: string } | undefined): string => {
          const fromMatches = data?.matches?.[0]?.trim() || '';
          if (fromMatches) return fromMatches;
          return typeof data?.text === 'string' ? data.text.trim() : '';
        };

        let gotAnyPartial = false;
        let readyFallbackTimer: ReturnType<typeof setTimeout> | null = null;
        const clearReadyFallbackTimer = () => {
          if (readyFallbackTimer) {
            clearTimeout(readyFallbackTimer);
            readyFallbackTimer = null;
          }
        };

        const armZeroPartialTimeout = () => {
          if (zeroPartialTimer) clearTimeout(zeroPartialTimer);
          zeroPartialTimer = setTimeout(() => {
            if (!finalized && !cancelledByUser && !gotAnyPartial && !latestTranscript.trim()) {
              finalized = true;
              isStartingNativeLock = false;
              activeCancelHandler = null;
              clearReadyFallbackTimer();
              cleanupListeners();
              try {
                void offlinePlugin.cancelListening().catch(() => {});
              } catch {
                // ignore
              }
              if (preferOfflineFlag) {
                const errPayload = getOfflineVoiceErrorPayload(
                  hiInstalled ? 7 : 13,
                  language,
                  hiInstalled
                );
                onError?.(errPayload.message, {
                  offlinePackNeeded: errPayload.offlinePackNeeded,
                  code: hiInstalled ? 7 : 13,
                });
              } else {
                onError?.(
                  isEn ? OFFLINE_NO_SPEECH_MATCH_EN : OFFLINE_NO_SPEECH_MATCH_HI,
                  { offlinePackNeeded: false, code: 7 }
                );
              }
              onFallbackToKeyboard?.();
              onEnd?.();
            }
          }, offlineZeroPartialTimeoutMs);
        };

        const stateSub = await offlinePlugin.addListener('listeningState', (data: { status?: string }) => {
          if (data?.status === 'started') {
            clearReadyFallbackTimer();
            // If a late "started" arrives right after user cancelled/started typing, kill hardware mic immediately
            if (isStale() || cancelledByUser) {
              try {
                void offlinePlugin.cancelListening().catch(() => {});
              } catch {
                // ignore
              }
              return;
            }
            emitStartedOnce();
            armZeroPartialTimeout();
          } else if (data?.status === 'stopped') {
            clearReadyFallbackTimer();
            if (isStale()) return;
            finalize(latestTranscript);
          }
        });
        listenerHandles.push(stateSub);

        const rmsSub = await offlinePlugin.addListener('rmsLevel', (data: { rms?: number }) => {
          if (isStale() || cancelledByUser) return;
          const val = Number(data?.rms ?? 0);
          if (Number.isFinite(val)) {
            onRmsChange?.(val);
          }
        });
        listenerHandles.push(rmsSub);

        const partialSub = await offlinePlugin.addListener(
          'partialResults',
          (data: { matches?: string[]; text?: string }) => {
            if (isStale() || cancelledByUser) return;
            const partial = extractBestText(data);
            if (partial) {
              clearReadyFallbackTimer();
              emitStartedOnce();
              gotAnyPartial = true;
              if (zeroPartialTimer) {
                clearTimeout(zeroPartialTimer);
                zeroPartialTimer = null;
              }
              latestTranscript = partial;
              onPartialResult?.(partial);
              resetInactivityWatchdog();
            }
          }
        );
        listenerHandles.push(partialSub);

        const finalSub = await offlinePlugin.addListener(
          'finalResults',
          (data: { matches?: string[]; text?: string }) => {
            clearReadyFallbackTimer();
            if (isStale() || cancelledByUser) return;
            const best = extractBestText(data) || latestTranscript;
            if (best) {
              gotAnyPartial = true;
              latestTranscript = best;
            }
            finalize(best);
          }
        );
        listenerHandles.push(finalSub);

        const tryOnlinePopupFallback = async (): Promise<boolean> => {
          if (preferOfflineFlag || isStale() || cancelledByUser) return false;
          try {
            const res = await plugin.start({
              language,
              maxResults: 3,
              partialResults: false,
              popup: true,
              prompt: STAGE2_POPUP_PROMPT,
            });
            if (isStale() || cancelledByUser) return true;
            const matched = (res as { matches?: string[] } | void)?.matches?.[0]?.trim() || '';
            finalize(matched || latestTranscript);
            return true;
          } catch {
            return false;
          }
        };

        const errSub = await offlinePlugin.addListener(
          'speechError',
          (data: { code?: number; message?: string }) => {
            clearReadyFallbackTimer();
            if (isStale() || cancelledByUser) return;
            const code = Number(data?.code ?? -1);
            const rawMsg = String(data?.message || '').trim();
            if (latestTranscript.trim()) {
              finalize(latestTranscript);
              return;
            }

            // Last-resort online-only popup:true fallback on error 3 (AUDIO), 5 (CLIENT), or 8 (BUSY)
            if (
              !preferOfflineFlag &&
              !testOfflinePluginOverride &&
              (code === 3 || code === 5 || code === 8)
            ) {
              void tryOnlinePopupFallback().then((handled) => {
                if (handled || finalized || cancelledByUser) return;
                finalized = true;
                isStartingNativeLock = false;
                activeCancelHandler = null;
                cleanupListeners();
                onError?.(
                  isEn
                    ? `Microphone busy — please tap again (${rawMsg || code})`
                    : `माइक व्यस्त है — कृपया फिर से टैप करें (${rawMsg || code})`,
                  { offlinePackNeeded: false, code }
                );
                onFallbackToKeyboard?.();
                onEnd?.();
              });
              return;
            }

            finalized = true;
            isStartingNativeLock = false;
            activeCancelHandler = null;
            cleanupListeners();

            if (/permission/i.test(rawMsg) || code === 9) {
              onError?.(permDeniedMsg, { offlinePackNeeded: false, code: 9 });
            } else if (preferOfflineFlag || code === 12 || code === 13) {
              const effectiveHiInstalled =
                getLastKnownOfflineSupport()?.hiInstalled ?? hiInstalled;
              const errPayload = getOfflineVoiceErrorPayload(code, language, effectiveHiInstalled);
              onError?.(errPayload.message, {
                offlinePackNeeded: errPayload.offlinePackNeeded,
                code,
              });
            } else if (code === 7 || code === 6) {
              onError?.(
                isEn ? OFFLINE_NO_SPEECH_MATCH_EN : OFFLINE_NO_SPEECH_MATCH_HI,
                { offlinePackNeeded: false, code }
              );
            } else {
              onError?.(
                isEn
                  ? rawMsg || 'Could not start microphone — please tap again.'
                  : `माइक शुरू नहीं हो सका — ${rawMsg || 'कृपया फिर से कोशिश करें।'}`,
                { offlinePackNeeded: false, code }
              );
            }
            onFallbackToKeyboard?.();
            onEnd?.();
          }
        );
        listenerHandles.push(errSub);

        const fallbackLanguage = isEn ? 'hi-IN' : 'en-IN';
        await offlinePlugin.startListening({
          language,
          fallbackLanguage,
          preferOffline: preferOfflineFlag,
        });
        if (isStale() || cancelledByUser) {
          clearReadyFallbackTimer();
          cleanupListeners();
          try {
            void offlinePlugin.cancelListening().catch(() => {});
          } catch {
            // ignore
          }
          return () => {};
        }
        // Do NOT fake emitStartedOnce() here! Wait strictly for genuine hardware onReadyForSpeech.
        // Safety JS backstop (8s, > native 3.5s watchdog + 300ms retry + 3.5s second attempt)
        readyFallbackTimer = setTimeout(() => {
          readyFallbackTimer = null;
          if (!finalized && !cancelledByUser && !startedEmitted) {
            finalized = true;
            isStartingNativeLock = false;
            activeCancelHandler = null;
            cleanupListeners();
            try {
              void offlinePlugin.cancelListening().catch(() => {});
            } catch {
              // ignore
            }
            onError?.(
              isEn
                ? 'Microphone busy — please tap again.'
                : 'माइक व्यस्त है — कृपया फिर से टैप करें।',
              { offlinePackNeeded: false, code: 8 }
            );
            onFallbackToKeyboard?.();
            onEnd?.();
          }
        }, 8500);
        return () => {
          clearReadyFallbackTimer();
          stopAndFinalize();
        };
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
    let cancelledByUser = false;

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
      activeCancelHandler = null;
      clearTimers();
      try {
        recognition.stop();
      } catch {
        // ignore
      }
      const clean = cancelledByUser ? '' : accumulatedTranscript.trim();
      if (clean && !submitted) {
        submitted = true;
        onResult(clean);
      } else if (!clean && !cancelledByUser) {
        onFallbackToKeyboard?.();
      }
      onEnd?.();
    };

    activeCancelHandler = () => {
      if (finalized) return;
      cancelledByUser = true;
      accumulatedTranscript = '';
      finalized = true;
      activeCancelHandler = null;
      clearTimers();
      try {
        if (typeof recognition.abort === 'function') {
          recognition.abort();
        } else {
          recognition.stop();
        }
      } catch {
        // ignore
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
      if (finalized || cancelledByUser) return;
      onStart?.();
      resetPauseTimer();
      maxDurationTimer = setTimeout(() => {
        finalizeSpeech();
      }, maxDurationMs);
    };

    recognition.onresult = (event: any) => {
      if (finalized || cancelledByUser) return;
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
      if (cancelledByUser) return;
      if (accumulatedTranscript.trim()) {
        finalizeSpeech();
      } else if (!finalized) {
        finalized = true;
        activeCancelHandler = null;
        const code = String(ev?.error || '');
        if (code === 'not-allowed' || code === 'service-not-allowed') {
          onError?.(MIC_PERMISSION_DENIED_MSG);
        } else if (code === 'audio-capture') {
          onError?.('माइक उपलब्ध नहीं है या किसी दूसरे ऐप में चल रहा है (No microphone found)');
        } else if (code === 'network') {
          const isOffline = typeof navigator !== 'undefined' && navigator.onLine === false;
          onError?.(
            isOffline
              ? formatOfflineVoiceError('network', language)
              : 'वॉइस पहचान के लिए इंटरनेट कनेक्शन चेक करें (Network error)',
            isOffline ? { offlinePackNeeded: true } : undefined
          );
        } else if (code && code !== 'aborted' && code !== 'no-speech') {
          const isOffline = typeof navigator !== 'undefined' && navigator.onLine === false;
          onError?.(
            formatOfflineVoiceError(`माइक एरर: ${code}`, language),
            isOffline ? { offlinePackNeeded: true } : undefined
          );
        }
        onFallbackToKeyboard?.();
        onEnd?.();
      }
    };

    recognition.onend = () => {
      if (!finalized) {
        if (!cancelledByUser && accumulatedTranscript.trim()) {
          finalizeSpeech();
        } else {
          finalized = true;
          activeCancelHandler = null;
          clearTimers();
          onEnd?.();
        }
      }
    };

    recognition.start();

    return () => {
      clearTimers();
      if (!finalized) {
        if (!cancelledByUser && accumulatedTranscript.trim()) {
          finalizeSpeech();
        } else {
          finalized = true;
          activeCancelHandler = null;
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
