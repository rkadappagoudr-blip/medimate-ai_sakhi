import { useState, useEffect, useRef, useCallback } from 'react';
import { api } from '../services/api';
import {
  VoiceStateManager,
  CanonicalVoiceState,
  LegacySakhiVoiceState,
  MicInitStatus,
  WakeEngineStatus,
  AiProcessingStatus,
  PlaybackStatus,
  VoiceDiagnosticSnapshot,
  mapCanonicalToLegacyVoiceState,
  matchWakeWordInResults,
  redactTranscriptForLog,
} from '../services/voiceStateManager';

export type SakhiVoiceState = LegacySakhiVoiceState;
export type SakhiInteractionMode = 'voice_text' | 'voice_only' | 'text_only';

export type VoiceControlCommand =
  | 'stop'
  | 'listen'
  | 'resume'
  | 'repeat'
  | 'speak_slower'
  | 'mute'
  | 'text_mode'
  | 'voice_mode'
  | 'end_conversation';

export interface TranscriptAuditInfo {
  recordingId: number;
  rawWebSpeech: string;
  webSpeechConfidence: number;
  verifiedTranscript: string;
  verifiedConfidence: number;
  provider: 'gemini_audio' | 'web_speech_fallback';
  timestamp: string;
}

/**
 * Detect standalone UI voice commands without false-triggering on symptoms
 * (e.g. "My cough won't stop" must NOT trigger 'stop' during query listening).
 */
export function detectVoiceCommand(phrase: string, strictStandalone = false): VoiceControlCommand | null {
  const p = phrase.toLowerCase().trim().replace(/[.!?]+$/g, '');
  if (!p) return null;

  if (strictStandalone) {
    if (/^(stop\s+speaking|stop|be\s+quiet|pause|quiet)$/i.test(p)) return 'stop';
    if (/^(let\s+me\s+speak|i['’]?m\s+speaking|listen\s+to\s+me|listen)$/i.test(p)) return 'listen';
    if (/^(go\s+to\s+text\s+mode|switch\s+to\s+text(\s+mode)?|text\s+mode|text\s+only)$/i.test(p)) return 'text_mode';
    if (/^(go\s+to\s+voice\s+mode|switch\s+to\s+voice(\s+mode)?|voice\s+mode)$/i.test(p)) return 'voice_mode';
    if (/^(continue|resume|keep\s+speaking)$/i.test(p)) return 'resume';
    if (/^(repeat\s+that|say\s+that\s+again|repeat(\s+please)?|say\s+again)$/i.test(p)) return 'repeat';
    if (/^(speak\s+slowly|slow\s+down|speak\s+slower)$/i.test(p)) return 'speak_slower';
    if (/^(mute\s+voice|mute\s+audio|mute)$/i.test(p)) return 'mute';
    if (/^(end\s+conversation|exit\s+voice(\s+mode)?|goodbye\s*sakhi|bye\s*sakhi|goodbye)$/i.test(p)) {
      return 'end_conversation';
    }
    return null;
  }

  // Barge-in mode (while Sakhi is actively speaking)
  if (/\b(stop\s+speaking|stop|be\s+quiet|pause|quiet|shh)\b/i.test(p)) return 'stop';
  if (/\b(let\s+me\s+speak|i['’]?m\s+speaking|listen\s+to\s+me|listen)\b/i.test(p)) return 'listen';
  if (/\b(go\s+to\s+text\s+mode|switch\s+to\s+text(\s+mode)?|text\s+mode)\b/i.test(p)) return 'text_mode';
  if (/\b(go\s+to\s+voice\s+mode|switch\s+to\s+voice(\s+mode)?|voice\s+mode)\b/i.test(p)) return 'voice_mode';
  if (/\b(continue|resume|go\s+on|keep\s+speaking)\b/i.test(p)) return 'resume';
  if (/\b(repeat\s+that|say\s+that\s+again|repeat(\s+please)?|say\s+again)\b/i.test(p)) return 'repeat';
  if (/\b(speak\s+slowly|slow\s+down|speak\s+slower)\b/i.test(p)) return 'speak_slower';
  if (/\b(mute\s+voice|mute\s+audio|mute)\b/i.test(p)) return 'mute';
  if (/\b(end\s+conversation|exit\s+voice(\s+mode)?|goodbye\s*sakhi|bye\s*sakhi|goodbye)\b/i.test(p)) {
    return 'end_conversation';
  }
  return null;
}

function hasNegation(text: string): boolean {
  return /\b(not|no|never|don't|do not|didn't|did not|haven't|have not|hasn't|has not|isn't|is not|aren't|are not|can't|cannot|won't|without)\b/i.test(
    text
  );
}

interface UseSakhiVoiceOptions {
  language?: 'en' | 'kn';
  isSpeaking?: boolean;
  isPaused?: boolean;
  isVoiceMuted?: boolean;
  onWakeWordDetected?: (hasInlineQuery: boolean) => void;
  onQueryCaptured?: (query: string, audit?: TranscriptAuditInfo) => void;
  onTranscriptUnclear?: (clarificationPrompt: string) => void;
  onVoiceCommand?: (command: VoiceControlCommand) => void;
  onWaitingPrompt?: () => void;
}

export function useSakhiVoice({
  language = 'en',
  isSpeaking = false,
  isPaused = false,
  isVoiceMuted = false,
  onWakeWordDetected,
  onQueryCaptured,
  onTranscriptUnclear,
  onVoiceCommand,
  onWaitingPrompt,
}: UseSakhiVoiceOptions = {}) {
  const [interactionMode, setInteractionMode] = useState<SakhiInteractionMode>(() => {
    return (localStorage.getItem('medimate_interaction_mode') as SakhiInteractionMode) || 'voice_text';
  });
  const interactionModeRef = useRef<SakhiInteractionMode>(interactionMode);

  const [isContinuousMode, setIsContinuousMode] = useState<boolean>(() => {
    return localStorage.getItem('medimate_continuous_mode') === 'true';
  });
  const isContinuousModeRef = useRef<boolean>(isContinuousMode);

  const [wakeWordEnabled, setWakeWordEnabled] = useState<boolean>(() => {
    return localStorage.getItem('medimate_wakeword_enabled') !== 'false';
  });
  const wakeWordEnabledRef = useRef<boolean>(
    localStorage.getItem('medimate_wakeword_enabled') !== 'false'
  );

  // Centralized Voice State Machine
  const managerRef = useRef<VoiceStateManager>(new VoiceStateManager());
  const [canonicalState, setCanonicalState] = useState<CanonicalVoiceState>('IDLE');
  const [voiceState, setVoiceState] = useState<SakhiVoiceState>('idle');
  const [interimText, setInterimText] = useState<string>('');
  const [wakeHeardSnippet, setWakeHeardSnippet] = useState<string>('');
  const [audioLevel, setAudioLevel] = useState<number>(0);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [permissionState, setPermissionState] = useState<'prompt' | 'granted' | 'denied' | 'unsupported'>('prompt');
  const [isSupported, setIsSupported] = useState<boolean>(false);

  // Diagnostic state refs & snapshot
  const [micInitStatus, setMicInitStatus] = useState<MicInitStatus>('uninitialized');
  const [wakeEngineStatus, setWakeEngineStatus] = useState<WakeEngineStatus>('inactive');
  const [aiProcessingStatus, setAiProcessingStatus] = useState<AiProcessingStatus>('idle');
  const [rawTranscriptDiag, setRawTranscriptDiag] = useState<string>('');
  const [processedTranscriptDiag, setProcessedTranscriptDiag] = useState<string>('');
  const [diagnosticHistory, setDiagnosticHistory] = useState(managerRef.current.history);

  // Audio / Speech Recognition / MediaRecorder Refs
  const recognitionRef = useRef<any>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const recorderMimeRef = useRef<string>('audio/webm');
  const audioContextRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const animFrameRef = useRef<number | null>(null);

  // Isolated timers & session state refs
  const silenceTimerRef = useRef<any>(null);
  const wakeRestartTimerRef = useRef<any>(null);
  const queryHandoffTimerRef = useRef<any>(null);
  const ttsTailTimerRef = useRef<any>(null);
  const speakFallbackTimerRef = useRef<any>(null);
  const awaitingResponseTimerRef = useRef<any>(null);
  const waitingPromptCountRef = useRef<number>(0);

  const [isVoiceSessionActive, setIsVoiceSessionActive] = useState<boolean>(false);
  const voiceSessionActiveRef = useRef<boolean>(false);

  const isSpeakingRef = useRef<boolean>(isSpeaking);
  const prevIsSpeakingRef = useRef<boolean>(isSpeaking);
  const languageRef = useRef<'en' | 'kn'>(language);
  const currentTranscriptRef = useRef<string>('');
  const webSpeechConfidenceRef = useRef<number>(0);
  const hasAlternativesConflictRef = useRef<boolean>(false);
  const isSubmittedRef = useRef<boolean>(false);
  const lastSubmittedPhraseRef = useRef<string>('');
  const lastSubmittedAtRef = useRef<number>(0);
  const permissionStateRef = useRef<'prompt' | 'granted' | 'denied' | 'unsupported'>('prompt');
  const queryActiveRef = useRef<boolean>(false);
  const needsGestureWakeRef = useRef<boolean>(false);

  const onWakeDetectedRef = useRef(onWakeWordDetected);
  const onQueryCapturedRef = useRef(onQueryCaptured);
  const onTranscriptUnclearRef = useRef(onTranscriptUnclear);
  const onVoiceCommandRef = useRef(onVoiceCommand);
  const onWaitingPromptRef = useRef(onWaitingPrompt);

  useEffect(() => {
    onWakeDetectedRef.current = onWakeWordDetected;
    onQueryCapturedRef.current = onQueryCaptured;
    onTranscriptUnclearRef.current = onTranscriptUnclear;
    onVoiceCommandRef.current = onVoiceCommand;
    onWaitingPromptRef.current = onWaitingPrompt;
  }, [onWakeWordDetected, onQueryCaptured, onTranscriptUnclear, onVoiceCommand, onWaitingPrompt]);

  useEffect(() => {
    isSpeakingRef.current = isSpeaking;
  }, [isSpeaking]);

  useEffect(() => {
    languageRef.current = language;
  }, [language]);

  useEffect(() => {
    interactionModeRef.current = interactionMode;
  }, [interactionMode]);

  useEffect(() => {
    isContinuousModeRef.current = isContinuousMode;
  }, [isContinuousMode]);

  const devLog = useCallback((event: string, meta?: Record<string, any>) => {
    if (import.meta.env.DEV) {
      console.debug(`[SakhiVoice] ${event}`, meta || '');
    }
  }, []);

  const syncStateUI = useCallback((isWakeMoment = false) => {
    const mgr = managerRef.current;
    setCanonicalState(mgr.state);
    setVoiceState(mapCanonicalToLegacyVoiceState(mgr.state, mgr.sessionMode, isWakeMoment));
    setDiagnosticHistory(mgr.history);
  }, []);

  const clearAwaitingResponseTimer = useCallback(() => {
    if (awaitingResponseTimerRef.current) {
      clearTimeout(awaitingResponseTimerRef.current);
      awaitingResponseTimerRef.current = null;
    }
  }, []);

  const clearAllTimers = useCallback(() => {
    clearAwaitingResponseTimer();
    if (silenceTimerRef.current) {
      clearTimeout(silenceTimerRef.current);
      silenceTimerRef.current = null;
    }
    if (wakeRestartTimerRef.current) {
      clearTimeout(wakeRestartTimerRef.current);
      wakeRestartTimerRef.current = null;
    }
    if (queryHandoffTimerRef.current) {
      clearTimeout(queryHandoffTimerRef.current);
      queryHandoffTimerRef.current = null;
    }
    if (ttsTailTimerRef.current) {
      clearTimeout(ttsTailTimerRef.current);
      ttsTailTimerRef.current = null;
    }
    if (speakFallbackTimerRef.current) {
      clearTimeout(speakFallbackTimerRef.current);
      speakFallbackTimerRef.current = null;
    }
  }, [clearAwaitingResponseTimer]);

  useEffect(() => {
    const SpeechRec = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    setIsSupported(Boolean(SpeechRec || (navigator.mediaDevices && typeof MediaRecorder !== 'undefined')));

    if (!window.isSecureContext && window.location.hostname !== 'localhost') {
      setErrorMessage(
        languageRef.current === 'kn'
          ? 'ಮೈಕ್ರೊಫೋನ್ ಬಳಸಲು HTTPS ಅಥವಾ localhost ಅಗತ್ಯವಿದೆ. ದಯವಿಟ್ಟು ಸುರಕ್ಷಿತ HTTPS ಲಿಂಕ್ ಬಳಸಿ.'
          : 'Microphone requires HTTPS or localhost. Please open using the secure HTTPS link.'
      );
      setPermissionState('unsupported');
      permissionStateRef.current = 'unsupported';
      setMicInitStatus('failed');
    }

    if (navigator.permissions && navigator.permissions.query) {
      navigator.permissions
        .query({ name: 'microphone' as PermissionName })
        .then(res => {
          const perm = res.state as 'prompt' | 'granted' | 'denied';
          setPermissionState(perm);
          permissionStateRef.current = perm;
          if (perm === 'granted') setMicInitStatus('ready');
          res.onchange = () => {
            const nextPerm = res.state as 'prompt' | 'granted' | 'denied';
            setPermissionState(nextPerm);
            permissionStateRef.current = nextPerm;
            if (nextPerm === 'granted') setMicInitStatus('ready');
            else if (nextPerm === 'denied') setMicInitStatus('failed');
          };
        })
        .catch(() => {});
    }
  }, []);

  const playChime = useCallback((frequency = 587.33, freq2 = 880) => {
    try {
      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(frequency, ctx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(freq2, ctx.currentTime + 0.12);
      gain.gain.setValueAtTime(0.06, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.28);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.29);
      setTimeout(() => {
        if (ctx.state !== 'closed') ctx.close().catch(() => {});
      }, 350);
    } catch {}
  }, []);

  const requestMicPermission = useCallback(async (): Promise<boolean> => {
    const isKn = languageRef.current === 'kn';
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setErrorMessage(
        isKn
          ? 'ಈ ಬ್ರೌಸರ್‌ನಲ್ಲಿ ಆಡಿಯೋ ರೆಕಾರ್ಡಿಂಗ್ ಬೆಂಬಲಿತವಾಗಿಲ್ಲ.'
          : 'Audio recording is not supported in this browser environment.'
      );
      setPermissionState('unsupported');
      permissionStateRef.current = 'unsupported';
      setMicInitStatus('failed');
      return false;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
      stream.getTracks().forEach(t => t.stop());
      setPermissionState('granted');
      permissionStateRef.current = 'granted';
      setMicInitStatus('ready');
      needsGestureWakeRef.current = false;
      setErrorMessage(null);
      return true;
    } catch (err: any) {
      if (err.name === 'NotAllowedError' || err.name === 'PermissionDeniedError') {
        setPermissionState('denied');
        permissionStateRef.current = 'denied';
        setErrorMessage(
          isKn
            ? 'ಮೈಕ್ರೊಫೋನ್ ಅನುಮತಿಯನ್ನು ತಡೆಯಲಾಗಿದೆ. ದಯವಿಟ್ಟು ಬ್ರೌಸರ್ ಸೆಟ್ಟಿಂಗ್ಸ್‌ನಲ್ಲಿ ಮೈಕ್ರೊಫೋನ್ ಅನುಮತಿಸಿ.'
            : 'Microphone blocked. Please tap the lock/tune icon in your browser address bar and allow Microphone.'
        );
      } else if (err.name === 'NotFoundError' || err.name === 'DevicesNotFoundError') {
        setErrorMessage(
          isKn ? 'ಈ ಸಾಧನದಲ್ಲಿ ಮೈಕ್ರೊಫೋನ್ ಕಂಡುಬಂದಿಲ್ಲ.' : 'No microphone was detected on this device.'
        );
      } else {
        setErrorMessage(
          isKn
            ? `ಮೈಕ್ರೊಫೋನ್ ದೋಷ: ${err.message || 'ಆಡಿಯೋ ಇನ್‌ಪುಟ್ ಪ್ರವೇಶಿಸಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ.'}`
            : `Microphone error: ${err.message || 'Cannot access audio input.'}`
        );
      }
      setMicInitStatus('failed');
      managerRef.current.transition('ERROR', 'mic_permission_denied', {
        force: true,
        error: err.message || 'Microphone denied',
      });
      syncStateUI();
      return false;
    }
  }, [syncStateUI]);

  const setupAudioMonitoring = useCallback(async (stream: MediaStream) => {
    try {
      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      if (!AudioCtx) return;
      const audioCtx = new AudioCtx();
      const analyser = audioCtx.createAnalyser();
      analyser.fftSize = 256;
      analyser.smoothingTimeConstant = 0.5;
      const source = audioCtx.createMediaStreamSource(stream);
      source.connect(analyser);
      audioContextRef.current = audioCtx;
      analyserRef.current = analyser;
      const dataArray = new Uint8Array(analyser.frequencyBinCount);
      const updateLevel = () => {
        if (!analyserRef.current) return;
        analyserRef.current.getByteFrequencyData(dataArray);
        let sum = 0;
        for (let i = 0; i < dataArray.length; i++) sum += dataArray[i];
        setAudioLevel(Math.min(1, sum / dataArray.length / 64));
        animFrameRef.current = requestAnimationFrame(updateLevel);
      };
      updateLevel();
    } catch {}
  }, []);

  const cleanupAudioMonitoring = useCallback(() => {
    if (animFrameRef.current) {
      cancelAnimationFrame(animFrameRef.current);
      animFrameRef.current = null;
    }
    if (audioContextRef.current && audioContextRef.current.state !== 'closed') {
      try {
        audioContextRef.current.close();
      } catch {}
      audioContextRef.current = null;
    }
    analyserRef.current = null;
    setAudioLevel(0);
  }, []);

  const stopHardwareStream = useCallback(() => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      try {
        mediaRecorderRef.current.stop();
      } catch {}
    }
    mediaRecorderRef.current = null;

    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach(track => {
        try {
          track.stop();
        } catch {}
      });
      mediaStreamRef.current = null;
    }
    cleanupAudioMonitoring();
  }, [cleanupAudioMonitoring]);

  const detachAndAbortRecognition = useCallback(() => {
    if (silenceTimerRef.current) {
      clearTimeout(silenceTimerRef.current);
      silenceTimerRef.current = null;
    }
    if (wakeRestartTimerRef.current) {
      clearTimeout(wakeRestartTimerRef.current);
      wakeRestartTimerRef.current = null;
    }
    if (recognitionRef.current) {
      const rec = recognitionRef.current;
      recognitionRef.current = null;
      try {
        rec.onstart = null;
        rec.onend = null;
        rec.onerror = null;
        rec.onresult = null;
        rec.abort();
      } catch {}
    }
  }, []);

  const stopRecognition = useCallback(
    (preserveTimers = false) => {
      queryActiveRef.current = false;
      if (!preserveTimers) {
        clearAllTimers();
      }
      detachAndAbortRecognition();
      managerRef.current.invalidateCurrentSession();
      stopHardwareStream();
    },
    [clearAllTimers, detachAndAbortRecognition, stopHardwareStream]
  );

  // Capture final MediaRecorder blob with brief tail delay so end of words are never clipped
  const finalizeAudioBlob = useCallback(async (): Promise<Blob | null> => {
    const rec = mediaRecorderRef.current;
    if (!rec || rec.state === 'inactive') {
      if (audioChunksRef.current.length > 0) {
        return new Blob(audioChunksRef.current, { type: recorderMimeRef.current });
      }
      return null;
    }

    return new Promise<Blob | null>(resolve => {
      let resolved = false;
      const finish = () => {
        if (resolved) return;
        resolved = true;
        const blob =
          audioChunksRef.current.length > 0
            ? new Blob(audioChunksRef.current, { type: recorderMimeRef.current })
            : null;
        resolve(blob);
      };
      const prevOnStop = rec.onstop;
      rec.onstop = ev => {
        if (typeof prevOnStop === 'function') prevOnStop.call(rec, ev);
        finish();
      };
      // Safety timeout so finalizeAudioBlob never stalls if MediaRecorder fails to emit onstop
      setTimeout(finish, 450);
      setTimeout(() => {
        try {
          if (rec.state !== 'inactive') rec.stop();
          else finish();
        } catch {
          finish();
        }
      }, 80);
    });
  }, []);

  // Forward declarations resolved via ref to break circular hook dependency cleanly
  const startQueryListeningRef = useRef<(startSession?: boolean, preserveWaitingTimer?: boolean) => Promise<boolean>>(async () => false);
  const startWakeWordListeningRef = useRef<(force?: boolean) => Promise<boolean>>(async () => false);

  const activateVoiceSession = useCallback(() => {
    voiceSessionActiveRef.current = true;
    setIsVoiceSessionActive(true);
    waitingPromptCountRef.current = 0;
  }, []);

  const deactivateVoiceSession = useCallback(() => {
    clearAwaitingResponseTimer();
    voiceSessionActiveRef.current = false;
    setIsVoiceSessionActive(false);
    waitingPromptCountRef.current = 0;
  }, [clearAwaitingResponseTimer]);

  const scheduleWakeWordRecovery = useCallback((delayMs = 450) => {
    if (wakeRestartTimerRef.current) {
      clearTimeout(wakeRestartTimerRef.current);
      wakeRestartTimerRef.current = null;
    }
    if (
      !wakeWordEnabledRef.current ||
      interactionModeRef.current === 'text_only' ||
      isSpeakingRef.current ||
      queryActiveRef.current ||
      voiceSessionActiveRef.current ||
      document.visibilityState === 'hidden'
    ) {
      return;
    }
    wakeRestartTimerRef.current = setTimeout(() => {
      wakeRestartTimerRef.current = null;
      if (
        wakeWordEnabledRef.current &&
        interactionModeRef.current !== 'text_only' &&
        !isSpeakingRef.current &&
        !queryActiveRef.current &&
        document.visibilityState === 'visible'
      ) {
        startWakeWordListeningRef.current(false);
      }
    }, delayMs);
  }, []);

  // Finalize and verify captured speech before passing to Sakhi chat
  const finalizeAndSubmit = useCallback(
    async (explicitText?: string) => {
      if (isSubmittedRef.current) return;
      const mgr = managerRef.current;
      const sessionId = mgr.activeSessionId;
      isSubmittedRef.current = true;
      queryActiveRef.current = false;

      if (silenceTimerRef.current) {
        clearTimeout(silenceTimerRef.current);
        silenceTimerRef.current = null;
      }

      const webTranscript = (explicitText || currentTranscriptRef.current).trim();
      const webConfidence = webSpeechConfidenceRef.current;
      const altConflict = hasAlternativesConflictRef.current;

      setRawTranscriptDiag(webTranscript);
      mgr.transition('TRANSCRIBING', 'finalize_capture');
      syncStateUI();
      setInterimText('');

      detachAndAbortRecognition();

      const hasHighConfWebTranscript =
        !explicitText &&
        webTranscript.length >= 2 &&
        !altConflict &&
        (webConfidence === 0 || webConfidence >= 0.78);

      const audioBlob = explicitText || hasHighConfWebTranscript ? null : await finalizeAudioBlob();
      stopHardwareStream();

      if (!mgr.isSessionCurrent(sessionId)) {
        return;
      }

      const activeLang = languageRef.current;
      const isKn = activeLang === 'kn';
      let finalTranscript = webTranscript;
      let finalConfidence = webConfidence || 0.88;
      let provider: 'gemini_audio' | 'web_speech_fallback' = 'web_speech_fallback';
      let sttErrorCode: 'empty_audio' | 'unclear_audio' | 'unsupported_audio' | 'provider_unavailable' | null = null;
      let sttReason: string | undefined;

      // Verification Layer: Gemini Audio STT when Web Speech is empty, low-confidence, or conflicted
      if (audioBlob && audioBlob.size > 2200) {
        try {
          const sttRes = await api.transcribeSakhiAudio(audioBlob, activeLang);
          if (!mgr.isSessionCurrent(sessionId)) return;

          const stt = sttRes?.data;
          if (stt) {
            sttErrorCode = stt.errorCode || null;
            sttReason = stt.reason;
          }
          if (stt && stt.provider === 'gemini_audio') {
            if (stt.unclear || !stt.transcript || Number(stt.confidence) < 0.65) {
              sttErrorCode = stt.errorCode || (!stt.transcript ? 'empty_audio' : 'unclear_audio');
            } else {
              const verifiedText = String(stt.transcript).trim();
              if (
                webTranscript &&
                webTranscript.split(/\s+/).length >= 3 &&
                hasNegation(verifiedText) !== hasNegation(webTranscript)
              ) {
                mgr.transition('IDLE', 'polarity_conflict_clarification', { force: true, sessionMode: 'none' });
                syncStateUI();
                onTranscriptUnclearRef.current?.(
                  isKn
                    ? `ನಿಮ್ಮ ಲಕ್ಷಣಗಳನ್ನು ಸರಿಯಾಗಿ ಅರ್ಥಮಾಡಿಕೊಳ್ಳಲು ಖಚಿತಪಡಿಸಿಕೊಳ್ಳುತ್ತಿದ್ದೇನೆ. ನೀವು "${verifiedText}" ಎಂದು ಹೇಳಿದಿರಾ? ದಯವಿಟ್ಟು ದೃಢೀಕರಿಸಿ ಅಥವಾ ಮತ್ತೊಮ್ಮೆ ಹೇಳಿ.`
                    : `I want to make sure I heard your symptoms accurately. Did you say: "${verifiedText}"? Could you please confirm or repeat that?`
                );
                scheduleWakeWordRecovery(450);
                return;
              }
              finalTranscript = verifiedText;
              finalConfidence = Number(stt.confidence) || 0.9;
              provider = 'gemini_audio';
              sttErrorCode = null;
            }
          } else if (stt && stt.provider === 'unavailable') {
            sttErrorCode = stt.errorCode || 'provider_unavailable';
          }
        } catch (err: any) {
          sttErrorCode = 'provider_unavailable';
          devLog('transcribe_fallback_web_speech', { error: err?.message });
        }
      }

      if (sttErrorCode === 'unsupported_audio' && !webTranscript) {
        mgr.transition('IDLE', 'stt_unsupported_audio', { force: true, sessionMode: 'none' });
        syncStateUI();
        onTranscriptUnclearRef.current?.(
          sttReason ||
            (isKn
              ? 'ಈ ಆಡಿಯೋ ಫಾರ್ಮ್ಯಾಟ್ ಬೆಂಬಲಿತವಾಗಿಲ್ಲ. ದಯವಿಟ್ಟು ಮೈಕ್ರೊಫೋನ್ ಮೂಲಕ ಮಾತನಾಡಿ ಅಥವಾ ಟೈಪ್ ಮಾಡಿ.'
              : 'This audio format is not supported. Please speak using your microphone or type your message.')
        );
        scheduleWakeWordRecovery(450);
        return;
      }

      if (sttErrorCode === 'provider_unavailable' && !webTranscript) {
        mgr.transition('IDLE', 'stt_provider_unavailable', { force: true, sessionMode: 'none' });
        syncStateUI();
        onTranscriptUnclearRef.current?.(
          isKn
            ? 'ಧ್ವನಿ ಗುರುತಿಸುವಿಕೆ ಸೇವೆ ಸದ್ಯಕ್ಕೆ ಲಭ್ಯವಿಲ್ಲ. ದಯವಿಟ್ಟು ಮತ್ತೊಮ್ಮೆ ಸ್ಪಷ್ಟವಾಗಿ ಮಾತನಾಡಿ ಅಥವಾ ಕೆಳಗೆ ಟೈಪ್ ಮಾಡಿ.'
            : 'Voice transcription service is currently unavailable. Please speak again clearly or type your message below.'
        );
        scheduleWakeWordRecovery(450);
        return;
      }

      if (
        (sttErrorCode === 'unclear_audio' || sttErrorCode === 'empty_audio') &&
        (!webTranscript || (webConfidence > 0 && webConfidence < 0.72))
      ) {
        mgr.transition('IDLE', `stt_${sttErrorCode}`, { force: true, sessionMode: 'none' });
        syncStateUI();
        onTranscriptUnclearRef.current?.(
          sttErrorCode === 'empty_audio'
            ? isKn
              ? 'ಧ್ವನಿ ಕೇಳಿಸಲಿಲ್ಲ ಅಥವಾ ರೆಕಾರ್ಡಿಂಗ್ ತುಂಬಾ ಚಿಕ್ಕದಾಗಿತ್ತು. ದಯವಿಟ್ಟು ಮೈಕ್ರೊಫೋನ್ ಹತ್ತಿರ ಸ್ಪಷ್ಟವಾಗಿ ಮಾತನಾಡಿ ಅಥವಾ ಟೈಪ್ ಮಾಡಿ.'
              : "I didn't hear any speech. Please speak closer to your microphone or type your message."
            : isKn
            ? 'ಕ್ಷಮಿಸಿ, ನಿಮ್ಮ ಮಾತು ಸ್ಪಷ್ಟವಾಗಿ ಕೇಳಿಸಲಿಲ್ಲ. ದಯವಿಟ್ಟು ನಿಮ್ಮ ಆರೋಗ್ಯ ಪ್ರಶ್ನೆಯನ್ನು ಮತ್ತೊಮ್ಮೆ ನಿಧಾನವಾಗಿ ಹೇಳಿ.'
            : "Sorry, I couldn't hear that clearly. Could you please repeat what you said?"
        );
        scheduleWakeWordRecovery(450);
        return;
      }

      if (!finalTranscript || finalTranscript.length < 2 || /^(uh+|um+|hmm+|ah+)$/i.test(finalTranscript)) {
        mgr.transition('IDLE', 'stt_empty', { force: true, sessionMode: 'none' });
        syncStateUI();
        onTranscriptUnclearRef.current?.(
          isKn
            ? 'ಕ್ಷಮಿಸಿ, ಧ್ವನಿ ಸ್ಪಷ್ಟವಾಗಿ ದಾಖಲಾಗಲಿಲ್ಲ. ದಯವಿಟ್ಟು ಮತ್ತೊಮ್ಮೆ ಮಾತನಾಡಿ ಅಥವಾ ಕೆಳಗೆ ಟೈಪ್ ಮಾಡಿ.'
            : "Sorry, I didn't hear any clear speech. Could you please repeat or type your message?"
        );
        scheduleWakeWordRecovery(450);
        return;
      }

      if (
        provider === 'web_speech_fallback' &&
        ((webConfidence > 0 && webConfidence < 0.65) || altConflict)
      ) {
        mgr.transition('IDLE', 'stt_low_confidence', { force: true, sessionMode: 'none' });
        syncStateUI();
        onTranscriptUnclearRef.current?.(
          isKn
            ? `ನೀವು "${finalTranscript}" ಎಂದು ಹೇಳಿದಿರಾ? ದಯವಿಟ್ಟು ಅದನ್ನು ಖಚಿತಪಡಿಸಿ ಅಥವಾ ಮತ್ತೊಮ್ಮೆ ಹೇಳಿ.`
            : `I wasn't completely sure I caught every word clearly. Did you say: "${finalTranscript}"? Please repeat or confirm.`
        );
        scheduleWakeWordRecovery(450);
        return;
      }

      // Duplicate submission protection
      const now = Date.now();
      const normalized = finalTranscript.toLowerCase();
      if (normalized === lastSubmittedPhraseRef.current && now - lastSubmittedAtRef.current < 1800) {
        mgr.transition('IDLE', 'duplicate_suppressed', { force: true, sessionMode: 'none' });
        syncStateUI();
        scheduleWakeWordRecovery(400);
        return;
      }
      lastSubmittedPhraseRef.current = normalized;
      lastSubmittedAtRef.current = now;

      setProcessedTranscriptDiag(finalTranscript);
      setAiProcessingStatus('processing');
      mgr.transition('PROCESSING', 'submitting_verified_transcript', { sessionMode: 'none' });
      syncStateUI();

      devLog('query_submitted', {
        sessionId,
        provider,
        transcript: redactTranscriptForLog(finalTranscript),
      });

      const auditInfo: TranscriptAuditInfo = {
        recordingId: sessionId,
        rawWebSpeech: webTranscript,
        webSpeechConfidence: webConfidence,
        verifiedTranscript: finalTranscript,
        verifiedConfidence: finalConfidence,
        provider,
        timestamp: new Date().toISOString(),
      };

      onQueryCapturedRef.current?.(finalTranscript, auditInfo);
    },
    [
      detachAndAbortRecognition,
      devLog,
      finalizeAudioBlob,
      language,
      scheduleWakeWordRecovery,
      stopHardwareStream,
      syncStateUI,
    ]
  );

  // 1. START QUERY LISTENING (Centralized session ownership + MediaRecorder + Web Speech)
  const startQueryListening = useCallback(async (startSession = true, preserveWaitingTimer = false): Promise<boolean> => {
    const mgr = managerRef.current;
    stopRecognition(preserveWaitingTimer);

    if (startSession) {
      activateVoiceSession();
    }

    const sessionId = mgr.allocateSession('query');
    queryActiveRef.current = true;
    mgr.transition('INITIALIZING', 'start_query_listening', { force: true, sessionMode: 'query' });
    setWakeEngineStatus(wakeWordEnabledRef.current ? 'suspended' : 'inactive');
    syncStateUI();

    const armWaitingResponseTimer = () => {
      clearAwaitingResponseTimer();
      if (!voiceSessionActiveRef.current || interactionModeRef.current === 'text_only') return;
      awaitingResponseTimerRef.current = setTimeout(() => {
        awaitingResponseTimerRef.current = null;
        if (
          !voiceSessionActiveRef.current ||
          isSpeakingRef.current ||
          isSubmittedRef.current ||
          currentTranscriptRef.current.trim()
        ) {
          return;
        }
        waitingPromptCountRef.current += 1;
        if (waitingPromptCountRef.current > 5) {
          deactivateVoiceSession();
          stopRecognition();
          mgr.transition('IDLE', 'voice_session_idle_timeout', { force: true, sessionMode: 'none' });
          syncStateUI();
          scheduleWakeWordRecovery(350);
          return;
        }
        stopRecognition(false);
        mgr.transition('SPEAKING', 'awaiting_user_response_prompt', { force: true, sessionMode: 'none' });
        syncStateUI();
        if (speakFallbackTimerRef.current) clearTimeout(speakFallbackTimerRef.current);
        speakFallbackTimerRef.current = setTimeout(() => {
          speakFallbackTimerRef.current = null;
          if (!isSpeakingRef.current && mgr.state === 'SPEAKING' && voiceSessionActiveRef.current) {
            startQueryListeningRef.current(false, false);
          }
        }, 2500);
        onWaitingPromptRef.current?.();
      }, 5000);
    };

    setErrorMessage(null);
    setInterimText('');
    currentTranscriptRef.current = '';
    webSpeechConfidenceRef.current = 0;
    hasAlternativesConflictRef.current = false;
    audioChunksRef.current = [];
    isSubmittedRef.current = false;

    const SpeechRec = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    const isKn = languageRef.current === 'kn';
    if (!SpeechRec && typeof MediaRecorder === 'undefined') {
      setErrorMessage(
        isKn
          ? 'ಈ ಬ್ರೌಸರ್‌ನಲ್ಲಿ ಧ್ವನಿ ಗುರುತಿಸುವಿಕೆ ಬೆಂಬಲಿತವಾಗಿಲ್ಲ. ದಯವಿಟ್ಟು ನಿಮ್ಮ ಸಂದೇಶವನ್ನು ಟೈಪ್ ಮಾಡಿ.'
          : 'Speech capture is not supported in this browser. Please type your message.'
      );
      queryActiveRef.current = false;
      setMicInitStatus('failed');
      mgr.transition('ERROR', 'speech_unsupported', { force: true, error: 'Unsupported browser' });
      syncStateUI();
      return false;
    }

    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
      if (!mgr.isSessionCurrent(sessionId)) {
        stream.getTracks().forEach(t => t.stop());
        return false;
      }
      mediaStreamRef.current = stream;
      setPermissionState('granted');
      permissionStateRef.current = 'granted';
      setMicInitStatus('ready');
      needsGestureWakeRef.current = false;
      setupAudioMonitoring(stream);
    } catch (err: any) {
      queryActiveRef.current = false;
      if (err.name === 'NotAllowedError' || err.name === 'PermissionDeniedError') {
        setPermissionState('denied');
        permissionStateRef.current = 'denied';
        setErrorMessage(
          isKn
            ? 'ಮೈಕ್ರೊಫೋನ್ ಅನುಮತಿಯನ್ನು ತಡೆಯಲಾಗಿದೆ. ದಯವಿಟ್ಟು ಬ್ರೌಸರ್ ಸೆಟ್ಟಿಂಗ್ಸ್‌ನಲ್ಲಿ ಮೈಕ್ರೊಫೋನ್ ಅನುಮತಿಸಿ.'
            : 'Microphone blocked. Please allow microphone access in Chrome settings.'
        );
      } else {
        setErrorMessage(
          isKn
            ? `ಮೈಕ್ರೊಫೋನ್ ದೋಷ: ${err.message || 'ಆಡಿಯೋ ಇನ್‌ಪುಟ್ ಪ್ರವೇಶಿಸಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ.'}`
            : `Microphone error: ${err.message || 'Cannot access audio input.'}`
        );
      }
      setMicInitStatus('failed');
      mgr.transition('ERROR', 'query_mic_error', { force: true, error: err.message || 'Mic error' });
      syncStateUI();
      return false;
    }

    if (typeof MediaRecorder !== 'undefined') {
      try {
        const mimeOptions = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg'];
        const chosenMime = mimeOptions.find(m => MediaRecorder.isTypeSupported(m)) || '';
        const recorder = chosenMime ? new MediaRecorder(stream, { mimeType: chosenMime }) : new MediaRecorder(stream);
        recorderMimeRef.current = recorder.mimeType || chosenMime || 'audio/webm';
        recorder.ondataavailable = ev => {
          if (ev.data && ev.data.size > 0 && mgr.isSessionCurrent(sessionId)) {
            audioChunksRef.current.push(ev.data);
          }
        };
        recorder.start(250);
        mediaRecorderRef.current = recorder;
      } catch (recErr) {
        devLog('mediarecorder_unavailable', { error: String(recErr) });
      }
    }

    if (!SpeechRec) {
      mgr.transition('LISTENING', 'mediarecorder_only_ready', { sessionMode: 'query' });
      syncStateUI();
      if (!awaitingResponseTimerRef.current) armWaitingResponseTimer();
      return true;
    }

    try {
      const recognition = new SpeechRec();
      recognitionRef.current = recognition;

      recognition.continuous = true;
      recognition.interimResults = true;
      recognition.lang = language === 'kn' ? 'kn-IN' : 'en-IN';
      recognition.maxAlternatives = 3;

      recognition.onstart = () => {
        if (!mgr.isSessionCurrent(sessionId)) return;
        mgr.transition('LISTENING', 'query_recognition_started', { sessionMode: 'query' });
        syncStateUI();
        setErrorMessage(null);
        if (!awaitingResponseTimerRef.current) {
          armWaitingResponseTimer();
        }
      };

      recognition.onresult = (event: any) => {
        if (!mgr.isSessionCurrent(sessionId)) return;

        const finalSegments: string[] = [];
        const interimSegments: string[] = [];
        let confSum = 0;
        let confCount = 0;
        let conflictDetected = false;

        for (let i = 0; i < event.results.length; ++i) {
          const result = event.results[i];
          const primary = result[0]?.transcript?.trim() || '';
          if (!primary) continue;

          if (result.isFinal) {
            finalSegments.push(primary);
            if (typeof result[0]?.confidence === 'number' && result[0].confidence > 0) {
              confSum += result[0].confidence;
              confCount += 1;
            }
            for (let a = 1; a < result.length; a++) {
              const altText = result[a]?.transcript?.trim() || '';
              if (altText && hasNegation(primary) !== hasNegation(altText)) {
                conflictDetected = true;
              }
            }
          } else {
            interimSegments.push(primary);
          }
        }

        const accumulatedPhrase = [...finalSegments, ...interimSegments]
          .join(' ')
          .replace(/\s+/g, ' ')
          .trim();

        if (accumulatedPhrase) {
          clearAwaitingResponseTimer();
          waitingPromptCountRef.current = 0;
          const standaloneCmd = detectVoiceCommand(accumulatedPhrase, true);
          if (standaloneCmd) {
            if (silenceTimerRef.current) {
              clearTimeout(silenceTimerRef.current);
              silenceTimerRef.current = null;
            }
            setInterimText('');
            currentTranscriptRef.current = '';
            stopRecognition();
            mgr.transition('IDLE', 'standalone_voice_command', { force: true, sessionMode: 'none' });
            syncStateUI();
            onVoiceCommandRef.current?.(standaloneCmd);
            return;
          }

          if (mgr.state === 'LISTENING') {
            mgr.transition('RECORDING', 'speech_detected', { sessionMode: 'query' });
            syncStateUI();
          }

          currentTranscriptRef.current = accumulatedPhrase;
          webSpeechConfidenceRef.current = confCount > 0 ? confSum / confCount : 0;
          hasAlternativesConflictRef.current = conflictDetected;
          setInterimText(accumulatedPhrase);
          setRawTranscriptDiag(accumulatedPhrase);

          if (silenceTimerRef.current) clearTimeout(silenceTimerRef.current);
          const allSegmentsFinal = interimSegments.length === 0 && finalSegments.length > 0;
          const silenceDelayMs = allSegmentsFinal ? 950 : 1450;
          silenceTimerRef.current = setTimeout(() => {
            if (mgr.isSessionCurrent(sessionId) && mgr.sessionMode === 'query' && !isSubmittedRef.current) {
              finalizeAndSubmit();
            }
          }, silenceDelayMs);
        }
      };

      recognition.onerror = (event: any) => {
        if (!mgr.isSessionCurrent(sessionId)) return;
        devLog('query_recognition_error', { error: event.error });
        const errIsKn = languageRef.current === 'kn';

        if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
          queryActiveRef.current = false;
          setPermissionState('denied');
          permissionStateRef.current = 'denied';
          setMicInitStatus('failed');
          setErrorMessage(
            errIsKn
              ? 'ಮೈಕ್ರೊಫೋನ್ ಅನುಮತಿಯನ್ನು ತಡೆಯಲಾಗಿದೆ. ದಯವಿಟ್ಟು ಬ್ರೌಸರ್ ಸೆಟ್ಟಿಂಗ್ಸ್‌ನಲ್ಲಿ ಮೈಕ್ರೊಫೋನ್ ಅನುಮತಿಸಿ.'
              : 'Microphone blocked. Please allow microphone in Chrome settings.'
          );
          stopRecognition();
          mgr.transition('ERROR', 'query_not_allowed', { force: true, error: event.error });
          syncStateUI();
        } else if (event.error === 'audio-capture') {
          queryActiveRef.current = false;
          setMicInitStatus('failed');
          setErrorMessage(
            errIsKn
              ? 'ಮೈಕ್ರೊಫೋನ್ ಲಭ್ಯವಿಲ್ಲ ಅಥವಾ ಬೇರೆ ಅಪ್ಲಿಕೇಶನ್ ಬಳಸುತ್ತಿದೆ.'
              : 'Microphone unavailable or busy in another application.'
          );
          stopRecognition();
          mgr.transition('ERROR', 'query_audio_capture', { force: true, error: event.error });
          syncStateUI();
        } else if (event.error === 'network') {
          setErrorMessage(
            errIsKn
              ? 'ಧ್ವನಿ ಗುರುತಿಸುವಿಕೆ ನೆಟ್‌ವರ್ಕ್ ದೋಷ. ಬ್ಯಾಕಪ್ ಆಡಿಯೋ ದಾಖಲಿಸಲಾಗುತ್ತಿದೆ...'
              : 'Speech recognition network error. Capturing audio for backup transcription...'
          );
        } else if (event.error === 'no-speech') {
          if (!currentTranscriptRef.current && audioChunksRef.current.length === 0) {
            setErrorMessage(
              errIsKn
                ? 'ಯಾವುದೇ ಧ್ವನಿ ಕೇಳಿಸಲಿಲ್ಲ. ದಯವಿಟ್ಟು ಮೈಕ್ರೊಫೋನ್ ಹತ್ತಿರ ಸ್ಪಷ್ಟವಾಗಿ ಮಾತನಾಡಿ.'
                : 'No speech detected. Please speak clearly into your microphone.'
            );
          }
        } else if (event.error !== 'aborted') {
          setErrorMessage(errIsKn ? `ಆಡಿಯೋ ಸೂಚನೆ: ${event.error}` : `Audio notice: ${event.error}`);
        }
      };

      recognition.onend = () => {
        if (!mgr.isSessionCurrent(sessionId)) return;
        if (mgr.sessionMode === 'query' && !isSubmittedRef.current) {
          if (currentTranscriptRef.current.trim() || audioChunksRef.current.length > 4) {
            finalizeAndSubmit();
          } else if (voiceSessionActiveRef.current && interactionModeRef.current !== 'text_only' && !isSpeakingRef.current) {
            queryActiveRef.current = false;
            stopHardwareStream();
            mgr.invalidateCurrentSession();
            setTimeout(() => {
              if (voiceSessionActiveRef.current && !isSpeakingRef.current && !queryActiveRef.current) {
                startQueryListeningRef.current(false, true);
              }
            }, 150);
          } else {
            queryActiveRef.current = false;
            stopHardwareStream();
            mgr.invalidateCurrentSession();
            mgr.transition('IDLE', 'query_ended_empty', { force: true, sessionMode: 'none' });
            syncStateUI();
            scheduleWakeWordRecovery(450);
          }
        }
      };

      recognition.start();
      return true;
    } catch (err: any) {
      queryActiveRef.current = false;
      stopHardwareStream();
      mgr.transition('ERROR', 'query_start_exception', { force: true, error: err?.message || 'Start failed' });
      syncStateUI();
      setErrorMessage(err?.message || 'Failed to start speech recognition.');
      return false;
    }
  }, [
    activateVoiceSession,
    clearAwaitingResponseTimer,
    deactivateVoiceSession,
    devLog,
    finalizeAndSubmit,
    language,
    scheduleWakeWordRecovery,
    setupAudioMonitoring,
    stopHardwareStream,
    stopRecognition,
    syncStateUI,
  ]);

  // 2. START WAKE-WORD LISTENING ("Hey Sakhi" single-instance guarded loop)
  const startWakeWordListening = useCallback(
    async (force = false): Promise<boolean> => {
      const isEnabled = force || wakeWordEnabledRef.current;
      if (!isEnabled || interactionModeRef.current === 'text_only') return false;
      if (isSpeakingRef.current || queryActiveRef.current) return false;
      if (document.visibilityState === 'hidden') return false;

      const mgr = managerRef.current;
      // Do not interrupt active recording, transcription, AI processing, or speaking
      if (
        mgr.sessionMode === 'query' ||
        mgr.state === 'LISTENING' ||
        mgr.state === 'RECORDING' ||
        mgr.state === 'TRANSCRIBING' ||
        mgr.state === 'PROCESSING' ||
        mgr.state === 'SPEAKING'
      ) {
        return false;
      }

      // Already actively listening for wake word on current session
      if (mgr.sessionMode === 'wake' && mgr.state === 'WAITING_FOR_WAKE_WORD' && recognitionRef.current) {
        return true;
      }

      const SpeechRec = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
      if (!SpeechRec) {
        setWakeEngineStatus('inactive');
        return false;
      }

      detachAndAbortRecognition();
      stopHardwareStream();

      const sessionId = mgr.allocateSession('wake');
      setWakeEngineStatus('arming');
      mgr.transition('INITIALIZING', 'arming_wake_word', { force: true, sessionMode: 'wake' });
      syncStateUI();

      try {
        const recognition = new SpeechRec();
        recognitionRef.current = recognition;

        recognition.continuous = true;
        recognition.interimResults = true;
        recognition.lang = language === 'kn' ? 'kn-IN' : 'en-IN';
        recognition.maxAlternatives = 3;

        recognition.onstart = () => {
          if (!mgr.isSessionCurrent(sessionId)) return;
          needsGestureWakeRef.current = false;
          setMicInitStatus('ready');
          setWakeEngineStatus('listening');
          setErrorMessage(null);
          mgr.transition('WAITING_FOR_WAKE_WORD', 'wake_recognition_started', { sessionMode: 'wake' });
          syncStateUI();
          devLog('wake_listening_started', { sessionId });
        };

        recognition.onresult = (event: any) => {
          if (!mgr.isSessionCurrent(sessionId)) return;

          const resultMatch = matchWakeWordInResults(event.results, event.resultIndex || 0);
          if (resultMatch.heardSnippet) {
            setWakeHeardSnippet(resultMatch.heardSnippet);
          }

          if (resultMatch.matched) {
            playChime(659.25, 987.77);
            setWakeEngineStatus('detected');
            setWakeHeardSnippet(`✨ "${resultMatch.matchedPhrase}" Recognized!`);
            activateVoiceSession();

            // Immediately terminate wake recognition session to guarantee zero overlap
            detachAndAbortRecognition();
            mgr.invalidateCurrentSession();

            const inlineQuery = resultMatch.trailingQuery;
            const hasInlineQuery = Boolean(resultMatch.isFinal && inlineQuery.split(/\s+/).length >= 3);

            syncStateUI(true);
            devLog('wake_word_matched', { sessionId, hasInlineQuery });
            onWakeDetectedRef.current?.(hasInlineQuery);

            if (hasInlineQuery) {
              setRawTranscriptDiag(inlineQuery);
              setProcessedTranscriptDiag(inlineQuery);
              setAiProcessingStatus('processing');
              mgr.transition('PROCESSING', 'wake_inline_query', { force: true, sessionMode: 'none' });
              syncStateUI();
              onQueryCapturedRef.current?.(inlineQuery, {
                recordingId: sessionId,
                rawWebSpeech: inlineQuery,
                webSpeechConfidence: 0.9,
                verifiedTranscript: inlineQuery,
                verifiedConfidence: 0.9,
                provider: 'web_speech_fallback',
                timestamp: new Date().toISOString(),
              });
            } else {
              // Handoff cleanly to full query listening after chime/UI reveal
              queryActiveRef.current = true;
              mgr.transition('LISTENING', 'wake_handoff_to_query', { force: true, sessionMode: 'query' });
              syncStateUI();
              queryHandoffTimerRef.current = setTimeout(() => {
                queryHandoffTimerRef.current = null;
                if (wakeWordEnabledRef.current || force) {
                  startQueryListeningRef.current();
                }
              }, 160);
            }
          }
        };

        recognition.onerror = (event: any) => {
          if (!mgr.isSessionCurrent(sessionId)) return;
          devLog('wake_recognition_error', { error: event.error, perm: permissionStateRef.current });

          if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
            detachAndAbortRecognition();
            mgr.invalidateCurrentSession();

            if (permissionStateRef.current === 'denied') {
              setMicInitStatus('failed');
              setWakeEngineStatus('error');
              setErrorMessage(
                languageRef.current === 'kn'
                  ? 'ಮೈಕ್ರೊಫೋನ್ ಅನುಮತಿಯನ್ನು ತಡೆಯಲಾಗಿದೆ. ಬ್ರೌಸರ್ ಸೆಟ್ಟಿಂಗ್ಸ್‌ನಲ್ಲಿ ಮೈಕ್ರೊಫೋನ್ ಅನುಮತಿಸಿ.'
                  : 'Microphone blocked. Allow Microphone in Chrome settings.'
              );
              mgr.transition('ERROR', 'wake_permission_denied', { force: true, error: event.error });
            } else {
              // Browser requires a user gesture before auto-arming continuous mic after page reload
              needsGestureWakeRef.current = true;
              setMicInitStatus('gesture_required');
              setWakeEngineStatus('inactive');
              mgr.transition('IDLE', 'wake_awaiting_user_gesture', { force: true, sessionMode: 'none' });
            }
            syncStateUI();
          } else if (event.error === 'audio-capture') {
            detachAndAbortRecognition();
            mgr.invalidateCurrentSession();
            setMicInitStatus('failed');
            setWakeEngineStatus('error');
            setErrorMessage(
              languageRef.current === 'kn'
                ? 'ಮೈಕ್ರೊಫೋನ್ ಲಭ್ಯವಿಲ್ಲ ಅಥವಾ ಬೇರೆ ಅಪ್ಲಿಕೇಶನ್ ಬಳಸುತ್ತಿದೆ.'
                : 'Microphone is unavailable or in use by another app.'
            );
            mgr.transition('ERROR', 'wake_audio_capture', { force: true, error: event.error });
            syncStateUI();
          }
          // no-speech and aborted are normal on silent timeouts -> onend handles recovery cleanly
        };

        recognition.onend = () => {
          if (!mgr.isSessionCurrent(sessionId)) return;
          recognitionRef.current = null;

          if (
            wakeWordEnabledRef.current &&
            interactionModeRef.current !== 'text_only' &&
            !isSpeakingRef.current &&
            !queryActiveRef.current &&
            !needsGestureWakeRef.current &&
            permissionStateRef.current !== 'denied' &&
            document.visibilityState === 'visible'
          ) {
            mgr.invalidateCurrentSession();
            setWakeEngineStatus('arming');
            scheduleWakeWordRecovery(320);
          } else {
            mgr.invalidateCurrentSession();
            if (!queryActiveRef.current) {
              setWakeEngineStatus('inactive');
              mgr.transition('IDLE', 'wake_stopped', { force: true, sessionMode: 'none' });
              syncStateUI();
            }
          }
        };

        recognition.start();
        return true;
      } catch (err: any) {
        detachAndAbortRecognition();
        mgr.invalidateCurrentSession();
        setWakeEngineStatus('error');
        mgr.transition('IDLE', 'wake_start_failed', { force: true, sessionMode: 'none' });
        syncStateUI();
        devLog('wake_start_exception', { error: err?.message });
        return false;
      }
    },
    [
      detachAndAbortRecognition,
      devLog,
      language,
      playChime,
      scheduleWakeWordRecovery,
      stopHardwareStream,
      syncStateUI,
    ]
  );

  // 3. BARGE-IN LISTENER (Active only while Sakhi actively speaks in voice modes)
  const startBargeInListening = useCallback(async (): Promise<boolean> => {
    if (interactionModeRef.current === 'text_only') return false;
    const SpeechRec = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRec) return false;

    const mgr = managerRef.current;
    detachAndAbortRecognition();
    const sessionId = mgr.allocateSession('barge_in');
    mgr.transition('SPEAKING', 'start_barge_in', { force: true, sessionMode: 'barge_in' });
    syncStateUI();

    try {
      const recognition = new SpeechRec();
      recognitionRef.current = recognition;

      recognition.continuous = true;
      recognition.interimResults = true;
      recognition.lang = language === 'kn' ? 'kn-IN' : 'en-IN';
      recognition.maxAlternatives = 3;

      recognition.onstart = () => {
        if (!mgr.isSessionCurrent(sessionId)) return;
        syncStateUI();
      };

      recognition.onresult = (event: any) => {
        if (!mgr.isSessionCurrent(sessionId)) return;
        let text = '';
        for (let i = event.resultIndex; i < event.results.length; ++i) {
          text += event.results[i][0].transcript;
        }
        text = text.trim();
        if (!text) return;

        // 1. Instant voice command interruption ("Stop", "Be quiet", "Listen", etc.)
        const cmd = detectVoiceCommand(text, false);
        if (cmd) {
          stopRecognition();
          mgr.transition('IDLE', 'barge_in_command', { force: true, sessionMode: 'none' });
          syncStateUI();
          onVoiceCommandRef.current?.(cmd);
          return;
        }

        // 2. Instant "Hey Sakhi" barge-in interruption to start a new interaction immediately
        const wakeMatch = matchWakeWordInResults(event.results, event.resultIndex || 0);
        if (wakeMatch.matched) {
          playChime(659.25, 987.77);
          setWakeEngineStatus('detected');
          setWakeHeardSnippet(`✨ "${wakeMatch.matchedPhrase}" Interrupted!`);
          activateVoiceSession();

          detachAndAbortRecognition();
          mgr.invalidateCurrentSession();

          const inlineQuery = wakeMatch.trailingQuery;
          const hasInlineQuery = Boolean(wakeMatch.isFinal && inlineQuery.split(/\s+/).length >= 3);

          // Stop active TTS playback immediately inside onWakeDetected without calling cancelListening()
          syncStateUI(true);
          onWakeDetectedRef.current?.(hasInlineQuery);

          if (hasInlineQuery) {
            setRawTranscriptDiag(inlineQuery);
            setProcessedTranscriptDiag(inlineQuery);
            setAiProcessingStatus('processing');
            mgr.transition('PROCESSING', 'barge_in_wake_inline', { force: true, sessionMode: 'none' });
            syncStateUI();
            onQueryCapturedRef.current?.(inlineQuery, {
              recordingId: sessionId,
              rawWebSpeech: inlineQuery,
              webSpeechConfidence: 0.9,
              verifiedTranscript: inlineQuery,
              verifiedConfidence: 0.9,
              provider: 'web_speech_fallback',
              timestamp: new Date().toISOString(),
            });
          } else {
            queryActiveRef.current = true;
            mgr.transition('LISTENING', 'barge_in_wake_handoff', { force: true, sessionMode: 'query' });
            syncStateUI();
            queryHandoffTimerRef.current = setTimeout(() => {
              queryHandoffTimerRef.current = null;
              startQueryListeningRef.current();
            }, 140);
          }
        }
      };

      recognition.onerror = () => {};
      recognition.onend = () => {
        if (!mgr.isSessionCurrent(sessionId)) return;
        recognitionRef.current = null;
        if (isSpeakingRef.current && interactionModeRef.current !== 'text_only') {
          setTimeout(() => {
            if (mgr.isSessionCurrent(sessionId) && isSpeakingRef.current) {
              startBargeInListening();
            }
          }, 300);
        }
      };

      recognition.start();
      return true;
    } catch {
      return false;
    }
  }, [detachAndAbortRecognition, language, playChime, stopRecognition, syncStateUI]);

  useEffect(() => {
    startQueryListeningRef.current = startQueryListening;
    startWakeWordListeningRef.current = startWakeWordListening;
  }, [startQueryListening, startWakeWordListening]);

  // Explicit deterministic handler when AI chat request completes (with or without TTS)
  const notifyProcessingComplete = useCallback(
    (willSpeak: boolean) => {
      const mgr = managerRef.current;
      setAiProcessingStatus('completed');

      if (speakFallbackTimerRef.current) {
        clearTimeout(speakFallbackTimerRef.current);
        speakFallbackTimerRef.current = null;
      }

      if (willSpeak && interactionModeRef.current !== 'text_only') {
        mgr.transition('SPEAKING', 'awaiting_tts_playback', { force: true, sessionMode: 'none' });
        syncStateUI();
        // Guard: if browser blocks TTS or speechSynthesis fails to trigger onstart within 1.8s, recover cleanly
        speakFallbackTimerRef.current = setTimeout(() => {
          speakFallbackTimerRef.current = null;
          if (!isSpeakingRef.current && mgr.state === 'SPEAKING') {
            if ((voiceSessionActiveRef.current || isContinuousModeRef.current) && interactionModeRef.current !== 'text_only') {
              playChime(523.25, 659.25);
              startQueryListeningRef.current(false);
            } else {
              mgr.transition('IDLE', 'tts_start_timeout_recovery', { force: true, sessionMode: 'none' });
              syncStateUI();
              scheduleWakeWordRecovery(250);
            }
          }
        }, 1800);
        return;
      }

      if ((voiceSessionActiveRef.current || isContinuousModeRef.current) && interactionModeRef.current !== 'text_only') {
        playChime(523.25, 659.25);
        startQueryListeningRef.current(false);
      } else {
        mgr.transition('IDLE', 'processing_finished_silent', { force: true, sessionMode: 'none' });
        syncStateUI();
        scheduleWakeWordRecovery(350);
      }
    },
    [playChime, scheduleWakeWordRecovery, syncStateUI]
  );

  // React ONLY to `isSpeaking` edges (NO dependency on `voiceState` — eliminates restart loop!)
  useEffect(() => {
    const wasSpeaking = prevIsSpeakingRef.current;
    prevIsSpeakingRef.current = isSpeaking;
    const mgr = managerRef.current;

    if (isSpeaking && !wasSpeaking) {
      if (speakFallbackTimerRef.current) {
        clearTimeout(speakFallbackTimerRef.current);
        speakFallbackTimerRef.current = null;
      }
      if (ttsTailTimerRef.current) {
        clearTimeout(ttsTailTimerRef.current);
        ttsTailTimerRef.current = null;
      }
      if (wakeRestartTimerRef.current) {
        clearTimeout(wakeRestartTimerRef.current);
        wakeRestartTimerRef.current = null;
      }
      setWakeEngineStatus(wakeWordEnabledRef.current ? 'suspended' : 'inactive');
      if (interactionModeRef.current !== 'text_only') {
        startBargeInListening();
      } else {
        mgr.transition('SPEAKING', 'tts_speaking', { force: true, sessionMode: 'none' });
        syncStateUI();
      }
    } else if (!isSpeaking && wasSpeaking) {
      if (mgr.sessionMode === 'barge_in') {
        detachAndAbortRecognition();
        mgr.invalidateCurrentSession();
      }
      // 450ms acoustic tail delay prevents speaker TTS tail from falsely triggering wake word
      ttsTailTimerRef.current = setTimeout(() => {
        ttsTailTimerRef.current = null;
        if (isSpeakingRef.current || queryActiveRef.current) return;
        if ((voiceSessionActiveRef.current || isContinuousModeRef.current) && interactionModeRef.current !== 'text_only') {
          playChime(523.25, 659.25);
          startQueryListeningRef.current(false);
        } else {
          mgr.transition('IDLE', 'tts_finished', { force: true, sessionMode: 'none' });
          syncStateUI();
          scheduleWakeWordRecovery(120);
        }
      }, 450);
    }
  }, [
    isSpeaking,
    detachAndAbortRecognition,
    playChime,
    scheduleWakeWordRecovery,
    startBargeInListening,
    syncStateUI,
  ]);

  // Initial arm on mount / reload when wake word is enabled & voice mode active
  useEffect(() => {
    if (wakeWordEnabled && interactionMode !== 'text_only') {
      const t = setTimeout(() => {
        startWakeWordListeningRef.current(false);
      }, 350);
      return () => clearTimeout(t);
    }
  }, []); // Mount-only initialization

  // Gesture fallback: whenever browser blocked pre-gesture wake arming, arm on first click/tap/key
  useEffect(() => {
    const handleGesture = () => {
      if (
        wakeWordEnabledRef.current &&
        interactionModeRef.current !== 'text_only' &&
        !isSpeakingRef.current &&
        !queryActiveRef.current &&
        (needsGestureWakeRef.current || managerRef.current.sessionMode === 'none')
      ) {
        needsGestureWakeRef.current = false;
        startWakeWordListeningRef.current(false);
      }
    };
    window.addEventListener('pointerdown', handleGesture, { passive: true });
    window.addEventListener('keydown', handleGesture, { passive: true });
    return () => {
      window.removeEventListener('pointerdown', handleGesture);
      window.removeEventListener('keydown', handleGesture);
    };
  }, []);

  // Page visibility handling
  useEffect(() => {
    const handleVisibility = () => {
      const mgr = managerRef.current;
      if (document.visibilityState === 'hidden') {
        if (mgr.sessionMode === 'wake') {
          stopRecognition();
          setWakeEngineStatus('inactive');
          mgr.transition('IDLE', 'tab_hidden', { force: true, sessionMode: 'none' });
          syncStateUI();
        }
      } else if (
        document.visibilityState === 'visible' &&
        wakeWordEnabledRef.current &&
        interactionModeRef.current !== 'text_only' &&
        !isSpeakingRef.current &&
        !queryActiveRef.current &&
        mgr.sessionMode === 'none'
      ) {
        scheduleWakeWordRecovery(250);
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);
    return () => document.removeEventListener('visibilitychange', handleVisibility);
  }, [scheduleWakeWordRecovery, stopRecognition, syncStateUI]);

  // Native Android Wake-Word Event Bridge
  useEffect(() => {
    const handleNativeWake = (event: any) => {
      const spokenQuery = event?.detail?.query?.trim();
      const mgr = managerRef.current;
      playChime(659.25, 987.77);
      setWakeEngineStatus('detected');
      activateVoiceSession();
      const hasInline = Boolean(spokenQuery && spokenQuery.split(/\s+/).length >= 3);
      syncStateUI(true);
      onWakeDetectedRef.current?.(hasInline);
      if (hasInline) {
        setRawTranscriptDiag(spokenQuery);
        setProcessedTranscriptDiag(spokenQuery);
        setAiProcessingStatus('processing');
        mgr.transition('PROCESSING', 'native_wake_inline_query', { force: true, sessionMode: 'none' });
        syncStateUI();
        onQueryCapturedRef.current?.(spokenQuery);
      } else {
        setTimeout(() => startQueryListeningRef.current(), 250);
      }
    };
    window.addEventListener('sakhiWakeWordTriggered', handleNativeWake);
    return () => window.removeEventListener('sakhiWakeWordTriggered', handleNativeWake);
  }, [playChime, syncStateUI]);

  useEffect(() => {
    const bridge = (window as any).AndroidSakhiBridge;
    if (bridge?.setListeningLanguage) {
      try {
        bridge.setListeningLanguage(language);
      } catch {}
    }

    // Restart active wake-word SpeechRecognition so recognition.lang updates immediately to kn-IN / en-IN
    const mgr = managerRef.current;
    if (
      mgr.sessionMode === 'wake' &&
      mgr.state === 'WAITING_FOR_WAKE_WORD' &&
      wakeWordEnabledRef.current &&
      interactionModeRef.current !== 'text_only' &&
      !isSpeakingRef.current &&
      !queryActiveRef.current
    ) {
      detachAndAbortRecognition();
      mgr.invalidateCurrentSession();
      mgr.transition('IDLE', 'language_changed_rearm_wake', { force: true, sessionMode: 'none' });
      syncStateUI();
      scheduleWakeWordRecovery(120);
    }
  }, [language, detachAndAbortRecognition, scheduleWakeWordRecovery, syncStateUI]);

  const toggleWakeWord = async () => {
    const next = !wakeWordEnabled;
    wakeWordEnabledRef.current = next;
    setWakeWordEnabled(next);
    localStorage.setItem('medimate_wakeword_enabled', String(next));

    const bridge = (window as any).AndroidSakhiBridge;
    if (next) {
      const granted = await requestMicPermission();
      if (!granted) {
        wakeWordEnabledRef.current = false;
        setWakeWordEnabled(false);
        localStorage.setItem('medimate_wakeword_enabled', 'false');
        setWakeEngineStatus('error');
        return;
      }
      if (bridge?.startWakeWordService) {
        try {
          bridge.startWakeWordService();
        } catch {}
      }
      playChime(440, 880);
      startWakeWordListening(true);
    } else {
      if (bridge?.stopWakeWordService) {
        try {
          bridge.stopWakeWordService();
        } catch {}
      }
      if (managerRef.current.sessionMode === 'wake') {
        stopRecognition();
        managerRef.current.transition('IDLE', 'wake_word_disabled', { force: true, sessionMode: 'none' });
        syncStateUI();
      }
      setWakeEngineStatus('inactive');
      setWakeHeardSnippet('');
    }
  };

  const toggleContinuousMode = () => {
    const next = !isContinuousMode;
    isContinuousModeRef.current = next;
    setIsContinuousMode(next);
    localStorage.setItem('medimate_continuous_mode', String(next));
  };

  const updateInteractionMode = useCallback(
    (mode: SakhiInteractionMode) => {
      interactionModeRef.current = mode;
      setInteractionMode(mode);
      localStorage.setItem('medimate_interaction_mode', mode);

      if (mode === 'text_only') {
        deactivateVoiceSession();
        stopRecognition();
        setWakeEngineStatus('inactive');
        managerRef.current.transition('IDLE', 'switched_to_text_only', { force: true, sessionMode: 'none' });
        syncStateUI();
      } else if (wakeWordEnabledRef.current && !isSpeakingRef.current && !queryActiveRef.current) {
        scheduleWakeWordRecovery(250);
      }
    },
    [deactivateVoiceSession, scheduleWakeWordRecovery, stopRecognition, syncStateUI]
  );

  // Stop current query capture (submits if speech was captured, or closes active turn)
  const manualStopListening = useCallback(() => {
    const mgr = managerRef.current;
    if (mgr.sessionMode === 'query' && (currentTranscriptRef.current.trim() || audioChunksRef.current.length > 2)) {
      finalizeAndSubmit();
    } else {
      deactivateVoiceSession();
      stopRecognition();
      setInterimText('');
      mgr.transition('IDLE', 'manual_stop_empty', { force: true, sessionMode: 'none' });
      syncStateUI();
      scheduleWakeWordRecovery(400);
    }
  }, [deactivateVoiceSession, finalizeAndSubmit, scheduleWakeWordRecovery, stopRecognition, syncStateUI]);

  // Cancel current voice session cleanly without killing wake-word listener
  const cancelListening = useCallback(() => {
    const mgr = managerRef.current;
    deactivateVoiceSession();
    stopRecognition();
    setInterimText('');
    setAiProcessingStatus('idle');
    mgr.transition('IDLE', 'query_cancelled', { force: true, sessionMode: 'none' });
    syncStateUI();
    scheduleWakeWordRecovery(400);
  }, [deactivateVoiceSession, scheduleWakeWordRecovery, stopRecognition, syncStateUI]);

  // Explicitly end active multi-turn voice conversation session and return to wake-word standby
  const endVoiceSession = useCallback(() => {
    const mgr = managerRef.current;
    deactivateVoiceSession();
    stopRecognition();
    setInterimText('');
    setAiProcessingStatus('idle');
    mgr.transition('IDLE', 'voice_session_ended', { force: true, sessionMode: 'none' });
    syncStateUI();
    scheduleWakeWordRecovery(350);
  }, [deactivateVoiceSession, scheduleWakeWordRecovery, stopRecognition, syncStateUI]);

  // Reset full voice & AI processing status back to wake standby (used on Clear Chat / hard reset)
  const resetVoicePipeline = useCallback(() => {
    deactivateVoiceSession();
    stopRecognition();
    setInterimText('');
    setErrorMessage(null);
    setAiProcessingStatus('idle');
    managerRef.current.reset('pipeline_reset');
    syncStateUI();
    scheduleWakeWordRecovery(350);
  }, [deactivateVoiceSession, scheduleWakeWordRecovery, stopRecognition, syncStateUI]);

  useEffect(() => {
    return () => {
      stopRecognition();
    };
  }, [stopRecognition]);

  const playbackStatus: PlaybackStatus = isVoiceMuted
    ? 'muted'
    : isPaused
    ? 'paused'
    : isSpeaking
    ? 'speaking'
    : 'idle';

  const diagnostics: VoiceDiagnosticSnapshot = {
    canonicalState,
    legacyState: voiceState,
    permissionState,
    micInitStatus,
    wakeEngineStatus,
    recognitionSessionMode: managerRef.current.sessionMode,
    activeSessionId: managerRef.current.activeSessionId,
    rawTranscript: rawTranscriptDiag,
    processedTranscript: processedTranscriptDiag,
    aiProcessingStatus,
    playbackStatus,
    lastError: errorMessage || managerRef.current.lastError,
    history: diagnosticHistory,
  };

  return {
    canonicalState,
    voiceState,
    isVoiceSessionActive,
    interactionMode,
    updateInteractionMode,
    isContinuousMode,
    toggleContinuousMode,
    wakeWordEnabled,
    toggleWakeWord,
    wakeHeardSnippet,
    interimText,
    audioLevel,
    errorMessage,
    permissionState,
    isSupported,
    diagnostics,
    startQueryListening,
    startWakeWordListening,
    stopListening: manualStopListening,
    cancelListening,
    endVoiceSession,
    notifyProcessingComplete,
    resetVoicePipeline,
    requestMicPermission,
  };
}
