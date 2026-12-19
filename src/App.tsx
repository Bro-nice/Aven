import { useCallback, useEffect, useRef, useState } from 'react';
import { AlertCircle, CheckCircle2, X } from 'lucide-react';
import { AiAssistantDrawer } from './components/AiAssistantDrawer';
import { AppointmentsView } from './components/AppointmentsView';
import { ClinicianPortalView } from './components/ClinicianPortalView';
import { ConsultationRoomModal } from './components/ConsultationRoomModal';
import { CrisisBannerModal } from './components/CrisisBannerModal';
import { FindCareView } from './components/FindCareView';
import { HomeView } from './components/HomeView';
import { OnboardingModal } from './components/OnboardingModal';
import { ProfileView } from './components/ProfileView';
import { QuickHideScreen } from './components/QuickHideScreen';
import { TopNav, type PatientTab } from './components/TopNav';
import { WellbeingView } from './components/WellbeingView';
import type { SafeguardingPolicy } from './lib/safeguarding';
import type {
  Appointment,
  AuditLogEntry,
  CarePlan,
  Clinician,
  ClinicLocation,
  ConsultationMode,
  DayScoreResult,
  JournalEntry,
  PatientProfile,
  PlatformNotification,
  WellbeingModule,
} from './lib/types';

interface BootstrapPayload {
  patient: PatientProfile;
  safeguarding: SafeguardingPolicy;
  clinicians: Clinician[];
  clinics: ClinicLocation[];
  appointments: Appointment[];
  journalEntries: JournalEntry[];
  carePlan: CarePlan | null;
  wellbeingModules: WellbeingModule[];
  notifications: PlatformNotification[];
  savedResourceIds: string[];
  savedClinicianIds: string[];
  auditLogs: AuditLogEntry[];
}

interface ToastState {
  type: 'error' | 'success';
  message: string;
}

export default function App() {
  // Opaque Bearer token kept strictly in JS memory (never localStorage/sessionStorage)
  const patientTokenRef = useRef<string | null>(null);

  const [data, setData] = useState<BootstrapPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [bootError, setBootError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<PatientTab>('home');
  const [portalMode, setPortalMode] = useState<'patient' | 'clinician'>('patient');
  const [quickHidden, setQuickHidden] = useState(false);

  const [darkMode, setDarkMode] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem('aven-theme') === 'dark';
    } catch {
      return false;
    }
  });

  const [onboardingOpen, setOnboardingOpen] = useState(false);
  const [findCareAvailableNow, setFindCareAvailableNow] = useState(false);
  const [findCareConcern, setFindCareConcern] = useState('');
  const [findCareClinicianId, setFindCareClinicianId] = useState<string | null>(null);
  const [wellbeingInitialTab, setWellbeingInitialTab] = useState<'checkin' | 'journey' | 'lessons'>('checkin');
  const [selectedWellbeingModuleId, setSelectedWellbeingModuleId] = useState<string | null>(null);

  const [crisisModalOpen, setCrisisModalOpen] = useState(false);
  const [crisisReason, setCrisisReason] = useState<string | undefined>(undefined);
  const [assistantOpen, setAssistantOpen] = useState(false);
  const [activeConsultation, setActiveConsultation] = useState<Appointment | null>(null);
  const [toast, setToast] = useState<ToastState | null>(null);

  const showToast = useCallback((type: ToastState['type'], message: string) => {
    setToast({ type, message });
    window.setTimeout(() => {
      setToast((curr) => (curr?.message === message ? null : curr));
    }, 4500);
  }, []);

  const ensurePatientToken = useCallback(async (): Promise<string> => {
    if (patientTokenRef.current) return patientTokenRef.current;
    const resp = await fetch('/api/auth/demo', { method: 'POST' });
    if (!resp.ok) {
      throw new Error('Could not start a private session.');
    }
    const json = (await resp.json()) as { token: string };
    patientTokenRef.current = json.token;
    return json.token;
  }, []);

  const authedFetch = useCallback(
    async (input: RequestInfo | URL, init: RequestInit = {}) => {
      const token = await ensurePatientToken();
      const headers = new Headers(init.headers);
      headers.set('Authorization', `Bearer ${token}`);
      if (init.body && !headers.has('Content-Type')) {
        headers.set('Content-Type', 'application/json');
      }
      const resp = await fetch(input, { ...init, headers });
      if (resp.status === 401) {
        // Re-issue ephemeral patient session once if server restarted in dev
        patientTokenRef.current = null;
        const freshToken = await ensurePatientToken();
        headers.set('Authorization', `Bearer ${freshToken}`);
        return fetch(input, { ...init, headers });
      }
      return resp;
    },
    [ensurePatientToken]
  );

  const fetchBootstrap = useCallback(async () => {
    try {
      setBootError(null);
      const resp = await authedFetch('/api/bootstrap');
      if (!resp.ok) {
        throw new Error('Unable to load your Aven workspace right now.');
      }
      const json = (await resp.json()) as BootstrapPayload;
      setData(json);
      setLoading(false);

      const params = new URLSearchParams(window.location.search);
      const skipIntro = params.get('autostart') === '1';
      if (!json.patient.onboardingCompleted && !skipIntro) {
        setOnboardingOpen(true);
      }
    } catch (err) {
      setLoading(false);
      setBootError(err instanceof Error ? err.message : 'Unable to connect to Aven.');
    }
  }, [authedFetch]);

  useEffect(() => {
    fetchBootstrap();
  }, [fetchBootstrap]);

  useEffect(() => {
    if (darkMode) {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }
    try {
      window.localStorage.setItem('aven-theme', darkMode ? 'dark' : 'light');
    } catch {
      // Ignore storage errors
    }
  }, [darkMode]);

  // Global Shift+Esc shortcut for discreet Quick Hide
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.shiftKey && e.key === 'Escape') {
        e.preventDefault();
        setQuickHidden((q) => !q);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  // Mask browser tab title during Quick Hide for shared-device privacy
  useEffect(() => {
    document.title = quickHidden ? 'Study Notes & Checklist' : 'Aven — You Deserve to Be Heard';
  }, [quickHidden]);

  // Honor PWA homescreen shortcut query params once on initial load
  useEffect(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      if (params.get('autostart') === '1') {
        setFindCareAvailableNow(true);
        setActiveTab('find-care');
      } else if (params.get('crisis') === '1') {
        setCrisisModalOpen(true);
      } else if (params.get('tab') === 'wellbeing') {
        setWellbeingInitialTab('checkin');
        setActiveTab('wellbeing');
      }
      if (params.toString()) {
        window.history.replaceState({}, '', window.location.pathname);
      }
    } catch {
      // Ignore URL parsing errors
    }
  }, []);

  const handleUpdateProfile = async (
    updates: Partial<PatientProfile> & { privacyAcknowledged?: boolean }
  ) => {
    const resp = await authedFetch('/api/patient/profile', {
      method: 'PATCH',
      body: JSON.stringify(updates),
    });
    const json = await resp.json().catch(() => ({}));
    if (!resp.ok) {
      showToast('error', json.error || 'Could not save profile preferences.');
      return;
    }
    await fetchBootstrap();
    setOnboardingOpen(false);
    showToast('success', 'Preferences saved.');
  };

  const handleRequestGuardianConsent = async (guardianEmail: string) => {
    const resp = await authedFetch('/api/patient/guardian-consent', {
      method: 'POST',
      body: JSON.stringify({ guardianEmail }),
    });
    const json = await resp.json().catch(() => ({}));
    if (!resp.ok) {
      showToast('error', json.error || 'Please enter a valid guardian email address.');
      return { ok: false };
    }
    await fetchBootstrap();
    showToast('success', 'Verification code generated. Enter the 6-digit code to finish.');
    return {
      ok: true,
      previewCode: typeof json.previewVerificationCode === 'string' ? json.previewVerificationCode : undefined,
    };
  };

  const handleConfirmGuardianConsent = async (code: string) => {
    const resp = await authedFetch('/api/patient/guardian-consent/confirm', {
      method: 'POST',
      body: JSON.stringify({ code }),
    });
    const json = await resp.json().catch(() => ({}));
    if (!resp.ok) {
      showToast('error', json.error || 'Incorrect verification code.');
      return false;
    }
    await fetchBootstrap();
    showToast('success', 'Guardian consent verified.');
    return true;
  };

  const handleBookAppointment = async (payload: {
    clinicianId: string;
    dateISO: string;
    startTime: string;
    durationMinutes: number;
    mode: ConsultationMode;
    type: 'urgent_support' | 'scheduled';
    reasonSummary: string;
    useSlidingScale: boolean;
  }) => {
    const resp = await authedFetch('/api/appointments', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    const json = await resp.json();
    if (!resp.ok) {
      if (json.error === 'IMMEDIATE_CRISIS_ESCALATION') {
        setCrisisReason(json.message);
        return { ok: false, error: json.message, crisis: true };
      }
      return {
        ok: false,
        error: json.message || json.error || 'Booking failed.',
        guardianRequired: json.error === 'GUARDIAN_CONSENT_REQUIRED',
      };
    }
    await fetchBootstrap();
    showToast('success', 'Appointment request recorded.');
    return { ok: true };
  };

  const handleReschedule = async (id: string, dateISO: string, startTime: string) => {
    const resp = await authedFetch(`/api/appointments/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ action: 'reschedule', dateISO, startTime }),
    });
    const json = await resp.json();
    if (!resp.ok) {
      return { ok: false, error: json.error || 'Unable to reschedule.' };
    }
    await fetchBootstrap();
    showToast('success', 'Appointment rescheduled.');
    return { ok: true };
  };

  const handleCancel = async (id: string) => {
    const resp = await authedFetch(`/api/appointments/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ action: 'cancel' }),
    });
    const json = await resp.json().catch(() => ({}));
    if (!resp.ok) {
      showToast('error', json.error || 'Unable to cancel appointment.');
      return;
    }
    await fetchBootstrap();
    showToast('success', 'Appointment cancelled and marked refunded.');
  };

  const handleToggleSaveClinician = async (clinicianId: string) => {
    const resp = await authedFetch('/api/clinicians/saved/toggle', {
      method: 'POST',
      body: JSON.stringify({ clinicianId }),
    });
    if (!resp.ok) {
      showToast('error', 'Could not update saved clinicians.');
      return;
    }
    await fetchBootstrap();
  };

  const handleSaveJournal = async (payload: {
    moodLabel: JournalEntry['moodLabel'];
    moodEmoji: string;
    moodScoreVisual: number;
    promptUsed: string;
    content: string;
    sharedWithClinician: boolean;
  }) => {
    const resp = await authedFetch('/api/wellbeing/journal', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    const json = await resp.json();
    if (!resp.ok) {
      return { ok: false, error: json.error };
    }
    await fetchBootstrap();
    if (json.crisis?.severity === 'urgent') {
      setCrisisReason(
        'Your reflection suggests you may be going through intense distress right now. Please connect with immediate human support below.'
      );
      return { ok: true, entry: json.entry, crisisTriggered: true };
    }
    showToast('success', 'Reflection saved.');
    return { ok: true, entry: json.entry };
  };

  const handleToggleJournalPrivacy = async (entryId: string, shared: boolean) => {
    const resp = await authedFetch(`/api/wellbeing/journal/${entryId}/privacy`, {
      method: 'PATCH',
      body: JSON.stringify({ sharedWithClinician: shared }),
    });
    if (!resp.ok) {
      showToast('error', 'Unable to update entry privacy.');
      return;
    }
    await fetchBootstrap();
  };

  const handleToggleChallenge = async (entryId: string) => {
    const resp = await authedFetch(`/api/wellbeing/journal/${entryId}/challenge`, {
      method: 'PATCH',
    });
    if (!resp.ok) {
      showToast('error', 'Unable to update challenge progress.');
      return;
    }
    await fetchBootstrap();
  };

  const handleDeleteJournalEntry = async (entryId: string) => {
    const resp = await authedFetch(`/api/wellbeing/journal/${entryId}`, {
      method: 'DELETE',
    });
    if (!resp.ok) {
      showToast('error', 'Unable to delete reflection.');
      return;
    }
    await fetchBootstrap();
    showToast('success', 'Reflection deleted.');
  };

  const handleRunDayScore = async (
    entryId?: string,
    text?: string
  ): Promise<{
    dayScore?: DayScoreResult;
    crisisTriggered?: boolean;
    error?: string;
  }> => {
    const resp = await authedFetch('/api/wellbeing/dayscore', {
      method: 'POST',
      body: JSON.stringify({ entryId, text }),
    });
    const json = await resp.json();
    if (json.crisis?.severity === 'urgent') {
      setCrisisReason(
        'We paused reflection scoring because your writing indicates immediate distress. Connecting with a real person right now comes first.'
      );
      return { crisisTriggered: true };
    }
    if (!resp.ok) {
      return { error: json.message || 'Unable to generate DayScore reflection right now.' };
    }
    await fetchBootstrap();
    return { dayScore: json.dayScore };
  };

  const handleToggleCarePlanItem = async (itemId: string) => {
    const resp = await authedFetch('/api/wellbeing/care-plan/toggle', {
      method: 'POST',
      body: JSON.stringify({ itemId }),
    });
    if (!resp.ok) {
      showToast('error', 'Unable to update care plan item.');
      return;
    }
    await fetchBootstrap();
  };

  const handleToggleSaveModule = async (moduleId: string) => {
    const resp = await authedFetch('/api/wellbeing/resources/toggle', {
      method: 'POST',
      body: JSON.stringify({ moduleId }),
    });
    if (!resp.ok) {
      showToast('error', 'Unable to update saved lessons.');
      return;
    }
    await fetchBootstrap();
  };

  const handleMarkAllRead = async () => {
    const resp = await authedFetch('/api/notifications/read-all', { method: 'PATCH' });
    if (!resp.ok) {
      showToast('error', 'Unable to mark notifications read.');
      return;
    }
    await fetchBootstrap();
  };

  const handleExportMyData = async () => {
    const resp = await authedFetch('/api/patient/export');
    if (!resp.ok) {
      showToast('error', 'Unable to export data right now.');
      return;
    }
    const json = await resp.json();
    const blob = new Blob([JSON.stringify(json, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `aven-my-data-${new Date().toISOString().slice(0, 10)}.json`;
    link.click();
    URL.revokeObjectURL(url);
    showToast('success', 'Your personal data export downloaded.');
  };

  const handleClearJournals = async (mode: 'private_only' | 'all') => {
    const resp = await authedFetch('/api/patient/journals', {
      method: 'DELETE',
      body: JSON.stringify({ mode }),
    });
    const json = await resp.json().catch(() => ({}));
    if (!resp.ok) {
      showToast('error', 'Unable to clear reflections.');
      return;
    }
    await fetchBootstrap();
    showToast('success', `Removed ${json.removedCount ?? 0} reflection entries.`);
  };

  if (quickHidden) {
    return <QuickHideScreen onRestore={() => setQuickHidden(false)} />;
  }

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F4F6FB] dark:bg-[#0B1120]">
        <div className="text-center space-y-2">
          <div className="w-10 h-10 rounded-full border-4 border-[#2B6BF3] border-t-transparent animate-spin mx-auto" />
          <p className="text-sm font-medium text-slate-600 dark:text-slate-300">
            Preparing your private Aven space...
          </p>
        </div>
      </div>
    );
  }

  if (bootError || !data) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F4F6FB] dark:bg-[#0B1120] p-6">
        <div className="max-w-md w-full rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-8 text-center space-y-4">
          <AlertCircle className="w-10 h-10 text-rose-500 mx-auto" />
          <h1 className="text-lg font-bold text-slate-900 dark:text-white">
            Could not open Aven
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-300">
            {bootError || 'Please check your connection and try again.'}
          </p>
          <button
            type="button"
            onClick={() => {
              setLoading(true);
              fetchBootstrap();
            }}
            className="px-5 py-2.5 rounded-2xl bg-[#2B6BF3] text-white text-sm font-semibold"
          >
            Try Again
          </button>
        </div>
      </div>
    );
  }

  if (portalMode === 'clinician') {
    return (
      <ClinicianPortalView
        clinicians={data.clinicians}
        onExitPortal={() => setPortalMode('patient')}
        onRefreshBootstrap={fetchBootstrap}
      />
    );
  }

  const jumpToTalkNow = (concern = '', clinicianId: string | null = null) => {
    setFindCareAvailableNow(clinicianId ? false : true);
    setFindCareConcern(concern);
    setFindCareClinicianId(clinicianId);
    setActiveTab('find-care');
  };

  return (
    <div className="min-h-screen bg-[#F4F6FB] dark:bg-[#0B1120] text-slate-900 dark:text-slate-100 pb-24 md:pb-12">
      <TopNav
        activeTab={activeTab}
        onSelectTab={(tab) => {
          if (tab === 'find-care') {
            setFindCareAvailableNow(false);
            setFindCareClinicianId(null);
          }
          setActiveTab(tab);
        }}
        onTalkNow={() => jumpToTalkNow('')}
        onQuickHide={() => setQuickHidden(true)}
        darkMode={darkMode}
        onToggleDark={() => setDarkMode((d) => !d)}
        notifications={data.notifications}
        discreetNotifications={data.patient.discreetNotifications}
        onMarkAllRead={handleMarkAllRead}
        patientName={data.patient.displayName}
      />

      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-20 md:bottom-6 right-4 z-50 max-w-sm rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-xl px-4 py-3 flex items-center gap-2.5 text-xs font-medium"
        >
          {toast.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          ) : (
            <AlertCircle className="w-4 h-4 text-rose-500 shrink-0" />
          )}
          <span className="text-slate-800 dark:text-slate-100">{toast.message}</span>
          <button
            type="button"
            onClick={() => setToast(null)}
            aria-label="Dismiss message"
            className="ml-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-6">
        {activeTab === 'home' && (
          <HomeView
            patient={data.patient}
            safeguarding={data.safeguarding}
            clinicians={data.clinicians}
            appointments={data.appointments}
            carePlan={data.carePlan}
            journalEntries={data.journalEntries}
            modules={data.wellbeingModules}
            onTalkNow={(concern) => jumpToTalkNow(concern)}
            onOpenClinician={(clinicianId) => jumpToTalkNow('', clinicianId)}
            onOpenFindCare={() => {
              setFindCareAvailableNow(false);
              setFindCareConcern('');
              setFindCareClinicianId(null);
              setActiveTab('find-care');
            }}
            onOpenAppointments={() => setActiveTab('appointments')}
            onOpenWellbeing={(moduleId, tab) => {
              setSelectedWellbeingModuleId(moduleId || null);
              setWellbeingInitialTab(moduleId ? 'lessons' : tab || 'checkin');
              setActiveTab('wellbeing');
            }}
            onToggleChallenge={handleToggleChallenge}
            onOpenProfile={() => setActiveTab('profile')}
            onJoinConsultation={(appt) => setActiveConsultation(appt)}
            onOpenAssistant={() => setAssistantOpen(true)}
            onOpenCrisis={() => {
              setCrisisReason(undefined);
              setCrisisModalOpen(true);
            }}
            onOpenClinicianPortal={() => setPortalMode('clinician')}
          />
        )}

        {activeTab === 'find-care' && (
          <FindCareView
            patient={data.patient}
            safeguarding={data.safeguarding}
            clinicians={data.clinicians}
            clinics={data.clinics}
            appointments={data.appointments}
            savedClinicianIds={data.savedClinicianIds}
            initialAvailableNowOnly={findCareAvailableNow}
            initialConcern={findCareConcern}
            initialClinicianId={findCareClinicianId}
            onClearInitialClinician={() => setFindCareClinicianId(null)}
            onToggleSaveClinician={handleToggleSaveClinician}
            onBookAppointment={handleBookAppointment}
            onOpenCrisis={() => setCrisisModalOpen(true)}
            onOpenGuardianSetup={() => setActiveTab('profile')}
          />
        )}

        {activeTab === 'appointments' && (
          <AppointmentsView
            appointments={data.appointments}
            clinicians={data.clinicians}
            discreetNotifications={data.patient.discreetNotifications}
            onBookNew={() => {
              setFindCareAvailableNow(false);
              setFindCareClinicianId(null);
              setActiveTab('find-care');
            }}
            onJoinSession={(appt) => setActiveConsultation(appt)}
            onReschedule={handleReschedule}
            onCancel={handleCancel}
            onOpenCrisis={() => {
              setCrisisReason(undefined);
              setCrisisModalOpen(true);
            }}
          />
        )}

        {activeTab === 'wellbeing' && (
          <WellbeingView
            journalEntries={data.journalEntries}
            carePlan={data.carePlan}
            modules={data.wellbeingModules}
            savedResourceIds={data.savedResourceIds}
            initialModuleId={selectedWellbeingModuleId}
            initialSubTab={wellbeingInitialTab}
            onSaveJournal={handleSaveJournal}
            onToggleJournalPrivacy={handleToggleJournalPrivacy}
            onToggleChallenge={handleToggleChallenge}
            onDeleteJournalEntry={handleDeleteJournalEntry}
            onRunDayScore={handleRunDayScore}
            onToggleCarePlanItem={handleToggleCarePlanItem}
            onToggleSaveModule={handleToggleSaveModule}
            onOpenCrisis={() => setCrisisModalOpen(true)}
          />
        )}

        {activeTab === 'profile' && (
          <ProfileView
            patient={data.patient}
            safeguarding={data.safeguarding}
            appointments={data.appointments}
            auditLogs={data.auditLogs}
            darkMode={darkMode}
            onToggleDark={() => setDarkMode((d) => !d)}
            onUpdateProfile={handleUpdateProfile}
            onRequestGuardianConsent={handleRequestGuardianConsent}
            onConfirmGuardianConsent={handleConfirmGuardianConsent}
            onExportData={handleExportMyData}
            onClearJournals={handleClearJournals}
            onOpenClinicianPortal={() => setPortalMode('clinician')}
            onReopenOnboarding={() => setOnboardingOpen(true)}
            onNotify={showToast}
          />
        )}
      </main>

      <OnboardingModal
        open={onboardingOpen}
        patient={data.patient}
        onComplete={handleUpdateProfile}
        onSkip={() => setOnboardingOpen(false)}
      />

      <CrisisBannerModal
        open={crisisModalOpen}
        defaultCountry={data.patient.country}
        triggerReason={crisisReason}
        onClose={() => {
          setCrisisModalOpen(false);
          setCrisisReason(undefined);
        }}
      />

      <AiAssistantDrawer
        open={assistantOpen}
        getAuthToken={ensurePatientToken}
        onClose={() => setAssistantOpen(false)}
        onConnectHuman={() => jumpToTalkNow('')}
        onOpenCrisis={() => setCrisisModalOpen(true)}
      />

      <ConsultationRoomModal
        appointment={activeConsultation}
        onClose={() => setActiveConsultation(null)}
        onScheduleFollowUp={() => setActiveTab('find-care')}
      />
    </div>
  );
}
