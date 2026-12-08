import React, { useState, useRef, useEffect } from 'react';
import {
  X,
  Send,
  Mic,
  MicOff,
  Volume2,
  VolumeX,
  Play,
  Pause,
  Sparkles,
  Settings,
  Heart,
  ShieldCheck,
  Radio,
  AlertCircle,
  Headphones,
  MessageSquare,
  Repeat,
  Trash2,
  FileCheck2,
  Stethoscope,
  RefreshCw,
  PhoneCall,
  ExternalLink,
  Bell,
  Users,
  Plus,
  Check,
  Clock,
  Smartphone,
} from 'lucide-react';
import { useAccessibility } from '../../contexts/AccessibilityContext';
import { useSakhi } from '../../contexts/SakhiContext';
import { isNativeAndroidHost, requestAppNotificationPermission } from '../../services/platformActions';
import {
  LocationAcquisitionCard,
  ClinicComparisonView,
  DiscoveryBookingModal,
} from './SakhiDiscoveryCards';

export const SakhiEmblem: React.FC<{ className?: string; isPulsing?: boolean }> = ({
  className = 'w-7 h-7',
  isPulsing = false,
}) => (
  <svg viewBox="0 0 48 48" fill="none" xmlns="http://www.w3.org/2000/svg" className={className}>
    <defs>
      <linearGradient id="sakhiGrad1" x1="4" y1="4" x2="44" y2="44" gradientUnits="userSpaceOnUse">
        <stop stopColor="#2dd4bf" />
        <stop offset="0.5" stopColor="#06b6d4" />
        <stop offset="1" stopColor="#3b82f6" />
      </linearGradient>
      <linearGradient id="sakhiGradInner" x1="12" y1="12" x2="36" y2="36" gradientUnits="userSpaceOnUse">
        <stop stopColor="#ffffff" />
        <stop offset="1" stopColor="#ccfbf1" />
      </linearGradient>
      <filter id="sakhiGlow" x="-20%" y="-20%" width="140%" height="140%">
        <feGaussianBlur stdDeviation="2" result="blur" />
        <feComposite in="SourceGraphic" in2="blur" operator="over" />
      </filter>
    </defs>
    <circle
      cx="24"
      cy="24"
      r="21"
      stroke="url(#sakhiGrad1)"
      strokeWidth="1.75"
      strokeDasharray="5 3"
      opacity="0.85"
      className={isPulsing ? 'animate-spin' : ''}
      style={{ animationDuration: '14s' }}
    />
    <circle cx="24" cy="24" r="17" fill="url(#sakhiGrad1)" filter="url(#sakhiGlow)" opacity="0.35" />
    <circle cx="24" cy="24" r="15" fill="#0b172a" stroke="#14b8a6" strokeWidth="1.5" />
    <path
      d="M24 13.5C21.2 10.5 16.5 11 14.5 14.5C12.5 18 14 22.5 24 30.5C34 22.5 35.5 18 33.5 14.5C31.5 11 26.8 10.5 24 13.5Z"
      fill="url(#sakhiGradInner)"
      opacity="0.95"
    />
    <path
      d="M17 21H20.5L22 17L25 24.5L26.5 21H31"
      stroke="#0f766e"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <path d="M35 11L36 8.5L38.5 7.5L36 6.5L35 4L34 6.5L31.5 7.5L34 8.5L35 11Z" fill="#facc15" />
    <circle cx="14" cy="23.5" r="1.5" fill="#5eead4" />
    <circle cx="34" cy="23.5" r="1.5" fill="#5eead4" />
  </svg>
);

interface SakhiChatPanelProps {
  variant?: 'modal' | 'page';
  onClose?: () => void;
}

export const SakhiChatPanel: React.FC<SakhiChatPanelProps> = ({ variant = 'modal', onClose }) => {
  const [activeTab, setActiveTab] = useState<'chat' | 'reminders' | 'contacts'>('chat');
  const [showSettings, setShowSettings] = useState(false);
  const [input, setInput] = useState('');

  // Quick Add Contact form state
  const [newContactName, setNewContactName] = useState('');
  const [newContactRelation, setNewContactRelation] = useState('');
  const [newContactPhone, setNewContactPhone] = useState('');
  const [contactStatusMsg, setContactStatusMsg] = useState('');

  // Quick Add Reminder form state
  const [newRemTitle, setNewRemTitle] = useState('');
  const [newRemTime, setNewRemTime] = useState('');
  const [notifPermission, setNotifPermission] = useState<string>(() =>
    typeof Notification !== 'undefined' ? Notification.permission : 'unsupported'
  );

  const messagesEndRef = useRef<HTMLDivElement>(null);

  const {
    pauseSpeaking,
    resumeSpeaking,
    stopSpeaking,
    isSpeaking,
    isPaused,
    isVoiceMuted,
    toggleMuteVoice,
    speechRate,
    setSpeechRate,
  } = useAccessibility();

  const {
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
    addContact,
    deleteContact,
    importDeviceContacts,
    addReminder,
    toggleReminderComplete,
    deleteReminderById,
    activeReminderAlert,
    dismissReminderAlert,
    voiceState,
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
    requestMicPermission,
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
  } = useSakhi();

  const [isChangingLocation, setIsChangingLocation] = useState(false);
  const [showVoiceDiagnostics, setShowVoiceDiagnostics] = useState(false);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [
    messages,
    interimText,
    isLoading,
    pendingAction,
    showLocationPrompt,
    discoveryResult,
    activeTaskPlan,
    appointmentOptions,
    confirmedBooking,
  ]);

  const handleSendClick = async (customText?: string) => {
    const text = customText ?? input;
    if (!text.trim() || isLoading) return;
    if (!customText) setInput('');
    await sendMessage(text);
  };

  const handleMicToggle = async () => {
    if (voiceState === 'query_listening') {
      stopListening();
    } else {
      if (isSpeaking) stopSpeaking();
      await startQueryListening();
    }
  };

  const handleAddContactSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newContactName.trim() || !newContactPhone.trim()) return;
    await addContact({
      name: newContactName.trim(),
      relation: newContactRelation.trim() || undefined,
      phone: newContactPhone.trim(),
    });
    setNewContactName('');
    setNewContactRelation('');
    setNewContactPhone('');
  };

  const handleAddReminderSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newRemTitle.trim() || !newRemTime) return;
    await addReminder({
      title: newRemTitle.trim(),
      remindAt: new Date(newRemTime).toISOString(),
    });
    setNewRemTitle('');
    setNewRemTime('');
  };

  const orbScale =
    voiceState === 'query_listening'
      ? 1 + Math.min(0.28, audioLevel * 0.35)
      : isSpeaking && !isPaused
      ? 1.08
      : 1;

  const orbPhaseLabel =
    voiceState === 'query_listening'
      ? 'Listening...'
      : voiceDiagnostics.canonicalState === 'TRANSCRIBING'
      ? 'Transcribing...'
      : isDiscoveryLoading || pendingAction || activeTaskPlan?.phase === 'awaiting_confirmation'
      ? pendingAction
        ? 'Awaiting Confirmation'
        : 'Executing Task...'
      : activeTaskPlan?.phase === 'planning'
      ? 'Planning...'
      : voiceState === 'processing' || isLoading
      ? 'Thinking...'
      : isSpeaking && !isPaused
      ? 'Speaking...'
      : isPaused
      ? 'Paused'
      : wakeWordEnabled && voiceDiagnostics.micInitStatus === 'gesture_required'
      ? 'Tap to Arm "Hey Sakhi"'
      : wakeWordEnabled
      ? 'Say "Hey Sakhi"'
      : 'Tap Orb to Speak';

  return (
    <div
      className={
        variant === 'modal'
          ? 'fixed bottom-36 lg:bottom-24 right-4 lg:right-6 w-[94vw] sm:w-[460px] h-[640px] max-h-[85vh] bg-white rounded-3xl shadow-[0_12px_45px_rgba(25,118,210,0.28)] border border-[#D7EBFB] flex flex-col z-50 overflow-hidden animate-slide-up'
          : 'w-full h-[calc(100vh-9.5rem)] min-h-[560px] bg-white rounded-3xl shadow-[0_8px_32px_rgba(25,118,210,0.12)] border border-[#D7EBFB] flex flex-col overflow-hidden'
      }
    >
      {/* Header */}
      <div className="flex items-center justify-between px-4 py-3 bg-gradient-to-r from-[#1E2B3B] via-[#1565C0] to-[#1976D2] text-white shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="flex items-center justify-center w-9 h-9 rounded-xl bg-white/20 border border-white/30 p-1 shrink-0">
            <SakhiEmblem className="w-full h-full" isPulsing={voiceState === 'query_listening' || isSpeaking} />
          </div>
          <div className="min-w-0">
            <h4 className="text-sm font-black tracking-tight text-white flex items-center gap-1.5 font-display truncate">
              Sakhi AI Agent
              <span className="px-1.5 py-0.5 rounded text-[9px] font-bold bg-teal-500 text-white border border-white/30 flex items-center gap-0.5 shrink-0">
                <Heart className="w-2.5 h-2.5 fill-current" /> VOICE
              </span>
            </h4>
            <p className="text-[10px] text-blue-100 font-medium truncate">
              {isNativeAndroidHost() ? 'Android Native + Web' : 'Healthcare & Personal Assistant'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <select
            value={language}
            onChange={e => setLanguage(e.target.value as 'en' | 'kn')}
            aria-label="Select language"
            className="bg-white/20 text-white text-[11px] font-bold rounded-xl px-1.5 py-1 border border-white/30 focus:outline-none"
          >
            <option value="en" className="text-[#26364A]">EN</option>
            <option value="kn" className="text-[#26364A]">ಕನ್ನಡ</option>
          </select>

          <button
            type="button"
            onClick={toggleMuteVoice}
            title={isVoiceMuted ? 'Unmute voice output' : 'Mute voice output'}
            className="text-white/90 hover:text-white p-1.5 rounded-lg bg-white/10 hover:bg-white/20"
          >
            {isVoiceMuted ? <VolumeX className="w-4 h-4 text-rose-300" /> : <Volume2 className="w-4 h-4 text-emerald-300" />}
          </button>

          <button
            type="button"
            onClick={clearChat}
            title="Clear conversation history"
            aria-label="Clear chat"
            className="text-white/90 hover:text-white p-1.5 rounded-lg bg-white/10 hover:bg-white/20"
          >
            <Trash2 className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={() => setShowSettings(!showSettings)}
            title="Voice & Wake-Word Settings"
            className={`p-1.5 rounded-lg transition-colors ${
              showSettings ? 'bg-white text-midnight-900' : 'text-white/90 hover:text-white bg-white/10 hover:bg-white/20'
            }`}
          >
            <Settings className="w-4 h-4" />
          </button>

          {variant === 'modal' && onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Close Sakhi"
              className="text-white/80 hover:text-white p-1 ml-0.5"
            >
              <X className="w-5 h-5" />
            </button>
          )}
        </div>
      </div>

      {/* Navigation Sub-Tabs: Assistant Chat | Reminders | Contacts */}
      <div className="grid grid-cols-3 bg-[#F4F9FD] border-b border-[#D7EBFB] text-xs font-bold shrink-0">
        <button
          type="button"
          onClick={() => setActiveTab('chat')}
          className={`py-2 flex items-center justify-center gap-1.5 border-b-2 transition-colors ${
            activeTab === 'chat'
              ? 'border-[#1976D2] text-[#0D47A1] bg-white'
              : 'border-transparent text-[#546E7A] hover:text-[#26364A]'
          }`}
        >
          <Sparkles className="w-3.5 h-3.5 text-[#26A69A]" /> Assistant
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('reminders')}
          className={`py-2 flex items-center justify-center gap-1.5 border-b-2 transition-colors ${
            activeTab === 'reminders'
              ? 'border-[#1976D2] text-[#0D47A1] bg-white'
              : 'border-transparent text-[#546E7A] hover:text-[#26364A]'
          }`}
        >
          <Bell className="w-3.5 h-3.5 text-amber-600" />
          Reminders ({reminders.filter(r => r.status === 'pending').length})
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('contacts')}
          className={`py-2 flex items-center justify-center gap-1.5 border-b-2 transition-colors ${
            activeTab === 'contacts'
              ? 'border-[#1976D2] text-[#0D47A1] bg-white'
              : 'border-transparent text-[#546E7A] hover:text-[#26364A]'
          }`}
        >
          <Users className="w-3.5 h-3.5 text-[#1976D2]" />
          Contacts ({contacts.length})
        </button>
      </div>

      {/* Fired Reminder Toast Banner */}
      {activeReminderAlert && (
        <div className="bg-amber-500 text-white px-4 py-2 text-xs font-bold flex items-center justify-between gap-2 shrink-0 animate-fade-in">
          <span className="flex items-center gap-1.5">
            <Bell className="w-4 h-4 animate-bounce" />
            Reminder Due: {activeReminderAlert.title}
          </span>
          <button
            type="button"
            onClick={dismissReminderAlert}
            className="px-2 py-0.5 rounded bg-white/20 hover:bg-white/30 text-[10px]"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Wake-Word Banner */}
      {wakeDetectedBanner && (
        <div className="bg-emerald-600 text-white px-4 py-1.5 text-xs font-semibold flex items-center justify-between animate-fade-in shrink-0">
          <span className="flex items-center gap-1.5">
            <Sparkles className="w-3.5 h-3.5 text-yellow-300 animate-spin" />
            "Hey Sakhi" detected! Listening...
          </span>
          <span className="text-[10px] bg-emerald-800/90 px-2 py-0.5 rounded-full font-mono">ACTIVE</span>
        </div>
      )}

      {/* Active Report or Consultation Context Banner */}
      {activeContext && activeTab === 'chat' && (
        <div className="px-4 py-2 bg-[#E0F2F1] border-b border-[#B2DFDB] text-[#00695C] text-xs flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            {activeContext.type === 'report' ? (
              <>
                <FileCheck2 className="w-4 h-4 text-[#00796B] shrink-0" />
                <span className="truncate font-semibold">
                  Active Report: <strong>{activeContext.reportName}</strong>
                </span>
              </>
            ) : (
              <>
                <Stethoscope className="w-4 h-4 text-[#00796B] shrink-0" />
                <span className="truncate font-semibold">
                  Consultation Guidance
                  {activeContext.symptoms ? `: "${activeContext.symptoms}"` : ' Active'}
                </span>
              </>
            )}
          </div>
          <button
            type="button"
            onClick={clearActiveContext}
            className="px-2 py-0.5 rounded-lg bg-white/80 hover:bg-white text-[#00695C] text-[10px] font-bold border border-[#80CBC4] shrink-0"
          >
            Clear
          </button>
        </div>
      )}

      {/* Collapsible Voice Settings */}
      {showSettings && (
        <div className="bg-[#EBF5FB] border-b border-[#D7EBFB] p-3.5 text-xs text-[#26364A] space-y-2.5 animate-slide-down shrink-0">
          <div className="grid grid-cols-3 gap-1 bg-white p-1 rounded-xl border border-midnight-200">
            <button
              type="button"
              onClick={() => updateInteractionMode('voice_text')}
              className={`py-1 rounded-lg text-[10px] font-bold flex items-center justify-center gap-1 ${
                interactionMode === 'voice_text' ? 'bg-teal-600 text-white' : 'text-midnight-700'
              }`}
            >
              <Headphones className="w-3 h-3" /> Voice+Text
            </button>
            <button
              type="button"
              onClick={() => updateInteractionMode('voice_only')}
              className={`py-1 rounded-lg text-[10px] font-bold flex items-center justify-center gap-1 ${
                interactionMode === 'voice_only' ? 'bg-teal-600 text-white' : 'text-midnight-700'
              }`}
            >
              <Volume2 className="w-3 h-3" /> Voice Only
            </button>
            <button
              type="button"
              onClick={() => updateInteractionMode('text_only')}
              className={`py-1 rounded-lg text-[10px] font-bold flex items-center justify-center gap-1 ${
                interactionMode === 'text_only' ? 'bg-teal-600 text-white' : 'text-midnight-700'
              }`}
            >
              <MessageSquare className="w-3 h-3" /> Text Only
            </button>
          </div>

          <div className="flex items-center justify-between font-bold text-midnight-900">
            <span className="flex items-center gap-1.5">
              <Repeat className="w-3.5 h-3.5 text-teal-600" /> Hands-Free Follow-Ups
            </span>
            <button
              type="button"
              onClick={toggleContinuousMode}
              className={`px-3 py-1 rounded-full text-[11px] font-bold ${
                isContinuousMode ? 'bg-teal-600 text-white' : 'bg-midnight-200 text-midnight-700'
              }`}
            >
              {isContinuousMode ? 'On' : 'Off'}
            </button>
          </div>

          <div className="flex items-center justify-between font-bold text-midnight-900">
            <div>
              <span className="flex items-center gap-1.5">
                <Radio className="w-3.5 h-3.5 text-teal-600" /> "Hey Sakhi" Wake-Word
              </span>
              <span className="text-[10px] font-normal text-midnight-600 block">
                {isNativeAndroidHost()
                  ? 'Android foreground microphone service supported'
                  : 'Browser active while tab is open (background requires Android app)'}
              </span>
            </div>
            <button
              type="button"
              onClick={toggleWakeWord}
              className={`px-3 py-1 rounded-full text-[11px] font-bold shrink-0 ${
                wakeWordEnabled ? 'bg-emerald-600 text-white' : 'bg-midnight-200 text-midnight-700'
              }`}
            >
              {wakeWordEnabled ? 'Active' : 'Off'}
            </button>
          </div>

          {wakeWordEnabled && wakeHeardSnippet && (
            <p className="text-[10px] text-emerald-800 bg-white/80 px-2 py-1 rounded border border-emerald-200 font-mono truncate">
              Mic heard: "{wakeHeardSnippet}"
            </p>
          )}

          <div className="flex items-center justify-between">
            <span className="text-[11px] font-medium text-midnight-700">Voice Speed: {speechRate.toFixed(2)}x</span>
            <div className="flex items-center gap-1">
              {[0.85, 0.92, 1.0].map(rate => (
                <button
                  key={rate}
                  type="button"
                  onClick={() => setSpeechRate(rate)}
                  className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                    Math.abs(speechRate - rate) < 0.04 ? 'bg-teal-600 text-white' : 'bg-white border border-midnight-200'
                  }`}
                >
                  {rate === 1.0 ? '1.0x' : rate === 0.92 ? '0.92x' : '0.85x'}
                </button>
              ))}
            </div>
          </div>

          {lastTranscriptAudit && (
            <div className="text-[10px] bg-white/90 p-2 rounded-xl border border-teal-200 space-y-1">
              <div className="flex items-center justify-between font-bold text-teal-800">
                <span>
                  Last STT:{' '}
                  {lastTranscriptAudit.provider === 'gemini_audio' ? 'Gemini Audio Verified' : 'Browser Speech'}
                </span>
                <span>{Math.round(lastTranscriptAudit.verifiedConfidence * 100)}% conf</span>
              </div>
              <p className="text-midnight-700 truncate" title={lastTranscriptAudit.verifiedTranscript}>
                "{lastTranscriptAudit.verifiedTranscript}"
              </p>
            </div>
          )}

          <div className="flex items-start gap-1.5 text-[10px] text-midnight-600 bg-white/80 p-2 rounded-xl border border-midnight-100">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" />
            <span>Tools are allowlisted and require your confirmation before dialing, SMS, or external actions.</span>
          </div>

          {import.meta.env.DEV && (
            <div className="border-t border-[#D7EBFB] pt-2 space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-bold uppercase tracking-wider text-midnight-600">
                  Developer Voice Diagnostics
                </span>
                <button
                  type="button"
                  onClick={() => setShowVoiceDiagnostics(prev => !prev)}
                  className="px-2 py-0.5 rounded bg-white border border-midnight-200 text-[10px] font-bold text-midnight-700"
                >
                  {showVoiceDiagnostics ? 'Hide' : 'Inspect'}
                </button>
              </div>
              {showVoiceDiagnostics && (
                <div className="bg-slate-900 text-slate-100 rounded-xl p-2.5 text-[10px] font-mono space-y-1">
                  <div>perm: {voiceDiagnostics.permissionState} | mic: {voiceDiagnostics.micInitStatus}</div>
                  <div>wakeEngine: {voiceDiagnostics.wakeEngineStatus} | state: {voiceDiagnostics.canonicalState}</div>
                  <div>session: {voiceDiagnostics.recognitionSessionMode} (#{voiceDiagnostics.activeSessionId})</div>
                  <div>ai: {voiceDiagnostics.aiProcessingStatus} | tts: {voiceDiagnostics.playbackStatus}</div>
                  <div className="truncate">raw: {voiceDiagnostics.rawTranscript || '—'}</div>
                  <div className="truncate">processed: {voiceDiagnostics.processedTranscript || '—'}</div>
                  {voiceDiagnostics.lastError && (
                    <div className="text-rose-300">error: {voiceDiagnostics.lastError}</div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* TAB 1: CHAT + SIRI ORB */}
      {activeTab === 'chat' && (
        <>
          {/* Siri-like Interactive Orb Visualizer Bar */}
          <div className="px-4 py-2.5 bg-gradient-to-r from-[#0F172A] via-[#132A4A] to-[#0F4C5C] text-white flex items-center justify-between gap-3 shrink-0">
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                onClick={handleMicToggle}
                disabled={!isSpeechSupported}
                aria-label={voiceState === 'query_listening' ? 'Stop listening' : 'Activate Sakhi voice'}
                style={{ transform: `scale(${orbScale})` }}
                className={`relative w-12 h-12 rounded-full flex items-center justify-center transition-transform duration-150 focus:outline-none shrink-0 ${
                  voiceState === 'query_listening'
                    ? 'bg-gradient-to-tr from-rose-500 via-teal-400 to-cyan-300 shadow-[0_0_24px_rgba(45,212,191,0.85)]'
                    : voiceState === 'processing' || isLoading
                    ? 'bg-gradient-to-tr from-blue-500 via-indigo-400 to-teal-300 animate-spin shadow-[0_0_20px_rgba(59,130,246,0.75)]'
                    : isSpeaking && !isPaused
                    ? 'bg-gradient-to-tr from-teal-400 via-cyan-400 to-emerald-300 animate-pulse shadow-[0_0_24px_rgba(20,184,166,0.9)]'
                    : 'bg-gradient-to-tr from-teal-600 to-blue-600 shadow-[0_0_12px_rgba(20,184,166,0.5)] hover:shadow-[0_0_18px_rgba(45,212,191,0.8)]'
                } disabled:opacity-40`}
              >
                <span className="absolute inset-1 rounded-full bg-slate-950/60 backdrop-blur-xs flex items-center justify-center">
                  {voiceState === 'query_listening' ? (
                    <MicOff className="w-5 h-5 text-rose-300" />
                  ) : (
                    <Mic className="w-5 h-5 text-teal-200" />
                  )}
                </span>
              </button>

              <div className="min-w-0">
                <div className="text-xs font-black tracking-wide text-teal-200 flex items-center gap-1.5">
                  <span>{orbPhaseLabel}</span>
                  {(voiceState === 'query_listening' || (isSpeaking && !isPaused)) && (
                    <span className="inline-flex items-end gap-0.5 h-3" aria-hidden="true">
                      {[0.35, 0.7, 1.0, 0.65, 0.4].map((h, i) => (
                        <span
                          key={i}
                          className={`w-0.5 rounded-full transition-all duration-100 ${
                            voiceState === 'query_listening'
                              ? 'bg-rose-300'
                              : 'bg-emerald-300 animate-pulse'
                          }`}
                          style={{
                            height:
                              voiceState === 'query_listening'
                                ? `${Math.max(3, Math.round((audioLevel + 0.15) * h * 14))}px`
                                : `${Math.round(h * 11)}px`,
                          }}
                        />
                      ))}
                    </span>
                  )}
                </div>
                <p className="text-[11px] text-slate-300 truncate">
                  {voiceState === 'query_listening' && interimText
                    ? `"${interimText}"`
                    : voiceState === 'query_listening'
                    ? 'Speak naturally — auto-submits on pause'
                    : 'Try: "I have a fever" or "Explain my latest report"'}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1 shrink-0">
              {(isSpeaking || isPaused) && (
                <>
                  {isPaused ? (
                    <button
                      type="button"
                      onClick={resumeSpeaking}
                      className="flex items-center gap-1 px-2 py-1 rounded-lg bg-teal-500 text-white text-[10px] font-bold"
                    >
                      <Play className="w-3 h-3 fill-current" /> Resume
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={pauseSpeaking}
                      className="flex items-center gap-1 px-2 py-1 rounded-lg bg-amber-500 text-white text-[10px] font-bold"
                    >
                      <Pause className="w-3 h-3" /> Pause
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={stopSpeaking}
                    className="flex items-center gap-1 px-2 py-1 rounded-lg bg-rose-600 text-white text-[10px] font-bold"
                  >
                    <VolumeX className="w-3 h-3" /> Stop
                  </button>
                </>
              )}
            </div>
          </div>

          {/* Speech Unsupported / Permission Diagnostic Banners */}
          {!isSpeechSupported && (
            <div className="bg-slate-50 border-b border-slate-200 px-3.5 py-2 text-[11px] text-slate-700 flex items-center gap-2 shrink-0">
              <AlertCircle className="w-4 h-4 text-slate-500 shrink-0" />
              <span>Voice recognition is unavailable in this browser. Type commands below or open in Chrome/Android.</span>
            </div>
          )}

          {voiceError && (
            <div className="bg-amber-50 border-b border-amber-200 px-3.5 py-2 text-xs text-amber-900 flex items-start gap-2 shrink-0">
              <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
              <div className="flex-1">
                <p className="font-semibold">{voiceError}</p>
              </div>
              {permissionState === 'denied' && (
                <button
                  type="button"
                  onClick={requestMicPermission}
                  className="px-2 py-1 rounded bg-amber-600 text-white text-[10px] font-bold shrink-0"
                >
                  Allow Mic
                </button>
              )}
            </div>
          )}

          {/* Chat Transcript */}
          <div className="flex-1 p-4 overflow-y-auto space-y-3 bg-[#F4F9FD]/50">
            {messages.map(msg => (
              <div
                key={msg.id}
                className={`flex flex-col ${msg.sender === 'user' ? 'items-end' : 'items-start'}`}
              >
                <div
                  className={`max-w-[86%] rounded-2xl px-4 py-2.5 text-sm ${
                    msg.sender === 'user'
                      ? 'bg-gradient-to-r from-teal-600 to-ocean-600 text-white rounded-br-xs shadow-sm'
                      : msg.isError
                      ? 'bg-rose-50 text-rose-900 border border-rose-200 shadow-sm rounded-bl-xs'
                      : 'bg-white text-midnight-950 border border-[#D7EBFB] shadow-sm rounded-bl-xs'
                  }`}
                >
                  <div className="whitespace-pre-wrap leading-relaxed">{msg.text}</div>
                  <div className="flex items-center justify-between gap-2 mt-1">
                    {msg.isError && msg.retryText ? (
                      <button
                        type="button"
                        onClick={() => handleSendClick(msg.retryText)}
                        className="inline-flex items-center gap-1 text-[11px] font-bold text-rose-700 hover:underline"
                      >
                        <RefreshCw className="w-3 h-3" /> Retry
                      </button>
                    ) : (
                      <span />
                    )}
                    <span className={`text-[9px] ${msg.sender === 'user' ? 'text-teal-100' : 'text-midnight-400'}`}>
                      {msg.timestamp}
                    </span>
                  </div>
                </div>
              </div>
            ))}

            {/* Interactive Confirmation or Disambiguation Action Card */}
            {pendingAction && (
              <div className="p-3.5 rounded-2xl bg-white border-2 border-teal-400 shadow-md space-y-2.5 animate-fade-in">
                {pendingAction.type === 'disambiguate_contact' ? (
                  <>
                    <div className="text-xs font-black text-[#26364A]">
                      Multiple contacts matched. Select one:
                    </div>
                    <div className="space-y-1.5">
                      {(pendingAction.payload.matches || []).map((c: any, idx: number) => (
                        <button
                          key={idx}
                          type="button"
                          onClick={() => selectDisambiguatedContact(c)}
                          className="w-full flex items-center justify-between p-2 rounded-xl bg-[#F4F9FD] hover:bg-[#E0F2F1] border border-[#D7EBFB] text-left text-xs"
                        >
                          <div>
                            <div className="font-bold text-[#26364A]">{c.name}</div>
                            <div className="text-[11px] text-[#546E7A]">{c.relation || 'Contact'} • {c.phone}</div>
                          </div>
                          <span className="text-[10px] font-bold text-teal-700">Select</span>
                        </button>
                      ))}
                    </div>
                    <button
                      type="button"
                      onClick={cancelPendingAction}
                      className="text-xs font-bold text-midnight-500 hover:underline"
                    >
                      Cancel
                    </button>
                  </>
                ) : (
                  <div className={pendingAction.payload?.isEmergency ? 'space-y-2.5 bg-rose-50 -m-3.5 p-3.5 rounded-2xl border-2 border-rose-500' : 'space-y-2.5'}>
                    <div className={`flex items-center gap-2 text-xs font-black ${pendingAction.payload?.isEmergency ? 'text-rose-800' : 'text-[#0D47A1]'}`}>
                      {pendingAction.type === 'confirm_call' ? (
                        <PhoneCall className={`w-4 h-4 ${pendingAction.payload?.isEmergency ? 'text-rose-600 animate-pulse' : 'text-teal-600'}`} />
                      ) : pendingAction.type === 'confirm_open_website' ? (
                        <ExternalLink className="w-4 h-4 text-teal-600" />
                      ) : (
                        <MessageSquare className="w-4 h-4 text-teal-600" />
                      )}
                      <span>{pendingAction.payload?.isEmergency ? pendingAction.label : `Confirm Action: ${pendingAction.label}`}</span>
                    </div>

                    {(pendingAction.payload.messageBody ||
                      pendingAction.payload.url ||
                      pendingAction.payload.summary ||
                      pendingAction.payload?.isEmergency) && (
                      <div className="p-2.5 rounded-xl bg-white border border-[#D7EBFB] text-xs text-[#26364A] space-y-1">
                        {pendingAction.payload?.isEmergency && (
                          <p className="text-rose-800 font-semibold">
                            Tap below to open your device dialer for 112. You must complete the call manually.
                          </p>
                        )}
                        {pendingAction.payload.summary && (
                          <p className="font-semibold">{pendingAction.payload.summary}</p>
                        )}
                        {pendingAction.payload.details?.body && (
                          <p className="text-[11px] text-[#546E7A] whitespace-pre-wrap">
                            {pendingAction.payload.details.body}
                          </p>
                        )}
                        {pendingAction.payload.messageBody && (
                          <p><strong>Message:</strong> "{pendingAction.payload.messageBody}"</p>
                        )}
                        {pendingAction.payload.phone && (
                          <p className="text-[11px] text-[#546E7A] mt-0.5">Phone: {pendingAction.payload.phone}</p>
                        )}
                        {pendingAction.payload.url && (
                          <p className="break-all text-[11px] text-[#1565C0]">{pendingAction.payload.url}</p>
                        )}
                      </div>
                    )}

                    <div className="flex items-center gap-2">
                      {pendingAction.payload?.isEmergency ? (
                        <button
                          type="button"
                          onClick={confirmPendingAction}
                          className="flex-1 py-2.5 px-3 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold text-center shadow-sm"
                        >
                          Call {pendingAction.payload.phone || '112'} Now
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={confirmPendingAction}
                          className="flex-1 py-2 px-3 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs font-bold shadow-xs"
                        >
                          Confirm & Execute
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={cancelPendingAction}
                        className="py-2 px-3 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Live Interim Voice Transcription Card */}
            {voiceState === 'query_listening' && (
              <div className="flex flex-col items-end animate-fade-in">
                <div className="max-w-[85%] rounded-2xl p-3 bg-teal-50 border border-teal-300 text-teal-900 rounded-br-xs shadow-sm space-y-2">
                  <div className="flex items-center justify-between text-xs font-bold text-teal-800 gap-2">
                    <span>Listening... Speak now</span>
                    <div className="flex items-center gap-1 h-4">
                      {[0.2, 0.4, 0.6, 0.8, 1.0].map((step, idx) => (
                        <div
                          key={idx}
                          className={`w-1 rounded-full transition-all duration-75 ${
                            audioLevel >= step * 0.7 ? 'bg-rose-500 h-4' : 'bg-teal-200 h-1.5'
                          }`}
                        />
                      ))}
                    </div>
                  </div>
                  <p className="text-sm italic font-medium">
                    {interimText ? `"${interimText}"` : 'Listening to your command...'}
                  </p>
                  <div className="flex items-center justify-end gap-1.5">
                    <button
                      type="button"
                      onClick={cancelListening}
                      className="px-2 py-0.5 rounded bg-white border border-teal-300 text-teal-800 text-[10px] font-semibold"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={stopListening}
                      disabled={!interimText.trim()}
                      className="px-2.5 py-0.5 rounded bg-teal-600 text-white disabled:opacity-40 font-bold text-[10px]"
                    >
                      Send
                    </button>
                  </div>
                </div>
              </div>
            )}

            {isLoading && (
              <div className="flex items-center gap-2 text-xs text-midnight-600 pl-2">
                <div className="w-2 h-2 rounded-full bg-teal-500 animate-bounce" />
                <div className="w-2 h-2 rounded-full bg-teal-500 animate-bounce delay-100" />
                <div className="w-2 h-2 rounded-full bg-teal-500 animate-bounce delay-200" />
                Sakhi is planning & executing...
              </div>
            )}

            {/* Agentic Multi-Step Task Plan Progress */}
            {activeTaskPlan && (
              <div className="bg-white border border-ocean-200 rounded-2xl p-3 shadow-xs space-y-2 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-ocean-900 flex items-center gap-1.5">
                    <Sparkles className="w-3.5 h-3.5 text-teal-600" />
                    {activeTaskPlan.goal}
                  </span>
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase bg-ocean-50 text-ocean-800 border border-ocean-200">
                    {activeTaskPlan.phase.replace('_', ' ')}
                  </span>
                </div>
                <div className="space-y-1">
                  {activeTaskPlan.steps.map(step => (
                    <div key={step.id} className="flex items-center gap-2 text-[11px]">
                      <span
                        className={`w-2 h-2 rounded-full shrink-0 ${
                          step.status === 'completed'
                            ? 'bg-emerald-500'
                            : step.status === 'failed'
                            ? 'bg-rose-500'
                            : step.status === 'awaiting_confirmation'
                            ? 'bg-amber-500 animate-pulse'
                            : step.status === 'in_progress'
                            ? 'bg-teal-500 animate-pulse'
                            : 'bg-slate-300'
                        }`}
                      />
                      <span
                        className={
                          step.status === 'completed'
                            ? 'text-midnight-800 font-medium'
                            : step.status === 'failed'
                            ? 'text-rose-700'
                            : 'text-midnight-600'
                        }
                      >
                        {step.label}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Selectable Doctor Appointment Option Cards */}
            {appointmentOptions.length > 0 && (
              <div className="space-y-2">
                {appointmentOptions.map(opt => (
                  <div
                    key={`${opt.doctorId}-${opt.date}-${opt.timeSlot}`}
                    className="bg-white border border-teal-200 rounded-2xl p-3 shadow-xs flex items-center justify-between gap-2 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="font-bold text-midnight-950">
                        Option {opt.optionNumber}: {opt.doctorName}
                      </p>
                      <p className="text-[11px] text-teal-700 font-semibold">
                        {opt.specialization} • {opt.clinicName}
                      </p>
                      <p className="text-[11px] text-midnight-600">
                        {opt.date} at {opt.timeSlot}
                        {opt.consultationFee !== null ? ` • ₹${opt.consultationFee}` : ''}
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={isLoading}
                      onClick={() => selectAppointmentOption(opt)}
                      className="px-3 py-1.5 rounded-xl bg-teal-600 hover:bg-teal-700 disabled:opacity-50 text-white font-bold text-[11px] shrink-0"
                    >
                      Select
                    </button>
                  </div>
                ))}
              </div>
            )}

            {/* Verified Booking Confirmation Card */}
            {confirmedBooking && (
              <div className="bg-emerald-50 border border-emerald-200 rounded-2xl p-3.5 space-y-2 text-xs">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-emerald-900 flex items-center gap-1.5">
                    <Check className="w-4 h-4 text-emerald-600" />
                    Appointment Verified & Booked
                  </span>
                  <button
                    type="button"
                    onClick={clearBookingConfirmation}
                    className="text-[10px] font-semibold text-emerald-800 hover:underline"
                  >
                    Dismiss
                  </button>
                </div>
                <p className="text-emerald-950 font-medium">{confirmedBooking.message}</p>
                {confirmedBooking.bookingReference && (
                  <div className="bg-white border border-emerald-200 rounded-xl px-2.5 py-1.5 font-mono text-[11px] text-midnight-950">
                    Ref: <strong>{confirmedBooking.bookingReference}</strong>
                  </div>
                )}
              </div>
            )}

            {/* Sakhi Smart Healthcare Discovery: Location Acquisition */}
            {(showLocationPrompt || isChangingLocation) && (
              <LocationAcquisitionCard
                specialty={locationPromptMeta?.specialty || discoveryResult?.specialty}
                symptoms={locationPromptMeta?.symptoms}
                isLoading={isDiscoveryLoading}
                error={discoveryError}
                onUseGeolocation={async (mode) => {
                  await submitDiscoveryGeolocation(mode);
                  setIsChangingLocation(false);
                }}
                onSubmitManualLocation={async (query, mode) => {
                  await submitDiscoveryManualLocation(query, mode);
                  setIsChangingLocation(false);
                }}
                onDismiss={() => {
                  setIsChangingLocation(false);
                  clearDiscovery();
                }}
              />
            )}

            {/* Sakhi Smart Healthcare Discovery: Clinic Recommendations & Comparison */}
            {discoveryResult && !showLocationPrompt && !isChangingLocation && (
              <ClinicComparisonView
                result={discoveryResult}
                isLoading={isDiscoveryLoading}
                onChangeTravelMode={changeDiscoveryTravelMode}
                onSelectBooking={openBookingForClinic}
                onChangeLocation={() => setIsChangingLocation(true)}
              />
            )}
            <div ref={messagesEndRef} />
          </div>

          {/* Contextual Suggestion Chips */}
          <div className="px-3 py-1.5 bg-white border-t border-[#D7EBFB] flex gap-1.5 overflow-x-auto text-[11px] no-scrollbar shrink-0">
            {activeContext?.type === 'report' ? (
              <>
                <button
                  type="button"
                  onClick={() => handleSendClick('What does this report indicate?')}
                  className="shrink-0 px-2.5 py-1 rounded-full bg-teal-50 text-teal-800 border border-teal-200"
                >
                  📄 What does it indicate?
                </button>
                <button
                  type="button"
                  onClick={() => handleSendClick('Which values are outside the reference range?')}
                  className="shrink-0 px-2.5 py-1 rounded-full bg-rose-50 text-rose-800 border border-rose-200"
                >
                  ⚠️ Flagged values
                </button>
              </>
            ) : activeContext?.type === 'consultation' ? (
              <>
                <button
                  type="button"
                  onClick={() => handleSendClick('Which specialist should I consult?')}
                  className="shrink-0 px-2.5 py-1 rounded-full bg-teal-50 text-teal-800 border border-teal-200"
                >
                  🩺 Right specialist?
                </button>
                <button
                  type="button"
                  onClick={() => handleSendClick('What questions should I ask the doctor?')}
                  className="shrink-0 px-2.5 py-1 rounded-full bg-ocean-50 text-ocean-800 border border-ocean-200"
                >
                  ❓ Doctor questions
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => handleSendClick('I want to book a doctor appointment')}
                  className="shrink-0 px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200 font-medium"
                >
                  🩺 Find a doctor
                </button>
                <button
                  type="button"
                  onClick={() => handleSendClick('Explain my latest medical report')}
                  className="shrink-0 px-2.5 py-1 rounded-full bg-teal-50 text-teal-800 border border-teal-200"
                >
                  📄 Latest report
                </button>
                <button
                  type="button"
                  onClick={() => handleSendClick('Show my appointments')}
                  className="shrink-0 px-2.5 py-1 rounded-full bg-ocean-50 text-ocean-800 border border-ocean-200"
                >
                  📅 My appointments
                </button>
                <button
                  type="button"
                  onClick={() => handleSendClick('What should I do for a fever?')}
                  className="shrink-0 px-2.5 py-1 rounded-full bg-rose-50 text-rose-800 border border-rose-200"
                >
                  🩺 Fever guidance
                </button>
              </>
            )}
          </div>

          {/* Input Bar */}
          <div className="p-3 bg-white border-t border-[#D7EBFB] flex items-center gap-2 shrink-0">
            <button
              onClick={handleMicToggle}
              type="button"
              disabled={!isSpeechSupported}
              aria-label={voiceState === 'query_listening' ? 'Stop listening' : 'Start voice input'}
              className={`p-2.5 rounded-xl border transition-all disabled:opacity-40 ${
                voiceState === 'query_listening'
                  ? 'bg-rose-500 text-white animate-pulse border-rose-600'
                  : 'bg-midnight-50 text-midnight-600 hover:bg-midnight-100 border-midnight-200'
              }`}
            >
              {voiceState === 'query_listening' ? <MicOff className="w-5 h-5" /> : <Mic className="w-5 h-5" />}
            </button>

            <input
              type="text"
              value={input}
              onChange={e => setInput(e.target.value)}
              onKeyDown={e => e.key === 'Enter' && handleSendClick()}
              placeholder={
                voiceState === 'query_listening'
                  ? 'Listening...'
                  : language === 'kn'
                  ? 'ಸಖಿಯೊಂದಿಗೆ ಮಾತನಾಡಿ ಅಥವಾ ಟೈಪ್ ಮಾಡಿ...'
                  : 'Ask Sakhi a health question...'
              }
              className="flex-1 bg-midnight-50 text-midnight-950 placeholder:text-midnight-400 text-sm px-3.5 py-2.5 rounded-xl border border-midnight-200 focus:outline-none focus:ring-2 focus:ring-teal-500"
            />

            <button
              type="button"
              onClick={() => handleSendClick()}
              disabled={!input.trim() || isLoading}
              aria-label="Send message"
              className="p-2.5 rounded-xl bg-teal-600 text-white hover:bg-teal-700 disabled:opacity-40 shadow-sm"
            >
              <Send className="w-4 h-4" />
            </button>
          </div>
        </>
      )}

      {/* TAB 2: REMINDERS MANAGER */}
      {activeTab === 'reminders' && (
        <div className="flex-1 p-4 overflow-y-auto space-y-4 bg-[#F4F9FD]/50">
          {notifPermission !== 'granted' && (
            <div className="p-3 rounded-2xl bg-amber-50 border border-amber-200 text-xs text-amber-900 flex items-center justify-between gap-2">
              <span>Enable notifications to get alerted when reminders are due.</span>
              <button
                type="button"
                onClick={async () => {
                  const res = await requestAppNotificationPermission();
                  setNotifPermission(res);
                }}
                className="px-2.5 py-1 rounded-xl bg-amber-600 text-white text-[11px] font-bold shrink-0"
              >
                Enable Alerts
              </button>
            </div>
          )}

          <form onSubmit={handleAddReminderSubmit} className="p-3.5 rounded-2xl bg-white border border-[#D7EBFB] space-y-2.5">
            <h5 className="text-xs font-black text-[#26364A]">Create Reminder</h5>
            <input
              type="text"
              required
              placeholder="e.g., Study for viva, Take Vitamin D"
              value={newRemTitle}
              onChange={e => setNewRemTitle(e.target.value)}
              className="w-full px-3 py-2 text-xs rounded-xl border border-[#D7EBFB] focus:outline-none focus:ring-2 focus:ring-teal-500"
            />
            <div className="flex gap-2">
              <input
                type="datetime-local"
                required
                value={newRemTime}
                onChange={e => setNewRemTime(e.target.value)}
                className="flex-1 px-3 py-2 text-xs rounded-xl border border-[#D7EBFB] focus:outline-none focus:ring-2 focus:ring-teal-500"
              />
              <button
                type="submit"
                className="px-3.5 py-2 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs font-bold inline-flex items-center gap-1"
              >
                <Plus className="w-3.5 h-3.5" /> Add
              </button>
            </div>
          </form>

          <div className="space-y-2">
            {reminders.length === 0 ? (
              <div className="p-6 text-center text-xs text-[#546E7A] bg-white rounded-2xl border border-[#D7EBFB]">
                No reminders yet. Say <em>"Remind me to study at 7 PM"</em> or add one above.
              </div>
            ) : (
              reminders.map(rem => (
                <div
                  key={rem.id}
                  className="p-3 rounded-2xl bg-white border border-[#D7EBFB] flex items-center justify-between gap-2"
                >
                  <button
                    type="button"
                    onClick={() => toggleReminderComplete(rem)}
                    className={`w-6 h-6 rounded-full border flex items-center justify-center shrink-0 ${
                      rem.status === 'completed'
                        ? 'bg-emerald-500 border-emerald-500 text-white'
                        : 'border-[#B4DAF7] text-transparent hover:border-teal-500'
                    }`}
                  >
                    <Check className="w-3.5 h-3.5" />
                  </button>
                  <div className="flex-1 min-w-0">
                    <div className={`text-xs font-bold truncate ${rem.status === 'completed' ? 'line-through text-slate-400' : 'text-[#26364A]'}`}>
                      {rem.title}
                    </div>
                    <div className="text-[11px] text-[#546E7A] flex items-center gap-1">
                      <Clock className="w-3 h-3 text-[#1976D2]" />
                      {new Date(rem.remindAt).toLocaleString()}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => deleteReminderById(rem.id)}
                    className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50"
                    title="Delete reminder"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* TAB 3: CONTACTS MANAGER */}
      {activeTab === 'contacts' && (
        <div className="flex-1 p-4 overflow-y-auto space-y-4 bg-[#F4F9FD]/50">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-black text-[#26364A]">Authorized Contacts</span>
            <button
              type="button"
              onClick={async () => {
                const res = await importDeviceContacts();
                setContactStatusMsg(res.message);
              }}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-[#EDF6FD] hover:bg-[#D7EBFB] text-[#0D47A1] text-[11px] font-bold border border-[#B4DAF7]"
            >
              <Smartphone className="w-3.5 h-3.5" /> Import Device Contacts
            </button>
          </div>

          {contactStatusMsg && (
            <div className="p-2.5 rounded-xl bg-blue-50 border border-blue-200 text-[11px] text-blue-900">
              {contactStatusMsg}
            </div>
          )}

          <form onSubmit={handleAddContactSubmit} className="p-3.5 rounded-2xl bg-white border border-[#D7EBFB] space-y-2">
            <h5 className="text-xs font-black text-[#26364A]">Add Contact</h5>
            <div className="grid grid-cols-2 gap-2">
              <input
                type="text"
                required
                placeholder="Name (e.g. Project Guide)"
                value={newContactName}
                onChange={e => setNewContactName(e.target.value)}
                className="px-3 py-2 text-xs rounded-xl border border-[#D7EBFB] focus:outline-none focus:ring-2 focus:ring-teal-500"
              />
              <input
                type="text"
                placeholder="Role (e.g. Guide, Family)"
                value={newContactRelation}
                onChange={e => setNewContactRelation(e.target.value)}
                className="px-3 py-2 text-xs rounded-xl border border-[#D7EBFB] focus:outline-none focus:ring-2 focus:ring-teal-500"
              />
            </div>
            <div className="flex gap-2">
              <input
                type="tel"
                required
                placeholder="Phone (+91...)"
                value={newContactPhone}
                onChange={e => setNewContactPhone(e.target.value)}
                className="flex-1 px-3 py-2 text-xs rounded-xl border border-[#D7EBFB] focus:outline-none focus:ring-2 focus:ring-teal-500"
              />
              <button
                type="submit"
                className="px-3.5 py-2 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs font-bold inline-flex items-center gap-1"
              >
                <Plus className="w-3.5 h-3.5" /> Save
              </button>
            </div>
          </form>

          <div className="space-y-2">
            {contacts.map(c => (
              <div key={c.id} className="p-3 rounded-2xl bg-white border border-[#D7EBFB] flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-xs font-black text-[#26364A] truncate">{c.name}</div>
                  <div className="text-[11px] text-[#546E7A] truncate">
                    {c.relation ? `${c.relation} • ` : ''}{c.phone}
                  </div>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      setActiveTab('chat');
                      sendMessage(`Call ${c.name}`);
                    }}
                    title={`Call ${c.name}`}
                    className="p-1.5 rounded-lg bg-teal-50 text-teal-700 hover:bg-teal-100"
                  >
                    <PhoneCall className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => deleteContact(c.id)}
                    title="Delete contact"
                    className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      <DiscoveryBookingModal
        clinic={selectedBookingClinic}
        defaultSymptoms={locationPromptMeta?.symptoms}
        onClose={closeBookingModal}
      />
    </div>
  );
};
