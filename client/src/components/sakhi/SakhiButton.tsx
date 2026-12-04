import React from 'react';
import { useLocation } from 'react-router-dom';
import { X, Heart } from 'lucide-react';
import { useSakhi } from '../../contexts/SakhiContext';
import { SakhiChatPanel, SakhiEmblem } from './SakhiChatPanel';

export { SakhiEmblem };

export const SakhiButton: React.FC = () => {
  const { isOpen, setIsOpen, voiceState, wakeWordEnabled } = useSakhi();
  const location = useLocation();

  // When user is already on the dedicated full-page Sakhi route, avoid duplicate overlay
  if (location.pathname.endsWith('/sakhi')) {
    return null;
  }

  return (
    <>
      {/* Floating Action Button */}
      <div className="fixed bottom-20 lg:bottom-6 right-4 lg:right-6 z-40 group">
        <button
          onClick={() => setIsOpen(!isOpen)}
          aria-label="Talk to Sakhi"
          className="relative flex items-center justify-center w-16 h-16 rounded-2xl bg-gradient-to-tr from-midnight-950 via-ocean-900 to-teal-800 text-white shadow-2xl border-2 border-teal-400/60 hover:border-teal-300 hover:scale-105 active:scale-95 transition-all duration-300 focus:outline-none focus:ring-4 focus:ring-teal-400/30 backdrop-blur-md"
        >
          {isOpen ? (
            <X className="w-7 h-7 text-teal-200" />
          ) : (
            <div className="relative flex items-center justify-center">
              <SakhiEmblem
                className="w-9 h-9"
                isPulsing={voiceState === 'wake_listening' || voiceState === 'query_listening'}
              />

              {voiceState === 'query_listening' && (
                <span className="absolute -top-1.5 -right-1.5 flex h-4 w-4">
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-rose-400 opacity-80"></span>
                  <span className="relative inline-flex rounded-full h-4 w-4 bg-rose-500 border-2 border-midnight-950"></span>
                </span>
              )}

              {voiceState === 'wake_listening' && (
                <span className="absolute -top-1 -right-1 flex h-3.5 w-3.5" title="Listening for 'Hey Sakhi'">
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
                  <span className="relative inline-flex rounded-full h-3.5 w-3.5 bg-emerald-500 border-2 border-midnight-950"></span>
                </span>
              )}
            </div>
          )}
        </button>

        {!isOpen && (
          <div className="hidden group-hover:flex absolute right-20 top-1/2 -translate-y-1/2 items-center gap-2 px-3.5 py-1.5 rounded-full bg-midnight-900/95 text-teal-200 border border-teal-500/30 text-xs font-semibold shadow-lg whitespace-nowrap pointer-events-none transition-all">
            <Heart className="w-3.5 h-3.5 text-rose-400 fill-rose-400" />
            <span>Sakhi AI</span>
            {wakeWordEnabled && (
              <span className="text-[10px] text-emerald-300 font-mono bg-emerald-950/70 px-1.5 py-0.5 rounded border border-emerald-500/40">
                "Hey Sakhi" Active
              </span>
            )}
          </div>
        )}
      </div>

      {/* Sakhi Conversational Drawer */}
      {isOpen && <SakhiChatPanel variant="modal" onClose={() => setIsOpen(false)} />}
    </>
  );
};
