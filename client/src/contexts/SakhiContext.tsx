import React, { createContext, useContext, useState, useRef, useCallback, useEffect } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { api } from '../services/api';
import { useAuth } from './AuthContext';
import { useAccessibility } from './AccessibilityContext';
import {
  useSakhiVoice,
  VoiceControlCommand,
  SakhiVoiceState,
  SakhiInteractionMode,
  TranscriptAuditInfo,
} from '../hooks/useSakhiVoice';
import type { CanonicalVoiceState, VoiceDiagnosticSnapshot } from '../services/voiceStateManager';
import {
  launchPhoneDialer,
  launchSmsComposer,
  launchWhatsAppComposer,
  launchSafeExternalWebsite,
  scheduleReminderNotification,
  cancelScheduledReminder,
  importDeviceContactsIfSupported,
} from '../services/platformActions';
import type {
  AgentTaskPlan,
  AgentTaskState,
  AppointmentOptionCard,
  DiscoveredClinic,
  DiscoverySearchResult,
  PatientRequirementState,
  TravelMode,
} from '../../../shared/types';

export interface SakhiAttachmentMeta {
  documentId?: string;
  reportId?: string;
  fileName: string;
  mimeType: string;
  fileSize?: number;
}

export interface SakhiSessionItem {
  id: string;
  title: string;
  summary: string;
  language?: 'en' | 'kn';
  messageCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface SakhiMessage {
  id: string;
  sender: 'user' | 'sakhi';
  text: string;
  timestamp: string;
  isError?: boolean;
  retryText?: string;
  attachment?: SakhiAttachmentMeta;
}

export interface SakhiReportContextData {
  type: 'report';
  reportId: string;
  documentId?: string;
  reportName: string;
  category?: string;
  reportDate?: string;
  extractedText?: string;
  aiSummary?: string;
  aiSummaryEn?: string;
  aiSummaryKn?: string;
  findings?: string;
}

export interface SakhiConsultationContextData {
  type: 'consultation';
  symptoms?: string;
  specialty?: string;
  urgent?: boolean;
}

export type SakhiActiveContext = SakhiReportContextData | SakhiConsultationContextData | null;

export interface OpenSakhiOptions {
  context?: SakhiActiveContext;
  initialPrompt?: string;
  autoSend?: boolean;
}

export interface ContactItem {
  id: string;
  name: string;
  relation: string;
  phone: string;
  email?: string;
  notes?: string;
}

export interface ReminderItem {
  id: string;
  title: string;
  description?: string;
  remindAt: string;
  status: 'pending' | 'triggered' | 'completed' | 'cancelled';
  repeatRule: 'none' | 'daily' | 'weekly';
}

export interface PendingAssistantAction {
  id: string;
  type:
    | 'confirm_call'
    | 'confirm_sms'
    | 'confirm_message'
    | 'confirm_open_website'
    | 'confirm_agent_action'
    | 'disambiguate_contact';
  label: string;
  payload: Record<string, any>;
}

interface SessionMemory {
  lastReferencedContact?: { id?: string; name: string; phone: string; relation?: string };
  lastReferencedReport?: { reportId: string; reportName: string; reportDate?: string };
  lastReferencedAppointment?: { id: string; doctorName?: string; date: string; timeSlot: string; status: string };
  lastReferencedReminder?: { id: string; title: string; remindAt: string };
  discoveryState?: PatientRequirementState;
  taskState?: AgentTaskState;
}

interface SakhiContextValue {
  isOpen: boolean;
  setIsOpen: (open: boolean) => void;
  openSakhi: (options?: OpenSakhiOptions) => void;
  closeSakhi: () => void;
  messages: SakhiMessage[];
  clearChat: () => void;
  isLoading: boolean;
  language: 'en' | 'kn';
  setLanguage: (lang: 'en' | 'kn') => void;
  sessions: SakhiSessionItem[];
  activeSessionId?: string;
  isSessionsLoading: boolean;
  refreshSessions: () => Promise<void>;
  selectSession: (sessionId: string) => Promise<void>;
  startNewConversation: () => Promise<void>;
  deleteSession: (sessionId: string) => Promise<void>;
  uploadFileToSakhi: (file: File, customPrompt?: string) => Promise<void>;
  activeContext: SakhiActiveContext;
  clearActiveContext: () => void;
  wakeDetectedBanner: boolean;
  setWakeDetectedBanner: (val: boolean) => void;
  sendMessage: (messageText: string, overrideContext?: SakhiActiveContext) => Promise<void>;
  // Assistant Actions, Contacts & Reminders
  pendingAction: PendingAssistantAction | null;
  confirmPendingAction: () => void;
  cancelPendingAction: () => void;
  selectDisambiguatedContact: (contact: { name: string; phone: string; relation?: string }) => void;
  contacts: ContactItem[];
  reminders: ReminderItem[];
  refreshAssistantData: () => Promise<void>;
  addContact: (data: { name: string; relation?: string; phone: string }) => Promise<void>;
  deleteContact: (id: string) => Promise<void>;
  importDeviceContacts: () => Promise<{ ok: boolean; message: string }>;
  addReminder: (data: { title: string; remindAt: string; description?: string; repeatRule?: string }) => Promise<void>;
  toggleReminderComplete: (reminder: ReminderItem) => Promise<void>;
  deleteReminderById: (id: string) => Promise<void>;
  activeReminderAlert: ReminderItem | null;
  dismissReminderAlert: () => void;
  // Smart Healthcare Discovery & Appointment Booking
  showLocationPrompt: boolean;
  locationPromptMeta: { specialty?: string; symptoms?: string } | null;
  discoveryResult: DiscoverySearchResult | null;
  isDiscoveryLoading: boolean;
  discoveryError: string | null;
  selectedBookingClinic: DiscoveredClinic | null;
  submitDiscoveryGeolocation: (travelMode?: TravelMode) => Promise<void>;
  submitDiscoveryManualLocation: (query: string, travelMode?: TravelMode) => Promise<void>;
  changeDiscoveryTravelMode: (travelMode: TravelMode) => Promise<void>;
  clearDiscovery: () => void;
  openBookingForClinic: (clinic: DiscoveredClinic) => void;
  closeBookingModal: () => void;
  // Autonomous Agentic Plans, Options & Confirmations
  activeTaskPlan: AgentTaskPlan | null;
  appointmentOptions: AppointmentOptionCard[];
  confirmedBooking: any | null;
  selectAppointmentOption: (option: AppointmentOptionCard) => Promise<void>;
  clearBookingConfirmation: () => void;
  // Voice engine state & controls
  canonicalVoiceState: CanonicalVoiceState;
  voiceState: SakhiVoiceState;
  isVoiceSessionActive: boolean;
  waitingResponseNotice: boolean;
  voiceDiagnostics: VoiceDiagnosticSnapshot;
  interactionMode: SakhiInteractionMode;
  updateInteractionMode: (mode: SakhiInteractionMode) => void;
  isContinuousMode: boolean;
  toggleContinuousMode: () => void;
  wakeWordEnabled: boolean;
  toggleWakeWord: () => void;
  wakeHeardSnippet: string;
  interimText: string;
  audioLevel: number;
  voiceError: string | null;
  permissionState: 'prompt' | 'granted' | 'denied' | 'unsupported';
  isSpeechSupported: boolean;
  lastTranscriptAudit: TranscriptAuditInfo | null;
  startQueryListening: () => Promise<boolean>;
  stopListening: () => void;
  cancelListening: () => void;
  endVoiceSession: () => void;
  requestMicPermission: () => Promise<boolean>;
}

const createWelcomeMessage = (lang: 'en' | 'kn' = 'en'): SakhiMessage => ({
  id: 'welcome-' + Date.now(),
  sender: 'sakhi',
  text:
    lang === 'kn'
      ? 'ನಮಸ್ಕಾರ! ನಾನು ಸಖಿ — ನಿಮ್ಮ AI ಆರೋಗ್ಯ ಸಹಾಯಕಿ. ರೋಗಲಕ್ಷಣಗಳು, ಔಷಧಿಗಳು, ವೈದ್ಯಕೀಯ ವರದಿಗಳು, ಆಹಾರ ಪದ್ಧತಿ ಅಥವಾ ವೈದ್ಯರ ಭೇಟಿಯ ಕುರಿತು ನೀವು ನನ್ನನ್ನು ಕೇಳಬಹುದು. ಚಿತ್ರ, PDF ಅಥವಾ DOC ಫೈಲ್‌ಗಳನ್ನು ಸಹ ಅಪ್‌ಲೋಡ್ ಮಾಡಬಹುದು.'
      : "Hello! I'm Sakhi — your AI healthcare companion. Ask me about symptoms, medications, medical reports, nutrition, mental well-being, or upload images, PDFs, or documents for analysis.",
  timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
});

const SakhiContext = createContext<SakhiContextValue | undefined>(undefined);

export const SakhiProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { isAuthenticated, user } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  const [isOpen, setIsOpen] = useState(false);
  const [language, setLanguageState] = useState<'en' | 'kn'>(() => {
    const saved = typeof window !== 'undefined' ? localStorage.getItem('medimate_sakhi_language') : null;
    return saved === 'kn' ? 'kn' : 'en';
  });
  const [messages, setMessages] = useState<SakhiMessage[]>(() => {
    const saved = typeof window !== 'undefined' ? localStorage.getItem('medimate_sakhi_language') : null;
    return [createWelcomeMessage(saved === 'kn' ? 'kn' : 'en')];
  });
  const [isLoading, setIsLoading] = useState(false);
  const [sessions, setSessions] = useState<SakhiSessionItem[]>([]);
  const [activeSessionId, setActiveSessionId] = useState<string | undefined>(undefined);
  const [isSessionsLoading, setIsSessionsLoading] = useState(false);
  const [activeContext, setActiveContext] = useState<SakhiActiveContext>(null);
  const [wakeDetectedBanner, setWakeDetectedBanner] = useState(false);

  const [pendingAction, setPendingAction] = useState<PendingAssistantAction | null>(null);
  const [contacts, setContacts] = useState<ContactItem[]>([]);
  const [reminders, setReminders] = useState<ReminderItem[]>([]);
  const [activeReminderAlert, setActiveReminderAlert] = useState<ReminderItem | null>(null);
  const [lastTranscriptAudit, setLastTranscriptAudit] = useState<TranscriptAuditInfo | null>(null);
  const [waitingResponseNotice, setWaitingResponseNotice] = useState(false);
  const waitingNoticeTimerRef = useRef<any>(null);

  const [showLocationPrompt, setShowLocationPrompt] = useState(false);
  const [locationPromptMeta, setLocationPromptMeta] = useState<{ specialty?: string; symptoms?: string } | null>(null);
  const [discoveryResult, setDiscoveryResult] = useState<DiscoverySearchResult | null>(null);
  const [isDiscoveryLoading, setIsDiscoveryLoading] = useState(false);
  const [discoveryError, setDiscoveryError] = useState<string | null>(null);
  const [selectedBookingClinic, setSelectedBookingClinic] = useState<DiscoveredClinic | null>(null);

  const [activeTaskPlan, setActiveTaskPlan] = useState<AgentTaskPlan | null>(null);
  const [appointmentOptions, setAppointmentOptions] = useState<AppointmentOptionCard[]>([]);
  const [confirmedBooking, setConfirmedBooking] = useState<any | null>(null);
  const persistedSessionIdRef = useRef<string | undefined>(undefined);

  const messagesRef = useRef<SakhiMessage[]>(messages);
  const languageRef = useRef<'en' | 'kn'>(language);
  const draftsByLangRef = useRef<
    Partial<Record<'en' | 'kn', { messages: SakhiMessage[]; sessionId?: string; memory: SessionMemory }>>
  >({});
  const activeContextRef = useRef<SakhiActiveContext>(activeContext);
  const pendingActionRef = useRef<PendingAssistantAction | null>(pendingAction);
  const sessionMemoryRef = useRef<SessionMemory>({});
  const deviceContactsCacheRef = useRef<Array<{ name: string; phone: string; relation?: string }>>([]);
  const sendQueueRef = useRef<Promise<void>>(Promise.resolve());
  const activeChatSeqRef = useRef<number>(0);

  useEffect(() => {
    messagesRef.current = messages;
  }, [messages]);
  useEffect(() => {
    languageRef.current = language;
  }, [language]);
  useEffect(() => {
    activeContextRef.current = activeContext;
  }, [activeContext]);
  useEffect(() => {
    pendingActionRef.current = pendingAction;
  }, [pendingAction]);

  const {
    speak,
    resumeSpeaking,
    stopSpeaking,
    isSpeaking,
    isPaused,
    isVoiceMuted,
    toggleMuteVoice,
    setSpeechRate,
  } = useAccessibility();

  const speakIfAllowed = useCallback(
    (text: string, onEnd?: () => void, langOverride?: 'en' | 'kn'): boolean => {
      const currentMode = localStorage.getItem('medimate_interaction_mode') || 'voice_text';
      const activeLang = langOverride || languageRef.current;
      if (
        currentMode !== 'text_only' &&
        !isVoiceMuted &&
        typeof window !== 'undefined' &&
        'speechSynthesis' in window
      ) {
        speak(text, activeLang, onEnd);
        return true;
      }
      onEnd?.();
      return false;
    },
    [isVoiceMuted, speak]
  );

  const appendSakhiMessage = useCallback(
    (text: string, alsoSpeak = true): boolean => {
      const msg: SakhiMessage = {
        id: Date.now().toString() + '-' + Math.random().toString(36).slice(2, 6),
        sender: 'sakhi',
        text,
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      };
      setMessages(prev => [...prev, msg]);
      if (alsoSpeak) return speakIfAllowed(text);
      return false;
    },
    [speakIfAllowed]
  );

  const refreshAssistantData = useCallback(async () => {
    if (!isAuthenticated) return;
    try {
      const [cRes, rRes] = await Promise.allSettled([api.getContacts(), api.getReminders()]);
      if (cRes.status === 'fulfilled' && cRes.value.success && Array.isArray(cRes.value.data)) {
        setContacts(cRes.value.data);
      }
      if (rRes.status === 'fulfilled' && rRes.value.success && Array.isArray(rRes.value.data)) {
        const list: ReminderItem[] = rRes.value.data;
        setReminders(list);
        // Schedule active pending reminders locally
        list
          .filter(r => r.status === 'pending' && new Date(r.remindAt).getTime() > Date.now() - 60000)
          .forEach(r => {
            scheduleReminderNotification(r, fired => {
              setActiveReminderAlert({ ...r, status: 'triggered' });
              window.dispatchEvent(new Event('medimate:notifications-refresh'));
              appendSakhiMessage(`⏰ Reminder: ${fired.title}`, true);
            });
          });
      }
    } catch {
      // Non-fatal
    }
  }, [isAuthenticated, appendSakhiMessage]);

  const refreshSessions = useCallback(
    async (overrideLang?: 'en' | 'kn') => {
      if (!isAuthenticated) {
        setSessions([]);
        return;
      }
      const targetLang = overrideLang || languageRef.current;
      setIsSessionsLoading(true);
      try {
        const res = await api.getSakhiSessions(targetLang);
        if (res.success && Array.isArray(res.data)) {
          setSessions(res.data);
        }
      } catch {
        // Non-fatal
      } finally {
        setIsSessionsLoading(false);
      }
    },
    [isAuthenticated]
  );

  const hydrateFromSessionPayload = useCallback(
    (data: any, explicitLang?: 'en' | 'kn') => {
      const targetLang: 'en' | 'kn' =
        explicitLang || (data?.language === 'kn' ? 'kn' : data?.language === 'en' ? 'en' : languageRef.current);
      persistedSessionIdRef.current = data.id;
      setActiveSessionId(data.id);
      sessionMemoryRef.current = {
        ...(data.sessionMemory || {}),
        taskState: data.taskState || data.sessionMemory?.taskState,
      };
      if (Array.isArray(data.messages) && data.messages.length > 0) {
        setMessages([
          createWelcomeMessage(targetLang),
          ...data.messages.map((m: any) => ({
            id: m.id,
            sender: m.sender,
            text: m.text,
            attachment: m.attachment,
            timestamp: m.createdAt
              ? new Date(m.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
              : '',
          })),
        ]);
      } else {
        setMessages([createWelcomeMessage(targetLang)]);
      }
    },
    []
  );

  const switchLanguageSheet = useCallback(
    (
      lang: 'en' | 'kn',
      opts?: { skipSessionFetch?: boolean; targetSessionId?: string }
    ) => {
      const prevLang = languageRef.current;
      if (lang === prevLang) return;

      activeChatSeqRef.current += 1;
      stopSpeaking();

      // Save current language sheet state locally before switching tabs
      draftsByLangRef.current[prevLang] = {
        messages: messagesRef.current,
        sessionId: persistedSessionIdRef.current,
        memory: sessionMemoryRef.current,
      };

      languageRef.current = lang;
      setLanguageState(lang);
      try {
        localStorage.setItem('medimate_sakhi_language', lang);
      } catch {}

      setPendingAction(null);
      setShowLocationPrompt(false);
      setLocationPromptMeta(null);
      setDiscoveryResult(null);
      setDiscoveryError(null);
      setSelectedBookingClinic(null);
      setActiveTaskPlan(null);
      setAppointmentOptions([]);
      setConfirmedBooking(null);
      setActiveContext(null);

      const cached = draftsByLangRef.current[lang];
      const nextSessionId = opts?.targetSessionId || cached?.sessionId;
      persistedSessionIdRef.current = nextSessionId;
      setActiveSessionId(nextSessionId);
      sessionMemoryRef.current = cached?.memory || {};
      setMessages(cached?.messages && cached.messages.length > 0 ? cached.messages : [createWelcomeMessage(lang)]);

      if (isAuthenticated) {
        refreshSessions(lang);
        if (!opts?.skipSessionFetch) {
          api
            .getSakhiSession(nextSessionId, lang)
            .then(res => {
              if (res.success && res.data && languageRef.current === lang) {
                hydrateFromSessionPayload(res.data, lang);
              }
            })
            .catch(() => {});
        }
      }
    },
    [isAuthenticated, stopSpeaking, refreshSessions, hydrateFromSessionPayload]
  );

  const setLanguage = useCallback(
    (lang: 'en' | 'kn') => {
      switchLanguageSheet(lang);
    },
    [switchLanguageSheet]
  );

  useEffect(() => {
    if (isAuthenticated && user) {
      const activeLang = languageRef.current;
      refreshAssistantData();
      refreshSessions(activeLang);
      api
        .getSakhiSession(undefined, activeLang)
        .then(res => {
          if (res.success && res.data && languageRef.current === activeLang) {
            hydrateFromSessionPayload(res.data, activeLang);
          }
        })
        .catch(() => {});
    } else {
      setContacts([]);
      setReminders([]);
      setSessions([]);
      setActiveSessionId(undefined);
      persistedSessionIdRef.current = undefined;
      draftsByLangRef.current = {};
    }
  }, [isAuthenticated, user?.id, refreshAssistantData, refreshSessions, hydrateFromSessionPayload]);

  // Execute confirmed pending action
  const confirmPendingAction = useCallback(() => {
    const action = pendingActionRef.current;
    if (!action) return;
    setPendingAction(null);

    let willSpeak = false;
    if (action.type === 'confirm_call') {
      const res = launchPhoneDialer(action.payload.phone);
      willSpeak = appendSakhiMessage(res.message, true);
    } else if (action.type === 'confirm_sms') {
      const res = launchSmsComposer(action.payload.phone, action.payload.messageBody);
      willSpeak = appendSakhiMessage(res.message, true);
    } else if (action.type === 'confirm_message') {
      if (action.payload.channel === 'whatsapp') {
        const res = launchWhatsAppComposer(action.payload.phone, action.payload.messageBody);
        willSpeak = appendSakhiMessage(res.message, true);
      } else {
        const res = launchSmsComposer(action.payload.phone, action.payload.messageBody);
        willSpeak = appendSakhiMessage(res.message, true);
      }
    } else if (action.type === 'confirm_open_website') {
      const res = launchSafeExternalWebsite(action.payload.url);
      willSpeak = appendSakhiMessage(res.message, true);
    } else if (action.type === 'confirm_agent_action') {
      if (action.payload?.kind === 'draft_email') {
        const { recipientEmail, subject, body } = action.payload.details || {};
        const mailto = `mailto:${encodeURIComponent(recipientEmail || '')}?subject=${encodeURIComponent(
          subject || ''
        )}&body=${encodeURIComponent(body || '')}`;
        window.open(mailto, '_blank');
        willSpeak = appendSakhiMessage(
          `Opened your email app with the draft "${subject || 'Email'}".`,
          true
        );
      } else {
        // Server-verified agentic execution (booking / cancellation / rescheduling)
        sendQueueRef.current = sendQueueRef.current
          .then(() => executeSendMessageRef.current?.('Yes'))
          .catch(() => {});
        return;
      }
    }
    voiceActionsRef.current.notifyProcessingComplete?.(willSpeak);
  }, [appendSakhiMessage]);

  const cancelPendingAction = useCallback(() => {
    if (!pendingActionRef.current) return;
    setPendingAction(null);
    const willSpeak = appendSakhiMessage(
      languageRef.current === 'kn' ? 'ಸರಿ, ಆ ಕ್ರಿಯೆಯನ್ನು ರದ್ದುಗೊಳಿಸಲಾಗಿದೆ.' : 'Okay, I cancelled that action.',
      true
    );
    voiceActionsRef.current.notifyProcessingComplete?.(willSpeak);
  }, [appendSakhiMessage]);

  const selectDisambiguatedContact = useCallback(
    (contact: { name: string; phone: string; relation?: string }) => {
      const current = pendingActionRef.current;
      if (!current || current.type !== 'disambiguate_contact') return;
      const isKn = languageRef.current === 'kn';

      sessionMemoryRef.current.lastReferencedContact = contact;

      let willSpeak = false;
      if (current.payload.actionType === 'call_contact') {
        setPendingAction({
          id: Date.now().toString(),
          type: 'confirm_call',
          label: isKn ? `${contact.name} (${contact.phone}) ಗೆ ಕರೆ ಮಾಡಿ` : `Call ${contact.name} (${contact.phone})`,
          payload: contact,
        });
        willSpeak = appendSakhiMessage(
          isKn
            ? `${contact.name} (${contact.phone}) ಅವರಿಗೆ ಫೋನ್ ಡಯಲರ್ ತೆರೆಯಲೇ?`
            : `Would you like me to open the phone dialer for ${contact.name} (${contact.phone})?`,
          true
        );
      } else {
        const ch = current.payload.channel || 'sms';
        setPendingAction({
          id: Date.now().toString(),
          type: ch === 'whatsapp' ? 'confirm_message' : 'confirm_sms',
          label: isKn ? `${contact.name} ಗೆ ಸಂದೇಶ ಕಳುಹಿಸಿ` : `Message ${contact.name}`,
          payload: {
            ...contact,
            messageBody: current.payload.messageBody || '',
            channel: ch,
          },
        });
        willSpeak = appendSakhiMessage(
          isKn
            ? `${contact.name} ಅವರಿಗೆ "${current.payload.messageBody || ''}" ಕಳುಹಿಸಲು ${ch === 'whatsapp' ? 'WhatsApp' : 'SMS'} ತೆರೆಯಲೇ?`
            : `Ready to send "${current.payload.messageBody || ''}" to ${contact.name}. Shall I open ${ch === 'whatsapp' ? 'WhatsApp' : 'SMS'}?`,
          true
        );
      }
      voiceActionsRef.current.notifyProcessingComplete?.(willSpeak);
    },
    [appendSakhiMessage]
  );

  const executeSendMessageRef = useRef<((msg: string, ctx?: SakhiActiveContext) => Promise<void>) | null>(null);
  const pendingAppointmentNavigationRef = useRef(false);

  const navigateToClinicMap = useCallback(
    (selectedClinicId?: string, selectedClinic?: DiscoveredClinic) => {
      const clinicLocation = discoveryResult?.location;
      setIsOpen(false);
      navigate('/patient/clinic-map', {
        state: {
          initialResult: discoveryResult,
          initialClinic: selectedClinic,
          initialCoords:
            clinicLocation?.source === 'geolocation'
              ? { lat: clinicLocation.lat, lng: clinicLocation.lng }
              : null,
          initialLocationLabel: clinicLocation?.label,
          initialManualQuery: clinicLocation?.source === 'manual' ? clinicLocation.label : '',
          initialLocationMode: clinicLocation?.source || 'geolocation',
          initialSpecialty:
            discoveryResult?.specialty ||
            selectedClinic?.specialization ||
            sessionMemoryRef.current.discoveryState?.identifiedSpecialty,
          initialSymptoms:
            locationPromptMeta?.symptoms || sessionMemoryRef.current.discoveryState?.symptoms || '',
          initialTravelMode: discoveryResult?.travelMode,
          initialSelectedClinicId: selectedClinicId,
          language: languageRef.current,
        },
      });
    },
    [discoveryResult, locationPromptMeta, navigate]
  );

  const executeSendMessage = useCallback(
    async (messageText: string, overrideContext?: SakhiActiveContext) => {
      const trimmed = messageText.trim();
      if (!trimmed) return;

      const userMsg: SakhiMessage = {
        id: Date.now().toString() + '-u',
        sender: 'user',
        text: trimmed,
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      };

      if (
        pendingAppointmentNavigationRef.current &&
        /^(yes|yeah|yep|sure|ok|okay|go ahead|do it|open it|proceed|please do|haudu|howdu|ಹೌದು(?:\s*(?:ತೆರೆಯಿರಿ|ಮುಂದುವರಿಸಿ))?|ಸರಿ|ಖಂಡಿತ)[\!\.,\s]*$/i.test(
          trimmed
        )
      ) {
        pendingAppointmentNavigationRef.current = false;
        setMessages(prev => [...prev, userMsg]);
        navigateToClinicMap();
        return;
      }
      if (pendingAppointmentNavigationRef.current && /^(no|nope|cancel|stop|no thanks|beda|illa|ಬೇಡ|ಇಲ್ಲ|ರದ್ದು)[\!\.,\s]*$/i.test(trimmed)) {
        pendingAppointmentNavigationRef.current = false;
      }

      // Handle explicit spoken/typed confirmation or cancellation for active pendingAction
      const activePending = pendingActionRef.current;
      if (activePending) {
        if (/^(yes|yeah|yep|sure|ok|okay|confirm|go ahead|do it|open it|proceed|please do)$/i.test(trimmed)) {
          setMessages(prev => [...prev, userMsg]);
          if (activePending.type === 'confirm_agent_action' && activePending.payload?.kind !== 'draft_email') {
            // Clear UI card and proceed cleanly to server execution with "Yes"
            setPendingAction(null);
          } else {
            confirmPendingAction();
            return;
          }
        }
        if (/^(no|nope|cancel|nevermind|never mind|don't)$/i.test(trimmed)) {
          setMessages(prev => [...prev, userMsg]);
          if (activePending.type === 'confirm_agent_action' && activePending.payload?.kind !== 'draft_email') {
            setPendingAction(null);
          } else {
            cancelPendingAction();
            return;
          }
        }
        if (activePending.type === 'disambiguate_contact' && Array.isArray(activePending.payload?.matches)) {
          const match = activePending.payload.matches.find((m: any) =>
            m.name.toLowerCase().includes(trimmed.toLowerCase()) ||
            (m.relation || '').toLowerCase().includes(trimmed.toLowerCase())
          );
          if (match) {
            setMessages(prev => [...prev, userMsg]);
            selectDisambiguatedContact(match);
            return;
          }
        }
      }

      const effectiveContext = overrideContext !== undefined ? overrideContext : activeContextRef.current;
      const prevHistory = messagesRef.current
        .filter(m => !m.isError)
        .slice(-8)
        .map(m => ({ sender: m.sender, text: m.text }));

      setMessages(prev => [...prev, userMsg]);
      setIsLoading(true);

      try {
        const contextPayload: Record<string, any> = {
          sessionId: persistedSessionIdRef.current,
          page: location.pathname,
          history: prevHistory,
          sessionMemory: sessionMemoryRef.current,
          discoveryState: sessionMemoryRef.current.discoveryState,
          taskState: sessionMemoryRef.current.taskState,
          deviceContacts: deviceContactsCacheRef.current,
        };

        if (effectiveContext?.type === 'report') {
          contextPayload.report = {
            reportId: effectiveContext.reportId,
            documentId: effectiveContext.documentId,
            reportName: effectiveContext.reportName,
            category: effectiveContext.category,
            reportDate: effectiveContext.reportDate,
            extractedText: effectiveContext.extractedText,
            aiSummary: effectiveContext.aiSummary,
            aiSummaryEn: effectiveContext.aiSummaryEn,
            aiSummaryKn: effectiveContext.aiSummaryKn,
            findings: effectiveContext.findings,
          };
        } else if (effectiveContext?.type === 'consultation') {
          contextPayload.consultation = {
            symptoms: effectiveContext.symptoms,
            specialty: effectiveContext.specialty,
            urgent: effectiveContext.urgent,
          };
        }

        const requestLang = languageRef.current;
        const requestSeq = ++activeChatSeqRef.current;
        const res = await api.chatSakhi(trimmed, contextPayload, requestLang);
        if (requestSeq !== activeChatSeqRef.current) {
          return; // Cancelled/superseded by user voice interruption
        }

        if (res.data?.sessionId) {
          persistedSessionIdRef.current = res.data.sessionId;
          setActiveSessionId(res.data.sessionId);
        }
        if (res.data?.memoryPatch) {
          sessionMemoryRef.current = { ...sessionMemoryRef.current, ...res.data.memoryPatch };
        }
        if (res.data?.taskPlan) {
          setActiveTaskPlan(res.data.taskPlan);
        }

        let extraStatusNote = '';
        let spokenLangOverride: 'en' | 'kn' | null = null;
        if (
          /\b(?:can|may|shall|should|would)\b.{0,80}\b(?:open|navigate|go\s+to)\b.{0,50}\b(?:appointment|booking)\s+page\b/i.test(
            res.data?.reply || ''
          ) ||
          /(?:ಅಪಾಯಿಂಟ್[\u200c\u200d]?ಮೆಂಟ್|ಅಪಾಯಿಂಟ್ಮೆಂಟ್|ಬುಕ್ಕಿಂಗ್).{0,40}(?:ಪುಟ|ಪೇಜ್).{0,30}(?:ತೆರೆಯ|ಹೋಗ|ಬೇಕಾ)/i.test(res.data?.reply || '') ||
          /\b(?:appointment|booking)\s+page\b.{0,50}\b(?:madla|maadla|bekaa|open|navigate)\b/i.test(res.data?.reply || '')
        ) {
          pendingAppointmentNavigationRef.current = true;
        }
        const returnedActions: any[] = Array.isArray(res.data?.actions) ? res.data.actions : [];

        for (const act of returnedActions) {
          if (act.type === 'switch_language' && (act.payload?.language === 'kn' || act.payload?.language === 'en')) {
            spokenLangOverride = act.payload.language;
            switchLanguageSheet(act.payload.language, {
              skipSessionFetch: true,
              targetSessionId: res.data?.sessionId,
            });
          } else if (act.type === 'navigate_app' && act.payload?.path) {
            navigate(act.payload.path);
          } else if (act.type === 'set_report_context' && act.payload?.reportId) {
            setActiveContext({ type: 'report', ...act.payload });
          } else if (act.type === 'show_appointment_options' && Array.isArray(act.payload?.options)) {
            setAppointmentOptions(act.payload.options);
          } else if (act.type === 'show_booking_confirmation' && act.payload) {
            setAppointmentOptions([]);
            setConfirmedBooking(act.payload);
          } else if (act.type === 'request_location_choice') {
            setShowLocationPrompt(true);
            setLocationPromptMeta(act.payload || null);
            setDiscoveryError(null);
          } else if (act.type === 'show_clinic_discovery' && act.payload) {
            setShowLocationPrompt(false);
            setDiscoveryResult(act.payload);
            setDiscoveryError(null);
          } else if (act.type === 'schedule_reminder_notification') {
            refreshAssistantData();
            window.dispatchEvent(new Event('medimate:notifications-refresh'));
          } else if (act.type === 'cancel_reminder_notification' && act.payload?.id) {
            cancelScheduledReminder(act.payload.id);
            refreshAssistantData();
          } else if (act.type === 'confirm_open_website' && act.payload?.autoOpen) {
            const opened = launchSafeExternalWebsite(act.payload.url);
            if (!opened.ok) {
              extraStatusNote = `\n\n⚠️ ${opened.message}`;
            }
          } else if (
            act.type === 'confirm_call' ||
            act.type === 'confirm_sms' ||
            act.type === 'confirm_message' ||
            act.type === 'confirm_open_website' ||
            act.type === 'confirm_agent_action' ||
            act.type === 'disambiguate_contact'
          ) {
            if (act.type === 'confirm_call' && act.payload?.isEmergency && act.payload?.autoDial) {
              launchPhoneDialer(act.payload.phone || '112');
            }
            setPendingAction({
              id: Date.now().toString(),
              type: act.type,
              label: act.label || 'Confirm Action',
              payload: act.payload || {},
            });
          }
        }

        const responseLanguage = res.data?.language;
        const activeResponseLang =
          spokenLangOverride ||
          (responseLanguage === 'kn' || responseLanguage === 'en' ? responseLanguage : requestLang);
        const replyText =
          (res.data?.reply ||
            (activeResponseLang === 'kn'
              ? 'ನಾನು ನಿಮ್ಮೊಂದಿಗಿದ್ದೇನೆ. ಇಂದು ನಿಮ್ಮ ಆರೋಗ್ಯದ ಬಗ್ಗೆ ನಾನು ಹೇಗೆ ಸಹಾಯ ಮಾಡಲಿ?'
              : "I'm right here with you. How can I assist with your health or daily tasks today?")) + extraStatusNote;

        const sakhiMsg: SakhiMessage = {
          id: (Date.now() + 1).toString() + '-s',
          sender: 'sakhi',
          text: replyText,
          timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        };

        setMessages(prev => [...prev, sakhiMsg]);
        refreshSessions(activeResponseLang);
        const willSpeak = speakIfAllowed(replyText, undefined, activeResponseLang);
        voiceActionsRef.current.notifyProcessingComplete?.(willSpeak);
      } catch (err: any) {
        console.warn('Sakhi chat error:', err);
        voiceActionsRef.current.notifyProcessingComplete?.(false);
        const errLang = languageRef.current;
        setMessages(prev => [
          ...prev,
          {
            id: (Date.now() + 1).toString() + '-err',
            sender: 'sakhi',
            text:
              errLang === 'kn'
                ? err?.message && err.message !== 'Network or request error'
                  ? `ಕ್ಷಮಿಸಿ, ತಾಂತ್ರಿಕ ದೋಷ ಉಂಟಾಗಿದೆ: ${err.message}. ದಯವಿಟ್ಟು ಮತ್ತೊಮ್ಮೆ ಪ್ರಯತ್ನಿಸಿ.`
                  : 'ಸಖಿ ಸಹಾಯಕಿಯೊಂದಿಗೆ ಸಂಪರ್ಕಿಸಲು ಸದ್ಯಕ್ಕೆ ಸಾಧ್ಯವಾಗುತ್ತಿಲ್ಲ. ದಯವಿಟ್ಟು ಇಂಟರ್ನೆಟ್ ಸಂಪರ್ಕವನ್ನು ಪರಿಶೀಲಿಸಿ ಮತ್ತೊಮ್ಮೆ ಪ್ರಯತ್ನಿಸಿ.'
                : err?.message && err.message !== 'Network or request error'
                ? `Sorry, I ran into an issue: ${err.message}. Please try again.`
                : 'I am having trouble connecting to the assistant right now. Please check your internet connection and try again.',
            timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
            isError: true,
            retryText: trimmed,
          },
        ]);
      } finally {
        setIsLoading(false);
      }
    },
    [
      location.pathname,
      language,
      navigate,
      refreshAssistantData,
      refreshSessions,
      speakIfAllowed,
      switchLanguageSheet,
      confirmPendingAction,
      cancelPendingAction,
      selectDisambiguatedContact,
      navigateToClinicMap,
    ]
  );

  // Sync executeSendMessageRef for confirmPendingAction
  useEffect(() => {
    executeSendMessageRef.current = executeSendMessage;
  }, [executeSendMessage]);

  // Serialize asynchronous message submissions so rapid voice/text turns never mix up conversation order
  const sendMessage = useCallback(
    (messageText: string, overrideContext?: SakhiActiveContext): Promise<void> => {
      const next = sendQueueRef.current.then(() => executeSendMessage(messageText, overrideContext));
      sendQueueRef.current = next.catch(() => {});
      return next;
    },
    [executeSendMessage]
  );

  const selectAppointmentOption = useCallback(
    async (option: AppointmentOptionCard) => {
      await sendMessage(`Book option ${option.optionNumber} with ${option.doctorName}`);
    },
    [sendMessage]
  );

  const clearBookingConfirmation = useCallback(() => {
    setConfirmedBooking(null);
  }, []);

  const voiceActionsRef = useRef<{
    cancelListening?: () => void;
    endVoiceSession?: () => void;
    startQueryListening?: (startSession?: boolean) => Promise<boolean> | void;
    updateInteractionMode?: (mode: SakhiInteractionMode) => void;
    notifyProcessingComplete?: (willSpeak: boolean) => void;
  }>({});

  const handleVoiceCommand = useCallback(
    (command: VoiceControlCommand) => {
      switch (command) {
        case 'stop': {
          activeChatSeqRef.current += 1;
          stopSpeaking();
          voiceActionsRef.current.cancelListening?.();
          break;
        }
        case 'listen': {
          activeChatSeqRef.current += 1;
          stopSpeaking();
          voiceActionsRef.current.startQueryListening?.();
          break;
        }
        case 'text_mode': {
          stopSpeaking();
          voiceActionsRef.current.cancelListening?.();
          voiceActionsRef.current.updateInteractionMode?.('text_only');
          appendSakhiMessage(
            languageRef.current === 'kn'
              ? 'ಪಠ್ಯ ಮೋಡ್‌ಗೆ ಬದಲಾಯಿಸಲಾಗಿದೆ. ನೀವು ಕೆಳಗೆ ನಿಮ್ಮ ಪ್ರಶ್ನೆಗಳನ್ನು ಟೈಪ್ ಮಾಡಬಹುದು.'
              : 'Switched to text mode. You can type your questions below.',
            false
          );
          break;
        }
        case 'voice_mode': {
          voiceActionsRef.current.updateInteractionMode?.('voice_text');
          const msg =
            languageRef.current === 'kn'
              ? 'ಧ್ವನಿ ಮೋಡ್ ಸಕ್ರಿಯವಾಗಿದೆ. ನಾನು ಹೇಗೆ ಸಹಾಯ ಮಾಡಲಿ?'
              : 'Voice mode active. How can I help you?';
          appendSakhiMessage(msg, false);
          speak(msg, languageRef.current, () => {
            voiceActionsRef.current.startQueryListening?.();
          });
          break;
        }
        case 'resume': {
          if (isPaused) {
            resumeSpeaking();
          } else {
            const lastMsg = [...messagesRef.current].reverse().find(m => m.sender === 'sakhi');
            if (lastMsg) speak(lastMsg.text, language);
          }
          break;
        }
        case 'repeat': {
          stopSpeaking();
          const lastMsg = [...messagesRef.current].reverse().find(m => m.sender === 'sakhi');
          if (lastMsg) speak(lastMsg.text, language);
          break;
        }
        case 'speak_slower': {
          stopSpeaking();
          setSpeechRate(0.85);
          const lastMsg = [...messagesRef.current].reverse().find(m => m.sender === 'sakhi');
          const slowPrefix =
            languageRef.current === 'kn' ? 'ನಾನು ಈಗ ನಿಧಾನವಾಗಿ ಮಾತನಾಡುತ್ತೇನೆ.' : 'I will speak more slowly now.';
          if (lastMsg) speak(`${slowPrefix} ${lastMsg.text}`, languageRef.current);
          break;
        }
        case 'mute': {
          stopSpeaking();
          if (!isVoiceMuted) toggleMuteVoice();
          break;
        }
        case 'end_conversation': {
          activeChatSeqRef.current += 1;
          stopSpeaking();
          voiceActionsRef.current.endVoiceSession?.();
          const goodbye =
            language === 'kn'
              ? 'ನಿಮ್ಮ ಆರೋಗ್ಯದ ಬಗ್ಗೆ ಕಾಳಜಿ ವಹಿಸಿ. ಧನ್ಯವಾದಗಳು!'
              : 'Take good care of your health. Goodbye!';
          appendSakhiMessage(goodbye, true);
          setTimeout(() => setIsOpen(false), 2500);
          break;
        }
      }
    },
    [
      isPaused,
      isVoiceMuted,
      language,
      resumeSpeaking,
      setSpeechRate,
      speak,
      stopSpeaking,
      toggleMuteVoice,
      appendSakhiMessage,
    ]
  );

  const {
    canonicalState: canonicalVoiceState,
    voiceState,
    isVoiceSessionActive,
    diagnostics: voiceDiagnostics,
    interactionMode,
    updateInteractionMode,
    isContinuousMode,
    toggleContinuousMode,
    wakeWordEnabled,
    toggleWakeWord,
    wakeHeardSnippet,
    interimText,
    audioLevel,
    errorMessage: voiceError,
    permissionState,
    isSupported: isSpeechSupported,
    startQueryListening,
    stopListening,
    cancelListening,
    endVoiceSession,
    notifyProcessingComplete,
    resetVoicePipeline,
    requestMicPermission,
  } = useSakhiVoice({
    language,
    isSpeaking,
    isPaused,
    isVoiceMuted,
    onWakeWordDetected: (hasInlineQuery) => {
      activeChatSeqRef.current += 1;
      stopSpeaking();
      setIsOpen(true);
      setWakeDetectedBanner(true);
      setWaitingResponseNotice(false);
      setTimeout(() => setWakeDetectedBanner(false), 4000);

      if (!hasInlineQuery) {
        appendSakhiMessage(
          language === 'kn' ? 'ನಾನು ಕೇಳುತ್ತಿದ್ದೇನೆ. ನಾನು ಹೇಗೆ ಸಹಾಯ ಮಾಡಲಿ?' : "I'm listening. How can I help?",
          false
        );
      }
    },
    onQueryCaptured: (capturedQuery, audit) => {
      setWaitingResponseNotice(false);
      if (audit) {
        setLastTranscriptAudit(audit);
      }
      sendMessage(capturedQuery);
    },
    onTranscriptUnclear: clarificationPrompt => {
      setWaitingResponseNotice(false);
      appendSakhiMessage(clarificationPrompt, true);
    },
    onVoiceCommand: handleVoiceCommand,
    onWaitingPrompt: () => {
      setWaitingResponseNotice(true);
      if (waitingNoticeTimerRef.current) clearTimeout(waitingNoticeTimerRef.current);
      waitingNoticeTimerRef.current = setTimeout(() => setWaitingResponseNotice(false), 4500);
      const waitMsg =
        language === 'kn' ? 'ನಿಮ್ಮ ಉತ್ತರಕ್ಕಾಗಿ ಕಾಯುತ್ತಿದ್ದೇನೆ.' : 'Waiting for your response.';
      const spoke = speakIfAllowed(waitMsg, () => {
        if (!isVoiceMuted) return; // Unmuted TTS completion is handled by isSpeaking edge
        voiceActionsRef.current.startQueryListening?.(false);
      });
      if (!spoke) {
        voiceActionsRef.current.startQueryListening?.(false);
      }
    },
  });

  useEffect(() => {
    voiceActionsRef.current = {
      cancelListening,
      endVoiceSession,
      startQueryListening,
      updateInteractionMode,
      notifyProcessingComplete,
    };
  }, [cancelListening, endVoiceSession, startQueryListening, updateInteractionMode, notifyProcessingComplete]);

  const clearChat = useCallback(() => {
    activeChatSeqRef.current += 1;
    stopSpeaking();
    resetVoicePipeline();
    setPendingAction(null);
    setShowLocationPrompt(false);
    setLocationPromptMeta(null);
    setDiscoveryResult(null);
    setDiscoveryError(null);
    setSelectedBookingClinic(null);
    setActiveTaskPlan(null);
    setAppointmentOptions([]);
    setConfirmedBooking(null);
    setActiveContext(null);
    sessionMemoryRef.current = {};
    setMessages([createWelcomeMessage(language)]);
    if (isAuthenticated) {
      const activeLang = languageRef.current;
      api
        .resetSakhiSession(activeLang)
        .then(res => {
          if (res.success && res.data?.id && languageRef.current === activeLang) {
            persistedSessionIdRef.current = res.data.id;
            setActiveSessionId(res.data.id);
            draftsByLangRef.current[activeLang] = {
              messages: [createWelcomeMessage(activeLang)],
              sessionId: res.data.id,
              memory: {},
            };
          }
          refreshSessions(activeLang);
        })
        .catch(() => {});
    }
  }, [stopSpeaking, resetVoicePipeline, isAuthenticated, language, refreshSessions]);

  const startNewConversation = useCallback(async () => {
    clearChat();
  }, [clearChat]);

  const selectSession = useCallback(
    async (sessionId: string) => {
      if (!isAuthenticated || !sessionId) return;
      activeChatSeqRef.current += 1;
      stopSpeaking();
      setPendingAction(null);
      setShowLocationPrompt(false);
      setDiscoveryResult(null);
      setActiveTaskPlan(null);
      setAppointmentOptions([]);
      setConfirmedBooking(null);
      setIsLoading(true);
      try {
        const res = await api.getSakhiSession(sessionId, languageRef.current);
        if (res.success && res.data) {
          hydrateFromSessionPayload(res.data, languageRef.current);
          const lastRep = res.data.sessionMemory?.lastReferencedReport;
          if (lastRep?.reportId) {
            setActiveContext({
              type: 'report',
              reportId: lastRep.reportId,
              reportName: lastRep.reportName || 'Uploaded Report',
              reportDate: lastRep.reportDate,
            });
          } else {
            setActiveContext(null);
          }
        }
      } finally {
        setIsLoading(false);
      }
    },
    [isAuthenticated, stopSpeaking, hydrateFromSessionPayload]
  );

  const deleteSession = useCallback(
    async (sessionId: string) => {
      if (!isAuthenticated || !sessionId) return;
      try {
        await api.deleteSakhiSession(sessionId);
        setSessions(prev => prev.filter(s => s.id !== sessionId));
        if (persistedSessionIdRef.current === sessionId) {
          clearChat();
        }
      } catch {
        // Non-fatal
      }
    },
    [isAuthenticated, clearChat]
  );

  const uploadFileToSakhi = useCallback(
    async (file: File, customPrompt?: string) => {
      if (!file) return;
      const trimmedPrompt = (customPrompt || '').trim();
      const userLabel = trimmedPrompt
        ? `${trimmedPrompt} (Attached: ${file.name})`
        : language === 'kn'
        ? `ದಯವಿಟ್ಟು ಈ ಫೈಲ್ ಅನ್ನು ವಿಶ್ಲೇಷಿಸಿ: ${file.name}`
        : `Please analyze and explain this uploaded file: ${file.name}`;

      const optimisticUserMsg: SakhiMessage = {
        id: Date.now().toString() + '-u-file',
        sender: 'user',
        text: userLabel,
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        attachment: {
          fileName: file.name,
          mimeType: file.type,
          fileSize: file.size,
        },
      };

      setMessages(prev => [...prev, optimisticUserMsg]);
      setIsLoading(true);

      try {
        const formData = new FormData();
        formData.append('file', file);
        formData.append('language', language);
        if (trimmedPrompt) formData.append('message', trimmedPrompt);
        if (persistedSessionIdRef.current) formData.append('sessionId', persistedSessionIdRef.current);

        const res = await api.uploadSakhiFile(formData);
        if (res.data?.sessionId) {
          persistedSessionIdRef.current = res.data.sessionId;
          setActiveSessionId(res.data.sessionId);
        }
        if (res.data?.memoryPatch) {
          sessionMemoryRef.current = { ...sessionMemoryRef.current, ...res.data.memoryPatch };
        }
        if (res.data?.reportContext) {
          setActiveContext({
            type: 'report',
            ...res.data.reportContext,
          });
        }
        if (res.data?.attachment) {
          setMessages(prev =>
            prev.map(m => (m.id === optimisticUserMsg.id ? { ...m, attachment: res.data.attachment } : m))
          );
        }

        const replyText =
          res.data?.reply ||
          (language === 'kn'
            ? 'ಫೈಲ್ ವಿಶ್ಲೇಷಣೆ ಪೂರ್ಣಗೊಂಡಿದೆ. ಈ ವರದಿಯ ಕುರಿತು ನೀವು ಪ್ರಶ್ನೆಗಳನ್ನು ಕೇಳಬಹುದು.'
            : 'File analyzed. Feel free to ask follow-up questions about it.');

        setMessages(prev => [
          ...prev,
          {
            id: (Date.now() + 1).toString() + '-s-file',
            sender: 'sakhi',
            text: replyText,
            timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
          },
        ]);
        refreshSessions();
        speakIfAllowed(replyText);
      } catch (err: any) {
        setMessages(prev => [
          ...prev,
          {
            id: (Date.now() + 1).toString() + '-err-file',
            sender: 'sakhi',
            text:
              err?.message ||
              (language === 'kn'
                ? 'ಆಯ್ಕೆಮಾಡಿದ ಫೈಲ್ ಅನ್ನು ಅಪ್‌ಲೋಡ್ ಮತ್ತು ವಿಶ್ಲೇಷಿಸಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ.'
                : 'Failed to upload and analyze the selected file.'),
            timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
            isError: true,
          },
        ]);
      } finally {
        setIsLoading(false);
      }
    },
    [language, refreshSessions, speakIfAllowed]
  );

  const clearDiscovery = useCallback(() => {
    pendingAppointmentNavigationRef.current = false;
    setShowLocationPrompt(false);
    setLocationPromptMeta(null);
    setDiscoveryResult(null);
    setDiscoveryError(null);
    setSelectedBookingClinic(null);
    if (sessionMemoryRef.current.discoveryState) {
      sessionMemoryRef.current = { ...sessionMemoryRef.current, discoveryState: { stage: 'idle' } };
    }
  }, []);

  const submitDiscoveryGeolocation = useCallback(
    async (travelMode: TravelMode = 'driving') => {
      const isKn = languageRef.current === 'kn';
      if (!navigator.geolocation) {
        setDiscoveryError(
          isKn
            ? 'ಈ ಸಾಧನದಲ್ಲಿ ಬ್ರೌಸರ್ ಜಿಯೋಲೊಕೇಶನ್ ಲಭ್ಯವಿಲ್ಲ. ದಯವಿಟ್ಟು ನಿಮ್ಮ ಪ್ರದೇಶ, ನಗರ ಅಥವಾ ಪಿನ್ ಕೋಡ್ ಅನ್ನು ಕೈಯಾರೆ ನಮೂದಿಸಿ.'
            : 'Browser geolocation is unavailable on this device. Please enter your area, city, or PIN code manually.'
        );
        return;
      }
      setDiscoveryError(null);
      setIsDiscoveryLoading(true);

      navigator.geolocation.getCurrentPosition(
        async pos => {
          try {
            const { latitude: lat, longitude: lng } = pos.coords;
            const res = await api.chatSakhi(
              'Search nearby clinics using my current location',
              {
                page: location.pathname,
                sessionMemory: sessionMemoryRef.current,
                discoveryState: sessionMemoryRef.current.discoveryState,
                discoveryLocation: {
                  source: 'geolocation',
                  consentGranted: true,
                  lat,
                  lng,
                  travelMode,
                },
              },
              language
            );
            if (res.data?.memoryPatch) {
              sessionMemoryRef.current = { ...sessionMemoryRef.current, ...res.data.memoryPatch };
            }
            const discAct = (res.data?.actions || []).find((a: any) => a.type === 'show_clinic_discovery');
            if (discAct?.payload) {
              setShowLocationPrompt(false);
              setDiscoveryResult(discAct.payload);
            }
            if (res.data?.reply) {
              appendSakhiMessage(res.data.reply, true);
            }
          } catch (err: any) {
            setDiscoveryError(
              isKn
                ? 'ಹತ್ತಿರದ ಕ್ಲಿನಿಕ್‌ಗಳನ್ನು ಹುಡುಕಲಾಗಲಿಲ್ಲ. ದಯವಿಟ್ಟು ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ.'
                : err?.message || 'Failed to search nearby clinics.'
            );
          } finally {
            setIsDiscoveryLoading(false);
          }
        },
        err => {
          setIsDiscoveryLoading(false);
          const msg =
            err.code === err.PERMISSION_DENIED
              ? isKn
                ? 'ಸ್ಥಳ ಅನುಮತಿ ನಿರಾಕರಿಸಲಾಗಿದೆ. ದಯವಿಟ್ಟು ಕೆಳಗೆ ನಿಮ್ಮ ಪ್ರದೇಶ, ನಗರ ಅಥವಾ ಪಿನ್ ಕೋಡ್ ನಮೂದಿಸಿ.'
                : 'Location permission was denied. No problem — please enter your area, city, or PIN code manually below.'
              : isKn
              ? 'ನಿಮ್ಮ GPS ಸ್ಥಳವನ್ನು ಪಡೆಯಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ. ದಯವಿಟ್ಟು ಕೆಳಗೆ ನಿಮ್ಮ ಪ್ರದೇಶ, ನಗರ ಅಥವಾ ಪಿನ್ ಕೋಡ್ ನಮೂದಿಸಿ.'
              : 'Could not determine your GPS location. Please enter your area, city, or PIN code manually below.';
          setDiscoveryError(msg);
        },
        { enableHighAccuracy: false, timeout: 10000, maximumAge: 60000 }
      );
    },
    [appendSakhiMessage, language, location.pathname]
  );

  const submitDiscoveryManualLocation = useCallback(
    async (manualQuery: string, travelMode: TravelMode = 'driving') => {
      const clean = manualQuery.trim();
      const isKn = languageRef.current === 'kn';
      if (clean.length < 2) {
        setDiscoveryError(
          isKn
            ? 'ದಯವಿಟ್ಟು ಮಾನ್ಯವಾದ ಪ್ರದೇಶ, ನಗರ ಅಥವಾ 6-ಅಂಕಿಯ ಪಿನ್ ಕೋಡ್ ನಮೂದಿಸಿ.'
            : 'Please enter a valid area, city, or 6-digit PIN code.'
        );
        return;
      }
      setDiscoveryError(null);
      setIsDiscoveryLoading(true);
      try {
        const res = await api.chatSakhi(
          `Search clinics near ${clean}`,
          {
            page: location.pathname,
            sessionMemory: sessionMemoryRef.current,
            discoveryState: sessionMemoryRef.current.discoveryState,
            discoveryLocation: {
              source: 'manual',
              manualQuery: clean,
              travelMode,
            },
          },
          language
        );
        if (res.data?.memoryPatch) {
          sessionMemoryRef.current = { ...sessionMemoryRef.current, ...res.data.memoryPatch };
        }
        const discAct = (res.data?.actions || []).find((a: any) => a.type === 'show_clinic_discovery');
        if (discAct?.payload) {
          setShowLocationPrompt(false);
          setDiscoveryResult(discAct.payload);
          if (res.data?.reply) appendSakhiMessage(res.data.reply, true);
        } else {
          setDiscoveryError(
            res.data?.reply ||
              (isKn
                ? 'ಸ್ಥಳ ಪತ್ತೆಯಾಗಲಿಲ್ಲ. ಹತ್ತಿರದ ಪ್ರದೇಶ ಅಥವಾ 6 ಅಂಕಿಯ ಪಿನ್ ಕೋಡ್ ಪ್ರಯತ್ನಿಸಿ.'
                : 'Location not found. Try a nearby locality or 6-digit PIN code.')
          );
        }
      } catch (err: any) {
        setDiscoveryError(
          isKn
            ? 'ಆ ಸ್ಥಳದ ಹತ್ತಿರದ ಕ್ಲಿನಿಕ್‌ಗಳನ್ನು ಹುಡುಕಲಾಗಲಿಲ್ಲ. ಬೇರೆ ಪ್ರದೇಶವನ್ನು ಪ್ರಯತ್ನಿಸಿ.'
            : err?.message || 'Could not search clinics for that location.'
        );
      } finally {
        setIsDiscoveryLoading(false);
      }
    },
    [appendSakhiMessage, language, location.pathname]
  );

  const changeDiscoveryTravelMode = useCallback(
    async (travelMode: TravelMode) => {
      if (!discoveryResult) return;
      setIsDiscoveryLoading(true);
      setDiscoveryError(null);
      try {
        const loc = discoveryResult.location;
        const res = await api.searchClinics({
          symptoms: sessionMemoryRef.current.discoveryState?.symptoms,
          specialty: discoveryResult.specialty,
          locationSource: loc.source,
          consentGranted: loc.consentGranted,
          lat: loc.lat,
          lng: loc.lng,
          manualQuery: loc.source === 'manual' ? loc.label : undefined,
          travelMode,
        });
        if (res.success && res.data && !res.data.emergency) {
          setDiscoveryResult(res.data);
        }
      } catch (err: any) {
        setDiscoveryError(
          languageRef.current === 'kn'
            ? 'ಪ್ರಯಾಣದ ಸಮಯವನ್ನು ಮರು ಲೆಕ್ಕಿಸಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ.'
            : err?.message || 'Failed to recalculate travel times.'
        );
      } finally {
        setIsDiscoveryLoading(false);
      }
    },
    [discoveryResult]
  );

  const openBookingForClinic = useCallback(
    (clinic: DiscoveredClinic) => {
      navigateToClinicMap(clinic.id, clinic);
      setSelectedBookingClinic(null);
    },
    [discoveryResult, navigateToClinicMap]
  );

  const closeBookingModal = useCallback(() => {
    setSelectedBookingClinic(null);
  }, []);

  const clearActiveContext = useCallback(() => {
    setActiveContext(null);
    activeContextRef.current = null;
  }, []);

  const openSakhi = useCallback(
    (options?: OpenSakhiOptions) => {
      setIsOpen(true);
      if (options?.context !== undefined) {
        setActiveContext(options.context);
        activeContextRef.current = options.context;
      }
      if (options?.initialPrompt && options.autoSend !== false) {
        setTimeout(() => {
          sendMessage(options.initialPrompt!, options.context);
        }, 50);
      }
    },
    [sendMessage]
  );

  const closeSakhi = useCallback(() => setIsOpen(false), []);

  // Contacts & Reminders CRUD helpers
  const addContact = useCallback(
    async (data: { name: string; relation?: string; phone: string }) => {
      await api.createContact(data);
      await refreshAssistantData();
    },
    [refreshAssistantData]
  );

  const deleteContact = useCallback(
    async (id: string) => {
      await api.deleteContact(id);
      await refreshAssistantData();
    },
    [refreshAssistantData]
  );

  const importDeviceContacts = useCallback(async () => {
    const res = await importDeviceContactsIfSupported();
    if (!res.supported || res.error) {
      return { ok: false, message: res.error || 'Not supported on this device.' };
    }
    deviceContactsCacheRef.current = res.contacts;
    for (const c of res.contacts.slice(0, 15)) {
      const exists = contacts.some(existing => existing.phone === c.phone);
      if (!exists) {
        await api.createContact({ name: c.name, phone: c.phone, relation: c.relation || 'Device Contact' }).catch(() => {});
      }
    }
    await refreshAssistantData();
    return { ok: true, message: `Imported ${res.contacts.length} contact(s).` };
  }, [contacts, refreshAssistantData]);

  const addReminder = useCallback(
    async (data: { title: string; remindAt: string; description?: string; repeatRule?: string }) => {
      await api.createReminder(data);
      await refreshAssistantData();
      window.dispatchEvent(new Event('medimate:notifications-refresh'));
    },
    [refreshAssistantData]
  );

  const toggleReminderComplete = useCallback(
    async (reminder: ReminderItem) => {
      const nextStatus = reminder.status === 'completed' ? 'pending' : 'completed';
      await api.updateReminder(reminder.id, { status: nextStatus });
      if (nextStatus === 'completed') cancelScheduledReminder(reminder.id);
      await refreshAssistantData();
    },
    [refreshAssistantData]
  );

  const deleteReminderById = useCallback(
    async (id: string) => {
      await api.deleteReminder(id);
      cancelScheduledReminder(id);
      await refreshAssistantData();
    },
    [refreshAssistantData]
  );

  return (
    <SakhiContext.Provider
      value={{
        isOpen,
        setIsOpen,
        openSakhi,
        closeSakhi,
        messages,
        clearChat,
        isLoading,
        language,
        setLanguage,
        sessions,
        activeSessionId,
        isSessionsLoading,
        refreshSessions,
        selectSession,
        startNewConversation,
        deleteSession,
        uploadFileToSakhi,
        activeContext,
        clearActiveContext,
        wakeDetectedBanner,
        setWakeDetectedBanner,
        sendMessage,
        pendingAction,
        confirmPendingAction,
        cancelPendingAction,
        selectDisambiguatedContact,
        contacts,
        reminders,
        refreshAssistantData,
        addContact,
        deleteContact,
        importDeviceContacts,
        addReminder,
        toggleReminderComplete,
        deleteReminderById,
        activeReminderAlert,
        dismissReminderAlert: () => setActiveReminderAlert(null),
        showLocationPrompt,
        locationPromptMeta,
        discoveryResult,
        isDiscoveryLoading,
        discoveryError,
        selectedBookingClinic,
        submitDiscoveryGeolocation,
        submitDiscoveryManualLocation,
        changeDiscoveryTravelMode,
        clearDiscovery,
        openBookingForClinic,
        closeBookingModal,
        activeTaskPlan,
        appointmentOptions,
        confirmedBooking,
        selectAppointmentOption,
        clearBookingConfirmation,
        canonicalVoiceState,
        voiceState,
        isVoiceSessionActive,
        waitingResponseNotice,
        voiceDiagnostics,
        interactionMode,
        updateInteractionMode,
        isContinuousMode,
        toggleContinuousMode,
        wakeWordEnabled,
        toggleWakeWord,
        wakeHeardSnippet,
        interimText,
        audioLevel,
        voiceError,
        permissionState,
        isSpeechSupported,
        lastTranscriptAudit,
        startQueryListening,
        stopListening,
        cancelListening,
        endVoiceSession,
        requestMicPermission,
      }}
    >
      {children}
    </SakhiContext.Provider>
  );
};

export function useSakhi(): SakhiContextValue {
  const ctx = useContext(SakhiContext);
  if (!ctx) {
    throw new Error('useSakhi must be used inside a SakhiProvider');
  }
  return ctx;
}
