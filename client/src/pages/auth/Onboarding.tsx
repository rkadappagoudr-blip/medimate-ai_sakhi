import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Volume2, MessageSquare, Check, Sparkles, ArrowRight } from 'lucide-react';
import { useAccessibility } from '../../contexts/AccessibilityContext';
import { Logo } from '../../components/Logo';
import { Button } from '../../components/ui/Button';
import type { InteractionMode } from '../../../../shared/types';

export const Onboarding: React.FC = () => {
  const { preferences, updatePreferences } = useAccessibility();
  const navigate = useNavigate();

  const [step, setStep] = useState(1);
  const [language, setLanguage] = useState(preferences.preferredLanguage || 'en');
  const [mode, setMode] = useState<InteractionMode>(preferences.interactionMode || 'voice_text');
  const [announceNav, setAnnounceNav] = useState<boolean>(Boolean(preferences.enableNavigationAnnouncements ?? true));
  const [readAloud, setReadAloud] = useState<boolean>(Boolean(preferences.enableReadAloud ?? true));

  const handleFinish = async () => {
    await updatePreferences({
      preferredLanguage: language,
      interactionMode: mode,
      enableNavigationAnnouncements: announceNav,
      enableReadAloud: readAloud,
    });
    navigate('/patient/dashboard');
  };

  return (
    <div className="min-h-screen bg-transparent flex flex-col justify-center items-center p-4 relative">
      <div className="w-full max-w-xl bg-white rounded-3xl border border-midnight-100 shadow-xl p-8">
        <div className="flex items-center justify-between mb-8 pb-4 border-b border-midnight-100">
          <Logo size="sm" />
          <div className="flex items-center gap-1.5">
            {[1, 2, 3].map(i => (
              <div
                key={i}
                className={`w-7 h-2 rounded-full transition-colors ${
                  step >= i ? 'bg-teal-500' : 'bg-midnight-100'
                }`}
              />
            ))}
          </div>
        </div>

        {/* Step 1: Language Selection */}
        {step === 1 && (
          <div className="space-y-6">
            <div>
              <div className="inline-flex items-center gap-1 text-xs font-bold text-teal-700 bg-teal-50 px-2.5 py-1 rounded-full mb-2">
                <Sparkles className="w-3.5 h-3.5" /> Step 1 of 3
              </div>
              <h2 className="text-2xl font-bold text-midnight-950">Choose Your Preferred Language</h2>
              <p className="text-xs text-midnight-500 mt-1">
                Sakhi AI and navigation audio will assist you in this language.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <button
                type="button"
                onClick={() => setLanguage('en')}
                className={`p-5 rounded-2xl border text-left transition-all ${
                  language === 'en'
                    ? 'border-teal-500 bg-teal-50/50 ring-2 ring-teal-400/20'
                    : 'border-midnight-100 hover:border-midnight-200 bg-white'
                }`}
              >
                <div className="flex justify-between items-center">
                  <span className="text-base font-bold text-midnight-950">English</span>
                  {language === 'en' && <Check className="w-5 h-5 text-teal-600" />}
                </div>
                <p className="text-xs text-midnight-500 mt-1">Standard clinical & conversational English</p>
              </button>

              <button
                type="button"
                onClick={() => setLanguage('kn')}
                className={`p-5 rounded-2xl border text-left transition-all ${
                  language === 'kn'
                    ? 'border-teal-500 bg-teal-50/50 ring-2 ring-teal-400/20'
                    : 'border-midnight-100 hover:border-midnight-200 bg-white'
                }`}
              >
                <div className="flex justify-between items-center">
                  <span className="text-base font-bold text-midnight-950">ಕನ್ನಡ (Kannada)</span>
                  {language === 'kn' && <Check className="w-5 h-5 text-teal-600" />}
                </div>
                <p className="text-xs text-midnight-500 mt-1">ಸ್ಥಳೀಯ ಕನ್ನಡ ಭಾಷೆ ಬೆಂಬಲ</p>
              </button>
            </div>

            <Button onClick={() => setStep(2)} variant="primary" className="w-full">
              Continue to Interaction Preference <ArrowRight className="w-4 h-4 ml-1" />
            </Button>
          </div>
        )}

        {/* Step 2: Interaction Mode */}
        {step === 2 && (
          <div className="space-y-6">
            <div>
              <div className="inline-flex items-center gap-1 text-xs font-bold text-teal-700 bg-teal-50 px-2.5 py-1 rounded-full mb-2">
                <Sparkles className="w-3.5 h-3.5" /> Step 2 of 3
              </div>
              <h2 className="text-2xl font-bold text-midnight-950">How do you prefer to interact?</h2>
              <p className="text-xs text-midnight-500 mt-1">
                MediMate supports tailored visual and auditory modes for all age groups.
              </p>
            </div>

            <div className="space-y-3">
              {[
                {
                  id: 'voice_text' as InteractionMode,
                  title: 'Voice + Text Mode (Recommended)',
                  desc: 'Sakhi displays responses as clear text AND speaks them aloud so you can listen or read.',
                  icon: Volume2,
                },
                {
                  id: 'voice' as InteractionMode,
                  title: 'Voice Mode',
                  desc: 'Ideal for hands-free or spoken assistance. Announces navigation changes and reads reports aloud.',
                  icon: Volume2,
                },
                {
                  id: 'text' as InteractionMode,
                  title: 'Text Mode',
                  desc: 'Standard visual mode. Information appears as text without automatic spoken announcements.',
                  icon: MessageSquare,
                },
              ].map(opt => {
                const Icon = opt.icon;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setMode(opt.id)}
                    className={`w-full p-4 rounded-2xl border text-left transition-all flex items-start gap-4 ${
                      mode === opt.id
                        ? 'border-teal-500 bg-teal-50/50 ring-2 ring-teal-400/20'
                        : 'border-midnight-100 hover:border-midnight-200 bg-white'
                    }`}
                  >
                    <div className="p-2.5 rounded-xl bg-midnight-50 text-teal-700">
                      <Icon className="w-5 h-5" />
                    </div>
                    <div className="flex-1">
                      <div className="flex justify-between items-center">
                        <span className="text-sm font-bold text-midnight-950">{opt.title}</span>
                        {mode === opt.id && <Check className="w-5 h-5 text-teal-600" />}
                      </div>
                      <p className="text-xs text-midnight-500 mt-1">{opt.desc}</p>
                    </div>
                  </button>
                );
              })}
            </div>

            <div className="flex gap-3">
              <Button onClick={() => setStep(1)} variant="outline" className="w-1/3">
                Back
              </Button>
              <Button onClick={() => setStep(3)} variant="primary" className="w-2/3">
                Next <ArrowRight className="w-4 h-4 ml-1" />
              </Button>
            </div>
          </div>
        )}

        {/* Step 3: Accessibility Toggles */}
        {step === 3 && (
          <div className="space-y-6">
            <div>
              <div className="inline-flex items-center gap-1 text-xs font-bold text-teal-700 bg-teal-50 px-2.5 py-1 rounded-full mb-2">
                <Sparkles className="w-3.5 h-3.5" /> Step 3 of 3
              </div>
              <h2 className="text-2xl font-bold text-midnight-950">Audio & Accessibility Settings</h2>
              <p className="text-xs text-midnight-500 mt-1">
                You can change these anytime in your health profile.
              </p>
            </div>

            <div className="space-y-4">
              <label className="flex items-center justify-between p-4 rounded-2xl border border-midnight-100 hover:bg-midnight-50/50 cursor-pointer">
                <div>
                  <div className="text-sm font-bold text-midnight-950">Spoken Navigation Announcements</div>
                  <div className="text-xs text-midnight-500">Sakhi announces meaningful screen changes like "You are now on your home page"</div>
                </div>
                <input
                  type="checkbox"
                  checked={announceNav}
                  onChange={e => setAnnounceNav(e.target.checked)}
                  className="w-5 h-5 rounded text-teal-600 focus:ring-teal-500"
                />
              </label>

              <label className="flex items-center justify-between p-4 rounded-2xl border border-midnight-100 hover:bg-midnight-50/50 cursor-pointer">
                <div>
                  <div className="text-sm font-bold text-midnight-950">Report & Document Read-Aloud Assistance</div>
                  <div className="text-xs text-midnight-500">Provide one-click spoken playback for test results and medical summaries</div>
                </div>
                <input
                  type="checkbox"
                  checked={readAloud}
                  onChange={e => setReadAloud(e.target.checked)}
                  className="w-5 h-5 rounded text-teal-600 focus:ring-teal-500"
                />
              </label>
            </div>

            <div className="flex gap-3">
              <Button onClick={() => setStep(2)} variant="outline" className="w-1/3">
                Back
              </Button>
              <Button onClick={handleFinish} variant="primary" className="w-2/3">
                Complete Setup & Go to Home
              </Button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
