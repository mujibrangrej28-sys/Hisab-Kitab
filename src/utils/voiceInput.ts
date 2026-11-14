import { Capacitor } from '@capacitor/core';
import { SpeechRecognition } from '@capacitor-community/speech-recognition';

export interface VoiceListenOptions {
  language?: string;
  onStart?: () => void;
  onPartialResult?: (partialTranscript: string) => void;
  onResult: (transcript: string) => void;
  onFallbackToKeyboard?: () => void;
  onEnd?: () => void;
}

/**
 * Unified On-Device Voice Recognition helper:
 * - Supports live interim speech preview (onPartialResult) and a 3-second pause tolerance
 *   so users can speak full itemized sentences ("Sharma dukan se 20 kilo shakkar 880 me")
 *   without getting cut off early.
 * - Completely suppresses "Native voice error: 0" warning banners and falls back
 *   to the native phone keyboard mic cleanly.
 */
export async function startVoiceRecognition(options: VoiceListenOptions): Promise<() => void> {
  const {
    language = 'en-IN',
    onStart,
    onPartialResult,
    onResult,
    onFallbackToKeyboard,
    onEnd,
  } = options;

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
        const resInline = await SpeechRecognition.start({
          language,
          maxResults: 3,
          prompt: 'Speak in Hindi or Hinglish (e.g. "Sharma dukan se 20 kilo shakkar 880 me")',
          partialResults: false,
          popup: false,
        });
        matches = resInline?.matches;
      } catch {
        // Silently suppress OEM Android ROM "Native voice error: 0" and retry with popup dialog
        const resPopup = await SpeechRecognition.start({
          language,
          maxResults: 3,
          prompt: 'Speak in Hindi or Hinglish (e.g. "Sharma dukan se 20 kilo shakkar 880 me")',
          partialResults: false,
          popup: true,
        });
        matches = resPopup?.matches;
      }

      const transcript = matches?.[0]?.trim();
      if (transcript) {
        onPartialResult?.(transcript);
        onResult(transcript);
      } else {
        onFallbackToKeyboard?.();
      }
      onEnd?.();
    } catch {
      // Never show "Native voice error: 0" banners; cleanly focus keyboard mic input
      onFallbackToKeyboard?.();
      onEnd?.();
    }

    return () => {
      SpeechRecognition.stop().catch(() => {});
    };
  }

  // Web Browser Speech Recognition (Desktop / Mobile Chrome) with 3-second pause tolerance
  const WebSpeechRecognition =
    (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;

  if (!WebSpeechRecognition) {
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

    recognition.onerror = () => {
      if (pauseTimer) clearTimeout(pauseTimer);
      if (accumulatedTranscript.trim()) {
        finalizeSpeech();
      } else {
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
      finalized = true;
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
