import { useState, useEffect, useRef, useCallback } from 'react';

declare global {
  interface Window {
    webkitSpeechRecognition?: any;
    SpeechRecognition?: any;
    AndroidSakhiBridge?: {
      isWakeWordServiceRunning: () => boolean;
      startWakeWordService: () => void;
      stopWakeWordService: () => void;
      setListeningLanguage: (lang: string) => void;
    };
  }
}

export type WakeWordStatus = 'idle' | 'listening' | 'detected' | 'permission_denied' | 'unsupported';

interface UseWakeWordOptions {
  onWakeWordDetected?: (subsequentText?: string) => void;
  language?: 'en' | 'kn';
  enabled?: boolean;
}

export function useWakeWord({
  onWakeWordDetected,
  language = 'en',
  enabled = true,
}: UseWakeWordOptions = {}) {
  const [isWakeWordActive, setIsWakeWordActive] = useState<boolean>(() => {
    const saved = localStorage.getItem('medimate_wakeword_enabled');
    return saved !== null ? saved === 'true' : true;
  });
  const [status, setStatus] = useState<WakeWordStatus>('idle');
  const [lastDetectedAt, setLastDetectedAt] = useState<Date | null>(null);
  const [isNativeAndroid, setIsNativeAndroid] = useState(false);

  const recognitionRef = useRef<any>(null);
  const isRunningRef = useRef(false);
  const isPausedByUserRef = useRef(false);
  const onDetectedRef = useRef(onWakeWordDetected);

  useEffect(() => {
    onDetectedRef.current = onWakeWordDetected;
  }, [onWakeWordDetected]);

  // Check for native Android bridge
  useEffect(() => {
    if (typeof window !== 'undefined' && window.AndroidSakhiBridge) {
      setIsNativeAndroid(true);
    }
  }, []);

  // Web Audio activation chime
  const playActivationChime = useCallback(() => {
    try {
      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();

      osc.type = 'sine';
      osc.frequency.setValueAtTime(587.33, ctx.currentTime); // D5
      osc.frequency.exponentialRampToValueAtTime(880, ctx.currentTime + 0.15); // A5

      gain.gain.setValueAtTime(0.08, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.35);

      osc.connect(gain);
      gain.connect(ctx.destination);

      osc.start();
      osc.stop(ctx.currentTime + 0.36);
    } catch {
      // AudioContext blocked or not allowed prior to interaction
    }
  }, []);

  // Start in-browser continuous listener
  const startBrowserWakeWordListener = useCallback(() => {
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognition) {
      setStatus('unsupported');
      return;
    }

    if (isRunningRef.current) return;

    try {
      const recognition = new SpeechRecognition();
      recognition.continuous = true;
      recognition.interimResults = true;
      recognition.lang = language === 'kn' ? 'kn-IN' : 'en-US';
      recognition.maxAlternatives = 3;

      recognition.onstart = () => {
        isRunningRef.current = true;
        setStatus('listening');
      };

      recognition.onresult = (event: any) => {
        const lastResultIndex = event.results.length - 1;
        const result = event.results[lastResultIndex];
        const transcript = result[0]?.transcript?.trim().toLowerCase() || '';

        // Match "hey sakhi", "sakhi", "hai sakhi", "ok sakhi", or Kannada equivalents
        const wakeWordRegex = /\b(hey\s+sakhi|hai\s+sakhi|ok\s+sakhi|hello\s+sakhi|sakhi|ಹೇ\s*ಸಖಿ|ಸಖಿ)\b/i;
        const match = transcript.match(wakeWordRegex);

        if (match) {
          setStatus('detected');
          setLastDetectedAt(new Date());
          playActivationChime();

          // Extract any query spoken immediately after the wake-word
          const afterWake = transcript.slice(match.index! + match[0].length).trim();

          if (onDetectedRef.current) {
            onDetectedRef.current(afterWake);
          }

          // Temporarily pause wake-word listener while active conversation takes place
          setTimeout(() => {
            if (isRunningRef.current && !isPausedByUserRef.current) {
              setStatus('listening');
            }
          }, 3500);
        }
      };

      recognition.onerror = (event: any) => {
        if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
          setStatus('permission_denied');
          isRunningRef.current = false;
        } else if (event.error !== 'no-speech' && event.error !== 'aborted') {
          console.warn('Wake-word recognition notice:', event.error);
        }
      };

      recognition.onend = () => {
        isRunningRef.current = false;
        // Auto-restart if wake-word is still active and user did not stop it
        if (isWakeWordActive && !isPausedByUserRef.current && enabled) {
          setTimeout(() => {
            if (isWakeWordActive && !isPausedByUserRef.current && !isRunningRef.current) {
              try {
                recognition.start();
              } catch {
                // Ignore transient restart errors
              }
            }
          }, 400);
        } else {
          setStatus('idle');
        }
      };

      recognitionRef.current = recognition;
      recognition.start();
    } catch (err) {
      console.warn('Failed to start wake-word listener:', err);
      setStatus('idle');
    }
  }, [language, isWakeWordActive, enabled, playActivationChime]);

  const stopBrowserWakeWordListener = useCallback(() => {
    isPausedByUserRef.current = true;
    if (recognitionRef.current && isRunningRef.current) {
      try {
        recognitionRef.current.abort();
      } catch {
        // Safe ignore
      }
    }
    isRunningRef.current = false;
    setStatus('idle');
  }, []);

  // Sync with native Android or browser
  useEffect(() => {
    if (!enabled || !isWakeWordActive) {
      stopBrowserWakeWordListener();
      if (window.AndroidSakhiBridge) {
        window.AndroidSakhiBridge.stopWakeWordService();
      }
      return;
    }

    isPausedByUserRef.current = false;

    if (window.AndroidSakhiBridge) {
      try {
        window.AndroidSakhiBridge.setListeningLanguage(language);
        window.AndroidSakhiBridge.startWakeWordService();
        setStatus('listening');
      } catch (err) {
        console.warn('Android bridge communication error:', err);
        startBrowserWakeWordListener();
      }
    } else {
      startBrowserWakeWordListener();
    }

    return () => {
      stopBrowserWakeWordListener();
    };
  }, [enabled, isWakeWordActive, language, startBrowserWakeWordListener, stopBrowserWakeWordListener]);

  const toggleWakeWord = () => {
    const next = !isWakeWordActive;
    setIsWakeWordActive(next);
    localStorage.setItem('medimate_wakeword_enabled', String(next));
    if (!next) {
      stopBrowserWakeWordListener();
      if (window.AndroidSakhiBridge) {
        window.AndroidSakhiBridge.stopWakeWordService();
      }
    }
  };

  return {
    isWakeWordActive,
    toggleWakeWord,
    status,
    lastDetectedAt,
    isNativeAndroid,
    isSupported: typeof window !== 'undefined' && (!!(window.SpeechRecognition || window.webkitSpeechRecognition) || !!window.AndroidSakhiBridge),
  };
}

