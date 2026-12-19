import React, { useEffect, useRef, useState } from 'react';
import { Bell, Calendar, Compass, EyeOff, HeartHandshake, Home, Moon, Plus, Sun, User } from 'lucide-react';
import type { PlatformNotification } from '../lib/types';
import { formatNotificationForDisplay } from '../lib/safeguarding';

export type PatientTab = 'home' | 'find-care' | 'appointments' | 'wellbeing' | 'profile';

interface TopNavProps {
  activeTab: PatientTab;
  onSelectTab: (tab: PatientTab) => void;
  onTalkNow: () => void;
  onQuickHide: () => void;
  darkMode: boolean;
  onToggleDark: () => void;
  notifications: PlatformNotification[];
  discreetNotifications: boolean;
  onMarkAllRead: () => void;
  patientName: string;
}

export const TopNav: React.FC<TopNavProps> = ({
  activeTab,
  onSelectTab,
  onTalkNow,
  onQuickHide,
  darkMode,
  onToggleDark,
  notifications,
  discreetNotifications,
  onMarkAllRead,
  patientName,
}) => {
  const [notifOpen, setNotifOpen] = useState(false);
  const notifRef = useRef<HTMLDivElement | null>(null);
  const unreadCount = notifications.filter((n) => !n.read).length;

  useEffect(() => {
    if (!notifOpen) return;
    const handlePointer = (e: MouseEvent) => {
      if (notifRef.current && !notifRef.current.contains(e.target as Node)) {
        setNotifOpen(false);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setNotifOpen(false);
    };
    document.addEventListener('mousedown', handlePointer);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handlePointer);
      document.removeEventListener('keydown', handleKey);
    };
  }, [notifOpen]);

  const navItems: Array<{ id: PatientTab; label: string }> = [
    { id: 'home', label: 'Home' },
    { id: 'find-care', label: 'Find Care' },
    { id: 'appointments', label: 'Appointments' },
    { id: 'wellbeing', label: 'Wellbeing' },
    { id: 'profile', label: 'Profile' },
  ];

  return (
    <>
      <header className="sticky top-0 z-30 pt-3 px-4 sm:px-6 lg:px-8">
        <div className="max-w-7xl mx-auto rounded-full bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border border-slate-200/80 dark:border-slate-800 shadow-[0_4px_24px_rgba(15,23,42,0.05)] px-3 sm:px-6 py-2.5 flex items-center justify-between gap-2 sm:gap-6">
          {/* Zone 1: Brand Wordmark */}
          <button
            type="button"
            onClick={() => onSelectTab('home')}
            className="flex items-center gap-2 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-[#2B6BF3] rounded-full"
          >
            <svg width="28" height="28" viewBox="0 0 32 32" fill="none" aria-hidden="true">
              <circle cx="16" cy="8" r="4.2" fill="#2B6BF3" />
              <circle cx="23" cy="12" r="4.2" fill="#4F86F7" />
              <circle cx="23" cy="20" r="4.2" fill="#2B6BF3" />
              <circle cx="16" cy="24" r="4.2" fill="#22C59A" />
              <circle cx="9" cy="20" r="4.2" fill="#4F86F7" />
              <circle cx="9" cy="12" r="4.2" fill="#2B6BF3" />
            </svg>
            <span className="text-lg font-bold tracking-tight text-slate-900 dark:text-white">
              Aven
            </span>
          </button>

          {/* Zone 2: Clean Centered Nav Links */}
          <nav
            aria-label="Primary navigation"
            className="hidden md:flex items-center gap-1 bg-slate-100/80 dark:bg-slate-800/70 rounded-full p-1"
          >
            {navItems.map((item) => {
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onSelectTab(item.id)}
                  className={`px-4 py-1.5 rounded-full text-sm font-medium whitespace-nowrap shrink-0 transition-colors ${
                    active
                      ? 'bg-[#2B6BF3] text-white shadow-sm'
                      : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: Utilities + Primary Talk Now Action */}
          <div ref={notifRef} className="flex items-center gap-1 sm:gap-2 shrink-0 relative">
            <button
              type="button"
              onClick={onQuickHide}
              title="Quick Hide screen (Shift + Esc)"
              aria-label="Quick Hide screen for privacy"
              className="min-h-[38px] min-w-[38px] rounded-full flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            >
              <EyeOff className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={onToggleDark}
              aria-label={darkMode ? 'Switch to light theme' : 'Switch to dark theme'}
              className="min-h-[38px] min-w-[38px] rounded-full flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            >
              {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>

            <button
              type="button"
              onClick={() => setNotifOpen((o) => !o)}
              aria-expanded={notifOpen}
              aria-label={`Notifications (${unreadCount} unread)`}
              className="relative min-h-[38px] min-w-[38px] rounded-full flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            >
              <Bell className="w-4 h-4" />
              {unreadCount > 0 && (
                <span className="absolute top-2 right-2 w-2 h-2 rounded-full bg-rose-500" />
              )}
            </button>

            <button
              type="button"
              onClick={() => onSelectTab('profile')}
              aria-label={`Profile settings for ${patientName}`}
              className={`md:hidden min-h-[38px] min-w-[38px] rounded-full flex items-center justify-center transition-colors ${
                activeTab === 'profile'
                  ? 'bg-[#2B6BF3] text-white'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              <User className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={onTalkNow}
              className="hidden sm:inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[#2B6BF3] hover:bg-blue-700 text-white text-xs font-semibold shadow-sm transition-colors whitespace-nowrap shrink-0"
            >
              Talk to Someone
            </button>

            {notifOpen && (
              <div className="absolute right-0 top-14 w-80 max-w-[90vw] rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xl p-4 z-50">
                <div className="flex items-center justify-between mb-3">
                  <span className="text-sm font-bold text-slate-900 dark:text-white">
                    Updates {discreetNotifications ? '(Discreet)' : ''}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      onMarkAllRead();
                      setNotifOpen(false);
                    }}
                    className="text-xs font-medium text-[#2B6BF3] hover:underline"
                  >
                    Mark all read
                  </button>
                </div>
                <div className="space-y-2 max-h-64 overflow-y-auto">
                  {notifications.length === 0 ? (
                    <p className="text-xs text-slate-500 py-4 text-center">No recent updates.</p>
                  ) : (
                    notifications.slice(0, 5).map((n) => {
                      const copy = formatNotificationForDisplay(n, discreetNotifications);
                      return (
                        <div
                          key={n.id}
                          className={`p-3 rounded-xl text-xs border ${
                            n.read
                              ? 'bg-slate-50 dark:bg-slate-800/50 border-slate-100 dark:border-slate-800'
                              : 'bg-blue-50/70 dark:bg-blue-950/30 border-blue-200/70 dark:border-blue-800/50'
                          }`}
                        >
                          <p className="font-semibold text-slate-900 dark:text-white">{copy.title}</p>
                          <p className="text-slate-600 dark:text-slate-400 mt-0.5">{copy.body}</p>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      </header>

      {/* Mobile Bottom Tab Bar with safe-area padding */}
      <nav
        aria-label="Mobile navigation"
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-t border-slate-200 dark:border-slate-800 px-2 pt-1 pb-1 safe-pb min-h-[64px] grid grid-cols-5 items-center"
      >
        <button
          type="button"
          onClick={() => onSelectTab('home')}
          className={`flex flex-col items-center justify-center min-h-[44px] ${
            activeTab === 'home' ? 'text-[#2B6BF3]' : 'text-slate-500 dark:text-slate-400'
          }`}
        >
          <Home className="w-5 h-5" />
          <span className="text-[10px] font-medium mt-0.5">Home</span>
        </button>

        <button
          type="button"
          onClick={() => onSelectTab('find-care')}
          className={`flex flex-col items-center justify-center min-h-[44px] ${
            activeTab === 'find-care' ? 'text-[#2B6BF3]' : 'text-slate-500 dark:text-slate-400'
          }`}
        >
          <Compass className="w-5 h-5" />
          <span className="text-[10px] font-medium mt-0.5">Find Care</span>
        </button>

        <button
          type="button"
          onClick={onTalkNow}
          aria-label="Talk to a professional now"
          className="flex flex-col items-center justify-center"
        >
          <span className="w-11 h-11 rounded-full bg-[#2B6BF3] text-white flex items-center justify-center shadow-md">
            <Plus className="w-5 h-5" />
          </span>
        </button>

        <button
          type="button"
          onClick={() => onSelectTab('appointments')}
          className={`flex flex-col items-center justify-center min-h-[44px] ${
            activeTab === 'appointments' ? 'text-[#2B6BF3]' : 'text-slate-500 dark:text-slate-400'
          }`}
        >
          <Calendar className="w-5 h-5" />
          <span className="text-[10px] font-medium mt-0.5">Schedule</span>
        </button>

        <button
          type="button"
          onClick={() => onSelectTab('wellbeing')}
          className={`flex flex-col items-center justify-center min-h-[44px] ${
            activeTab === 'wellbeing' ? 'text-[#2B6BF3]' : 'text-slate-500 dark:text-slate-400'
          }`}
        >
          <HeartHandshake className="w-5 h-5" />
          <span className="text-[10px] font-medium mt-0.5">Wellbeing</span>
        </button>
      </nav>
    </>
  );
};
