import React, { createContext, useContext, useState, useEffect, useCallback, useMemo } from 'react';
import { api } from '../services/api';
import { useAuth } from './AuthContext';
import type { AccessibilityPreferences } from '../../../shared/types';
import { plainSakhiText } from '@shared/sakhiFormatting';

interface AccessibilityContextType {
  preferences: AccessibilityPreferences;
  updatePreferences: (newPrefs: Partial<AccessibilityPreferences>) => Promise<void>;
  speak: (text: string, lang?: string, onEnd?: () => void) => void;
  pauseSpeaking: () => void;
  resumeSpeaking: () => void;
  stopSpeaking: () => void;
  isSpeaking: boolean;
  isPaused: boolean;
  currentText: string;
  // Enhanced Voice Controls
  isVoiceMuted: boolean;
  toggleMuteVoice: () => void;
  speechRate: number;
  setSpeechRate: (rate: number) => void;
  availableVoices: SpeechSynthesisVoice[];
  selectedVoiceName: string;
  setSelectedVoiceName: (name: string) => void;
  hasFemaleVoice: boolean;
}

const defaultPreferences: AccessibilityPreferences = {
  userId: '',
  interactionMode: 'text',
  preferredLanguage: 'en',
  enableNavigationAnnouncements: false,
  enableReadAloud: false,
  fontSize: 'normal',
  highContrast: false,
  reducedMotion: false,
  speechRate: 0.92,
  isVoiceMuted: false,
  selectedVoiceName: '',
  wakeWordEnabled: true,
};

const AccessibilityContext = createContext<AccessibilityContextType | undefined>(undefined);

export const AccessibilityProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { isAuthenticated, user } = useAuth();
  const [preferences, setPreferences] = useState<AccessibilityPreferences>(defaultPreferences);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [isPaused, setIsPaused] = useState(false);
  const [currentText, setCurrentText] = useState('');
  const [availableVoices, setAvailableVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [isVoiceMuted, setIsVoiceMuted] = useState(false);
  const [speechRate, setSpeechRateState] = useState(0.92);
  const [selectedVoiceName, setSelectedVoiceNameState] = useState('');

  // Load voices dynamically across browsers (handling async getVoices)
  useEffect(() => {
    if (!('speechSynthesis' in window)) return;

    const loadVoices = () => {
      const voices = window.speechSynthesis.getVoices();
      if (voices && voices.length > 0) {
        setAvailableVoices(voices);
      }
    };

    loadVoices();
    window.speechSynthesis.onvoiceschanged = loadVoices;

    return () => {
      if ('speechSynthesis' in window) {
        window.speechSynthesis.onvoiceschanged = null;
      }
    };
  }, []);

  useEffect(() => {
    if (!isAuthenticated || !user?.id) {
      setPreferences(defaultPreferences);
      setSpeechRateState(defaultPreferences.speechRate ?? 0.92);
      setIsVoiceMuted(Boolean(defaultPreferences.isVoiceMuted));
      setSelectedVoiceNameState(defaultPreferences.selectedVoiceName ?? '');
      return;
    }
    api.getAccessibility()
      .then(res => {
        if (res.success && res.data) {
          setPreferences(res.data);
          if (res.data.speechRate) setSpeechRateState(res.data.speechRate);
          if (res.data.isVoiceMuted !== undefined) setIsVoiceMuted(res.data.isVoiceMuted);
          if (res.data.selectedVoiceName) setSelectedVoiceNameState(res.data.selectedVoiceName);
        }
      })
      .catch(() => {});
  }, [isAuthenticated, user?.id]);

  const updatePreferences = async (newPrefs: Partial<AccessibilityPreferences>) => {
    const updated = { ...preferences, ...newPrefs };
    setPreferences(updated);
    if (newPrefs.speechRate !== undefined) setSpeechRateState(newPrefs.speechRate);
    if (newPrefs.isVoiceMuted !== undefined) setIsVoiceMuted(newPrefs.isVoiceMuted);
    if (newPrefs.selectedVoiceName !== undefined) setSelectedVoiceNameState(newPrefs.selectedVoiceName);
    try {
      await api.updateAccessibility(updated);
    } catch (err) {
      console.warn('Failed to persist accessibility settings:', err);
    }
  };

  const toggleMuteVoice = () => {
    const nextMuted = !isVoiceMuted;
    setIsVoiceMuted(nextMuted);
    if (nextMuted) {
      stopSpeaking();
    }
    updatePreferences({ isVoiceMuted: nextMuted });
  };

  const setSpeechRate = (rate: number) => {
    // Strictly normal conversational range (0.85x to 1.0x), never rushed or 2x
    const clamped = Math.max(0.85, Math.min(1.0, rate));
    setSpeechRateState(clamped);
    updatePreferences({ speechRate: clamped });
  };

  const setSelectedVoiceName = (name: string) => {
    setSelectedVoiceNameState(name);
    updatePreferences({ selectedVoiceName: name });
  };

  // Find the most natural female voice for Sakhi
  const femaleVoice = useMemo(() => {
    if (availableVoices.length === 0) return null;

    if (selectedVoiceName) {
      const explicit = availableVoices.find(v => v.name === selectedVoiceName);
      if (explicit) return explicit;
    }

    // High-priority natural female voice candidates in order
    const priorityKeywords = [
      'google us english female',
      'google uk english female',
      'microsoft jenny',
      'microsoft zira',
      'microsoft aria',
      'samantha',
      'victoria',
      'karen',
      'swara',
      'kalpana',
      'female'
    ];

    for (const kw of priorityKeywords) {
      const found = availableVoices.find(v => v.name.toLowerCase().includes(kw));
      if (found) return found;
    }

    // Check en-IN or generic female candidates
    const enIn = availableVoices.find(v => v.lang === 'en-IN' && v.name.toLowerCase().includes('female'));
    if (enIn) return enIn;

    // Fallback to any English voice
    return availableVoices.find(v => v.lang.startsWith('en')) || availableVoices[0] || null;
  }, [availableVoices, selectedVoiceName]);

  const hasFemaleVoice = Boolean(femaleVoice);

  const activeUtteranceIdRef = React.useRef(0);

  const speak = useCallback((text: string, lang = preferences.preferredLanguage, onEnd?: () => void) => {
    if (!('speechSynthesis' in window)) {
      onEnd?.();
      return;
    }
    if (isVoiceMuted) {
      onEnd?.();
      return; // Mute respected
    }

    // Strip Markdown and common decorative emojis for clean, natural speech pronunciation
    const cleanSpeechText = plainSakhiText(text)
      .replace(/https?:\/\/\S+/g, '')
      .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu, '')
      .replace(/[ \t]{2,}/g, ' ')
      .replace(/\n{3,}/g, '\n\n')
      .trim();

    if (!cleanSpeechText) {
      onEnd?.();
      return;
    }

    const utteranceId = ++activeUtteranceIdRef.current;
    const wasBusy = window.speechSynthesis.speaking || window.speechSynthesis.pending;
    if (wasBusy) {
      window.speechSynthesis.cancel();
    }
    setIsPaused(false);
    setCurrentText(cleanSpeechText);

    const utterance = new SpeechSynthesisUtterance(cleanSpeechText);

    // Language configuration
    if (lang === 'kn') {
      utterance.lang = 'kn-IN';
      // Look for a Kannada voice if available on system
      const knVoice = availableVoices.find(v => v.lang.startsWith('kn') || v.name.toLowerCase().includes('kannada'));
      if (knVoice) {
        utterance.voice = knVoice;
      }
    } else {
      utterance.lang = 'en-US';
      if (femaleVoice) {
        utterance.voice = femaleVoice;
      }
    }

    // Friendly female acoustic tuning
    utterance.pitch = 1.05; // Slightly warmer, gentle pitch
    utterance.rate = speechRate; // User-configured speech speed

    utterance.onstart = () => {
      if (utteranceId !== activeUtteranceIdRef.current) return;
      setIsSpeaking(true);
      setIsPaused(false);
    };
    utterance.onend = () => {
      if (utteranceId !== activeUtteranceIdRef.current) return;
      setIsSpeaking(false);
      setIsPaused(false);
      setCurrentText('');
      onEnd?.();
    };
    utterance.onerror = (e) => {
      const wasCancelled = e.error === 'interrupted' || e.error === 'canceled';
      if (!wasCancelled) {
        console.warn('SpeechSynthesis error:', e.error);
      }
      if (utteranceId !== activeUtteranceIdRef.current) return;
      setIsSpeaking(false);
      setIsPaused(false);
      setCurrentText('');
      if (!wasCancelled) {
        onEnd?.();
      }
    };

    const startSpeech = () => {
      if (utteranceId !== activeUtteranceIdRef.current) return;
      window.speechSynthesis.speak(utterance);
    };

    // Short yield after cancel() avoids Chromium dropping onstart/onend on rapid sequential speech
    if (wasBusy) {
      setTimeout(startSpeech, 40);
    } else {
      startSpeech();
    }
  }, [preferences.preferredLanguage, isVoiceMuted, availableVoices, femaleVoice, speechRate]);

  const pauseSpeaking = () => {
    if ('speechSynthesis' in window && (isSpeaking || window.speechSynthesis.speaking) && !isPaused) {
      window.speechSynthesis.pause();
      setIsPaused(true);
    }
  };

  const resumeSpeaking = () => {
    if ('speechSynthesis' in window && isPaused) {
      window.speechSynthesis.resume();
      setIsPaused(false);
      setIsSpeaking(true);
    }
  };

  const stopSpeaking = () => {
    activeUtteranceIdRef.current += 1;
    if ('speechSynthesis' in window) {
      window.speechSynthesis.cancel();
      setIsSpeaking(false);
      setIsPaused(false);
      setCurrentText('');
    }
  };

  return (
    <AccessibilityContext.Provider
      value={{
        preferences,
        updatePreferences,
        speak,
        pauseSpeaking,
        resumeSpeaking,
        stopSpeaking,
        isSpeaking,
        isPaused,
        currentText,
        isVoiceMuted,
        toggleMuteVoice,
        speechRate,
        setSpeechRate,
        availableVoices,
        selectedVoiceName,
        setSelectedVoiceName,
        hasFemaleVoice,
      }}
    >
      {children}
    </AccessibilityContext.Provider>
  );
};

export const useAccessibility = () => {
  const context = useContext(AccessibilityContext);
  if (!context) throw new Error('useAccessibility must be used within AccessibilityProvider');
  return context;
};


