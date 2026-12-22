import { Component, Suspense, lazy, useCallback, useEffect, useRef, useState, type ErrorInfo, type ReactNode } from 'react';
import { AlertCircle, CheckCircle2, X } from 'lucide-react';
import { CookieConsentBanner } from './components/CookieConsentBanner';
import { CrisisBannerModal } from './components/CrisisBannerModal';
import { HomeView } from './components/HomeView';
import { LegalModal, type LegalDocType } from './components/LegalModal';
import { NotFoundView } from './components/NotFoundView';
import { OnboardingModal } from './components/OnboardingModal';
import { QuickHideScreen } from './components/QuickHideScreen';
import { TopNav, type PatientTab } from './components/TopNav';
import { fetchWithRetry, reportClientError } from './lib/apiClient';
import type { SafeguardingPolicy } from './lib/safeguarding';

const AppointmentsView = lazy(() =>
  import('./components/AppointmentsView').then((m) => ({ default: m.AppointmentsView }))
);
const ClinicianPortalView = lazy(() =>
  import('./components/ClinicianPortalView').then((m) => ({ default: m.ClinicianPortalView }))
);
const ConsultationRoomModal = lazy(() =>
  import('./components/ConsultationRoomModal').then((m) => ({ default: m.ConsultationRoomModal }))
);
const FindCareView = lazy(() =>
  import('./components/FindCareView').then((m) => ({ default: m.FindCareView }))
);
const ProfileView = lazy(() =>
  import('./components/ProfileView').then((m) => ({ default: m.ProfileView }))
);
const WellbeingView = lazy(() =>
  import('./components/WellbeingView').then((m) => ({ default: m.WellbeingView }))
);

const PATH_TO_TAB: Record<string, PatientTab> = {
  '/': 'home',
  '/index.html': 'home',
  '/home': 'home',
  '/find-care': 'find-care',
  '/appointments': 'appointments',
  '/wellbeing': 'wellbeing',
  '/profile': 'profile',
};

const TAB_TO_PATH: Record<PatientTab, string> = {
  home: '/',
  'find-care': '/find-care',
  appointments: '/appointments',
  wellbeing: '/wellbeing',
  profile: '/profile',
};

function ViewFallback() {
  return (
    <div role="status" aria-live="polite" className="rounded-3xl bg-white/80 dark:bg-slate-900/80 border border-slate-200/70 dark:border-slate-800 p-10 flex items-center justify-center gap-3 text-sm text-slate-600 dark:text-slate-300">
      <div className="w-5 h-5 rounded-full border-2 border-[#2B6BF3] border-t-transparent animate-spin" />
      <span>Loading section…</span>
    </div>
  );
}
import type {
  Appointment,
  AuditLogEntry,
  CarePlan,
  Clinician,
  ClinicLocation,
  ConsultationMode,
  JournalEntry,
  PatientProfile,
  PaymentQuote,
  PaymentTransaction,
  PlatformNotification,
  WellbeingModule,
} from './lib/types';

interface BootstrapPayload {
  patient: PatientProfile;
  safeguarding: SafeguardingPolicy;
  clinicians: Clinician[];
  clinics: ClinicLocation[];
  appointments: Appointment[];
  paymentTransactions?: PaymentTransaction[];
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

const SEO_BY_TAB: Record<PatientTab, { title: string; description: string }> = {
  home: {
    title: 'Aven — Human-to-Human Mental Health Care & Verified Therapists',
    description:
      'Connect with real, license-verified psychologists, counselors, and psychiatrists online or nearby with student pricing and private youth safeguards.',
  },
  'find-care': {
    title: 'Find Verified Therapists & Psychiatrists — Aven',
    description:
      'Browse board-verified psychologists, counselors, and psychiatrists by availability, language, rate tier, and online or nearby clinic care.',
  },
  appointments: {
    title: 'Appointments & Escrow Refunds — Aven',
    description:
      'Manage upcoming mental health consultations, join secure sessions, reschedule easily, and review transparent 12-hour refund eligibility.',
  },
  wellbeing: {
    title: 'Private Reflections & Wellbeing Guides — Aven',
    description:
      'Track daily feelings privately, share reflections with your real clinician whenever you choose, and explore human-authored wellbeing lessons.',
  },
  profile: {
    title: 'Privacy, Safeguarding & Data Controls — Aven',
    description:
      'Manage discreet notifications, guardian consent, verified payment receipts, GDPR/CCPA data export, and permanent account deletion.',
  },
};

class SectionErrorBoundary extends Component<
  { resetKey: string; children: ReactNode },
  { hasError: boolean }
> {
  state = { hasError: false };

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  componentDidUpdate(prevProps: { resetKey: string }) {
    if (prevProps.resetKey !== this.props.resetKey && this.state.hasError) {
      this.setState({ hasError: false });
    }
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    reportClientError('section_boundary', error, {
      section: this.props.resetKey,
      componentStack: info.componentStack?.slice(0, 240),
    });
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-8 text-center space-y-3 shadow-sm">
          <AlertCircle className="w-8 h-8 text-rose-500 mx-auto" />
          <h2 className="text-lg font-bold text-slate-900 dark:text-white">
            This section hit a temporary snag
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-300">
            Your saved data is safe. You can retry this section or switch tabs above.
          </p>
          <button
            type="button"
            onClick={() => this.setState({ hasError: false })}
            className="min-h-[44px] px-5 rounded-xl bg-[#2B6BF3] text-white text-sm font-semibold hover:bg-blue-700 transition-colors"
          >
            Retry Section
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

export default function App() {
  // Opaque Bearer token kept strictly in JS memory (never localStorage/sessionStorage)
  const patientTokenRef = useRef<string | null>(null);

  const [data, setData] = useState<BootstrapPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [bootError, setBootError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<PatientTab>(() => {
    const clean = window.location.pathname.replace(/\/+$/, '') || '/';
    return PATH_TO_TAB[clean] || 'home';
  });
  const [notFoundPath, setNotFoundPath] = useState<string | null>(() => {
    const clean = window.location.pathname.replace(/\/+$/, '') || '/';
    return PATH_TO_TAB[clean] ? null : clean;
  });
  const [portalMode, setPortalMode] = useState<'patient' | 'clinician'>('patient');
  const [quickHidden, setQuickHidden] = useState(false);

  const [darkMode, setDarkMode] = useState<boolean>(() => {
    try {
      const saved = window.localStorage.getItem('aven-theme');
      if (saved === 'dark') return true;
      if (saved === 'light') return false;
      return Boolean(window.matchMedia?.('(prefers-color-scheme: dark)').matches);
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
  const [activeConsultation, setActiveConsultation] = useState<Appointment | null>(null);
  const [legalDoc, setLegalDoc] = useState<LegalDocType>(null);
  const [consentOpen, setConsentOpen] = useState(false);
  const [analyticsConsent, setAnalyticsConsent] = useState(false);
  const [toast, setToast] = useState<ToastState | null>(null);

  const showToast = useCallback((type: ToastState['type'], message: string) => {
    setToast({ type, message });
    window.setTimeout(() => {
      setToast((curr) => (curr?.message === message ? null : curr));
    }, 4500);
  }, []);

  const navigateToTab = useCallback((tab: PatientTab) => {
    setNotFoundPath(null);
    setActiveTab(tab);
    try {
      const nextPath = TAB_TO_PATH[tab];
      if (window.location.pathname !== nextPath) {
        window.history.pushState({}, '', nextPath);
      }
    } catch {
      // Ignore history errors
    }
  }, []);

  useEffect(() => {
    const onPopState = () => {
      const clean = window.location.pathname.replace(/\/+$/, '') || '/';
      const mapped = PATH_TO_TAB[clean];
      if (mapped) {
        setNotFoundPath(null);
        setActiveTab(mapped);
      } else {
        setNotFoundPath(clean);
      }
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const ensurePatientToken = useCallback(async (): Promise<string> => {
    if (patientTokenRef.current) return patientTokenRef.current;
    const resp = await fetchWithRetry('/api/auth/demo', { method: 'POST', timeoutMs: 12_000 });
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
      const resp = await fetchWithRetry(input, { ...init, headers, timeoutMs: 15_000, retries: 2 });
      if (resp.status === 401) {
        // Re-issue ephemeral patient session once if server restarted in dev
        patientTokenRef.current = null;
        const freshToken = await ensurePatientToken();
        headers.set('Authorization', `Bearer ${freshToken}`);
        return fetchWithRetry(input, { ...init, headers, timeoutMs: 15_000, retries: 1 });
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

  // Dynamic per-tab SEO metadata + Quick Hide browser tab masking
  useEffect(() => {
    const seo = SEO_BY_TAB[activeTab];
    document.title = quickHidden ? 'Study Notes & Checklist' : seo.title;
    const descEl = document.querySelector('meta[name="description"]');
    if (descEl) descEl.setAttribute('content', seo.description);
    let canonical = document.querySelector('link[rel="canonical"]') as HTMLLinkElement | null;
    if (!canonical) {
      canonical = document.createElement('link');
      canonical.rel = 'canonical';
      document.head.appendChild(canonical);
    }
    canonical.href = `${window.location.origin}${window.location.pathname}`;
  }, [quickHidden, activeTab]);

  // Load privacy consent preference from server HttpOnly cookie
  useEffect(() => {
    let active = true;
    fetchWithRetry('/api/consent', { timeoutMs: 8_000, retries: 1 })
      .then((r) => (r.ok ? r.json() : null))
      .then((json: { decided?: boolean; analytics?: boolean } | null) => {
        if (!active || !json) return;
        setAnalyticsConsent(Boolean(json.analytics));
        if (!json.decided) {
          setConsentOpen(true);
        }
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);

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

  const handleRequestPaymentQuote = useCallback(async (payload: {
    clinicianId: string;
    dateISO: string;
    startTime: string;
    durationMinutes: number;
    mode: ConsultationMode;
    useSlidingScale: boolean;
  }): Promise<{ ok: boolean; quote?: PaymentQuote; mode?: string; error?: string }> => {
    const resp = await authedFetch('/api/payments/quote', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    const json = await resp.json().catch(() => ({}));
    if (!resp.ok || !json.quote) {
      return { ok: false, error: json.error || 'Could not lock price quote.' };
    }
    return { ok: true, quote: json.quote as PaymentQuote, mode: json.mode };
  }, [authedFetch]);

  const handleVerifyPaymentReceipt = useCallback(async (
    paymentId: string
  ): Promise<{ ok: boolean; valid?: boolean; digestPreview?: string; checkedAt?: string; error?: string }> => {
    const resp = await authedFetch(`/api/payments/${encodeURIComponent(paymentId)}/verify`);
    const json = await resp.json().catch(() => ({}));
    if (!resp.ok) {
      return { ok: false, error: json.error || 'Verification check failed.' };
    }
    return {
      ok: true,
      valid: Boolean(json.valid),
      digestPreview: json.digestPreview,
      checkedAt: json.checkedAt,
    };
  }, [authedFetch]);

  const handleBookAppointment = async (payload: {
    clinicianId: string;
    dateISO: string;
    startTime: string;
    durationMinutes: number;
    mode: ConsultationMode;
    type: 'urgent_support' | 'scheduled';
    reasonSummary: string;
    useSlidingScale: boolean;
    quote?: PaymentQuote;
    idempotencyKey?: string;
  }) => {
    const { idempotencyKey, ...body } = payload;
    const headers: Record<string, string> = {};
    if (idempotencyKey) {
      headers['Idempotency-Key'] = idempotencyKey;
    }
    const resp = await authedFetch('/api/appointments', {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
    });
    const json = await resp.json().catch(() => ({}));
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
    const receiptId = json.appointment?.receiptId;
    showToast(
      'success',
      receiptId ? `Booking secured in escrow · Receipt ${receiptId}` : 'Appointment request recorded.'
    );
    return { ok: true, receiptId };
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
    showToast(
      'success',
      json.refundDecision?.reason || 'Appointment cancelled and refund recorded.'
    );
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

  const handleSaveConsent = async (analyticsOptIn: boolean) => {
    try {
      const resp = await fetchWithRetry('/api/consent', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ analytics: analyticsOptIn }),
        timeoutMs: 8_000,
        retries: 0,
      });
      if (!resp.ok) {
        showToast('error', 'Could not save privacy preference.');
        return;
      }
      setAnalyticsConsent(analyticsOptIn);
      setConsentOpen(false);
      showToast(
        'success',
        analyticsOptIn ? 'Optional diagnostics enabled.' : 'Essential cookies only saved.'
      );
    } catch {
      showToast('error', 'Could not reach server to save cookie preference.');
    }
  };

  const handleDeleteMyData = async (): Promise<boolean> => {
    const resp = await authedFetch('/api/patient/account', {
      method: 'DELETE',
      body: JSON.stringify({ confirm: 'DELETE_MY_DATA' }),
    });
    const json = await resp.json().catch(() => ({}));
    if (!resp.ok) {
      showToast('error', json.message || 'Could not erase account data.');
      return false;
    }
    patientTokenRef.current = null;
    setAnalyticsConsent(false);
    setConsentOpen(true);
    await fetchBootstrap();
    setActiveTab('home');
    showToast('success', 'Your personal reflections and profile preferences have been erased.');
    return true;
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
      <Suspense fallback={<div className="min-h-screen flex items-center justify-center bg-[#F4F6FB] dark:bg-[#0B1120] p-6"><ViewFallback /></div>}>
        <ClinicianPortalView
          clinicians={data.clinicians}
          onExitPortal={() => setPortalMode('patient')}
          onRefreshBootstrap={fetchBootstrap}
        />
      </Suspense>
    );
  }

  const jumpToTalkNow = (concern = '', clinicianId: string | null = null) => {
    setFindCareAvailableNow(clinicianId ? false : true);
    setFindCareConcern(concern);
    setFindCareClinicianId(clinicianId);
    navigateToTab('find-care');
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#F4F6FB] dark:bg-[#0B1120] text-slate-900 dark:text-slate-100 pb-24 lg:pb-8">
      <a href="#main-content" className="skip-link">
        Skip to main content
      </a>

      <TopNav
        activeTab={activeTab}
        onSelectTab={(tab) => {
          if (tab === 'find-care') {
            setFindCareAvailableNow(false);
            setFindCareClinicianId(null);
          }
          navigateToTab(tab);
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
          className="fixed bottom-20 lg:bottom-6 right-4 z-50 max-w-sm rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-xl px-4 py-3 flex items-center gap-2.5 text-xs font-medium"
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
            className="ml-1 min-h-[36px] min-w-[36px] flex items-center justify-center text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      <main id="main-content" tabIndex={-1} className="flex-1 w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-6 outline-none">
        <SectionErrorBoundary resetKey={notFoundPath || activeTab}>
        <Suspense fallback={<ViewFallback />}>
        {notFoundPath ? (
          <NotFoundView
            requestedPath={notFoundPath}
            onNavigateTab={navigateToTab}
            onSearchCare={(q) => jumpToTalkNow(q)}
            onOpenCrisis={() => {
              setCrisisReason(undefined);
              setCrisisModalOpen(true);
            }}
          />
        ) : (
          <>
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
              navigateToTab('find-care');
            }}
            onOpenAppointments={() => navigateToTab('appointments')}
            onOpenWellbeing={(moduleId, tab) => {
              setSelectedWellbeingModuleId(moduleId || null);
              setWellbeingInitialTab(moduleId ? 'lessons' : tab || 'checkin');
              navigateToTab('wellbeing');
            }}
            onOpenProfile={() => navigateToTab('profile')}
            onJoinConsultation={(appt) => setActiveConsultation(appt)}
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
            onRequestPaymentQuote={handleRequestPaymentQuote}
            onBookAppointment={handleBookAppointment}
            onOpenCrisis={() => setCrisisModalOpen(true)}
            onOpenGuardianSetup={() => navigateToTab('profile')}
          />
        )}

        {activeTab === 'appointments' && (
          <AppointmentsView
            appointments={data.appointments}
            paymentTransactions={data.paymentTransactions || []}
            clinicians={data.clinicians}
            discreetNotifications={data.patient.discreetNotifications}
            onBookNew={() => {
              setFindCareAvailableNow(false);
              setFindCareClinicianId(null);
              navigateToTab('find-care');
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
            onDeleteJournalEntry={handleDeleteJournalEntry}
            onToggleCarePlanItem={handleToggleCarePlanItem}
            onToggleSaveModule={handleToggleSaveModule}
            onOpenFindCare={() => navigateToTab('find-care')}
            onOpenCrisis={() => setCrisisModalOpen(true)}
          />
        )}

        {activeTab === 'profile' && (
          <ProfileView
            patient={data.patient}
            safeguarding={data.safeguarding}
            appointments={data.appointments}
            paymentTransactions={data.paymentTransactions || []}
            auditLogs={data.auditLogs}
            darkMode={darkMode}
            onToggleDark={() => setDarkMode((d) => !d)}
            onUpdateProfile={handleUpdateProfile}
            onRequestGuardianConsent={handleRequestGuardianConsent}
            onConfirmGuardianConsent={handleConfirmGuardianConsent}
            onVerifyPaymentReceipt={handleVerifyPaymentReceipt}
            onExportData={handleExportMyData}
            onClearJournals={handleClearJournals}
            onDeleteMyData={handleDeleteMyData}
            onOpenCookieSettings={() => setConsentOpen(true)}
            onOpenClinicianPortal={() => setPortalMode('clinician')}
            onReopenOnboarding={() => setOnboardingOpen(true)}
            onNotify={showToast}
          />
        )}
          </>
        )}
        </Suspense>
        </SectionErrorBoundary>
      </main>

      <footer className="max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 pt-10 pb-4 mt-8 border-t border-slate-200/80 dark:border-slate-800">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 text-xs text-slate-500 dark:text-slate-400">
          <div className="space-y-1">
            <p className="font-semibold text-slate-700 dark:text-slate-200">
              Aven · Private Mental Health Coordination
            </p>
            <p>
              Educational support &amp; licensed care directory — not an emergency service. Call local emergency services in immediate danger.
            </p>
          </div>
          <nav aria-label="Legal and accessibility links" className="flex flex-wrap items-center gap-x-4 gap-y-1">
            <button
              type="button"
              onClick={() => setLegalDoc('privacy')}
              className="min-h-[44px] hover:text-[#2B6BF3] hover:underline font-medium"
            >
              Privacy Policy
            </button>
            <button
              type="button"
              onClick={() => setLegalDoc('terms')}
              className="min-h-[44px] hover:text-[#2B6BF3] hover:underline font-medium"
            >
              Terms of Service
            </button>
            <button
              type="button"
              onClick={() => setLegalDoc('accessibility')}
              className="min-h-[44px] hover:text-[#2B6BF3] hover:underline font-medium"
            >
              Accessibility
            </button>
            <button
              type="button"
              onClick={() => setConsentOpen(true)}
              className="min-h-[44px] hover:text-[#2B6BF3] hover:underline font-medium"
            >
              Cookie Preferences
            </button>
            <button
              type="button"
              onClick={() => {
                setCrisisReason(undefined);
                setCrisisModalOpen(true);
              }}
              className="min-h-[44px] text-rose-600 dark:text-rose-400 hover:underline font-semibold"
            >
              Crisis Help
            </button>
          </nav>
        </div>
      </footer>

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

      {activeConsultation && (
        <Suspense fallback={null}>
          <ConsultationRoomModal
            appointment={activeConsultation}
            onClose={() => setActiveConsultation(null)}
            onScheduleFollowUp={() => navigateToTab('find-care')}
          />
        </Suspense>
      )}

      <LegalModal
        doc={legalDoc}
        onClose={() => setLegalDoc(null)}
        onOpenCookieSettings={() => setConsentOpen(true)}
      />

      <CookieConsentBanner
        open={consentOpen}
        initialAnalytics={analyticsConsent}
        onSave={handleSaveConsent}
        onOpenPrivacy={() => setLegalDoc('privacy')}
        onClose={() => setConsentOpen(false)}
      />
    </div>
  );
}
