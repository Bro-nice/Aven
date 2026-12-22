import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  BadgeCheck,
  CalendarClock,
  Check,
  DollarSign,
  KeyRound,
  Lock,
  LogOut,
  Plus,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  UserCheck,
  X,
} from 'lucide-react';
import type {
  Appointment,
  AuditLogEntry,
  CarePlan,
  Clinician,
  JournalEntry,
  PaymentTransaction,
  UserRole,
} from '../lib/types';
import {
  formatCents,
  getPaymentStatusLabel,
  summarizeClinicianPayouts,
} from '../lib/payments';

interface ClinicianPortalViewProps {
  clinicians: Clinician[];
  onExitPortal: () => void;
  onRefreshBootstrap: () => Promise<void>;
}

interface ActiveWorkspaceSession {
  role: Extract<UserRole, 'clinician' | 'admin'>;
  actorId: string;
}

export const ClinicianPortalView: React.FC<ClinicianPortalViewProps> = ({
  clinicians,
  onExitPortal,
  onRefreshBootstrap,
}) => {
  const tokenRef = useRef<string | null>(null);
  const [authStatus, setAuthStatus] = useState<'loading' | 'claim' | 'login' | 'authenticated'>('loading');
  const [managedByEnv, setManagedByEnv] = useState(false);
  const [session, setSession] = useState<ActiveWorkspaceSession | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);
  const [authBusy, setAuthBusy] = useState(false);

  // Auth form fields
  const [selectedRole, setSelectedRole] = useState<'clinician' | 'admin'>('clinician');
  const [selectedClinicianId, setSelectedClinicianId] = useState(
    clinicians.find((c) => c.verificationStatus === 'verified')?.id || clinicians[0]?.id || 'clin_maya_lin'
  );
  const [passcode, setPasscode] = useState('');
  const [confirmPasscode, setConfirmPasscode] = useState('');
  const [switchModalOpen, setSwitchModalOpen] = useState(false);

  // Portal data
  const [tab, setTab] = useState<'requests' | 'payouts' | 'availability' | 'patients' | 'security'>('requests');
  const [clinicianAppointments, setClinicianAppointments] = useState<Appointment[]>([]);
  const [paymentTransactions, setPaymentTransactions] = useState<PaymentTransaction[]>([]);
  const [portalClinicians, setPortalClinicians] = useState<Clinician[]>(clinicians);
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>([]);
  const [statusMessage, setStatusMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [txVerifyMap, setTxVerifyMap] = useState<Record<string, { ok: boolean; valid?: boolean; digestPreview?: string; error?: string }>>({});
  const [confirmRefundTxId, setConfirmRefundTxId] = useState<string | null>(null);

  // Authorized Patient Record state
  const [sharedJournals, setSharedJournals] = useState<JournalEntry[]>([]);
  const [patientCarePlan, setPatientCarePlan] = useState<CarePlan | null>(null);
  const [rbacMessage, setRbacMessage] = useState<{ allowed: boolean; text: string } | null>(null);

  // Care plan new item
  const [newGoalTitle, setNewGoalTitle] = useState('');
  const [newGoalDesc, setNewGoalDesc] = useState('');

  const verifiedClinicians = portalClinicians.filter((c) => c.verificationStatus === 'verified');
  const activeClinician =
    session?.role === 'clinician'
      ? portalClinicians.find((c) => c.id === session.actorId) || verifiedClinicians[0]
      : undefined;

  const authedFetch = useCallback(async (url: string, init: RequestInit = {}) => {
    const token = tokenRef.current;
    const headers: Record<string, string> = {
      ...(init.headers as Record<string, string> | undefined),
    };
    if (init.body && !headers['Content-Type']) {
      headers['Content-Type'] = 'application/json';
    }
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }
    return fetch(url, { ...init, headers });
  }, []);

  const clearPrivateState = useCallback(() => {
    setSharedJournals([]);
    setPatientCarePlan(null);
    setRbacMessage(null);
    setClinicianAppointments([]);
    setPaymentTransactions([]);
    setTxVerifyMap({});
    setConfirmRefundTxId(null);
    setAuditLogs([]);
    setStatusMessage(null);
  }, []);

  const loadWorkspaceStatus = useCallback(async () => {
    setAuthStatus('loading');
    setAuthError(null);
    try {
      const resp = await fetch('/api/auth/status');
      const data = await resp.json();
      setManagedByEnv(Boolean(data.managedByEnv));
      setAuthStatus(data.workspaceConfigured ? 'login' : 'claim');
    } catch {
      setAuthError('Unable to reach server. Please check your connection and retry.');
      setAuthStatus('login');
    }
  }, []);

  useEffect(() => {
    loadWorkspaceStatus();
    return () => {
      const token = tokenRef.current;
      if (token) {
        fetch('/api/auth/logout', {
          method: 'POST',
          headers: { Authorization: `Bearer ${token}` },
        }).catch(() => {});
        tokenRef.current = null;
      }
    };
  }, [loadWorkspaceStatus]);

  useEffect(() => {
    if (!switchModalOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSwitchModalOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [switchModalOpen]);

  const loadClinicianData = useCallback(async () => {
    if (!tokenRef.current) return;
    try {
      const resp = await authedFetch('/api/bootstrap');
      if (resp.status === 401) {
        tokenRef.current = null;
        setSession(null);
        clearPrivateState();
        setAuthStatus('login');
        setAuthError('Your workspace session expired. Please sign in again.');
        return;
      }
      if (!resp.ok) {
        setStatusMessage({ type: 'error', text: 'Could not load workspace schedule right now.' });
        return;
      }
      const data = await resp.json();
      setClinicianAppointments(Array.isArray(data.appointments) ? data.appointments : []);
      setPaymentTransactions(Array.isArray(data.paymentTransactions) ? data.paymentTransactions : []);
      if (Array.isArray(data.clinicians)) setPortalClinicians(data.clinicians);
      setAuditLogs(Array.isArray(data.auditLogs) ? data.auditLogs : []);
    } catch {
      setStatusMessage({ type: 'error', text: 'Network issue while loading workspace data.' });
    }
  }, [authedFetch, clearPrivateState]);

  useEffect(() => {
    if (authStatus === 'authenticated' && session) {
      loadClinicianData();
    }
  }, [authStatus, session, loadClinicianData]);

  const submitClaim = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    if (passcode.trim().length < 8) {
      setAuthError('Choose a passcode with at least 8 characters.');
      return;
    }
    if (passcode !== confirmPasscode) {
      setAuthError('Passcodes do not match.');
      return;
    }

    setAuthBusy(true);
    try {
      const resp = await fetch('/api/auth/workspace/claim', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          passcode: passcode.trim(),
          role: selectedRole,
          clinicianId: selectedRole === 'clinician' ? selectedClinicianId : undefined,
        }),
      });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok) {
        setAuthError(data.message || 'Could not configure workspace passcode.');
        if (resp.status === 409) {
          setAuthStatus('login');
        }
        return;
      }
      tokenRef.current = data.token;
      setSession({ role: data.role, actorId: data.actorId });
      setPasscode('');
      setConfirmPasscode('');
      setAuthStatus('authenticated');
    } catch {
      setAuthError('Network error while setting up workspace.');
    } finally {
      setAuthBusy(false);
    }
  };

  const submitLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    if (!passcode.trim()) {
      setAuthError('Enter your workspace passcode.');
      return;
    }

    setAuthBusy(true);
    try {
      const resp = await fetch('/api/auth/workspace/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          passcode: passcode.trim(),
          role: selectedRole,
          clinicianId: selectedRole === 'clinician' ? selectedClinicianId : undefined,
        }),
      });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok) {
        setAuthError(data.message || 'Sign-in failed.');
        if (resp.status === 412) {
          setAuthStatus('claim');
        }
        return;
      }

      // Revoke previous token before switching active session
      if (tokenRef.current) {
        fetch('/api/auth/logout', {
          method: 'POST',
          headers: { Authorization: `Bearer ${tokenRef.current}` },
        }).catch(() => {});
      }

      clearPrivateState();
      tokenRef.current = data.token;
      setSession({ role: data.role, actorId: data.actorId });
      setPasscode('');
      setSwitchModalOpen(false);
      setAuthStatus('authenticated');
      if (data.role === 'admin' && (tab === 'requests' || tab === 'availability')) {
        setTab('security');
      }
    } catch {
      setAuthError('Network error while signing in.');
    } finally {
      setAuthBusy(false);
    }
  };

  const handleSignOut = async () => {
    const token = tokenRef.current;
    tokenRef.current = null;
    if (token) {
      await fetch('/api/auth/logout', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      }).catch(() => {});
    }
    clearPrivateState();
    setSession(null);
    setPasscode('');
    await loadWorkspaceStatus();
  };

  const handleExit = async () => {
    const token = tokenRef.current;
    tokenRef.current = null;
    if (token) {
      await fetch('/api/auth/logout', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      }).catch(() => {});
    }
    onExitPortal();
  };

  const handleAppointmentDecision = async (id: string, status: 'confirmed' | 'cancelled') => {
    setStatusMessage(null);
    const resp = await authedFetch(`/api/appointments/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(status === 'cancelled' ? { action: 'cancel' } : { status: 'confirmed' }),
    });
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok) {
      setStatusMessage({ type: 'error', text: data.message || data.error || 'Could not update appointment.' });
      return;
    }
    setStatusMessage({
      type: 'success',
      text: status === 'confirmed' ? 'Appointment confirmed.' : 'Appointment declined and marked refunded.',
    });
    await loadClinicianData();
    await onRefreshBootstrap();
  };

  const handleToggleAvailableNow = async () => {
    if (!activeClinician) return;
    setStatusMessage(null);
    const nextVal = !activeClinician.availability.availableNow;
    const resp = await authedFetch('/api/clinician/availability', {
      method: 'PATCH',
      body: JSON.stringify({ availableNow: nextVal }),
    });
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok) {
      setStatusMessage({ type: 'error', text: data.message || 'Could not update availability.' });
      return;
    }
    setStatusMessage({
      type: 'success',
      text: nextVal ? 'You are now listed as Available Now.' : 'Switched to scheduled bookings only.',
    });
    await onRefreshBootstrap();
    await loadClinicianData();
  };

  const handleUpdateHours = async (startHour: number, endHour: number) => {
    setStatusMessage(null);
    const resp = await authedFetch('/api/clinician/availability', {
      method: 'PATCH',
      body: JSON.stringify({ startHour, endHour }),
    });
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok) {
      setStatusMessage({ type: 'error', text: data.message || 'Unable to update shift hours.' });
      return;
    }
    setStatusMessage({ type: 'success', text: `Shift hours updated to ${startHour}:00–${endHour}:00.` });
    await onRefreshBootstrap();
    await loadClinicianData();
  };

  const handleFetchPatientRecord = async () => {
    setRbacMessage(null);
    const resp = await authedFetch('/api/clinician/patient-records/patient_chloe');
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok) {
      setRbacMessage({
        allowed: false,
        text: `Access denied (${resp.status}): ${data.reason || data.message || 'Not authorized for this patient record.'}`,
      });
      setSharedJournals([]);
      setPatientCarePlan(null);
    } else {
      setRbacMessage({
        allowed: true,
        text: 'Authorized clinical access granted. Only entries explicitly marked "Shared" by the patient are returned.',
      });
      setSharedJournals(Array.isArray(data.sharedJournals) ? data.sharedJournals : []);
      setPatientCarePlan(data.carePlan || null);
    }
    await loadClinicianData();
  };

  const handleAddCarePlanItem = async (e: React.FormEvent) => {
    e.preventDefault();
    setStatusMessage(null);
    if (!newGoalTitle.trim() || !newGoalDesc.trim()) {
      setStatusMessage({ type: 'error', text: 'Enter both a goal title and a practice instruction.' });
      return;
    }
    const resp = await authedFetch('/api/clinician/care-plan/items', {
      method: 'POST',
      body: JSON.stringify({
        title: newGoalTitle.trim(),
        description: newGoalDesc.trim(),
        category: 'exercise',
        frequency: '3x / week',
      }),
    });
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok) {
      setStatusMessage({ type: 'error', text: data.message || data.reason || 'Unable to add care plan item.' });
      return;
    }
    setPatientCarePlan(data.carePlan);
    setNewGoalTitle('');
    setNewGoalDesc('');
    setStatusMessage({ type: 'success', text: 'New goal added to the patient care plan.' });
    await onRefreshBootstrap();
    await loadClinicianData();
  };

  const handleReleasePayout = async (txId: string) => {
    const resp = await authedFetch(`/api/payments/${encodeURIComponent(txId)}/release`, {
      method: 'POST',
    });
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok) {
      setStatusMessage({ type: 'error', text: data.error || 'Could not release escrow payout.' });
      return;
    }
    setStatusMessage({ type: 'success', text: `Released payout for receipt ${data.transaction?.receiptId}.` });
    await onRefreshBootstrap();
    await loadClinicianData();
  };

  const handleRefundPayment = async (txId: string) => {
    const resp = await authedFetch(`/api/payments/${encodeURIComponent(txId)}/refund`, {
      method: 'POST',
      body: JSON.stringify({ reason: 'Full refund issued from workspace ledger.' }),
    });
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok) {
      setStatusMessage({ type: 'error', text: data.error || 'Could not issue refund.' });
      return;
    }
    setConfirmRefundTxId(null);
    setStatusMessage({ type: 'success', text: `Refund recorded for receipt ${data.transaction?.receiptId}.` });
    await onRefreshBootstrap();
    await loadClinicianData();
  };

  const handleVerifyReceipt = async (txId: string) => {
    const resp = await authedFetch(`/api/payments/${encodeURIComponent(txId)}/verify`);
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok) {
      setTxVerifyMap((prev) => ({ ...prev, [txId]: { ok: false, error: data.error || 'Failed.' } }));
      return;
    }
    setTxVerifyMap((prev) => ({
      ...prev,
      [txId]: { ok: true, valid: Boolean(data.valid), digestPreview: data.digestPreview },
    }));
  };

  const payoutSummary = summarizeClinicianPayouts(paymentTransactions);
  const totalEarnings = formatCents(payoutSummary.netPayoutCents);

  const renderHeader = () => (
    <header className="bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 px-4 sm:px-8 py-3.5">
      <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={handleExit}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <ArrowLeft className="w-3.5 h-3.5" /> Patient App
          </button>
          <div>
            <h1 className="text-base font-bold text-slate-900 dark:text-white">
              Aven Clinician Workspace
            </h1>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Verified workspace sign-in · Strict role-based patient record isolation
            </p>
          </div>
        </div>

        {authStatus === 'authenticated' && session && (
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-blue-50 dark:bg-blue-950/50 text-[#2B6BF3] dark:text-blue-300 text-xs font-semibold">
              <UserCheck className="w-3.5 h-3.5" />
              {session.role === 'admin'
                ? 'Operations Admin'
                : activeClinician?.name || session.actorId}
            </span>
            <button
              type="button"
              onClick={() => {
                setAuthError(null);
                setSelectedRole(session.role);
                setSwitchModalOpen(true);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <RefreshCw className="w-3.5 h-3.5" /> Switch Account
            </button>
            <button
              type="button"
              onClick={handleSignOut}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-rose-200 dark:border-rose-800/60 text-rose-600 dark:text-rose-400 text-xs font-semibold hover:bg-rose-50 dark:hover:bg-rose-950/30"
            >
              <LogOut className="w-3.5 h-3.5" /> Sign Out
            </button>
          </div>
        )}
      </div>
    </header>
  );

  // --- Auth Gate ---
  if (authStatus !== 'authenticated' || !session) {
    return (
      <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
        {renderHeader()}
        <main className="max-w-lg mx-auto px-4 py-12">
          <div className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-6 sm:p-8 shadow-sm space-y-6">
            <div className="flex items-start gap-3">
              <div className="w-11 h-11 rounded-2xl bg-blue-50 dark:bg-blue-950/60 text-[#2B6BF3] flex items-center justify-center shrink-0">
                <KeyRound className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                  {authStatus === 'loading'
                    ? 'Checking workspace status...'
                    : authStatus === 'claim'
                      ? 'Set Up Clinician Workspace Passcode'
                      : 'Sign In to Clinician Workspace'}
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 leading-relaxed">
                  {authStatus === 'claim'
                    ? 'First-run setup: create a workspace passcode (8+ characters) stored as a salted hash. You can also set CLINICIAN_PORTAL_PASSCODE in server environment settings.'
                    : managedByEnv
                      ? 'Protected by the server-configured workspace passcode.'
                      : 'Enter your workspace passcode to start a short-lived signed session.'}
                </p>
              </div>
            </div>

            {authStatus === 'loading' ? (
              <p className="text-xs text-slate-500">Connecting to secure workspace...</p>
            ) : (
              <form onSubmit={authStatus === 'claim' ? submitClaim : submitLogin} className="space-y-4">
                <div className="grid grid-cols-2 gap-2">
                  {(['clinician', 'admin'] as const).map((r) => (
                    <button
                      key={r}
                      type="button"
                      onClick={() => setSelectedRole(r)}
                      className={`py-2.5 px-3 rounded-xl border text-xs font-semibold transition-colors ${
                        selectedRole === r
                          ? 'bg-[#2B6BF3] text-white border-[#2B6BF3]'
                          : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                      }`}
                    >
                      {r === 'clinician' ? 'Verified Clinician' : 'Operations Admin'}
                    </button>
                  ))}
                </div>

                {selectedRole === 'clinician' && (
                  <div>
                    <label htmlFor="workspace-clinician" className="block text-xs font-semibold mb-1.5">
                      Clinician Profile
                    </label>
                    <select
                      id="workspace-clinician"
                      value={selectedClinicianId}
                      onChange={(e) => setSelectedClinicianId(e.target.value)}
                      className="w-full px-3.5 pr-8 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                    >
                      {verifiedClinicians.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name} ({c.category})
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                <div>
                  <label htmlFor="workspace-passcode" className="block text-xs font-semibold mb-1.5">
                    {authStatus === 'claim' ? 'Create Workspace Passcode' : 'Workspace Passcode'}
                  </label>
                  <input
                    id="workspace-passcode"
                    type="password"
                    autoComplete={authStatus === 'claim' ? 'new-password' : 'current-password'}
                    placeholder={authStatus === 'claim' ? 'Minimum 8 characters' : 'Enter passcode'}
                    value={passcode}
                    onChange={(e) => setPasscode(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                  />
                </div>

                {authStatus === 'claim' && (
                  <div>
                    <label htmlFor="workspace-passcode-confirm" className="block text-xs font-semibold mb-1.5">
                      Confirm Passcode
                    </label>
                    <input
                      id="workspace-passcode-confirm"
                      type="password"
                      autoComplete="new-password"
                      placeholder="Re-enter passcode"
                      value={confirmPasscode}
                      onChange={(e) => setConfirmPasscode(e.target.value)}
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                    />
                  </div>
                )}

                {authError && (
                  <div className="rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/60 px-3.5 py-2.5 text-xs text-rose-700 dark:text-rose-300">
                    {authError}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={authBusy}
                  className="w-full py-2.5 px-4 rounded-xl bg-[#2B6BF3] hover:bg-blue-700 text-white text-sm font-semibold disabled:opacity-50 transition-colors"
                >
                  {authBusy
                    ? 'Verifying...'
                    : authStatus === 'claim'
                      ? 'Save Passcode & Enter Workspace'
                      : 'Sign In'}
                </button>
              </form>
            )}

            <div className="rounded-2xl bg-slate-50 dark:bg-slate-800/60 p-3.5 flex items-start gap-2.5 text-[11px] text-slate-500 dark:text-slate-400">
              <Lock className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
              <span>
                Patient reflections and appointments require a verified workspace token held only in memory—closing this portal immediately revokes access.
              </span>
            </div>
          </div>
        </main>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      {renderHeader()}

      <main className="max-w-7xl mx-auto px-4 sm:px-8 py-8 space-y-6">
        {statusMessage && (
          <div
            className={`rounded-2xl px-4 py-3 text-xs font-medium flex items-center justify-between gap-2 border ${
              statusMessage.type === 'success'
                ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200'
                : 'bg-rose-50 dark:bg-rose-950/40 border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-200'
            }`}
          >
            <span>{statusMessage.text}</span>
            <button
              type="button"
              onClick={() => setStatusMessage(null)}
              aria-label="Dismiss notification"
              className="opacity-70 hover:opacity-100"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* Top Metrics Strip */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-5">
            <p className="text-xs text-slate-500">Signed-In Role</p>
            <p className="text-sm font-bold text-emerald-600 dark:text-emerald-400 mt-1 flex items-center gap-1.5">
              <BadgeCheck className="w-4 h-4" />
              {session.role === 'admin'
                ? 'Operations Admin (No Clinical Reads)'
                : `Verified (${activeClinician?.licenseNumber || session.actorId})`}
            </p>
          </div>
          <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-5">
            <p className="text-xs text-slate-500">Upcoming & Active Sessions</p>
            <p className="text-2xl font-bold font-mono-tabular mt-1">
              {clinicianAppointments.filter((a) => a.status !== 'cancelled').length}
            </p>
          </div>
          <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-5">
            <p className="text-xs text-slate-500">Session Payouts (Period)</p>
            <p className="text-2xl font-bold font-mono-tabular mt-1 flex items-center gap-1">
              <DollarSign className="w-5 h-5 text-[#2B6BF3]" />
              {totalEarnings.replace('$', '')}
            </p>
          </div>
          <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-5 flex items-center justify-between">
            <div>
              <p className="text-xs text-slate-500">On-Demand Status</p>
              <p className="text-sm font-bold mt-1">
                {session.role === 'admin'
                  ? 'N/A for Admin'
                  : activeClinician?.availability.availableNow
                    ? 'Available Now'
                    : 'Scheduled Only'}
              </p>
            </div>
            {session.role === 'clinician' && (
              <button
                type="button"
                onClick={handleToggleAvailableNow}
                className={`px-3.5 py-2 rounded-xl text-xs font-semibold ${
                  activeClinician?.availability.availableNow
                    ? 'bg-emerald-600 text-white'
                    : 'bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-200'
                }`}
              >
                Toggle
              </button>
            )}
          </div>
        </div>

        {/* Navigation Tabs */}
        <div className="inline-flex flex-wrap rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-1 gap-1">
          {(
            [
              { id: 'requests', label: 'Requests & Schedule' },
              { id: 'payouts', label: 'Payouts & Ledger' },
              { id: 'availability', label: 'Availability & Pricing' },
              { id: 'patients', label: 'Authorized Patient Care' },
              { id: 'security', label: 'Access Controls & Audit' },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`px-4 py-2 rounded-xl text-xs font-semibold transition-colors ${
                tab === t.id
                  ? 'bg-[#2B6BF3] text-white'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {tab === 'requests' && (
          <div className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-6 space-y-4">
            <h2 className="text-base font-bold">Incoming Requests & Schedule</h2>
            {clinicianAppointments.length === 0 ? (
              <p className="text-xs text-slate-500">
                {session.role === 'admin'
                  ? 'Operational view only: no sessions assigned to the admin role.'
                  : 'No bookings assigned to this clinician yet.'}
              </p>
            ) : (
              <div className="space-y-3">
                {clinicianAppointments.map((appt) => (
                  <div
                    key={appt.id}
                    className="rounded-2xl border border-slate-200/80 dark:border-slate-800 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                  >
                    <div>
                      <p className="text-sm font-bold">
                        {appt.patientName} · <span className="text-[#2B6BF3]">{appt.status}</span>
                      </p>
                      <p className="text-xs text-slate-500 font-mono-tabular mt-0.5">
                        {appt.dateISO} at {appt.startTime} ({appt.durationMinutes} min) · {appt.mode} · ${appt.pricePaid}
                      </p>
                      <p className="text-xs text-slate-600 dark:text-slate-300 mt-1">{appt.reasonSummary}</p>
                    </div>
                    {appt.status === 'pending' && session.role === 'clinician' && (
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleAppointmentDecision(appt.id, 'confirmed')}
                          className="px-3.5 py-2 rounded-xl bg-emerald-600 text-white text-xs font-semibold inline-flex items-center gap-1"
                        >
                          <Check className="w-3.5 h-3.5" /> Accept
                        </button>
                        <button
                          type="button"
                          onClick={() => handleAppointmentDecision(appt.id, 'cancelled')}
                          className="px-3.5 py-2 rounded-xl border border-rose-200 text-rose-600 text-xs font-semibold inline-flex items-center gap-1"
                        >
                          <X className="w-3.5 h-3.5" /> Decline
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {tab === 'availability' && (
          <div className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-6 space-y-5">
            {activeClinician ? (
              <>
                <div className="flex items-center gap-2">
                  <CalendarClock className="w-5 h-5 text-[#2B6BF3]" />
                  <h2 className="text-base font-bold">Live Working Hours & Break Controls</h2>
                </div>
                <p className="text-xs text-slate-500">
                  Updates sync immediately to the patient booking calendar and prevent overlapping double bookings.
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
                  <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/60 space-y-2">
                    <p className="font-semibold">Shift Window</p>
                    <p className="font-mono-tabular text-sm">
                      {activeClinician.availability.startHour}:00 – {activeClinician.availability.endHour}:00
                    </p>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => handleUpdateHours(9, 17)}
                        className="px-3 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 font-semibold"
                      >
                        09:00–17:00
                      </button>
                      <button
                        type="button"
                        onClick={() => handleUpdateHours(10, 19)}
                        className="px-3 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 font-semibold"
                      >
                        10:00–19:00
                      </button>
                    </div>
                  </div>
                  <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/60 space-y-1">
                    <p className="font-semibold">Protected Break</p>
                    <p className="font-mono-tabular text-sm">
                      {activeClinician.availability.breakStartHour}:00 – {activeClinician.availability.breakEndHour}:00
                    </p>
                    <p className="text-slate-400">Automatically blocked on patient calendars</p>
                  </div>
                  <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/60 space-y-1">
                    <p className="font-semibold">Fee Structure</p>
                    <p className="font-mono-tabular text-sm">
                      Standard ${activeClinician.priceStandard} · Student ${activeClinician.priceStudent}
                    </p>
                    <p className="text-slate-400">
                      Sliding-scale min ${activeClinician.slidingScaleMin || activeClinician.priceStudent}
                    </p>
                  </div>
                </div>
              </>
            ) : (
              <p className="text-xs text-slate-500">
                Sign in as a verified clinician account to manage shift hours and availability.
              </p>
            )}
          </div>
        )}

        {tab === 'patients' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-6 rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-base font-bold">Authorized Patient Shared Reflections</h2>
                <button
                  type="button"
                  onClick={handleFetchPatientRecord}
                  className="px-3.5 py-2 rounded-xl bg-[#2B6BF3] text-white text-xs font-semibold"
                >
                  Request Chloe Brooke Record
                </button>
              </div>

              {rbacMessage && (
                <div
                  className={`rounded-xl p-3 text-xs font-medium ${
                    rbacMessage.allowed
                      ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-200'
                      : 'bg-rose-50 dark:bg-rose-950/40 text-rose-800 dark:text-rose-200'
                  }`}
                >
                  {rbacMessage.text}
                </div>
              )}

              <div className="space-y-3">
                {sharedJournals.map((j) => (
                  <div key={j.id} className="rounded-2xl border border-slate-200 dark:border-slate-800 p-4 text-xs space-y-1">
                    <div className="flex items-center justify-between">
                      <span className="font-bold">{j.moodEmoji} {j.moodLabel}</span>
                      <span className="font-mono-tabular text-slate-400">{j.dateISO} · Shared</span>
                    </div>
                    <p className="text-slate-700 dark:text-slate-200">{j.content}</p>
                  </div>
                ))}
                {sharedJournals.length === 0 && (
                  <p className="text-xs text-slate-500 flex items-center gap-1.5">
                    <Lock className="w-3.5 h-3.5 shrink-0" />
                    Private journal entries remain locked unless explicitly shared by the patient and accessed by their treating clinician.
                  </p>
                )}
              </div>
            </div>

            <div className="lg:col-span-6 rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-6 space-y-4">
              <h2 className="text-base font-bold">Clinician Care Plan Control</h2>
              <form onSubmit={handleAddCarePlanItem} className="space-y-3">
                <input
                  type="text"
                  placeholder="New goal or exercise title..."
                  value={newGoalTitle}
                  onChange={(e) => setNewGoalTitle(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
                />
                <input
                  type="text"
                  placeholder="Clinical instruction or practice step..."
                  value={newGoalDesc}
                  onChange={(e) => setNewGoalDesc(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
                />
                <button
                  type="submit"
                  disabled={session.role !== 'clinician'}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#2B6BF3] text-white text-xs font-semibold disabled:opacity-50"
                >
                  <Plus className="w-3.5 h-3.5" /> Add to Care Plan
                </button>
              </form>

              {patientCarePlan && (
                <div className="space-y-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                  {patientCarePlan.items.map((item) => (
                    <div key={item.id} className="text-xs p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60">
                      <p className="font-semibold">{item.title}</p>
                      <p className="text-slate-500 mt-0.5">{item.description}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {tab === 'payouts' && (
          <div className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-6 space-y-5">
            <div>
              <h2 className="text-base font-bold">
                {session.role === 'admin'
                  ? 'Operations Payment Reconciliation Ledger'
                  : 'Escrow & Payout Ledger'}
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                {session.role === 'admin'
                  ? 'Non-clinical ledger records across all receipts. Funds stay protected in escrow until completed sessions are settled.'
                  : 'Your personal session earnings, waived student/sliding-scale fees (0% platform fee), and escrow settlement status.'}
              </p>
            </div>

            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
              <div className="rounded-2xl bg-blue-50 dark:bg-blue-950/40 p-4">
                <p className="text-blue-700 dark:text-blue-300">Held in Escrow</p>
                <p className="text-xl font-bold font-mono-tabular text-blue-950 dark:text-blue-100 mt-1">
                  {formatCents(payoutSummary.escrowHeldCents)}
                </p>
              </div>
              <div className="rounded-2xl bg-emerald-50 dark:bg-emerald-950/40 p-4">
                <p className="text-emerald-700 dark:text-emerald-300">Released Payouts</p>
                <p className="text-xl font-bold font-mono-tabular text-emerald-950 dark:text-emerald-100 mt-1">
                  {formatCents(payoutSummary.releasedCents)}
                </p>
              </div>
              <div className="rounded-2xl bg-slate-50 dark:bg-slate-800/70 p-4">
                <p className="text-slate-600 dark:text-slate-300">Platform Fees</p>
                <p className="text-xl font-bold font-mono-tabular text-slate-900 dark:text-white mt-1">
                  {formatCents(payoutSummary.platformFeesCents)}
                </p>
              </div>
              <div className="rounded-2xl bg-rose-50 dark:bg-rose-950/40 p-4">
                <p className="text-rose-700 dark:text-rose-300">Refunded</p>
                <p className="text-xl font-bold font-mono-tabular text-rose-950 dark:text-rose-100 mt-1">
                  {formatCents(payoutSummary.refundedCents)}
                </p>
              </div>
            </div>

            {paymentTransactions.length === 0 ? (
              <p className="text-xs text-slate-500">No ledger transactions found for this account.</p>
            ) : (
              <div className="space-y-3">
                {paymentTransactions.map((tx) => {
                  const linkedAppt = clinicianAppointments.find((a) => a.id === tx.appointmentId);
                  const verify = txVerifyMap[tx.id];
                  const canRelease =
                    (tx.status === 'held_in_escrow' || tx.status === 'sliding_scale_subsidized') &&
                    (session.role === 'admin' || linkedAppt?.status === 'completed');
                  const canRefund =
                    tx.grossPaidCents - tx.refundedCents > 0 && tx.status !== 'refunded';

                  return (
                    <div
                      key={tx.id}
                      className="rounded-2xl border border-slate-200/80 dark:border-slate-800 p-4 space-y-2.5 text-xs"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div>
                          <p className="font-bold text-slate-900 dark:text-white font-mono-tabular">
                            {tx.receiptId} · {tx.clinicianName}
                          </p>
                          <p className="text-slate-500 mt-0.5">
                            {getPaymentStatusLabel(tx.status)} · {tx.rateTier.replace('_', ' ')} rate ·{' '}
                            {tx.provider === 'stripe' ? 'Stripe' : 'Escrow Sandbox'}
                          </p>
                        </div>
                        <div className="text-right font-mono-tabular">
                          <p className="font-bold text-slate-900 dark:text-white text-sm">
                            {formatCents(tx.grossPaidCents)}
                          </p>
                          <p className="text-[11px] text-slate-500">
                            Fee {formatCents(tx.platformFeeCents)}
                            {tx.refundedCents > 0 ? ` · Refunded ${formatCents(tx.refundedCents)}` : ''}
                          </p>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                        <button
                          type="button"
                          onClick={() => handleVerifyReceipt(tx.id)}
                          className="inline-flex items-center gap-1 text-[#2B6BF3] hover:underline font-semibold"
                        >
                          <ShieldCheck className="w-3.5 h-3.5" /> Verify Receipt HMAC
                        </button>
                        <div className="flex flex-wrap items-center gap-2">
                          {canRelease && (
                            <button
                              type="button"
                              onClick={() => handleReleasePayout(tx.id)}
                              className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold"
                            >
                              Release Payout
                            </button>
                          )}
                          {canRefund && confirmRefundTxId !== tx.id && (
                            <button
                              type="button"
                              onClick={() => setConfirmRefundTxId(tx.id)}
                              className="px-3 py-1.5 rounded-lg border border-rose-200 dark:border-rose-800 text-rose-600 dark:text-rose-400 font-semibold"
                            >
                              Issue Refund
                            </button>
                          )}
                          {canRefund && confirmRefundTxId === tx.id && (
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => setConfirmRefundTxId(null)}
                                className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 font-semibold"
                              >
                                Cancel
                              </button>
                              <button
                                type="button"
                                onClick={() => handleRefundPayment(tx.id)}
                                className="px-3 py-1.5 rounded-lg bg-rose-600 text-white font-semibold"
                              >
                                Confirm Full Refund
                              </button>
                            </div>
                          )}
                        </div>
                      </div>

                      {verify && (
                        <p
                          className={`text-[11px] font-mono-tabular ${
                            verify.ok && verify.valid
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : 'text-rose-600 dark:text-rose-400'
                          }`}
                        >
                          {verify.ok && verify.valid
                            ? `Integrity verified · ${verify.digestPreview}`
                            : verify.error || 'Receipt integrity mismatch.'}
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {tab === 'security' && (
          <div className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-6 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-bold flex items-center gap-2">
                  <ShieldCheck className="w-5 h-5 text-emerald-600" />
                  Server-Enforced Access Boundaries & Audit Log
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Every patient-record request is verified against your signed session. Switch to a non-treating clinician or Admin to see real server-side blocking.
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={handleFetchPatientRecord}
                  className="px-3.5 py-2 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-semibold inline-flex items-center gap-1.5"
                >
                  <ShieldAlert className="w-3.5 h-3.5" />
                  Test Record Access as Current Session
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAuthError(null);
                    setSwitchModalOpen(true);
                  }}
                  className="px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold"
                >
                  Sign In as Different Role
                </button>
              </div>
            </div>

            {rbacMessage && (
              <div
                className={`rounded-2xl p-4 text-xs font-medium ${
                  rbacMessage.allowed
                    ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-200'
                    : 'bg-rose-50 dark:bg-rose-950/40 text-rose-800 dark:text-rose-200'
                }`}
              >
                {rbacMessage.text}
              </div>
            )}

            <div className="space-y-2 max-h-72 overflow-y-auto">
              {auditLogs.length === 0 ? (
                <p className="text-xs text-slate-500">No scoped audit events yet.</p>
              ) : (
                auditLogs.map((log) => (
                  <div
                    key={log.id}
                    className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-800/50 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                  >
                    <div>
                      <span
                        className={`font-bold ${
                          log.allowed ? 'text-emerald-600' : 'text-rose-600'
                        }`}
                      >
                        {log.allowed ? 'ALLOWED' : 'BLOCKED'}
                      </span>{' '}
                      · {log.action} ({log.actorRole}: {log.actorId})
                      <p className="text-slate-500 mt-0.5">{log.reason}</p>
                    </div>
                    <span className="font-mono-tabular text-[11px] text-slate-400">
                      {log.timestamp.slice(0, 19).replace('T', ' ')}
                    </span>
                  </div>
                ))
              )}
            </div>
          </div>
        )}
      </main>

      {/* Switch Account Modal */}
      {switchModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 backdrop-blur-sm p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="switch-account-title"
        >
          <div className="w-full max-w-md rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between">
              <h3 id="switch-account-title" className="text-base font-bold">
                Switch Workspace Account
              </h3>
              <button
                type="button"
                onClick={() => setSwitchModalOpen(false)}
                aria-label="Close switch account dialog"
                className="p-1.5 rounded-full hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Re-authenticate with your workspace passcode to receive a fresh server-signed token for another role or clinician.
            </p>
            <form onSubmit={submitLogin} className="space-y-3">
              <div className="grid grid-cols-2 gap-2">
                {(['clinician', 'admin'] as const).map((r) => (
                  <button
                    key={r}
                    type="button"
                    onClick={() => setSelectedRole(r)}
                    className={`py-2 px-3 rounded-xl border text-xs font-semibold ${
                      selectedRole === r
                        ? 'bg-[#2B6BF3] text-white border-[#2B6BF3]'
                        : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700'
                    }`}
                  >
                    {r === 'clinician' ? 'Clinician' : 'Admin'}
                  </button>
                ))}
              </div>
              {selectedRole === 'clinician' && (
                <select
                  value={selectedClinicianId}
                  onChange={(e) => setSelectedClinicianId(e.target.value)}
                  aria-label="Select clinician account"
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
                >
                  {verifiedClinicians.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} ({c.category})
                    </option>
                  ))}
                </select>
              )}
              <input
                type="password"
                placeholder="Workspace passcode"
                value={passcode}
                onChange={(e) => setPasscode(e.target.value)}
                aria-label="Workspace passcode"
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
              />
              {authError && <p className="text-xs text-rose-600">{authError}</p>}
              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setSwitchModalOpen(false)}
                  className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={authBusy}
                  className="px-4 py-2 rounded-xl bg-[#2B6BF3] text-white text-xs font-semibold disabled:opacity-50"
                >
                  {authBusy ? 'Signing in...' : 'Authenticate'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
