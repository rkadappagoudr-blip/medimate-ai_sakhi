import React from 'react';
import { useNavigate } from 'react-router-dom';
import { Heart, Shield, Stethoscope, ArrowRight } from 'lucide-react';
import { Logo } from '../../components/Logo';

export const RoleSelection: React.FC = () => {
  const navigate = useNavigate();

  const roles = [
    {
      id: 'patient',
      title: 'I am a Patient',
      tagline: 'Manage your health, organize medications & consult doctors',
      description: 'Access your medical records, get report summaries, view today’s doses, and chat with Sakhi AI.',
      icon: Heart,
      accentColor: 'from-teal-500 to-teal-700',
      badgeBg: 'bg-teal-50 text-teal-700 border-teal-200',
      features: ['Personalized Dashboard', 'Medication Reminders', 'Voice & Text Sakhi AI'],
    },
    {
      id: 'guardian',
      title: 'I am a Guardian',
      tagline: 'Care for family members and coordinate healthcare',
      description: 'Manage appointments on behalf of loved ones, check medication schedules, and review shared lab reports.',
      icon: Shield,
      accentColor: 'from-ocean-500 to-ocean-700',
      badgeBg: 'bg-ocean-50 text-ocean-700 border-ocean-200',
      features: ['Multi-Patient Oversight', 'Appointment Booking', 'Shared Medical Updates'],
    },
    {
      id: 'doctor',
      title: 'I am a Doctor',
      tagline: 'Manage appointments, consultations & clinical records',
      description: 'Provide verified clinical care, manage your consultation slots, view patient medical history, and issue digital prescriptions.',
      icon: Stethoscope,
      accentColor: 'from-midnight-700 to-midnight-950',
      badgeBg: 'bg-midnight-50 text-midnight-800 border-midnight-200',
      features: ['Schedule Management', 'Patient History Review', 'Digital Prescriptions'],
    },
  ];

  return (
    <div className="min-h-screen bg-transparent flex flex-col justify-between p-4 md:p-8 text-[#26364A] relative">
      {/* Header */}
      <div className="max-w-6xl mx-auto w-full flex items-center justify-between py-2">
        <Logo size="md" showTagline={true} />
        <div className="flex items-center gap-3">
          <div className="hidden sm:flex items-center gap-2 px-3 py-1 rounded-full bg-[#E8F5E9] text-[#2E7D32] border border-[#C8E6C9] text-xs font-bold">
            <span className="w-2 h-2 rounded-full bg-[#2E7D32] animate-pulse"></span>
            Verified Medical Platform
          </div>
          <button
            onClick={() => navigate('/login?role=patient')}
            className="text-xs md:text-sm font-bold text-[#1976D2] hover:text-[#0D47A1] px-4 py-2 rounded-2xl bg-white border border-[#D7EBFB] hover:bg-ocean-50/50 shadow-2xs transition-all"
          >
            Sign In ➜
          </button>
        </div>
      </div>

      {/* Main Hero and Cards */}
      <div className="max-w-5xl mx-auto w-full my-auto py-10 text-center">
        <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-[#E0F2F1] border border-[#B2DFDB] text-[#00796B] text-xs font-bold mb-6 shadow-2xs animate-fade-in">
          <span className="w-2 h-2 rounded-full bg-[#26A69A] animate-ping" />
          MediMate AI Healthcare Platform • Multilingual & Accessible
        </div>

        <h1 className="text-3xl md:text-5xl lg:text-6xl font-black text-[#26364A] tracking-tight max-w-4xl mx-auto leading-tight font-display">
          Next-Generation Healthcare, Powered by{' '}
          <span className="bg-gradient-to-r from-[#1976D2] via-[#1565C0] to-[#26A69A] bg-clip-text text-transparent">
            Clinical AI
          </span>
          .
        </h1>
        <p className="mt-4 text-base md:text-lg text-[#546E7A] max-w-2xl mx-auto font-medium">
          Choose your authorized role below to access your tailored clinical management portal.
        </p>

        {/* 3 Role Selection Cards */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mt-12 text-left">
          {roles.map(role => {
            const Icon = role.icon;
            return (
              <div
                key={role.id}
                onClick={() => navigate(`/login?role=${role.id}`)}
                className="group relative bg-white rounded-3xl border border-[#D7EBFB] p-7 shadow-[0_4px_24px_-4px_rgba(25,118,210,0.06),0_2px_8px_-1px_rgba(0,0,0,0.03)] hover:shadow-[0_16px_36px_-6px_rgba(25,118,210,0.15)] hover:border-[#83C2F1] hover:-translate-y-1 transition-all duration-300 cursor-pointer flex flex-col justify-between"
              >
                <div>
                  <div className={`w-14 h-14 rounded-2xl bg-gradient-to-tr ${role.accentColor} text-white flex items-center justify-center shadow-[0_4px_16px_rgba(25,118,210,0.25)] group-hover:scale-105 transition-transform border border-white/30`}>
                    <Icon className="w-7 h-7" />
                  </div>

                  <h3 className="mt-6 text-xl font-black text-[#26364A]">{role.title}</h3>
                  <p className="mt-1 text-xs font-bold text-[#26A69A]">{role.tagline}</p>
                  <p className="mt-3 text-xs text-[#546E7A] leading-relaxed font-medium">{role.description}</p>

                  <ul className="mt-6 space-y-2.5 border-t border-[#EDF6FD] pt-4">
                    {role.features.map((feat, idx) => (
                      <li key={idx} className="flex items-center gap-2 text-xs font-semibold text-[#26364A]">
                        <span className="w-1.5 h-1.5 rounded-full bg-[#26A69A]" />
                        {feat}
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="mt-8 pt-4 flex items-center justify-between text-sm font-bold text-[#1976D2] group-hover:text-[#26A69A] transition-colors border-t border-[#EDF6FD]">
                  <span>Enter Portal</span>
                  <ArrowRight className="w-4 h-4 transform group-hover:translate-x-1.5 transition-transform" />
                </div>
              </div>
            );
          })}
        </div>

        {/* Clinical Trust Badges */}
        <div className="mt-12 flex flex-wrap items-center justify-center gap-6 text-xs text-[#546E7A] font-semibold">
          <div className="flex items-center gap-2 bg-white/80 px-3.5 py-1.5 rounded-full border border-[#D7EBFB] shadow-2xs">
            <span className="text-[#2E7D32]">✔</span> 256-Bit Encrypted Health Records
          </div>
          <div className="flex items-center gap-2 bg-white/80 px-3.5 py-1.5 rounded-full border border-[#D7EBFB] shadow-2xs">
            <span className="text-[#1976D2]">✔</span> Verified Hospital & Doctor Network
          </div>
          <div className="flex items-center gap-2 bg-white/80 px-3.5 py-1.5 rounded-full border border-[#D7EBFB] shadow-2xs">
            <span className="text-[#26A69A]">✔</span> Sakhi Multilingual Voice AI
          </div>
        </div>
      </div>

      {/* Footer */}
      <div className="max-w-6xl mx-auto w-full text-center py-4 border-t border-[#D7EBFB] text-xs text-[#546E7A]">
        MediMate AI © 2026 • Your Health. Our Priority. All medical information is confidential and securely encrypted.
      </div>
    </div>
  );
};

