import { Capacitor } from '@capacitor/core';
import { SpeechRecognition } from '@capacitor-community/speech-recognition';

export interface VoiceListenOptions {
  language?: string;
  onStart?: () => void;
  onResult: (transcript: string) => void;
  onFallbackToKeyboard?: () => void;
  onEnd?: () => void;
}

/**
 * Unified On-Device Voice Recognition helper:
 * - On Android/iOS Capacitor WebView: uses @capacitor-community/speech-recognition,
 *   requests RECORD_AUDIO permissions via SpeechRecognition.requestPermissions(),
 *   supports hi-IN / en-IN, and if popup: false throws error 0 on OEM Android ROMs,
 *   automatically retries with popup: true (standard Android recognition prompt).
 * - If unavailable or blocked, triggers onFallbackToKeyboard() so the text input
 *   is focused (inputMode="text") for seamless phone keyboard voice typing (Gboard mic)
 *   without ever showing raw technical error banners.
 */
export async function startVoiceRecognition(options: VoiceListenOptions): Promise<() => void> {
  const { language = 'en-IN', onStart, onResult, onFallbackToKeyboard, onEnd } = options;

  if (Capacitor.isNativePlatform()) {
    try {
      const { available } = await SpeechRecognition.available();
      if (!available) {
        onFallbackToKeyboard?.();
        onEnd?.();
        return () => {};
      }

      const permStatus = await SpeechRecognition.requestPermissions();
      if (permStatus.speechRecognition !== 'granted') {
        onFallbackToKeyboard?.();
        onEnd?.();
        return () => {};
      }

      onStart?.();

      let matches: string[] | undefined;

      try {
        // First attempt: inline recognition (popup: false)
        const resInline = await SpeechRecognition.start({
          language,
          maxResults: 3,
          prompt: 'Speak in Hinglish (e.g. "GPay se 250 doodh ke liye")',
          partialResults: false,
          popup: false,
        });
        matches = resInline?.matches;
      } catch {
        // OEM Android ROM fallback when popup: false throws error 0: retry with standard recognition dialog
        const resPopup = await SpeechRecognition.start({
          language,
          maxResults: 3,
          prompt: 'Speak in Hinglish (e.g. "GPay se 250 doodh ke liye")',
          partialResults: false,
          popup: true,
        });
        matches = resPopup?.matches;
      }

      const transcript = matches?.[0]?.trim();
      if (transcript) {
        onResult(transcript);
      } else {
        onFallbackToKeyboard?.();
      }
      onEnd?.();
    } catch {
      onFallbackToKeyboard?.();
      onEnd?.();
    }

    return () => {
      SpeechRecognition.stop().catch(() => {});
    };
  }

  // Web Browser Speech Recognition (Desktop / Mobile Chrome)
  const WebSpeechRecognition =
    (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;

  if (!WebSpeechRecognition) {
    onFallbackToKeyboard?.();
    onEnd?.();
    return () => {};
  }

  try {
    const recognition = new WebSpeechRecognition();
    recognition.continuous = false;
    recognition.interimResults = false;
    recognition.lang = language;

    recognition.onstart = () => {
      onStart?.();
    };

    recognition.onresult = (event: any) => {
      const transcript = event?.results?.[0]?.[0]?.transcript?.trim();
      if (transcript) {
        onResult(transcript);
      } else {
        onFallbackToKeyboard?.();
      }
      onEnd?.();
    };

    recognition.onerror = () => {
      onFallbackToKeyboard?.();
      onEnd?.();
    };

    recognition.onend = () => {
      onEnd?.();
    };

    recognition.start();

    return () => {
      try {
        recognition.stop();
      } catch {
        // ignore
      }
    };
  } catch {
    onFallbackToKeyboard?.();
    onEnd?.();
    return () => {};
  }
}
