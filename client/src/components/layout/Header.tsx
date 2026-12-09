import React, { useState, useEffect, useRef, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Bell,
  LogOut,
  ArrowLeftRight,
  Volume2,
  VolumeX,
  CheckCheck,
  Calendar,
  FileCheck2,
  Pill,
  Stethoscope,
  Info,
  AlertCircle,
  Loader2,
  RefreshCw,
  PhoneCall,
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useAccessibility } from '../../contexts/AccessibilityContext';
import { api } from '../../services/api';
import { launchPhoneDialer } from '../../services/platformActions';
import { Logo } from '../Logo';

interface NotificationItem {
  id: string;
  userId: string;
  type: string;
  title: string;
  message: string;
  isRead: boolean;
  relatedId?: string;
  createdAt: string;
}

function formatTimeAgo(dateStr: string): string {
  const normalized = dateStr.includes('T') ? dateStr : dateStr.replace(' ', 'T') + 'Z';
  const parsed = new Date(normalized);
  if (isNaN(parsed.getTime())) return dateStr;
  const diffSec = Math.max(0, Math.floor((Date.now() - parsed.getTime()) / 1000));
  if (diffSec < 60) return 'Just now';
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
  return `${Math.floor(diffSec / 86400)}d ago`;
}

function getNotificationIcon(type: string) {
  switch (type) {
    case 'appointment_reminder':
    case 'appointment_confirmed':
    case 'appointment_cancelled':
      return <Calendar className="w-4 h-4 text-[#1976D2]" />;
    case 'report_uploaded':
    case 'report_ready':
      return <FileCheck2 className="w-4 h-4 text-[#00796B]" />;
    case 'medication_reminder':
      return <Pill className="w-4 h-4 text-amber-600" />;
    case 'patient_update':
    case 'consultation_update':
      return <Stethoscope className="w-4 h-4 text-teal-600" />;
    default:
      return <Info className="w-4 h-4 text-[#1976D2]" />;
  }
}

export const Header: React.FC = () => {
  const { user, logout, switchRole } = useAuth();
  const { preferences, updatePreferences } = useAccessibility();
  const navigate = useNavigate();

  const [unreadCount, setUnreadCount] = useState(0);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [showNotifications, setShowNotifications] = useState(false);
  const [isLoadingNotifs, setIsLoadingNotifs] = useState(false);
  const [notifError, setNotifError] = useState('');
  const [isMarkingAll, setIsMarkingAll] = useState(false);

  const [showMenu, setShowMenu] = useState(false);
  const notifContainerRef = useRef<HTMLDivElement>(null);
  const menuContainerRef = useRef<HTMLDivElement>(null);
  const showNotificationsRef = useRef(showNotifications);

  useEffect(() => {
    showNotificationsRef.current = showNotifications;
  }, [showNotifications]);

  const fetchUnreadCount = useCallback(async () => {
    if (!user) return;
    try {
      const res = await api.getUnreadNotificationCount();
      if (res.success && res.data) {
        setUnreadCount(Number(res.data.unreadCount) || 0);
      }
    } catch {
      // Non-fatal
    }
  }, [user]);

  const fetchNotifications = useCallback(async () => {
    if (!user) return;
    setIsLoadingNotifs(true);
    setNotifError('');
    try {
      const res = await api.getNotifications();
      if (res.success && Array.isArray(res.data)) {
        setNotifications(res.data);
        setUnreadCount(res.data.filter((n: NotificationItem) => !n.isRead).length);
      } else {
        setNotifError('Unable to load notifications.');
      }
    } catch (err: any) {
      setNotifError(err?.message || 'Failed to fetch notifications.');
    } finally {
      setIsLoadingNotifs(false);
    }
  }, [user]);

  useEffect(() => {
    if (!user) {
      setNotifications([]);
      setUnreadCount(0);
      return;
    }

    const handleRefreshEvent = () => {
      if (showNotificationsRef.current) {
        fetchNotifications();
      } else {
        fetchUnreadCount();
      }
    };
    window.addEventListener('medimate:notifications-refresh', handleRefreshEvent);

    return () => {
      window.removeEventListener('medimate:notifications-refresh', handleRefreshEvent);
    };
  }, [user, fetchUnreadCount, fetchNotifications]);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (notifContainerRef.current && !notifContainerRef.current.contains(event.target as Node)) {
        setShowNotifications(false);
      }
      if (menuContainerRef.current && !menuContainerRef.current.contains(event.target as Node)) {
        setShowMenu(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setShowNotifications(false);
        setShowMenu(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, []);

  const handleToggleNotifications = () => {
    const next = !showNotifications;
    setShowNotifications(next);
    setShowMenu(false);
    if (next) {
      fetchNotifications();
    }
  };

  const handleNotificationClick = async (notif: NotificationItem) => {
    if (!notif.isRead) {
      setNotifications(prev => prev.map(n => (n.id === notif.id ? { ...n, isRead: true } : n)));
      setUnreadCount(prev => Math.max(0, prev - 1));
      try {
        await api.markNotificationRead(notif.id);
      } catch {
        // Re-sync if backend call fails
        fetchNotifications();
      }
    }

    setShowNotifications(false);
    if (notif.type === 'report_uploaded' || notif.type === 'report_ready') {
      if (user?.activeRole === 'patient') navigate('/patient/reports');
    } else if (notif.type.startsWith('appointment_')) {
      if (user?.activeRole === 'patient') navigate('/patient/appointments');
      else if (user?.activeRole === 'doctor') navigate('/doctor/dashboard');
    } else if (notif.type === 'medication_reminder') {
      if (user?.activeRole === 'patient') navigate('/patient/medications');
    } else if (notif.type === 'patient_update') {
      if (user?.activeRole === 'doctor') navigate('/doctor/consultations');
    }
  };

  const handleMarkAllRead = async () => {
    if (isMarkingAll || unreadCount === 0) return;
    setIsMarkingAll(true);
    try {
      await api.markAllNotificationsRead();
      setNotifications(prev => prev.map(n => ({ ...n, isRead: true })));
      setUnreadCount(0);
    } catch (err: any) {
      setNotifError(err?.message || 'Could not mark all notifications as read.');
    } finally {
      setIsMarkingAll(false);
    }
  };

  const handleRoleSwitch = async (role: 'patient' | 'guardian' | 'doctor') => {
    setShowMenu(false);
    await switchRole(role);
    if (role === 'patient') navigate('/patient/dashboard');
    else if (role === 'guardian') navigate('/guardian/dashboard');
    else if (role === 'doctor') navigate('/doctor/dashboard');
  };

  return (
    <header className="sticky top-0 z-30 flex items-center justify-between h-16 px-4 md:px-8 bg-white/95 backdrop-blur-md border-b border-[#D7EBFB]/80 shadow-[0_2px_12px_rgba(25,118,210,0.04)]">
      <div className="flex items-center gap-3">
        <Logo size="sm" showTagline={false} />
        {user?.activeRole && (
          <span
            className={`hidden sm:inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold uppercase tracking-wider border shadow-xs ${
              user.activeRole === 'doctor'
                ? 'bg-[#EDF6FD] text-[#0D47A1] border-[#B4DAF7]'
                : user.activeRole === 'guardian'
                ? 'bg-[#EDF1F7] text-[#1E2B3B] border-[#D7EBFB]'
                : 'bg-[#E0F2F1] text-[#00796B] border-[#B2DFDB]'
            }`}
          >
            <span
              className={`w-1.5 h-1.5 rounded-full ${
                user.activeRole === 'doctor'
                  ? 'bg-[#1976D2]'
                  : user.activeRole === 'guardian'
                  ? 'bg-[#26364A]'
                  : 'bg-[#26A69A]'
              }`}
            ></span>
            {user.activeRole} Portal
          </span>
        )}
      </div>

      <div className="flex items-center gap-3">
        {/* Real 112 Emergency Dialer */}
        <a
          href="tel:112"
          onClick={() => launchPhoneDialer('112')}
          title="Call Emergency Helpline 112"
          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-black shadow-xs transition-colors"
        >
          <PhoneCall className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">SOS 112</span>
        </a>

        {/* Read-Aloud / Voice Assistance Quick Toggle */}
        <button
          onClick={() => updatePreferences({ enableReadAloud: !preferences.enableReadAloud })}
          title={preferences.enableReadAloud ? 'Voice assistance enabled' : 'Voice assistance disabled'}
          className={`p-2 rounded-xl border transition-all ${
            preferences.enableReadAloud
              ? 'bg-[#E0F2F1] border-[#80CBC4] text-[#00796B] shadow-xs'
              : 'border-[#D7EBFB] text-[#546E7A] hover:bg-ocean-50/50'
          }`}
        >
          {preferences.enableReadAloud ? <Volume2 className="w-5 h-5" /> : <VolumeX className="w-5 h-5" />}
        </button>

        {/* Functional Notification Bell & Dropdown Panel */}
        <div className="relative" ref={notifContainerRef}>
          <button
            type="button"
            onClick={handleToggleNotifications}
            aria-label="Open notifications"
            aria-expanded={showNotifications}
            className={`relative p-2 text-[#26364A] rounded-xl border transition-colors shadow-2xs ${
              showNotifications
                ? 'bg-[#EDF6FD] border-[#1976D2]'
                : 'border-[#D7EBFB] hover:bg-ocean-50/50'
            }`}
          >
            <Bell className="w-5 h-5 text-[#1976D2]" />
            {unreadCount > 0 && (
              <span className="absolute -top-1.5 -right-1.5 flex items-center justify-center min-w-[18px] h-[18px] px-1 text-[10px] font-bold text-white bg-rose-500 rounded-full border-2 border-white shadow-xs">
                {unreadCount > 99 ? '99+' : unreadCount}
              </span>
            )}
          </button>

          {showNotifications && (
            <div className="fixed sm:absolute right-3 sm:right-0 top-16 sm:top-auto sm:mt-2 w-[calc(100vw-1.5rem)] sm:w-96 max-h-[75vh] bg-white rounded-2xl shadow-2xl border border-[#D7EBFB] flex flex-col z-50 overflow-hidden animate-slide-up">
              <div className="px-4 py-3 bg-gradient-to-r from-[#F4F9FD] to-white border-b border-[#D7EBFB] flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Bell className="w-4 h-4 text-[#1976D2]" />
                  <h3 className="text-sm font-black text-[#26364A]">Notifications</h3>
                  {unreadCount > 0 && (
                    <span className="px-2 py-0.5 rounded-full bg-rose-100 text-rose-700 text-[10px] font-bold">
                      {unreadCount} unread
                    </span>
                  )}
                </div>

                {unreadCount > 0 && (
                  <button
                    type="button"
                    onClick={handleMarkAllRead}
                    disabled={isMarkingAll}
                    className="inline-flex items-center gap-1 text-[11px] font-bold text-[#1976D2] hover:text-[#0D47A1] disabled:opacity-50"
                  >
                    <CheckCheck className="w-3.5 h-3.5" />
                    {isMarkingAll ? 'Updating...' : 'Mark all read'}
                  </button>
                )}
              </div>

              <div className="flex-1 overflow-y-auto divide-y divide-[#EDF6FD]">
                {isLoadingNotifs ? (
                  <div className="py-10 flex flex-col items-center justify-center text-xs text-[#546E7A] gap-2">
                    <Loader2 className="w-5 h-5 text-[#1976D2] animate-spin" />
                    <span>Loading notifications...</span>
                  </div>
                ) : notifError ? (
                  <div className="p-5 text-center space-y-2">
                    <AlertCircle className="w-6 h-6 text-rose-500 mx-auto" />
                    <p className="text-xs font-semibold text-rose-700">{notifError}</p>
                    <button
                      type="button"
                      onClick={fetchNotifications}
                      className="inline-flex items-center gap-1 px-3 py-1 rounded-xl bg-[#EDF6FD] text-[#1976D2] text-xs font-bold hover:bg-[#D7EBFB]"
                    >
                      <RefreshCw className="w-3 h-3" /> Retry
                    </button>
                  </div>
                ) : notifications.length === 0 ? (
                  <div className="py-10 px-6 text-center space-y-2">
                    <div className="w-10 h-10 rounded-full bg-[#EDF6FD] text-[#1976D2] flex items-center justify-center mx-auto">
                      <Bell className="w-5 h-5" />
                    </div>
                    <p className="text-xs font-bold text-[#26364A]">No notifications yet</p>
                    <p className="text-[11px] text-[#546E7A]">
                      Appointment updates, completed report analyses, and reminders will appear here.
                    </p>
                  </div>
                ) : (
                  notifications.map(notif => (
                    <button
                      key={notif.id}
                      type="button"
                      onClick={() => handleNotificationClick(notif)}
                      className={`w-full text-left px-4 py-3 flex items-start gap-3 transition-colors hover:bg-[#F4F9FD] ${
                        !notif.isRead ? 'bg-[#EDF6FD]/60' : 'bg-white'
                      }`}
                    >
                      <div className="mt-0.5 p-2 rounded-xl bg-white border border-[#D7EBFB] shadow-2xs shrink-0">
                        {getNotificationIcon(notif.type)}
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between gap-2">
                          <span className={`text-xs truncate ${!notif.isRead ? 'font-black text-[#26364A]' : 'font-semibold text-[#546E7A]'}`}>
                            {notif.title}
                          </span>
                          <span className="text-[10px] text-[#546E7A] shrink-0">
                            {formatTimeAgo(notif.createdAt)}
                          </span>
                        </div>
                        <p className="text-[11px] text-[#546E7A] mt-0.5 leading-snug line-clamp-2">
                          {notif.message}
                        </p>
                      </div>
                      {!notif.isRead && (
                        <span className="w-2 h-2 rounded-full bg-[#1976D2] mt-2 shrink-0" title="Unread" />
                      )}
                    </button>
                  ))
                )}
              </div>
            </div>
          )}
        </div>

        {/* User Menu */}
        <div className="relative" ref={menuContainerRef}>
          <button
            onClick={() => {
              setShowMenu(!showMenu);
              setShowNotifications(false);
            }}
            className="flex items-center gap-2 p-1.5 rounded-2xl border border-[#D7EBFB] hover:bg-ocean-50/50 transition-all shadow-2xs bg-white"
          >
            <div className="flex items-center justify-center w-8 h-8 rounded-xl bg-gradient-to-tr from-[#1976D2] to-[#26A69A] text-white font-bold text-xs shadow-xs">
              {user?.fullName?.charAt(0) || 'U'}
            </div>
            <span className="hidden md:inline-block text-xs font-bold text-[#26364A] pr-1">
              {user?.fullName || 'Account'}
            </span>
          </button>

          {showMenu && (
            <div className="absolute right-0 mt-2 w-56 bg-white rounded-2xl shadow-xl border border-midnight-100 py-2 z-50 animate-slide-up">
              <div className="px-4 py-2 border-b border-midnight-100">
                <div className="text-sm font-bold text-midnight-950 truncate">{user?.fullName}</div>
                <div className="text-xs text-midnight-400 truncate">{user?.email}</div>
              </div>

              <div className="py-1">
                <div className="px-4 py-1 text-[11px] font-semibold text-midnight-400 uppercase tracking-wider">
                  Switch Portal
                </div>
                <button
                  onClick={() => handleRoleSwitch('patient')}
                  className="w-full flex items-center gap-2 px-4 py-2 text-xs font-medium text-midnight-800 hover:bg-ocean-50 text-left"
                >
                  <ArrowLeftRight className="w-3.5 h-3.5 text-teal-600" />
                  Patient Portal
                </button>
                <button
                  onClick={() => handleRoleSwitch('guardian')}
                  className="w-full flex items-center gap-2 px-4 py-2 text-xs font-medium text-midnight-800 hover:bg-ocean-50 text-left"
                >
                  <ArrowLeftRight className="w-3.5 h-3.5 text-ocean-600" />
                  Guardian Portal
                </button>
                {user?.roles?.includes('doctor') && (
                  <button
                    onClick={() => handleRoleSwitch('doctor')}
                    className="w-full flex items-center gap-2 px-4 py-2 text-xs font-medium text-midnight-800 hover:bg-ocean-50 text-left"
                  >
                    <ArrowLeftRight className="w-3.5 h-3.5 text-midnight-800" />
                    Doctor Portal
                  </button>
                )}
              </div>

              <div className="pt-1 border-t border-midnight-100">
                <button
                  onClick={() => {
                    setShowMenu(false);
                    logout();
                    navigate('/');
                  }}
                  className="w-full flex items-center gap-2 px-4 py-2 text-xs font-medium text-red-600 hover:bg-red-50 text-left"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  Sign Out
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </header>
  );
};
