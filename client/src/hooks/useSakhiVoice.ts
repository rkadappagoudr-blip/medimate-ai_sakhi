import { useState, useEffect, useRef, useCallback } from 'react';
import { api } from '../services/api';

export type SakhiVoiceState =
  | 'idle'
  | 'wake_listening'
  | 'wake_detected'
  | 'query_listening'
  | 'barge_in'
  | 'processing'
  | 'speaking'
  | 'error';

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
  onWakeWordDetected?: () => void;
  onQueryCaptured?: (query: string, audit?: TranscriptAuditInfo) => void;
  onTranscriptUnclear?: (clarificationPrompt: string) => void;
  onVoiceCommand?: (command: VoiceControlCommand) => void;
}

export function useSakhiVoice({
  language = 'en',
  isSpeaking = false,
  onWakeWordDetected,
  onQueryCaptured,
  onTranscriptUnclear,
  onVoiceCommand,
}: UseSakhiVoiceOptions = {}) {
  const [interactionMode, setInteractionMode] = useState<SakhiInteractionMode>(() => {
    return (localStorage.getItem('medimate_interaction_mode') as SakhiInteractionMode) || 'voice_text';
  });

  const [isContinuousMode, setIsContinuousMode] = useState<boolean>(() => {
    return localStorage.getItem('medimate_continuous_mode') === 'true';
  });

  const [wakeWordEnabled, setWakeWordEnabled] = useState<boolean>(() => {
    return localStorage.getItem('medimate_wakeword_enabled') !== 'false';
  });
  const wakeWordEnabledRef = useRef<boolean>(
    localStorage.getItem('medimate_wakeword_enabled') !== 'false'
  );

  const [voiceState, setVoiceState] = useState<SakhiVoiceState>('idle');
  const [interimText, setInterimText] = useState<string>('');
  const [wakeHeardSnippet, setWakeHeardSnippet] = useState<string>('');
  const [audioLevel, setAudioLevel] = useState<number>(0);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [permissionState, setPermissionState] = useState<'prompt' | 'granted' | 'denied' | 'unsupported'>('prompt');
  const [isSupported, setIsSupported] = useState<boolean>(false);

  // Audio / Speech Recognition / MediaRecorder Refs
  const recognitionRef = useRef<any>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const recorderMimeRef = useRef<string>('audio/webm');
  const audioContextRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const animFrameRef = useRef<number | null>(null);

  // Clean isolated recording session state refs (prevent stale overwrite)
  const silenceTimerRef = useRef<any>(null);
  const recordingSessionCounterRef = useRef<number>(0);
  const activeSessionIdRef = useRef<number>(0);
  const currentTranscriptRef = useRef<string>('');
  const webSpeechConfidenceRef = useRef<number>(0);
  const hasAlternativesConflictRef = useRef<boolean>(false);
  const isSubmittedRef = useRef<boolean>(false);
  const lastSubmittedPhraseRef = useRef<string>('');
  const lastSubmittedAtRef = useRef<number>(0);
  const activeModeRef = useRef<'wake' | 'query' | 'barge_in' | 'none'>('none');
  const isManuallyStoppedRef = useRef<boolean>(false);

  const onWakeDetectedRef = useRef(onWakeWordDetected);
  const onQueryCapturedRef = useRef(onQueryCaptured);
  const onTranscriptUnclearRef = useRef(onTranscriptUnclear);
  const onVoiceCommandRef = useRef(onVoiceCommand);

  useEffect(() => {
    onWakeDetectedRef.current = onWakeWordDetected;
    onQueryCapturedRef.current = onQueryCaptured;
    onTranscriptUnclearRef.current = onTranscriptUnclear;
    onVoiceCommandRef.current = onVoiceCommand;
  }, [onWakeWordDetected, onQueryCaptured, onTranscriptUnclear, onVoiceCommand]);

  useEffect(() => {
    const SpeechRec = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    setIsSupported(Boolean(SpeechRec || (navigator.mediaDevices && typeof MediaRecorder !== 'undefined')));

    if (!window.isSecureContext && window.location.hostname !== 'localhost') {
      setErrorMessage('Microphone requires HTTPS or localhost. Please open using the secure HTTPS link.');
      setPermissionState('unsupported');
    }

    if (navigator.permissions && navigator.permissions.query) {
      navigator.permissions
        .query({ name: 'microphone' as PermissionName })
        .then(res => {
          setPermissionState(res.state as any);
          res.onchange = () => setPermissionState(res.state as any);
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
    } catch {}
  }, []);

  const requestMicPermission = useCallback(async (): Promise<boolean> => {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setErrorMessage('Audio recording is not supported in this browser environment.');
      setPermissionState('unsupported');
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
      setErrorMessage(null);
      return true;
    } catch (err: any) {
      if (err.name === 'NotAllowedError' || err.name === 'PermissionDeniedError') {
        setPermissionState('denied');
        setErrorMessage('Microphone blocked. Please tap the lock/tune icon in your browser address bar and allow Microphone.');
      } else {
        setErrorMessage(`Microphone error: ${err.message || 'Cannot access audio input.'}`);
      }
      setVoiceState('error');
      return false;
    }
  }, []);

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

  const stopRecognition = useCallback(() => {
    activeModeRef.current = 'none';
    if (silenceTimerRef.current) {
      clearTimeout(silenceTimerRef.current);
      silenceTimerRef.current = null;
    }

    if (recognitionRef.current) {
      try {
        recognitionRef.current.onstart = null;
        recognitionRef.current.onend = null;
        recognitionRef.current.onerror = null;
        recognitionRef.current.onresult = null;
        recognitionRef.current.abort();
      } catch {}
      recognitionRef.current = null;
    }

    stopHardwareStream();
  }, [stopHardwareStream]);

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
      const prevOnStop = rec.onstop;
      rec.onstop = ev => {
        if (typeof prevOnStop === 'function') prevOnStop.call(rec, ev);
        const blob =
          audioChunksRef.current.length > 0
            ? new Blob(audioChunksRef.current, { type: recorderMimeRef.current })
            : null;
        resolve(blob);
      };
      // Wait 80ms before stopping recorder to capture the tail syllable cleanly without adding lag
      setTimeout(() => {
        try {
          if (rec.state !== 'inactive') rec.stop();
          else resolve(null);
        } catch {
          resolve(null);
        }
      }, 80);
    });
  }, []);

  // Finalize and verify captured speech before passing to Sakhi chat
  const finalizeAndSubmit = useCallback(
    async (explicitText?: string) => {
      if (isSubmittedRef.current) return;
      const sessionId = activeSessionIdRef.current;
      isSubmittedRef.current = true;

      if (silenceTimerRef.current) {
        clearTimeout(silenceTimerRef.current);
        silenceTimerRef.current = null;
      }

      const webTranscript = (explicitText || currentTranscriptRef.current).trim();
      const webConfidence = webSpeechConfidenceRef.current;
      const altConflict = hasAlternativesConflictRef.current;

      setVoiceState('processing');
      setInterimText('');

      // Stop SpeechRecognition first, capture full tail of MediaRecorder
      if (recognitionRef.current) {
        try {
          recognitionRef.current.onstart = null;
          recognitionRef.current.onend = null;
          recognitionRef.current.onerror = null;
          recognitionRef.current.onresult = null;
          recognitionRef.current.stop();
        } catch {}
        recognitionRef.current = null;
      }
      activeModeRef.current = 'none';

      const hasHighConfWebTranscript =
        !explicitText &&
        webTranscript.length >= 2 &&
        !altConflict &&
        (webConfidence === 0 || webConfidence >= 0.78);

      const audioBlob = explicitText || hasHighConfWebTranscript ? null : await finalizeAudioBlob();
      stopHardwareStream();

      // Guard against stale async completion if a newer recording started
      if (sessionId !== activeSessionIdRef.current) {
        return;
      }

      let finalTranscript = webTranscript;
      let finalConfidence = webConfidence || 0.88;
      let provider: 'gemini_audio' | 'web_speech_fallback' = 'web_speech_fallback';
      let unclearDetected = false;

      // Primary Verification Layer: Run Gemini Audio STT only when Web Speech is empty, low-confidence, or conflicted
      if (audioBlob && audioBlob.size > 2200) {
        try {
          const sttRes = await api.transcribeSakhiAudio(audioBlob, language);
          if (sessionId !== activeSessionIdRef.current) return;

          const stt = sttRes?.data;
          if (stt && stt.provider === 'gemini_audio') {
            if (stt.unclear || !stt.transcript || Number(stt.confidence) < 0.65) {
              unclearDetected = true;
            } else {
              const verifiedText = String(stt.transcript).trim();
              // Check for polarity conflict ("not feeling better" vs "feeling better") against Web Speech
              if (
                webTranscript &&
                webTranscript.split(/\s+/).length >= 3 &&
                hasNegation(verifiedText) !== hasNegation(webTranscript)
              ) {
                setVoiceState('idle');
                onTranscriptUnclearRef.current?.(
                  `I want to make sure I heard your symptoms accurately. Did you say: "${verifiedText}"? Could you please confirm or repeat that?`
                );
                return;
              }
              finalTranscript = verifiedText;
              finalConfidence = Number(stt.confidence) || 0.9;
              provider = 'gemini_audio';
            }
          }
        } catch {
          // Network/offline: fall back safely to Web Speech checks below
        }
      }

      if (unclearDetected && (!webTranscript || (webConfidence > 0 && webConfidence < 0.72))) {
        setVoiceState('idle');
        onTranscriptUnclearRef.current?.(
          "Sorry, I didn't catch that properly. Could you please repeat what you said?"
        );
        return;
      }

      if (!finalTranscript || finalTranscript.length < 2 || /^(uh+|um+|hmm+|ah+)$/i.test(finalTranscript)) {
        setVoiceState('idle');
        onTranscriptUnclearRef.current?.(
          "Sorry, I didn't catch that properly. Could you please repeat what you said?"
        );
        return;
      }

      // If relying purely on Web Speech fallback and confidence is low or alternatives flipped negation polarity
      if (
        provider === 'web_speech_fallback' &&
        ((webConfidence > 0 && webConfidence < 0.65) || altConflict)
      ) {
        setVoiceState('idle');
        onTranscriptUnclearRef.current?.(
          `I wasn't completely sure I caught every word clearly. Did you say: "${finalTranscript}"? Please repeat or confirm.`
        );
        return;
      }

      // Duplicate submission protection
      const now = Date.now();
      const normalized = finalTranscript.toLowerCase();
      if (normalized === lastSubmittedPhraseRef.current && now - lastSubmittedAtRef.current < 1800) {
        setVoiceState('idle');
        return;
      }
      lastSubmittedPhraseRef.current = normalized;
      lastSubmittedAtRef.current = now;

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
    [finalizeAudioBlob, language, stopHardwareStream]
  );

  // 1. START QUERY LISTENING (Isolated clean session + MediaRecorder + Web Speech live preview)
  const startQueryListening = useCallback(async (): Promise<boolean> => {
    stopRecognition();

    const sessionId = ++recordingSessionCounterRef.current;
    activeSessionIdRef.current = sessionId;

    setErrorMessage(null);
    setInterimText('');
    currentTranscriptRef.current = '';
    webSpeechConfidenceRef.current = 0;
    hasAlternativesConflictRef.current = false;
    audioChunksRef.current = [];
    isSubmittedRef.current = false;
    isManuallyStoppedRef.current = false;

    const SpeechRec = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRec && typeof MediaRecorder === 'undefined') {
      setErrorMessage('Speech capture is not supported in this browser. Please type your message.');
      setVoiceState('error');
      return false;
    }

    // Acquire clean hardware stream with echo & noise suppression
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
      if (sessionId !== activeSessionIdRef.current) {
        stream.getTracks().forEach(t => t.stop());
        return false;
      }
      mediaStreamRef.current = stream;
      setPermissionState('granted');
      setupAudioMonitoring(stream);
    } catch (err: any) {
      if (err.name === 'NotAllowedError' || err.name === 'PermissionDeniedError') {
        setPermissionState('denied');
        setErrorMessage('Microphone blocked. Please allow microphone access in Chrome settings.');
      } else {
        setErrorMessage(`Microphone error: ${err.message || 'Cannot access audio input.'}`);
      }
      setVoiceState('error');
      return false;
    }

    // Start MediaRecorder for high-accuracy Gemini Audio verification
    if (typeof MediaRecorder !== 'undefined') {
      try {
        const mimeOptions = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg'];
        const chosenMime = mimeOptions.find(m => MediaRecorder.isTypeSupported(m)) || '';
        const recorder = chosenMime ? new MediaRecorder(stream, { mimeType: chosenMime }) : new MediaRecorder(stream);
        recorderMimeRef.current = recorder.mimeType || chosenMime || 'audio/webm';
        recorder.ondataavailable = ev => {
          if (ev.data && ev.data.size > 0 && sessionId === activeSessionIdRef.current) {
            audioChunksRef.current.push(ev.data);
          }
        };
        recorder.start(250);
        mediaRecorderRef.current = recorder;
      } catch (recErr) {
        console.warn('MediaRecorder unavailable, falling back to Web Speech only:', recErr);
      }
    }

    if (!SpeechRec) {
      // MediaRecorder-only mode (e.g. Firefox): let user speak and tap Stop/Send after pause
      setVoiceState('query_listening');
      return true;
    }

    try {
      const recognition = new SpeechRec();
      recognitionRef.current = recognition;
      activeModeRef.current = 'query';

      recognition.continuous = true;
      recognition.interimResults = true;
      recognition.lang = language === 'kn' ? 'kn-IN' : 'en-IN';
      recognition.maxAlternatives = 3;

      recognition.onstart = () => {
        if (sessionId !== activeSessionIdRef.current) return;
        setVoiceState('query_listening');
        setErrorMessage(null);
      };

      recognition.onresult = (event: any) => {
        if (sessionId !== activeSessionIdRef.current) return;

        // CRITICAL FIX: Accumulate from index 0 across the entire session so earlier sentences are NEVER overwritten!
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
            // Check alternatives for negation polarity flip (e.g. "feeling better" vs "not feeling better")
            if (result.length > 1) {
              const altText = result[1]?.transcript?.trim() || '';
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
          // Strict standalone voice control check during active query capture
          const standaloneCmd = detectVoiceCommand(accumulatedPhrase, true);
          if (standaloneCmd) {
            if (silenceTimerRef.current) {
              clearTimeout(silenceTimerRef.current);
              silenceTimerRef.current = null;
            }
            setInterimText('');
            currentTranscriptRef.current = '';
            stopRecognition();
            onVoiceCommandRef.current?.(standaloneCmd);
            return;
          }

          currentTranscriptRef.current = accumulatedPhrase;
          webSpeechConfidenceRef.current = confCount > 0 ? confSum / confCount : 0;
          hasAlternativesConflictRef.current = conflictDetected;
          setInterimText(accumulatedPhrase);

          if (silenceTimerRef.current) clearTimeout(silenceTimerRef.current);
          const allSegmentsFinal = interimSegments.length === 0 && finalSegments.length > 0;
          const silenceDelayMs = allSegmentsFinal ? 900 : 1350;
          silenceTimerRef.current = setTimeout(() => {
            if (
              sessionId === activeSessionIdRef.current &&
              activeModeRef.current === 'query' &&
              !isSubmittedRef.current
            ) {
              finalizeAndSubmit();
            }
          }, silenceDelayMs);
        }
      };

      recognition.onerror = (event: any) => {
        if (sessionId !== activeSessionIdRef.current) return;
        console.warn('Speech recognition error event:', event.error);
        if (event.error === 'not-allowed') {
          setPermissionState('denied');
          setErrorMessage('Microphone blocked. Please allow microphone in Chrome settings.');
          setVoiceState('error');
          stopRecognition();
        } else if (event.error === 'no-speech') {
          if (!currentTranscriptRef.current && audioChunksRef.current.length === 0) {
            setErrorMessage('No speech detected. Please speak clearly into your microphone.');
          }
        } else if (event.error !== 'aborted') {
          setErrorMessage(`Audio notice: ${event.error}`);
        }
      };

      recognition.onend = () => {
        if (sessionId !== activeSessionIdRef.current) return;
        if (activeModeRef.current === 'query' && !isSubmittedRef.current) {
          if (currentTranscriptRef.current.trim() || audioChunksRef.current.length > 4) {
            finalizeAndSubmit();
          } else {
            setVoiceState('idle');
            stopHardwareStream();
            activeModeRef.current = 'none';
          }
        }
      };

      recognition.start();
      return true;
    } catch (err: any) {
      stopHardwareStream();
      setVoiceState('error');
      setErrorMessage(err.message || 'Failed to start speech recognition.');
      return false;
    }
  }, [language, setupAudioMonitoring, stopHardwareStream, stopRecognition, finalizeAndSubmit]);

  // 2. START WAKE-WORD LISTENING ("Hey Sakhi" in-app active loop)
  const startWakeWordListening = useCallback(async (force = false): Promise<boolean> => {
    const isEnabled = force || wakeWordEnabledRef.current;
    if (!isEnabled || isSpeaking || isManuallyStoppedRef.current) return false;
    if (document.visibilityState === 'hidden') return false;

    const SpeechRec = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRec) return false;
    if (activeModeRef.current === 'query') return false;

    stopRecognition();

    try {
      const recognition = new SpeechRec();
      recognitionRef.current = recognition;
      activeModeRef.current = 'wake';

      recognition.continuous = true;
      recognition.interimResults = true;
      recognition.lang = language === 'kn' ? 'kn-IN' : 'en-IN';
      recognition.maxAlternatives = 3;

      recognition.onstart = () => setVoiceState('wake_listening');

      recognition.onresult = (event: any) => {
        const lastIndex = event.results.length - 1;
        const resultObj = event.results[lastIndex];
        const transcript = resultObj[0]?.transcript?.trim().toLowerCase() || '';

        if (transcript) setWakeHeardSnippet(transcript);

        const wakeRegex = /(?:hey|hai|hi|ok|hello|ay)?\s*(?:sakhi|saki|sachi|sukhi|sake|saakhi|saaki|sharkey|sookie|sakh|suki|saathi|ಹೇ\s*ಸಖಿ|ಸಖಿ|ಸಖೀ)/i;
        const match = transcript.match(wakeRegex);

        if (match) {
          playChime(659.25, 987.77);
          setVoiceState('wake_detected');
          setWakeHeardSnippet('✨ "Hey Sakhi" Recognized!');
          stopRecognition();

          onWakeDetectedRef.current?.();

          // Only use trailing text after wake word if it was a completed final result with a full clause;
          // otherwise let onWakeWordDetected initiate fresh query listening without double-triggering.
          const afterWake = transcript.slice(match.index! + match[0].length).trim();
          if (resultObj.isFinal && afterWake.split(/\s+/).length >= 3) {
            onQueryCapturedRef.current?.(afterWake);
          } else if (!onWakeDetectedRef.current) {
            setTimeout(() => {
              startQueryListening();
            }, 150);
          }
        }
      };

      recognition.onerror = (event: any) => {
        if (event.error === 'not-allowed') {
          setPermissionState('denied');
          setVoiceState('idle');
          setErrorMessage('Microphone blocked. Allow Microphone in Chrome settings.');
        }
      };

      recognition.onend = () => {
        if (
          wakeWordEnabledRef.current &&
          !isManuallyStoppedRef.current &&
          !isSpeaking &&
          activeModeRef.current === 'wake' &&
          document.visibilityState === 'visible'
        ) {
          setTimeout(() => {
            if (wakeWordEnabledRef.current && !isManuallyStoppedRef.current && !isSpeaking) {
              try {
                recognition.start();
              } catch {
                startWakeWordListening();
              }
            }
          }, 250);
        } else if (activeModeRef.current === 'wake') {
          setVoiceState('idle');
          activeModeRef.current = 'none';
        }
      };

      recognition.start();
      return true;
    } catch {
      setVoiceState('idle');
      return false;
    }
  }, [language, playChime, startQueryListening, stopRecognition]);

  // 3. BARGE-IN LISTENER (Active only while Sakhi speaks)
  const startBargeInListening = useCallback(async (): Promise<boolean> => {
    const SpeechRec = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRec) return false;

    if (recognitionRef.current) {
      try {
        recognitionRef.current.abort();
      } catch {}
      recognitionRef.current = null;
    }

    try {
      const recognition = new SpeechRec();
      recognitionRef.current = recognition;
      activeModeRef.current = 'barge_in';

      recognition.continuous = true;
      recognition.interimResults = true;
      recognition.lang = language === 'kn' ? 'kn-IN' : 'en-IN';
      recognition.maxAlternatives = 1;

      recognition.onstart = () => setVoiceState('barge_in');

      recognition.onresult = (event: any) => {
        let text = '';
        for (let i = event.resultIndex; i < event.results.length; ++i) {
          text += event.results[i][0].transcript;
        }
        text = text.trim();
        if (!text) return;

        const cmd = detectVoiceCommand(text, false);
        if (cmd) {
          stopRecognition();
          onVoiceCommandRef.current?.(cmd);
        }
      };

      recognition.onerror = () => {};
      recognition.onend = () => {
        if (activeModeRef.current === 'barge_in') {
          setTimeout(() => {
            if (activeModeRef.current === 'barge_in') {
              try {
                recognition.start();
              } catch {}
            }
          }, 250);
        }
      };

      recognition.start();
      return true;
    } catch {
      return false;
    }
  }, [language, stopRecognition]);

  useEffect(() => {
    if (isSpeaking) {
      setVoiceState('speaking');
      startBargeInListening();
    } else {
      if (activeModeRef.current === 'barge_in') stopRecognition();
      if (isContinuousMode && !isManuallyStoppedRef.current) {
        const timer = setTimeout(() => {
          playChime(523.25, 659.25);
          startQueryListening();
        }, 500);
        return () => clearTimeout(timer);
      } else if (wakeWordEnabledRef.current && !isManuallyStoppedRef.current) {
        const timer = setTimeout(() => startWakeWordListening(), 400);
        return () => clearTimeout(timer);
      } else if (voiceState === 'speaking' || voiceState === 'barge_in') {
        setVoiceState('idle');
      }
    }
  }, [isSpeaking, isContinuousMode, playChime, startBargeInListening, startQueryListening, startWakeWordListening, stopRecognition, voiceState]);

  useEffect(() => {
    const handleVisibility = () => {
      if (document.visibilityState === 'hidden') {
        if (activeModeRef.current === 'wake') {
          stopRecognition();
          setVoiceState('idle');
        }
      } else if (
        document.visibilityState === 'visible' &&
        wakeWordEnabledRef.current &&
        !isManuallyStoppedRef.current &&
        !isSpeaking &&
        activeModeRef.current === 'none'
      ) {
        startWakeWordListening();
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);
    return () => document.removeEventListener('visibilitychange', handleVisibility);
  }, [isSpeaking, startWakeWordListening, stopRecognition]);

  useEffect(() => {
    const handleNativeWake = (event: any) => {
      const spokenQuery = event?.detail?.query?.trim();
      playChime(659.25, 987.77);
      onWakeDetectedRef.current?.();
      if (spokenQuery && spokenQuery.split(/\s+/).length >= 3) {
        onQueryCapturedRef.current?.(spokenQuery);
      } else {
        setTimeout(() => startQueryListening(), 400);
      }
    };
    window.addEventListener('sakhiWakeWordTriggered', handleNativeWake);
    return () => window.removeEventListener('sakhiWakeWordTriggered', handleNativeWake);
  }, [playChime, startQueryListening]);

  useEffect(() => {
    const bridge = (window as any).AndroidSakhiBridge;
    if (bridge?.setListeningLanguage) {
      try {
        bridge.setListeningLanguage(language);
      } catch {}
    }
  }, [language]);

  useEffect(() => {
    if (wakeWordEnabledRef.current) {
      const handleGesture = () => {
        if (wakeWordEnabledRef.current && activeModeRef.current === 'none' && !isSpeaking) {
          startWakeWordListening(true);
        }
      };
      window.addEventListener('click', handleGesture, { once: true });
      window.addEventListener('touchstart', handleGesture, { once: true });
      return () => {
        window.removeEventListener('click', handleGesture);
        window.removeEventListener('touchstart', handleGesture);
      };
    }
  }, [isSpeaking, startWakeWordListening]);

  const toggleWakeWord = async () => {
    const next = !wakeWordEnabled;
    wakeWordEnabledRef.current = next;
    setWakeWordEnabled(next);
    localStorage.setItem('medimate_wakeword_enabled', String(next));

    const bridge = (window as any).AndroidSakhiBridge;
    if (next) {
      isManuallyStoppedRef.current = false;
      const granted = await requestMicPermission();
      if (!granted) {
        wakeWordEnabledRef.current = false;
        setWakeWordEnabled(false);
        localStorage.setItem('medimate_wakeword_enabled', 'false');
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
      isManuallyStoppedRef.current = true;
      if (bridge?.stopWakeWordService) {
        try {
          bridge.stopWakeWordService();
        } catch {}
      }
      stopRecognition();
      setVoiceState('idle');
      setWakeHeardSnippet('');
    }
  };

  const toggleContinuousMode = () => {
    const next = !isContinuousMode;
    setIsContinuousMode(next);
    localStorage.setItem('medimate_continuous_mode', String(next));
  };

  const updateInteractionMode = (mode: SakhiInteractionMode) => {
    setInteractionMode(mode);
    localStorage.setItem('medimate_interaction_mode', mode);
  };

  const manualStopListening = () => {
    isManuallyStoppedRef.current = true;
    if (activeModeRef.current === 'query' && (currentTranscriptRef.current.trim() || audioChunksRef.current.length > 2)) {
      finalizeAndSubmit();
    } else {
      stopRecognition();
      setVoiceState('idle');
      setInterimText('');
    }
  };

  const cancelListening = () => {
    isManuallyStoppedRef.current = true;
    activeSessionIdRef.current = ++recordingSessionCounterRef.current; // invalidate any pending async stt
    stopRecognition();
    setVoiceState('idle');
    setInterimText('');
  };

  useEffect(() => {
    return () => stopRecognition();
  }, [stopRecognition]);

  return {
    voiceState,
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
    startQueryListening,
    stopListening: manualStopListening,
    cancelListening,
    requestMicPermission,
  };
}
