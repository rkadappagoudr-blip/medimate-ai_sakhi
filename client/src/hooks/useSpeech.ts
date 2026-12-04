import { useState, useEffect, useCallback, useRef } from 'react';

export type SpeechPermissionState = 'prompt' | 'granted' | 'denied' | 'unsupported';

export interface UseSpeechReturn {
  isListening: boolean;
  transcript: string;
  isSupported: boolean;
  permissionState: SpeechPermissionState;
  errorMessage: string | null;
  startListening: (onResult?: (text: string) => void) => Promise<boolean>;
  stopListening: () => void;
  requestPermission: () => Promise<boolean>;
}

/**
 * useSpeech:
 * Production-ready browser speech-to-text hook with:
 * - Explicit navigator.mediaDevices.getUserMedia permission verification
 * - Safe single-instance lifecycle management
 * - Full Android Chrome & Desktop Chrome support
 * - Robust error classification and recovery
 */
export function useSpeech(): UseSpeechReturn {
  const [isListening, setIsListening] = useState(false);
  const [transcript, setTranscript] = useState('');
  const [isSupported, setIsSupported] = useState(false);
  const [permissionState, setPermissionState] = useState<SpeechPermissionState>('prompt');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const recognitionRef = useRef<any>(null);
  const activeStreamRef = useRef<MediaStream | null>(null);
  const onResultCallbackRef = useRef<((text: string) => void) | undefined>(undefined);

  // Check browser speech recognition support
  useEffect(() => {
    const SpeechRecognition =
      (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    setIsSupported(Boolean(SpeechRecognition));

    // Check existing permission state if supported
    if (navigator.permissions && navigator.permissions.query) {
      navigator.permissions
        .query({ name: 'microphone' as PermissionName })
        .then(status => {
          setPermissionState(status.state as SpeechPermissionState);
          status.onchange = () => {
            setPermissionState(status.state as SpeechPermissionState);
          };
        })
        .catch(() => {
          // Permissions API query not supported for microphone on some browsers
        });
    }
  }, []);

  // Explicitly prompt for microphone access via getUserMedia
  const requestPermission = useCallback(async (): Promise<boolean> => {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      if (!window.isSecureContext) {
        setErrorMessage('Microphone access requires HTTPS or localhost. Please use a secure connection.');
      } else {
        setErrorMessage('Your browser does not support audio recording.');
      }
      setPermissionState('unsupported');
      return false;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      // Immediately release stream tracks so SpeechRecognition can bind cleanly
      stream.getTracks().forEach(track => track.stop());
      setPermissionState('granted');
      setErrorMessage(null);
      return true;
    } catch (err: any) {
      console.warn('Microphone permission request failed:', err);
      if (err.name === 'NotAllowedError' || err.name === 'PermissionDeniedError') {
        setPermissionState('denied');
        setErrorMessage('Microphone permission was denied. Please allow microphone access in Chrome settings.');
      } else if (err.name === 'NotFoundError' || err.name === 'DevicesNotFoundError') {
        setErrorMessage('No microphone device was detected on your device.');
      } else {
        setErrorMessage(`Microphone error: ${err.message || 'Unable to access audio input.'}`);
      }
      return false;
    }
  }, []);

  const stopListening = useCallback(() => {
    try {
      if (recognitionRef.current) {
        recognitionRef.current.abort();
        recognitionRef.current = null;
      }
    } catch (e) {
      // Ignore cleanup error
    }

    if (activeStreamRef.current) {
      activeStreamRef.current.getTracks().forEach(t => t.stop());
      activeStreamRef.current = null;
    }

    setIsListening(false);
  }, []);

  const startListening = useCallback(
    async (onResult?: (text: string) => void): Promise<boolean> => {
      setErrorMessage(null);
      onResultCallbackRef.current = onResult;

      const SpeechRecognition =
        (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;

      if (!SpeechRecognition) {
        setErrorMessage('Speech Recognition is not supported on this browser. Please use Google Chrome.');
        return false;
      }

      // 1. Ensure permission is granted via user gesture
      const hasPermission = await requestPermission();
      if (!hasPermission) {
        return false;
      }

      // 2. Abort any previous session
      stopListening();

      try {
        const recognition = new SpeechRecognition();
        recognitionRef.current = recognition;

        recognition.continuous = false;
        recognition.interimResults = true;
        recognition.lang = 'en-US';
        recognition.maxAlternatives = 1;

        recognition.onstart = () => {
          setIsListening(true);
          setErrorMessage(null);
        };

        recognition.onresult = (event: any) => {
          let interimText = '';
          let finalText = '';

          for (let i = event.resultIndex; i < event.results.length; ++i) {
            if (event.results[i].isFinal) {
              finalText += event.results[i][0].transcript;
            } else {
              interimText += event.results[i][0].transcript;
            }
          }

          const currentText = finalText.trim() || interimText.trim();
          setTranscript(currentText);

          if (finalText.trim() && onResultCallbackRef.current) {
            onResultCallbackRef.current(finalText.trim());
          }
        };

        recognition.onerror = (event: any) => {
          console.warn('Speech recognition error:', event.error);
          setIsListening(false);

          if (event.error === 'not-allowed') {
            setPermissionState('denied');
            setErrorMessage('Microphone blocked. Please tap the lock icon in the address bar and allow Microphone.');
          } else if (event.error === 'no-speech') {
            setErrorMessage('No speech detected. Please try speaking again.');
          } else if (event.error === 'audio-capture') {
            setErrorMessage('Microphone unavailable or in use by another application.');
          } else if (event.error === 'network') {
            setErrorMessage('Speech recognition network error. Please check your internet connection.');
          } else if (event.error !== 'aborted') {
            setErrorMessage(`Voice input error: ${event.error}`);
          }
        };

        recognition.onend = () => {
          setIsListening(false);
          recognitionRef.current = null;
        };

        recognition.start();
        return true;
      } catch (err: any) {
        console.error('Failed to start speech recognition:', err);
        setIsListening(false);
        setErrorMessage(err.message || 'Failed to start speech recognition.');
        return false;
      }
    },
    [requestPermission, stopListening]
  );

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      stopListening();
    };
  }, [stopListening]);

  return {
    isListening,
    transcript,
    isSupported,
    permissionState,
    errorMessage,
    startListening,
    stopListening,
    requestPermission,
  };
}
