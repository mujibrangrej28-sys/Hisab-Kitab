import { Capacitor } from '@capacitor/core';
import { SpeechRecognition } from '@capacitor-community/speech-recognition';

export interface VoiceListenOptions {
  language?: string;
  onStart?: () => void;
  onResult: (transcript: string) => void;
  onError: (message: string) => void;
  onEnd?: () => void;
}

/**
 * Unified On-Device Voice Recognition helper:
 * - On Android/iOS Capacitor WebView: uses @capacitor-community/speech-recognition
 *   and requests RECORD_AUDIO permissions before listening.
 * - On Desktop/Mobile browsers: falls back to standard Web Speech API.
 */
export async function startVoiceRecognition(options: VoiceListenOptions): Promise<() => void> {
  const { language = 'en-IN', onStart, onResult, onError, onEnd } = options;

  if (Capacitor.isNativePlatform()) {
    try {
      const { available } = await SpeechRecognition.available();
      if (!available) {
        onError('Speech recognition service is not available on this device.');
        onEnd?.();
        return () => {};
      }

      const permStatus = await SpeechRecognition.requestPermissions();
      if (permStatus.speechRecognition !== 'granted') {
        onError('Microphone permission denied. Please allow Microphone access in Android Settings.');
        onEnd?.();
        return () => {};
      }

      onStart?.();

      const result = await SpeechRecognition.start({
        language,
        maxResults: 3,
        prompt: 'Speak in Hinglish (e.g. "GPay se 250 doodh ke liye")',
        partialResults: false,
        popup: true,
      });

      const transcript = result?.matches?.[0]?.trim();
      if (transcript) {
        onResult(transcript);
      } else {
        onError('Could not hear clearly. Please tap the mic and try again.');
      }
      onEnd?.();
    } catch (err: any) {
      const msg = err?.message || String(err);
      if (msg.toLowerCase().includes('cancel') || msg.toLowerCase().includes('no match')) {
        onError('No speech detected. Tap the mic to try again.');
      } else {
        onError(`Native voice error: ${msg}`);
      }
      onEnd?.();
    }

    return () => {
      SpeechRecognition.stop().catch(() => {});
    };
  }

  // Web Browser Fallback (Desktop Chrome / Edge / Safari)
  const WebSpeechRecognition =
    (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;

  if (!WebSpeechRecognition) {
    onError(
      'Voice recognition is not supported in this browser. Type your Hinglish phrase or tap a quick chip.'
    );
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
      }
      onEnd?.();
    };

    recognition.onerror = (event: any) => {
      const errType = event?.error || 'unknown';
      if (errType === 'not-allowed') {
        onError('Microphone access blocked by browser. Allow mic access or type directly.');
      } else if (errType === 'no-speech') {
        onError('No speech detected. Please try speaking again.');
      } else {
        onError(`Voice recognition error: ${errType}. You can type directly.`);
      }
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
  } catch (err: any) {
    onError(err?.message || 'Unable to start voice recognition.');
    onEnd?.();
    return () => {};
  }
}
