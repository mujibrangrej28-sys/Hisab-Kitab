import { useCallback, useEffect, useRef, useState } from 'react';
import {
  startVoiceRecognition,
  cancelActiveVoiceRecognition,
  type VoiceErrorMeta,
} from '../utils/voiceInput';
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
 * starting, shows honest `starting` vs `listening` states, guarantees single
 * transcript submission per session, and supports instant cancel when typing.
 */
export function useSharedVoiceController(options: UseSharedVoiceControllerOptions) {
  const [voicePhase, setVoicePhase] = useState<SharedVoicePhase>('idle');
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const [offlinePackNeeded, setOfflinePackNeeded] = useState(false);

  const stopMicRef = useRef<(() => void) | null>(null);
  const startingRef = useRef(false);
  const submittedRef = useRef(false);
  const cancelledByUserRef = useRef(false);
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
    cancelledByUserRef.current = true;
    submittedRef.current = true;
    startingRef.current = false;
    stopMicRef.current = null;
    cancelActiveVoiceRecognition();
    setVoicePhase('idle');
  }, []);

  const startVoice = useCallback(async (language = 'hi-IN') => {
    if (startingRef.current || stopMicRef.current) return;
    startingRef.current = true;
    submittedRef.current = false;
    cancelledByUserRef.current = false;
    setVoiceError(null);
    setOfflinePackNeeded(false);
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
          if (!sessionEnded && !cancelledByUserRef.current) {
            setVoicePhase('starting');
          }
        },
        onStart: () => {
          if (!sessionEnded && !cancelledByUserRef.current) {
            listeningStarted = true;
            startingRef.current = false;
            setVoicePhase('listening');
          }
        },
        onPartialResult: (partial) => {
          if (!sessionEnded && !cancelledByUserRef.current) {
            callbacksRef.current.onPartialResult?.(partial);
          }
        },
        onResult: (finalText) => {
          if (submittedRef.current || cancelledByUserRef.current) return;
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
        onError: (err: string, meta?: VoiceErrorMeta) => {
          sessionEnded = true;
          startingRef.current = false;
          stopMicRef.current = null;
          setVoicePhase('idle');
          if (!cancelledByUserRef.current) {
            setOfflinePackNeeded(Boolean(meta?.offlinePackNeeded));
            setVoiceError(err);
          }
        },
        onFallbackToKeyboard: () => {
          sessionEnded = true;
          startingRef.current = false;
          stopMicRef.current = null;
          setVoicePhase('idle');
          if (!cancelledByUserRef.current) {
            callbacksRef.current.onFallbackToKeyboard?.();
          }
        },
        onEnd: () => {
          sessionEnded = true;
          startingRef.current = false;
          stopMicRef.current = null;
          setVoicePhase('idle');
        },
      });
      if (!sessionEnded && !cancelledByUserRef.current) {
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
      if (!cancelledByUserRef.current) {
        const detail = err instanceof Error && err.message.trim() ? `: ${err.message.trim()}` : '';
        setVoiceError(`माइक शुरू नहीं हो सका${detail}`);
      }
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
      cancelledByUserRef.current = true;
      cancelActiveVoiceRecognition();
      stopMicRef.current = null;
      startingRef.current = false;
    };
  }, []);

  return {
    voicePhase,
    isStarting: voicePhase === 'starting',
    isListening: voicePhase === 'listening',
    voiceError,
    offlinePackNeeded,
    setVoiceError,
    setOfflinePackNeeded,
    startVoice,
    stopVoice,
    cancelVoiceImmediate,
    cancelListening: cancelVoiceImmediate,
    toggleVoice,
  };
}
