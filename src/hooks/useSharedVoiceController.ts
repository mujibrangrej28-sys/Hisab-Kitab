import { useCallback, useEffect, useRef, useState } from 'react';
import {
  startVoiceRecognition,
  cancelActiveVoiceRecognition,
  checkOfflineSpeechSupport,
  type OfflineSupportInfo,
  type VoiceErrorMeta,
} from '../utils/voiceInput';
import { isTtsSpeaking, stopSpeakingAsync } from '../utils/ttsEngine';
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
 * transcript submission per session, emits live `rmsLevel`, refreshes real
 * offline pack availability, and supports instant cancel when typing.
 */
export function useSharedVoiceController(options: UseSharedVoiceControllerOptions) {
  const [voicePhase, setVoicePhase] = useState<SharedVoicePhase>('idle');
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const [voiceErrorCode, setVoiceErrorCode] = useState<number | null>(null);
  const [offlinePackNeeded, setOfflinePackNeeded] = useState(false);
  const [rmsLevel, setRmsLevel] = useState(0);
  const [offlineSupport, setOfflineSupport] = useState<OfflineSupportInfo | null>(null);

  const stopMicRef = useRef<(() => void) | null>(null);
  const startingRef = useRef(false);
  const submittedRef = useRef(false);
  const cancelledByUserRef = useRef(false);
  const jsSessionIdRef = useRef(0);
  const callbacksRef = useRef(options);
  callbacksRef.current = options;

  const refreshOfflineSupport = useCallback(async () => {
    const info = await checkOfflineSpeechSupport();
    setOfflineSupport(info);
    return info;
  }, []);

  useEffect(() => {
    void refreshOfflineSupport();
    if (typeof window === 'undefined') return;
    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        void refreshOfflineSupport();
      }
    };
    const onOnline = () => {
      setVoiceError(null);
      setVoiceErrorCode(null);
      setOfflinePackNeeded(false);
      void refreshOfflineSupport();
    };
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('online', onOnline);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('online', onOnline);
    };
  }, [refreshOfflineSupport]);

  const stopVoice = useCallback(() => {
    startingRef.current = false;
    setRmsLevel(0);
    const stopper = stopMicRef.current;
    stopMicRef.current = null;
    if (stopper) {
      stopper();
    } else {
      setVoicePhase('idle');
    }
  }, []);

  const cancelVoiceImmediate = useCallback(() => {
    jsSessionIdRef.current += 1;
    cancelledByUserRef.current = true;
    submittedRef.current = true;
    startingRef.current = false;
    stopMicRef.current = null;
    setRmsLevel(0);
    cancelActiveVoiceRecognition();
    setVoicePhase('idle');
  }, []);

  const startVoice = useCallback(async (language = 'hi-IN') => {
    if (startingRef.current || stopMicRef.current) return;
    const myJsSessionId = ++jsSessionIdRef.current;
    startingRef.current = true;
    submittedRef.current = false;
    cancelledByUserRef.current = false;
    setVoiceError(null);
    setVoiceErrorCode(null);
    setOfflinePackNeeded(false);
    setRmsLevel(0);
    setVoicePhase('starting');
    callbacksRef.current.onBeforeStart?.();
    unlockSpeechSynthesis();

    let sessionEnded = false;
    const isActive = () =>
      myJsSessionId === jsSessionIdRef.current &&
      !sessionEnded &&
      !cancelledByUserRef.current;

    try {
      const stop = await startVoiceRecognition({
        language,
        preStopAudio: async () => {
          const wasSpeaking = isTtsSpeaking();
          await stopSpeakingAsync();
          return wasSpeaking;
        },
        onStarting: () => {
          if (isActive()) {
            setVoicePhase('starting');
          }
        },
        onStart: () => {
          if (!isActive()) {
            // Late hardware started after cancel -> immediately kill native mic
            cancelActiveVoiceRecognition();
            return;
          }
          startingRef.current = false;
          setVoicePhase('listening');
        },
        onPartialResult: (partial) => {
          if (isActive()) {
            callbacksRef.current.onPartialResult?.(partial);
          }
        },
        onRmsChange: (rmsDb) => {
          if (isActive()) {
            // Normalize typical Android RMS dB range (-2 .. 10) into 0 .. 1
            const norm = Math.max(0, Math.min(1, (rmsDb + 2) / 12));
            setRmsLevel(norm);
          }
        },
        onResult: (finalText) => {
          if (myJsSessionId !== jsSessionIdRef.current || submittedRef.current || cancelledByUserRef.current) {
            return;
          }
          submittedRef.current = true;
          sessionEnded = true;
          startingRef.current = false;
          stopMicRef.current = null;
          setRmsLevel(0);
          setVoicePhase('idle');
          const clean = finalText.trim();
          if (clean) {
            callbacksRef.current.onResult(clean);
          }
        },
        onError: (err: string, meta?: VoiceErrorMeta) => {
          if (myJsSessionId !== jsSessionIdRef.current) return;
          sessionEnded = true;
          startingRef.current = false;
          stopMicRef.current = null;
          setRmsLevel(0);
          setVoicePhase('idle');
          if (!cancelledByUserRef.current) {
            setVoiceErrorCode(meta?.code ?? null);
            setOfflinePackNeeded(Boolean(meta?.offlinePackNeeded));
            setVoiceError(err);
          }
        },
        onFallbackToKeyboard: () => {
          if (myJsSessionId !== jsSessionIdRef.current) return;
          sessionEnded = true;
          startingRef.current = false;
          stopMicRef.current = null;
          setRmsLevel(0);
          setVoicePhase('idle');
          if (!cancelledByUserRef.current) {
            callbacksRef.current.onFallbackToKeyboard?.();
          }
        },
        onEnd: () => {
          if (myJsSessionId !== jsSessionIdRef.current) return;
          sessionEnded = true;
          startingRef.current = false;
          stopMicRef.current = null;
          setRmsLevel(0);
          setVoicePhase('idle');
        },
      });
      if (isActive()) {
        // Keep stopMicRef & 'starting' phase alive while waiting for genuine native onReadyForSpeech
        stopMicRef.current = stop;
      }
    } catch (err) {
      if (myJsSessionId !== jsSessionIdRef.current) return;
      sessionEnded = true;
      stopMicRef.current = null;
      setRmsLevel(0);
      setVoicePhase('idle');
      if (!cancelledByUserRef.current) {
        const detail = err instanceof Error && err.message.trim() ? `: ${err.message.trim()}` : '';
        setVoiceError(
          language.toLowerCase().startsWith('en')
            ? `Could not start microphone${detail}`
            : `माइक शुरू नहीं हो सका${detail}`
        );
      }
    } finally {
      if (myJsSessionId === jsSessionIdRef.current) {
        startingRef.current = false;
      }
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
    voiceErrorCode,
    offlinePackNeeded,
    rmsLevel,
    offlineSupport,
    refreshOfflineSupport,
    setVoiceError,
    setOfflinePackNeeded,
    startVoice,
    stopVoice,
    cancelVoiceImmediate,
    cancelListening: cancelVoiceImmediate,
    toggleVoice,
  };
}
