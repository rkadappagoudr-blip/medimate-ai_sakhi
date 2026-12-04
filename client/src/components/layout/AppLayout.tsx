import React, { useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { Volume2, Play, Pause, Square, X } from 'lucide-react';
import { Header } from './Header';
import { Sidebar } from './Sidebar';
import { BottomNav } from './BottomNav';
import { SakhiButton } from '../sakhi/SakhiButton';
import { useAccessibility } from '../../contexts/AccessibilityContext';

export const AppLayout: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { preferences, speak, pauseSpeaking, resumeSpeaking, stopSpeaking, isSpeaking, isPaused } = useAccessibility();
  const location = useLocation();

  // Spoken Navigation Announcements if enabled
  useEffect(() => {
    if (preferences.enableNavigationAnnouncements) {
      const pathMap: Record<string, string> = {
        '/patient/dashboard': 'You are now on your home page.',
        '/patient/profile': 'You are now viewing your health profile.',
        '/patient/documents': 'You have opened your documents.',
        '/patient/reports': 'Your medical reports are available here.',
        '/patient/medications': 'You are on your medication schedule.',
        '/patient/appointments': 'Your appointments are displayed here.',
        '/patient/consult': 'Consult a doctor page opened.',
        '/patient/diet': 'Diet and nutrition guidance.',
        '/patient/guardians': 'Connected guardians page.',
        '/guardian/dashboard': 'Guardian home dashboard.',
        '/guardian/patients': 'Authorized patient records.',
        '/guardian/care': 'Care coordination and appointments.',
        '/doctor/dashboard': 'Doctor home dashboard.',
        '/doctor/patients': 'Patient medical records review.',
        '/doctor/consultations': 'Consultations and prescriptions.',
      };

      const announcement = pathMap[location.pathname];
      if (announcement) {
        speak(announcement);
      }
    }
  }, [location.pathname, preferences.enableNavigationAnnouncements]);

  return (
    <div className="min-h-screen bg-transparent flex flex-col font-sans text-navy-600 relative">
      <Header />
      <div className="flex flex-1">
        <Sidebar />
        <main className="flex-1 p-4 md:p-8 max-w-7xl mx-auto w-full pb-24 lg:pb-8 animate-fade-in">
          {children}
        </main>
      </div>
      <BottomNav />
      <SakhiButton />

      {/* Global Voice Assistant Audio Controls (Pause / Resume / Stop) */}
      {(isSpeaking || isPaused) && (
        <div className="fixed top-18 left-1/2 -translate-x-1/2 z-50 flex items-center gap-3 px-4 py-2.5 bg-midnight-950/95 text-white rounded-2xl shadow-2xl border border-teal-500/40 animate-slide-up backdrop-blur-md">
          <div className="flex items-center gap-2">
            <span className="relative flex h-3 w-3">
              <span className={`absolute inline-flex h-full w-full rounded-full bg-teal-400 ${isSpeaking && !isPaused ? 'animate-ping' : ''}`}></span>
              <span className="relative inline-flex rounded-full h-3 w-3 bg-teal-500"></span>
            </span>
            <span className="text-xs font-bold text-teal-300">
              {isPaused ? 'Voice Assistant Paused' : 'Voice Assistant Speaking'}
            </span>
          </div>

          <div className="h-4 w-px bg-white/20" />

          {/* Pause / Resume Button */}
          {isPaused ? (
            <button
              onClick={resumeSpeaking}
              className="flex items-center gap-1.5 px-3 py-1 rounded-xl bg-teal-600 hover:bg-teal-500 text-white text-xs font-bold transition-all shadow-xs"
              title="Resume Voice Assistant"
            >
              <Play className="w-3.5 h-3.5" /> Resume
            </button>
          ) : (
            <button
              onClick={pauseSpeaking}
              className="flex items-center gap-1.5 px-3 py-1 rounded-xl bg-amber-400 hover:bg-amber-300 text-midnight-950 text-xs font-bold transition-all shadow-xs"
              title="Pause Voice Assistant"
            >
              <Pause className="w-3.5 h-3.5" /> Pause
            </button>
          )}

          {/* Stop Button */}
          <button
            onClick={stopSpeaking}
            className="flex items-center gap-1.5 px-3 py-1 rounded-xl bg-white/10 hover:bg-rose-600 text-white text-xs font-semibold transition-all"
            title="Stop Reading"
          >
            <Square className="w-3 h-3 text-rose-300 fill-current" /> Stop
          </button>
        </div>
      )}
    </div>
  );
};

