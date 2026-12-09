import React from 'react';
import { NavLink } from 'react-router-dom';
import {
  LayoutDashboard,
  UserCircle,
  FileText,
  FileCheck2,
  Pill,
  Calendar,
  Stethoscope,
  Apple,
  ShieldCheck,
  Users,
  Activity,
  Sparkles,
  MapPin,
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { launchPhoneDialer } from '../../services/platformActions';

export const Sidebar: React.FC = () => {
  const { user } = useAuth();
  const role = user?.activeRole || 'patient';

  const patientNav = [
    { label: 'Home', path: '/patient/dashboard', icon: LayoutDashboard },
    { label: 'My Profile', path: '/patient/profile', icon: UserCircle },
    { label: 'Documents', path: '/patient/documents', icon: FileText },
    { label: 'Medical Reports', path: '/patient/reports', icon: FileCheck2 },
    { label: 'Medicines', path: '/patient/medications', icon: Pill },
    { label: 'Appointments', path: '/patient/appointments', icon: Calendar },
    { label: 'Consult a Doctor', path: '/patient/consult', icon: Stethoscope },
    { label: 'Nearby Clinics Map', path: '/patient/clinic-map', icon: MapPin },
    { label: 'Diet & Nutrition', path: '/patient/diet', icon: Apple },
    { label: 'My Guardians', path: '/patient/guardians', icon: ShieldCheck },
    { label: 'Sakhi AI Assistant', path: '/patient/sakhi', icon: Sparkles },
  ];

  const guardianNav = [
    { label: 'Home', path: '/guardian/dashboard', icon: LayoutDashboard },
    { label: 'Patient Records', path: '/guardian/patients', icon: Users },
    { label: 'Care Coordination', path: '/guardian/care', icon: Activity },
    { label: 'My Profile', path: '/guardian/profile', icon: UserCircle },
    { label: 'Sakhi AI Assistant', path: '/sakhi', icon: Sparkles },
  ];

  const doctorNav = [
    { label: 'Home', path: '/doctor/dashboard', icon: LayoutDashboard },
    { label: 'Patient Records', path: '/doctor/patients', icon: Users },
    { label: 'Consultations', path: '/doctor/consultations', icon: Stethoscope },
    { label: 'Doctor Profile', path: '/doctor/profile', icon: UserCircle },
    { label: 'Sakhi AI Assistant', path: '/sakhi', icon: Sparkles },
  ];

  const currentNav = role === 'doctor' ? doctorNav : role === 'guardian' ? guardianNav : patientNav;

  return (
    <aside className="hidden lg:flex flex-col w-64 bg-white/95 backdrop-blur-md border-r border-[#D7EBFB]/80 min-h-[calc(100vh-4rem)] p-4 shadow-[2px_0_12px_rgba(25,118,210,0.03)]">
      <div className="flex-1 space-y-1.5">
        {currentNav.map(item => {
          const Icon = item.icon;
          return (
            <NavLink
              key={item.path}
              to={item.path}
              className={({ isActive }) =>
                `flex items-center gap-3 px-3.5 py-3 rounded-2xl text-sm font-bold transition-all duration-200 ${
                  isActive
                    ? 'bg-gradient-to-r from-[#E0F2F1] to-[#EDF6FD] text-[#0D47A1] border-l-4 border-l-[#26A69A] border-y border-r border-[#B2DFDB]/60 shadow-[0_2px_8px_rgba(38,166,154,0.12)]'
                    : 'text-[#26364A] hover:bg-ocean-50/60 hover:text-[#1976D2]'
                }`
              }
            >
              {({ isActive }) => (
                <>
                  <div className={`p-1.5 rounded-xl transition-colors ${
                    isActive ? 'bg-white shadow-2xs text-[#26A69A]' : 'text-[#1976D2]'
                  }`}>
                    <Icon className="w-4 h-4 shrink-0" />
                  </div>
                  <span>{item.label}</span>
                </>
              )}
            </NavLink>
          );
        })}
      </div>

      <div className="pt-4 border-t border-[#D7EBFB]/70 space-y-3">
        <div className="rounded-2xl bg-gradient-to-br from-[#EDF6FD] to-[#E0F2F1] p-3.5 text-center border border-[#B2DFDB]/50 shadow-2xs">
          <div className="flex items-center justify-center gap-1.5 text-xs font-bold text-[#0D47A1]">
            <span className="w-2 h-2 rounded-full bg-[#26A69A] animate-pulse"></span>
            MediMate 24/7 Clinical Care
          </div>
          <a
            href="tel:112"
            onClick={() => launchPhoneDialer('112')}
            className="mt-1.5 w-full py-1.5 px-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-[11px] font-bold flex items-center justify-center gap-1.5 shadow-xs transition-colors"
          >
            <span>🚨 Emergency: Call 112</span>
          </a>
        </div>
      </div>
    </aside>
  );
};

