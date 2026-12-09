import React from 'react';
import { NavLink } from 'react-router-dom';
import {
  LayoutDashboard,
  FileCheck2,
  Pill,
  Calendar,
  UserCircle,
  Users,
  Activity,
  Stethoscope,
  Sparkles,
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';

export const BottomNav: React.FC = () => {
  const { user } = useAuth();
  const role = user?.activeRole || 'patient';

  const patientNav = [
    { label: 'Home', path: '/patient/dashboard', icon: LayoutDashboard },
    { label: 'Reports', path: '/patient/reports', icon: FileCheck2 },
    { label: 'Meds', path: '/patient/medications', icon: Pill },
    { label: 'Appts', path: '/patient/appointments', icon: Calendar },
    { label: 'Sakhi', path: '/patient/sakhi', icon: Sparkles },
  ];

  const guardianNav = [
    { label: 'Home', path: '/guardian/dashboard', icon: LayoutDashboard },
    { label: 'Patients', path: '/guardian/patients', icon: Users },
    { label: 'Care', path: '/guardian/care', icon: Activity },
    { label: 'Sakhi', path: '/sakhi', icon: Sparkles },
    { label: 'Profile', path: '/guardian/profile', icon: UserCircle },
  ];

  const doctorNav = [
    { label: 'Home', path: '/doctor/dashboard', icon: LayoutDashboard },
    { label: 'Patients', path: '/doctor/patients', icon: Users },
    { label: 'Consults', path: '/doctor/consultations', icon: Stethoscope },
    { label: 'Sakhi', path: '/sakhi', icon: Sparkles },
    { label: 'Profile', path: '/doctor/profile', icon: UserCircle },
  ];

  const currentNav = role === 'doctor' ? doctorNav : role === 'guardian' ? guardianNav : patientNav;

  return (
    <nav className="lg:hidden fixed bottom-0 left-0 right-0 h-16 bg-white/95 backdrop-blur-md border-t border-[#D7EBFB] flex items-center justify-around z-30 px-2 shadow-[0_-4px_20px_rgba(25,118,210,0.06)]">
      {currentNav.map(item => {
        const Icon = item.icon;
        return (
          <NavLink
            key={item.path}
            to={item.path}
            className={({ isActive }) =>
              `flex flex-col items-center justify-center w-14 py-1.5 gap-1 text-[11px] font-semibold transition-all duration-200 rounded-xl ${
                isActive
                  ? 'text-[#1976D2] bg-[#E3F2FD] shadow-xs'
                  : 'text-[#5B708B] hover:text-[#26364A] hover:bg-[#F4F9FD]'
              }`
            }
          >
            <Icon className="w-5 h-5 stroke-[2.2]" />
            <span>{item.label}</span>
          </NavLink>
        );
      })}
    </nav>
  );
};

