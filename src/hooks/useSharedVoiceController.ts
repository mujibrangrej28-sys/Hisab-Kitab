import { useCallback, useEffect, useRef, useState } from 'react';
import { startVoiceRecognition } from '../utils/voiceInput';
import { stopSpeakingAsync } from '../utils/ttsEngine';
import { unlockSpeechSynthesis } from '../utils/botSpeech';

export type SharedVoicePhase = 'idle' | 'starting' | 'listening';

interface UseSharedVoiceControllerOptions {
  onPartialResult?: (partial: string) => void;
  onResult: (finalTranscript: string) => void;
  onFallbackToKeyboard?: () => void;
  onBeforeStart?: () => void;
}

/**
 * Single shared voice capture hook used by BOTH the Home floating green mic
 * and the Hisab AI drawer mic button. Prevents double-taps, stops TTS before
 * starting, shows honest `starting` vs `listening` states, and guarantees
 * single transcript submission per session.
 */
export function useSharedVoiceController(options: UseSharedVoiceControllerOptions) {
  const [voicePhase, setVoicePhase] = useState<SharedVoicePhase>('idle');
  const [voiceError, setVoiceError] = useState<string | null>(null);

  const stopMicRef = useRef<(() => void) | null>(null);
  const startingRef = useRef(false);
  const submittedRef = useRef(false);
  const callbacksRef = useRef(options);
  callbacksRef.current = options;

  const stopVoice = useCallback(() => {
    startingRef.current = false;
    const stopper = stopMicRef.current;
    stopMicRef.current = null;
    if (stopper) {
      stopper();
    } else {
      setVoicePhase('idle');
    }
  }, []);

  const cancelVoiceImmediate = useCallback(() => {
    startingRef.current = false;
    const stopper = stopMicRef.current;
    stopMicRef.current = null;
    stopper?.();
    setVoicePhase('idle');
  }, []);

  const startVoice = useCallback(async (language = 'hi-IN') => {
    if (startingRef.current || stopMicRef.current) return;
    startingRef.current = true;
    submittedRef.current = false;
    setVoiceError(null);
    setVoicePhase('starting');
    callbacksRef.current.onBeforeStart?.();
    unlockSpeechSynthesis();

    let sessionEnded = false;
    let listeningStarted = false;

    try {
      const stop = await startVoiceRecognition({
        language,
        preStopAudio: stopSpeakingAsync,
        onStarting: () => {
          if (!sessionEnded) setVoicePhase('starting');
        },
        onStart: () => {
          if (!sessionEnded) {
            listeningStarted = true;
            startingRef.current = false;
            setVoicePhase('listening');
          }
        },
        onPartialResult: (partial) => {
          if (!sessionEnded) callbacksRef.current.onPartialResult?.(partial);
        },
        onResult: (finalText) => {
          if (submittedRef.current) return;
          submittedRef.current = true;
          sessionEnded = true;
          startingRef.current = false;
          stopMicRef.current = null;
          setVoicePhase('idle');
          const clean = finalText.trim();
          if (clean) {
            callbacksRef.current.onResult(clean);
          }
        },
        onError: (err) => {
          sessionEnded = true;
          startingRef.current = false;
          stopMicRef.current = null;
          setVoicePhase('idle');
          setVoiceError(err);
        },
        onFallbackToKeyboard: () => {
          sessionEnded = true;
          startingRef.current = false;
          stopMicRef.current = null;
          setVoicePhase('idle');
          callbacksRef.current.onFallbackToKeyboard?.();
        },
        onEnd: () => {
          sessionEnded = true;
          startingRef.current = false;
          stopMicRef.current = null;
          setVoicePhase('idle');
        },
      });
      if (!sessionEnded) {
        stopMicRef.current = stop;
        if (!listeningStarted) {
          // If startVoiceRecognition returned a no-op without firing callbacks, unlock cleanly
          setVoicePhase((prev) => (prev === 'starting' ? 'idle' : prev));
          stopMicRef.current = null;
        }
      }
    } catch (err) {
      sessionEnded = true;
      stopMicRef.current = null;
      setVoicePhase('idle');
      const detail = err instanceof Error && err.message.trim() ? `: ${err.message.trim()}` : '';
      setVoiceError(`माइक शुरू नहीं हो सका${detail}`);
    } finally {
      startingRef.current = false;
    }
  }, []);

  const toggleVoice = useCallback(
    async (language = 'hi-IN') => {
      if (voicePhase === 'listening' || voicePhase === 'starting' || stopMicRef.current) {
        stopVoice();
        return;
      }
      await startVoice(language);
    },
    [voicePhase, startVoice, stopVoice]
  );

  useEffect(() => {
    return () => {
      stopMicRef.current?.();
      stopMicRef.current = null;
      startingRef.current = false;
    };
  }, []);

  return {
    voicePhase,
    isStarting: voicePhase === 'starting',
    isListening: voicePhase === 'listening',
    voiceError,
    setVoiceError,
    startVoice,
    stopVoice,
    cancelVoiceImmediate,
    toggleVoice,
  };
}
