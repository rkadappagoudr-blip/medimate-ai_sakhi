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
import {
  launchPhoneDialer,
  launchSmsComposer,
  launchWhatsAppComposer,
  launchSafeExternalWebsite,
  scheduleReminderNotification,
  cancelScheduledReminder,
  importDeviceContactsIfSupported,
} from '../services/platformActions';

export interface SakhiMessage {
  id: string;
  sender: 'user' | 'sakhi';
  text: string;
  timestamp: string;
  isError?: boolean;
  retryText?: string;
}

export interface SakhiReportContextData {
  type: 'report';
  reportId: string;
  reportName: string;
  category?: string;
  reportDate?: string;
  extractedText?: string;
  aiSummary?: string;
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
    | 'disambiguate_contact';
  label: string;
  payload: Record<string, any>;
}

interface SessionMemory {
  lastReferencedContact?: { id?: string; name: string; phone: string; relation?: string };
  lastReferencedReport?: { reportId: string; reportName: string; reportDate?: string };
  lastReferencedAppointment?: { id: string; doctorName?: string; date: string; timeSlot: string; status: string };
  lastReferencedReminder?: { id: string; title: string; remindAt: string };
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
  // Voice engine state & controls
  voiceState: SakhiVoiceState;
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
  requestMicPermission: () => Promise<boolean>;
}

const createWelcomeMessage = (): SakhiMessage => ({
  id: 'welcome-' + Date.now(),
  sender: 'sakhi',
  text: "Hello! I'm Sakhi — your AI healthcare companion. Ask me about symptoms, medications, medical reports, nutrition, mental well-being, or preparing for a doctor visit.",
  timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
});

const SakhiContext = createContext<SakhiContextValue | undefined>(undefined);

export const SakhiProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { isAuthenticated, user } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  const [isOpen, setIsOpen] = useState(false);
  const [language, setLanguage] = useState<'en' | 'kn'>('en');
  const [messages, setMessages] = useState<SakhiMessage[]>([createWelcomeMessage()]);
  const [isLoading, setIsLoading] = useState(false);
  const [activeContext, setActiveContext] = useState<SakhiActiveContext>(null);
  const [wakeDetectedBanner, setWakeDetectedBanner] = useState(false);

  const [pendingAction, setPendingAction] = useState<PendingAssistantAction | null>(null);
  const [contacts, setContacts] = useState<ContactItem[]>([]);
  const [reminders, setReminders] = useState<ReminderItem[]>([]);
  const [activeReminderAlert, setActiveReminderAlert] = useState<ReminderItem | null>(null);
  const [lastTranscriptAudit, setLastTranscriptAudit] = useState<TranscriptAuditInfo | null>(null);

  const messagesRef = useRef<SakhiMessage[]>(messages);
  const activeContextRef = useRef<SakhiActiveContext>(activeContext);
  const pendingActionRef = useRef<PendingAssistantAction | null>(pendingAction);
  const sessionMemoryRef = useRef<SessionMemory>({});
  const deviceContactsCacheRef = useRef<Array<{ name: string; phone: string; relation?: string }>>([]);
  const sendQueueRef = useRef<Promise<void>>(Promise.resolve());

  useEffect(() => {
    messagesRef.current = messages;
  }, [messages]);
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
    (text: string, onEnd?: () => void) => {
      const currentMode = localStorage.getItem('medimate_interaction_mode') || 'voice_text';
      if (currentMode !== 'text_only' && !isVoiceMuted) {
        speak(text, language, onEnd);
      } else {
        onEnd?.();
      }
    },
    [isVoiceMuted, language, speak]
  );

  const appendSakhiMessage = useCallback(
    (text: string, alsoSpeak = true) => {
      const msg: SakhiMessage = {
        id: Date.now().toString() + '-' + Math.random().toString(36).slice(2, 6),
        sender: 'sakhi',
        text,
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      };
      setMessages(prev => [...prev, msg]);
      if (alsoSpeak) speakIfAllowed(text);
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

  useEffect(() => {
    if (isAuthenticated && user) {
      refreshAssistantData();
    } else {
      setContacts([]);
      setReminders([]);
    }
  }, [isAuthenticated, user?.id, refreshAssistantData]);

  // Execute confirmed pending action
  const confirmPendingAction = useCallback(() => {
    const action = pendingActionRef.current;
    if (!action) return;
    setPendingAction(null);

    if (action.type === 'confirm_call') {
      const res = launchPhoneDialer(action.payload.phone);
      appendSakhiMessage(res.message, true);
    } else if (action.type === 'confirm_sms') {
      const res = launchSmsComposer(action.payload.phone, action.payload.messageBody);
      appendSakhiMessage(res.message, true);
    } else if (action.type === 'confirm_message') {
      if (action.payload.channel === 'whatsapp') {
        const res = launchWhatsAppComposer(action.payload.phone, action.payload.messageBody);
        appendSakhiMessage(res.message, true);
      } else {
        const res = launchSmsComposer(action.payload.phone, action.payload.messageBody);
        appendSakhiMessage(res.message, true);
      }
    } else if (action.type === 'confirm_open_website') {
      const res = launchSafeExternalWebsite(action.payload.url);
      appendSakhiMessage(res.message, true);
    }
  }, [appendSakhiMessage]);

  const cancelPendingAction = useCallback(() => {
    if (!pendingActionRef.current) return;
    setPendingAction(null);
    appendSakhiMessage('Okay, I cancelled that action.', true);
  }, [appendSakhiMessage]);

  const selectDisambiguatedContact = useCallback(
    (contact: { name: string; phone: string; relation?: string }) => {
      const current = pendingActionRef.current;
      if (!current || current.type !== 'disambiguate_contact') return;

      sessionMemoryRef.current.lastReferencedContact = contact;

      if (current.payload.actionType === 'call_contact') {
        setPendingAction({
          id: Date.now().toString(),
          type: 'confirm_call',
          label: `Call ${contact.name} (${contact.phone})`,
          payload: contact,
        });
        appendSakhiMessage(`Would you like me to open the phone dialer for ${contact.name} (${contact.phone})?`, true);
      } else {
        const ch = current.payload.channel || 'sms';
        setPendingAction({
          id: Date.now().toString(),
          type: ch === 'whatsapp' ? 'confirm_message' : 'confirm_sms',
          label: `Message ${contact.name}`,
          payload: {
            ...contact,
            messageBody: current.payload.messageBody || '',
            channel: ch,
          },
        });
        appendSakhiMessage(
          `Ready to send "${current.payload.messageBody || ''}" to ${contact.name}. Shall I open ${ch === 'whatsapp' ? 'WhatsApp' : 'SMS'}?`,
          true
        );
      }
    },
    [appendSakhiMessage]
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

      // Handle explicit spoken/typed confirmation or cancellation for active pendingAction
      const activePending = pendingActionRef.current;
      if (activePending) {
        if (/^(yes|yeah|yep|sure|ok|okay|confirm|go ahead|do it|open it|proceed|please do)$/i.test(trimmed)) {
          setMessages(prev => [...prev, userMsg]);
          confirmPendingAction();
          return;
        }
        if (/^(no|nope|cancel|nevermind|never mind|don't)$/i.test(trimmed)) {
          setMessages(prev => [...prev, userMsg]);
          cancelPendingAction();
          return;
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
          page: location.pathname,
          history: prevHistory,
          sessionMemory: sessionMemoryRef.current,
          deviceContacts: deviceContactsCacheRef.current,
        };

        if (effectiveContext?.type === 'report') {
          contextPayload.report = {
            reportId: effectiveContext.reportId,
            reportName: effectiveContext.reportName,
            category: effectiveContext.category,
            reportDate: effectiveContext.reportDate,
            extractedText: effectiveContext.extractedText,
            aiSummary: effectiveContext.aiSummary,
            findings: effectiveContext.findings,
          };
        } else if (effectiveContext?.type === 'consultation') {
          contextPayload.consultation = {
            symptoms: effectiveContext.symptoms,
            specialty: effectiveContext.specialty,
            urgent: effectiveContext.urgent,
          };
        }

        const res = await api.chatSakhi(trimmed, contextPayload, language);

        if (res.data?.memoryPatch) {
          sessionMemoryRef.current = { ...sessionMemoryRef.current, ...res.data.memoryPatch };
        }

        let extraStatusNote = '';
        const returnedActions: any[] = Array.isArray(res.data?.actions) ? res.data.actions : [];

        for (const act of returnedActions) {
          if (act.type === 'navigate_app' && act.payload?.path) {
            navigate(act.payload.path);
          } else if (act.type === 'set_report_context' && act.payload?.reportId) {
            setActiveContext({ type: 'report', ...act.payload });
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
            act.type === 'disambiguate_contact'
          ) {
            setPendingAction({
              id: Date.now().toString(),
              type: act.type,
              label: act.label || 'Confirm Action',
              payload: act.payload || {},
            });
          }
        }

        const replyText =
          (res.data?.reply ||
            "I'm right here with you. How can I assist with your health or daily tasks today?") + extraStatusNote;

        const sakhiMsg: SakhiMessage = {
          id: (Date.now() + 1).toString() + '-s',
          sender: 'sakhi',
          text: replyText,
          timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        };

        setMessages(prev => [...prev, sakhiMsg]);
        speakIfAllowed(replyText);
      } catch (err: any) {
        console.warn('Sakhi chat error:', err);
        setMessages(prev => [
          ...prev,
          {
            id: (Date.now() + 1).toString() + '-err',
            sender: 'sakhi',
            text:
              err?.message && err.message !== 'Network or request error'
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
      speakIfAllowed,
      confirmPendingAction,
      cancelPendingAction,
      selectDisambiguatedContact,
    ]
  );

  // Serialize asynchronous message submissions so rapid voice/text turns never mix up conversation order
  const sendMessage = useCallback(
    (messageText: string, overrideContext?: SakhiActiveContext): Promise<void> => {
      const next = sendQueueRef.current.then(() => executeSendMessage(messageText, overrideContext));
      sendQueueRef.current = next.catch(() => {});
      return next;
    },
    [executeSendMessage]
  );

  const voiceActionsRef = useRef<{
    cancelListening?: () => void;
    startQueryListening?: () => Promise<boolean> | void;
    updateInteractionMode?: (mode: SakhiInteractionMode) => void;
  }>({});

  const handleVoiceCommand = useCallback(
    (command: VoiceControlCommand) => {
      switch (command) {
        case 'stop': {
          stopSpeaking();
          voiceActionsRef.current.cancelListening?.();
          break;
        }
        case 'listen': {
          stopSpeaking();
          voiceActionsRef.current.startQueryListening?.();
          break;
        }
        case 'text_mode': {
          stopSpeaking();
          voiceActionsRef.current.cancelListening?.();
          voiceActionsRef.current.updateInteractionMode?.('text_only');
          appendSakhiMessage('Switched to text mode. You can type your questions below.', false);
          break;
        }
        case 'voice_mode': {
          voiceActionsRef.current.updateInteractionMode?.('voice_text');
          const msg = 'Voice mode active. How can I help you?';
          appendSakhiMessage(msg, false);
          speak(msg, language, () => {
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
          if (lastMsg) speak(`I will speak more slowly now. ${lastMsg.text}`, language);
          break;
        }
        case 'mute': {
          stopSpeaking();
          if (!isVoiceMuted) toggleMuteVoice();
          break;
        }
        case 'end_conversation': {
          stopSpeaking();
          voiceActionsRef.current.cancelListening?.();
          const goodbye = 'Take good care of your health. Goodbye!';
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
    errorMessage: voiceError,
    permissionState,
    isSupported: isSpeechSupported,
    startQueryListening,
    stopListening,
    cancelListening,
    requestMicPermission,
  } = useSakhiVoice({
    language,
    isSpeaking,
    onWakeWordDetected: () => {
      setIsOpen(true);
      setWakeDetectedBanner(true);
      setTimeout(() => setWakeDetectedBanner(false), 4000);

      const greeting = "I'm listening. How can I help?";
      appendSakhiMessage(greeting, false);
      setTimeout(() => {
        voiceActionsRef.current.startQueryListening?.();
      }, 120);
    },
    onQueryCaptured: (capturedQuery, audit) => {
      if (audit) {
        setLastTranscriptAudit(audit);
      }
      sendMessage(capturedQuery);
    },
    onTranscriptUnclear: clarificationPrompt => {
      appendSakhiMessage(clarificationPrompt, true);
    },
    onVoiceCommand: handleVoiceCommand,
  });

  useEffect(() => {
    voiceActionsRef.current = { cancelListening, startQueryListening, updateInteractionMode };
  }, [cancelListening, startQueryListening, updateInteractionMode]);

  const clearChat = useCallback(() => {
    stopSpeaking();
    cancelListening();
    setPendingAction(null);
    sessionMemoryRef.current = {};
    setMessages([createWelcomeMessage()]);
  }, [stopSpeaking, cancelListening]);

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
        voiceError,
        permissionState,
        isSpeechSupported,
        lastTranscriptAudit,
        startQueryListening,
        stopListening,
        cancelListening,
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
