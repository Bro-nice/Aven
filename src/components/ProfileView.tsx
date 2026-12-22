import React, { useEffect, useState } from 'react';
import {
  Check,
  Download,
  Lock,
  Moon,
  Receipt,
  Share2,
  ShieldCheck,
  Smartphone,
  Stethoscope,
  Sun,
  Trash2,
  UserCheck,
} from 'lucide-react';
import type {
  Appointment,
  AuditLogEntry,
  PatientProfile,
  PaymentTransaction,
} from '../lib/types';
import { generateAppointmentsCSV } from '../lib/calendar';
import {
  dollarsToCents,
  formatCents,
  getPaymentStatusLabel,
  summarizeClinicianPayouts,
} from '../lib/payments';
import type { SafeguardingPolicy } from '../lib/safeguarding';
import { isValidEmail } from '../lib/validation';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

interface ProfileViewProps {
  patient: PatientProfile;
  safeguarding: SafeguardingPolicy;
  appointments: Appointment[];
  paymentTransactions?: PaymentTransaction[];
  auditLogs: AuditLogEntry[];
  darkMode: boolean;
  onToggleDark: () => void;
  onUpdateProfile: (updates: Partial<PatientProfile>) => Promise<void>;
  onRequestGuardianConsent: (email: string) => Promise<{ ok: boolean; previewCode?: string }>;
  onConfirmGuardianConsent: (code: string) => Promise<boolean>;
  onVerifyPaymentReceipt: (
    paymentId: string
  ) => Promise<{ ok: boolean; valid?: boolean; digestPreview?: string; checkedAt?: string; error?: string }>;
  onExportData: () => Promise<void>;
  onClearJournals: (mode: 'private_only' | 'all') => Promise<void>;
  onDeleteMyData: () => Promise<boolean>;
  onOpenCookieSettings: () => void;
  onOpenClinicianPortal: () => void;
  onReopenOnboarding: () => void;
  onNotify: (type: 'error' | 'success', msg: string) => void;
}

export const ProfileView: React.FC<ProfileViewProps> = ({
  patient,
  safeguarding,
  appointments,
  paymentTransactions = [],
  auditLogs,
  darkMode,
  onToggleDark,
  onUpdateProfile,
  onRequestGuardianConsent,
  onConfirmGuardianConsent,
  onVerifyPaymentReceipt,
  onExportData,
  onClearJournals,
  onDeleteMyData,
  onOpenCookieSettings,
  onOpenClinicianPortal,
  onReopenOnboarding,
  onNotify,
}) => {
  const [guardianEmail, setGuardianEmail] = useState(patient.guardianEmail || '');
  const [guardianCode, setGuardianCode] = useState('');
  const [guardianPreviewCode, setGuardianPreviewCode] = useState<string | null>(null);
  const [awaitingGuardianCode, setAwaitingGuardianCode] = useState(false);
  const [saving, setSaving] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [clearStep, setClearStep] = useState<'idle' | 'confirm_private' | 'confirm_all'>('idle');
  const [deleteAccountStep, setDeleteAccountStep] = useState<'idle' | 'confirm'>('idle');
  const [deleteConfirmText, setDeleteConfirmText] = useState('');
  const [installPrompt, setInstallPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [showInstallHelp, setShowInstallHelp] = useState(false);
  const [receiptChecks, setReceiptChecks] = useState<
    Record<string, { ok: boolean; valid?: boolean; digestPreview?: string; error?: string }>
  >({});
  const [expandedTxId, setExpandedTxId] = useState<string | null>(null);

  useEffect(() => {
    const handler = (e: Event) => {
      e.preventDefault();
      setInstallPrompt(e as BeforeInstallPromptEvent);
    };
    window.addEventListener('beforeinstallprompt', handler);
    return () => window.removeEventListener('beforeinstallprompt', handler);
  }, []);

  const handleToggleDiscreet = async () => {
    setSaving(true);
    try {
      await onUpdateProfile({ discreetNotifications: !patient.discreetNotifications });
    } finally {
      setSaving(false);
    }
  };

  const handleRequestGuardianCode = async () => {
    const trimmed = guardianEmail.trim();
    if (!isValidEmail(trimmed)) {
      onNotify('error', 'Enter a valid parent or legal guardian email address.');
      return;
    }
    setSaving(true);
    try {
      const res = await onRequestGuardianConsent(trimmed);
      if (res.ok) {
        setAwaitingGuardianCode(true);
        setGuardianPreviewCode(res.previewCode || null);
      }
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmGuardianCode = async () => {
    const cleaned = guardianCode.replace(/\D/g, '');
    if (cleaned.length !== 6) {
      onNotify('error', 'Enter the 6-digit verification code.');
      return;
    }
    setSaving(true);
    try {
      const ok = await onConfirmGuardianConsent(cleaned);
      if (ok) {
        setAwaitingGuardianCode(false);
        setGuardianPreviewCode(null);
        setGuardianCode('');
      }
    } finally {
      setSaving(false);
    }
  };

  const handleInstallClick = async () => {
    if (installPrompt) {
      await installPrompt.prompt();
      const choice = await installPrompt.userChoice;
      if (choice.outcome === 'accepted') {
        onNotify('success', 'Aven is being added to your device.');
      }
      setInstallPrompt(null);
      return;
    }
    setShowInstallHelp((prev) => !prev);
  };

  const handleShareSupportLink = async () => {
    const shareText = `Here is a calm, private wellbeing space if you ever want to check in or talk with a verified professional: ${window.location.origin}`;
    try {
      await navigator.clipboard.writeText(shareText);
      onNotify('success', 'Discreet support link copied to clipboard.');
    } catch {
      onNotify('error', 'Could not access clipboard. Copy the page URL from your browser bar.');
    }
  };

  const handleExport = async () => {
    setExporting(true);
    try {
      await onExportData();
    } finally {
      setExporting(false);
    }
  };

  const handleConfirmClear = async (mode: 'private_only' | 'all') => {
    setSaving(true);
    try {
      await onClearJournals(mode);
      setClearStep('idle');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-[28px] font-bold tracking-tight text-slate-900 dark:text-white">
            Profile, Privacy &amp; Safeguarding
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-0.5">
            Control your confidentiality preferences, youth safeguards, data export, receipts, and device setup.
          </p>
        </div>

        <button
          type="button"
          onClick={onOpenClinicianPortal}
          className="inline-flex items-center justify-center gap-2 min-h-[44px] px-5 py-2.5 rounded-full bg-slate-900 hover:bg-slate-800 dark:bg-white dark:hover:bg-slate-100 text-white dark:text-slate-900 text-xs font-semibold shadow-sm transition-colors whitespace-nowrap shrink-0"
        >
          <Stethoscope className="w-4 h-4" />
          Open Clinician Workspace
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left: Safeguarding & Preferences */}
        <div className="lg:col-span-7 space-y-6">
          <div className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-6 shadow-sm space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-base font-bold text-slate-900 dark:text-white">
                  Account & Jurisdiction Safeguarding
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {patient.displayName} · Age Group {patient.ageGroup} · {patient.country}
                </p>
              </div>
              <button
                type="button"
                onClick={onReopenOnboarding}
                className="text-xs font-semibold text-[#2B6BF3] hover:underline"
              >
                Edit Preferences
              </button>
            </div>

            <div className="rounded-2xl bg-blue-50/70 dark:bg-blue-950/30 border border-blue-200/70 dark:border-blue-800/40 p-4 space-y-2">
              <p className="text-xs font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
                <ShieldCheck className="w-4 h-4 text-[#2B6BF3]" />
                {safeguarding.isMinor ? 'Teenager / Minor Safeguarding Active' : 'Adult Confidentiality Active'}
              </p>
              <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                {safeguarding.legalBasisNote}
              </p>
              <ul className="space-y-1 pt-1">
                {safeguarding.confidentialityLimits.map((lim) => (
                  <li key={lim} className="text-xs text-slate-600 dark:text-slate-300 flex items-start gap-1.5">
                    <Check className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" />
                    <span>{lim}</span>
                  </li>
                ))}
              </ul>
            </div>

            {/* Guardian Consent Workflow for Minors */}
            {safeguarding.requiresGuardianConsent && (
              <div className="rounded-2xl border border-amber-200 dark:border-amber-800/60 bg-amber-50/60 dark:bg-amber-950/30 p-4 space-y-3">
                <p className="text-xs font-bold text-amber-950 dark:text-amber-100 flex items-center gap-1.5">
                  <UserCheck className="w-4 h-4" />
                  Guardian Consent Status: {patient.guardianConsentStatus.toUpperCase()}
                </p>
                {patient.guardianConsentStatus !== 'verified' ? (
                  <div className="space-y-2.5">
                    <div className="flex flex-col sm:flex-row gap-2">
                      <input
                        type="email"
                        aria-label="Parent or legal guardian email"
                        placeholder="Parent / Guardian email for consent code..."
                        value={guardianEmail}
                        onChange={(e) => setGuardianEmail(e.target.value)}
                        className="flex-1 px-3 py-2 rounded-xl border border-amber-300 dark:border-amber-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-white"
                      />
                      <button
                        type="button"
                        disabled={saving}
                        onClick={handleRequestGuardianCode}
                        className="px-4 py-2 rounded-xl bg-amber-900 text-white text-xs font-semibold whitespace-nowrap disabled:opacity-50"
                      >
                        {awaitingGuardianCode ? 'Resend Code' : 'Send Verification Code'}
                      </button>
                    </div>

                    {awaitingGuardianCode && (
                      <div className="space-y-2 pt-1">
                        {guardianPreviewCode && (
                          <p className="text-[11px] text-amber-900 dark:text-amber-200 bg-white/70 dark:bg-slate-900/60 px-3 py-2 rounded-xl border border-amber-200 dark:border-amber-800">
                            Preview mode code (sent by email in production):{' '}
                            <strong className="font-mono-tabular tracking-widest">{guardianPreviewCode}</strong>
                          </p>
                        )}
                        <div className="flex flex-col sm:flex-row gap-2">
                          <input
                            type="text"
                            inputMode="numeric"
                            maxLength={6}
                            aria-label="6-digit guardian verification code"
                            placeholder="Enter 6-digit code"
                            value={guardianCode}
                            onChange={(e) => setGuardianCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                            className="flex-1 px-3 py-2 rounded-xl border border-amber-300 dark:border-amber-700 bg-white dark:bg-slate-900 text-xs font-mono-tabular tracking-widest text-slate-900 dark:text-white"
                          />
                          <button
                            type="button"
                            disabled={saving || guardianCode.length !== 6}
                            onClick={handleConfirmGuardianCode}
                            className="px-4 py-2 rounded-xl bg-emerald-700 text-white text-xs font-semibold whitespace-nowrap disabled:opacity-50"
                          >
                            Verify Code
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                ) : (
                  <p className="text-xs text-emerald-700 dark:text-emerald-300">
                    Guardian consent verified ({patient.guardianEmail}). Your private reflections remain locked unless you choose to share them.
                  </p>
                )}
              </div>
            )}

            {/* Discreet Notifications, Theme & Rate Status */}
            <div className="divide-y divide-slate-100 dark:divide-slate-800 pt-2">
              <div className="py-3 flex items-center justify-between gap-4">
                <div>
                  <p className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
                    <Lock className="w-4 h-4 text-slate-400" />
                    Discreet Device Notifications
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Hides clinician names & session topics in alerts and downloaded calendar invites.
                  </p>
                </div>
                <button
                  type="button"
                  disabled={saving}
                  onClick={handleToggleDiscreet}
                  className={`inline-flex items-center justify-center min-w-[116px] min-h-[36px] px-4 py-1.5 rounded-full text-xs font-semibold transition-colors shrink-0 ${
                    patient.discreetNotifications
                      ? 'bg-[#2B6BF3] hover:bg-blue-700 text-white shadow-xs'
                      : 'bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-200'
                  }`}
                >
                  {patient.discreetNotifications ? 'Enabled' : 'Disabled'}
                </button>
              </div>

              <div className="py-3.5 flex items-center justify-between gap-4">
                <div>
                  <p className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
                    {darkMode ? <Moon className="w-4 h-4 text-slate-400" /> : <Sun className="w-4 h-4 text-slate-400" />}
                    Appearance Theme
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Switch between soft daylight and calm low-glare dark mode.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={onToggleDark}
                  className="inline-flex items-center justify-center min-w-[116px] min-h-[36px] px-4 py-1.5 rounded-full bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-xs font-semibold text-slate-800 dark:text-slate-100 transition-colors shrink-0"
                >
                  {darkMode ? 'Dark Mode' : 'Light Mode'}
                </button>
              </div>

              <div className="py-3.5 flex items-center justify-between gap-4">
                <div>
                  <p className="text-sm font-semibold text-slate-900 dark:text-white">
                    Student &amp; Youth Accessible Rate
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Discount eligibility is verified server-side to protect sliding-scale availability for students.
                  </p>
                </div>
                <span
                  className={`inline-flex items-center justify-center min-w-[116px] min-h-[36px] px-3.5 py-1.5 rounded-full text-xs font-semibold shrink-0 ${
                    patient.studentEligible
                      ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {patient.studentEligible ? 'Verified Active' : 'Standard Rate'}
                </span>
              </div>
            </div>
          </div>

          {/* Data Ownership & Cross-OS Install */}
          <div className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-6 shadow-sm space-y-4">
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              Your Data Controls & Device Setup
            </h2>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <button
                type="button"
                onClick={handleInstallClick}
                className="inline-flex items-center justify-center gap-2 min-h-[42px] px-4 py-2 rounded-full bg-blue-50 dark:bg-blue-950/40 text-[#2B6BF3] dark:text-blue-300 border border-blue-200/70 dark:border-blue-800/50 text-xs font-semibold hover:bg-blue-100/70 transition-colors"
              >
                <Smartphone className="w-4 h-4 shrink-0" />
                Install Aven App
              </button>

              <button
                type="button"
                disabled={exporting}
                onClick={handleExport}
                className="inline-flex items-center justify-center gap-2 min-h-[42px] px-4 py-2 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-100 text-xs font-semibold hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors disabled:opacity-50"
              >
                <Download className="w-4 h-4 shrink-0" />
                {exporting ? 'Preparing...' : 'Export My Data'}
              </button>

              <button
                type="button"
                onClick={handleShareSupportLink}
                className="inline-flex items-center justify-center gap-2 min-h-[42px] px-4 py-2 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-100 text-xs font-semibold hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors"
              >
                <Share2 className="w-4 h-4 shrink-0" />
                Copy Support Link
              </button>
            </div>

            {showInstallHelp && (
              <div className="rounded-2xl bg-slate-50 dark:bg-slate-800/60 p-4 text-xs text-slate-600 dark:text-slate-300 space-y-1.5">
                <p className="font-semibold text-slate-900 dark:text-white">
                  Install Aven on any phone, tablet, or computer
                </p>
                <p><strong>iPhone / iPad (Safari):</strong> Tap Share → &ldquo;Add to Home Screen&rdquo;.</p>
                <p><strong>Android (Chrome):</strong> Tap the menu (⋮) → &ldquo;Install app&rdquo;.</p>
                <p><strong>Windows / macOS / Linux (Chrome or Edge):</strong> Click the install icon in the address bar.</p>
                <p className="text-[11px] text-slate-400">
                  Private reflections and health API responses are never stored in the offline shell cache.
                </p>
              </div>
            )}

            <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2.5">
              <p className="text-xs font-semibold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                <Trash2 className="w-3.5 h-3.5 text-rose-500" />
                Remove Reflections
              </p>
              {clearStep === 'idle' ? (
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => setClearStep('confirm_private')}
                    className="min-h-[40px] px-4 py-2 rounded-full border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
                  >
                    Clear Private Journals
                  </button>
                  <button
                    type="button"
                    onClick={() => setClearStep('confirm_all')}
                    className="min-h-[40px] px-4 py-2 rounded-full border border-rose-200 dark:border-rose-800/60 text-xs font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 transition-colors"
                  >
                    Clear All Journals
                  </button>
                </div>
              ) : (
                <div className="rounded-2xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/60 p-3.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="text-rose-800 dark:text-rose-200 font-medium">
                    {clearStep === 'confirm_private'
                      ? 'Permanently delete all private (unshared) reflections?'
                      : 'Permanently delete every reflection including shared ones?'}
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setClearStep('idle')}
                      className="px-3 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 font-semibold"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() =>
                        handleConfirmClear(clearStep === 'confirm_private' ? 'private_only' : 'all')
                      }
                      className="min-h-[44px] px-3.5 py-1.5 rounded-lg bg-rose-600 text-white font-semibold disabled:opacity-50"
                    >
                      Confirm Delete
                    </button>
                  </div>
                </div>
              )}
            </div>

            <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Privacy Rights (GDPR &amp; CCPA)
                </p>
                <button
                  type="button"
                  onClick={onOpenCookieSettings}
                  className="min-h-[40px] px-4 py-1.5 rounded-full bg-slate-100 dark:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors"
                >
                  Cookie Preferences
                </button>
              </div>
              {deleteAccountStep === 'idle' ? (
                <button
                  type="button"
                  onClick={() => setDeleteAccountStep('confirm')}
                  className="min-h-[44px] px-5 py-2 rounded-full border border-rose-300 dark:border-rose-800 text-xs font-semibold text-rose-700 dark:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors"
                >
                  Delete My Data
                </button>
              ) : (
                <div className="rounded-2xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/60 p-4 space-y-2.5 text-xs">
                  <p className="text-rose-900 dark:text-rose-100 font-semibold">
                    Permanently erase all reflections, saved lists, notifications, and reset your profile?
                  </p>
                  <label htmlFor="delete-confirm-input" className="block text-rose-800 dark:text-rose-200">
                    Type <strong className="font-mono-tabular">DELETE_MY_DATA</strong> to confirm:
                  </label>
                  <input
                    id="delete-confirm-input"
                    type="text"
                    value={deleteConfirmText}
                    onChange={(e) => setDeleteConfirmText(e.target.value)}
                    placeholder="DELETE_MY_DATA"
                    className="w-full min-h-[44px] px-3 rounded-xl border border-rose-300 dark:border-rose-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white font-mono-tabular"
                  />
                  <div className="flex items-center justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setDeleteAccountStep('idle');
                        setDeleteConfirmText('');
                      }}
                      className="min-h-[44px] px-3.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 font-semibold"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      disabled={saving || deleteConfirmText.trim() !== 'DELETE_MY_DATA'}
                      onClick={async () => {
                        setSaving(true);
                        try {
                          const ok = await onDeleteMyData();
                          if (ok) {
                            setDeleteAccountStep('idle');
                            setDeleteConfirmText('');
                          }
                        } finally {
                          setSaving(false);
                        }
                      }}
                      className="min-h-[44px] px-4 rounded-lg bg-rose-600 text-white font-semibold disabled:opacity-50"
                    >
                      Erase My Data
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Right: Payment Receipts & Security Audit Log */}
        <div className="lg:col-span-5 space-y-6">
          <div className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-6 shadow-sm space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <Receipt className="w-4 h-4 text-[#2B6BF3]" />
                Payment Ledger & Receipts
              </h2>
              <button
                type="button"
                onClick={() => {
                  const csv = generateAppointmentsCSV(appointments, paymentTransactions);
                  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
                  const url = URL.createObjectURL(blob);
                  const link = document.createElement('a');
                  link.href = url;
                  link.download = 'aven-payment-ledger.csv';
                  link.click();
                  URL.revokeObjectURL(url);
                }}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full border border-slate-200 dark:border-slate-700 text-[11px] font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
              >
                <Download className="w-3 h-3" /> CSV
              </button>
            </div>

            {(() => {
              const totals = summarizeClinicianPayouts(paymentTransactions);
              return (
                <div className="grid grid-cols-3 gap-2 text-center text-[11px]">
                  <div className="rounded-xl bg-slate-50 dark:bg-slate-800/70 p-2">
                    <p className="text-slate-500 dark:text-slate-400">Paid</p>
                    <p className="font-bold font-mono-tabular text-slate-900 dark:text-white mt-0.5">
                      {formatCents(totals.grossCollectedCents)}
                    </p>
                  </div>
                  <div className="rounded-xl bg-emerald-50 dark:bg-emerald-950/40 p-2">
                    <p className="text-emerald-700 dark:text-emerald-300">Refunded</p>
                    <p className="font-bold font-mono-tabular text-emerald-800 dark:text-emerald-200 mt-0.5">
                      {formatCents(totals.refundedCents)}
                    </p>
                  </div>
                  <div className="rounded-xl bg-blue-50 dark:bg-blue-950/40 p-2">
                    <p className="text-blue-700 dark:text-blue-300">Receipts</p>
                    <p className="font-bold font-mono-tabular text-blue-800 dark:text-blue-200 mt-0.5">
                      {paymentTransactions.length || appointments.length}
                    </p>
                  </div>
                </div>
              );
            })()}

            <div className="space-y-2.5">
              {(paymentTransactions.length > 0 ? paymentTransactions : []).map((tx) => {
                const verifyState = receiptChecks[tx.id];
                const expanded = expandedTxId === tx.id;
                return (
                  <div
                    key={tx.id}
                    className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/60 dark:border-slate-700/60 text-xs space-y-2"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="font-semibold text-slate-900 dark:text-white">{tx.clinicianName}</p>
                        <p className="text-slate-500 font-mono-tabular text-[11px]">
                          {tx.receiptId} · {tx.rateTier.replace('_', ' ')}
                        </p>
                      </div>
                      <div className="text-right">
                        <p className="font-bold font-mono-tabular text-slate-900 dark:text-white">
                          {formatCents(tx.grossPaidCents)}
                        </p>
                        <p className="text-[11px] text-slate-500">{getPaymentStatusLabel(tx.status)}</p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-slate-200/70 dark:border-slate-700/70 text-[11px]">
                      <span className="text-slate-500 font-mono-tabular">
                        Fee {formatCents(tx.platformFeeCents)}
                        {tx.refundedCents > 0 ? ` · Ref ${formatCents(tx.refundedCents)}` : ''}
                      </span>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={async () => {
                            const res = await onVerifyPaymentReceipt(tx.id);
                            setReceiptChecks((prev) => ({ ...prev, [tx.id]: res }));
                            if (res.ok && res.valid) {
                              onNotify('success', `Receipt ${tx.receiptId} integrity verified.`);
                            } else {
                              onNotify('error', res.error || 'Receipt verification failed.');
                            }
                          }}
                          className="inline-flex items-center gap-1 text-[#2B6BF3] hover:underline font-semibold"
                        >
                          <ShieldCheck className="w-3 h-3" /> Verify
                        </button>
                        <button
                          type="button"
                          onClick={() => setExpandedTxId(expanded ? null : tx.id)}
                          className="text-slate-600 dark:text-slate-300 hover:underline font-medium"
                        >
                          {expanded ? 'Hide log' : 'Timeline'}
                        </button>
                      </div>
                    </div>

                    {verifyState && (
                      <p
                        className={`text-[11px] font-mono-tabular ${
                          verifyState.ok && verifyState.valid
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : 'text-rose-600 dark:text-rose-400'
                        }`}
                      >
                        {verifyState.ok && verifyState.valid
                          ? `Verified HMAC digest ${verifyState.digestPreview}`
                          : verifyState.error || 'Integrity check failed.'}
                      </p>
                    )}

                    {expanded && (
                      <div className="space-y-1 pt-1 border-t border-slate-200/70 dark:border-slate-700/70 text-[11px] text-slate-600 dark:text-slate-300">
                        {tx.events.map((ev) => (
                          <div key={ev.id} className="flex justify-between gap-2">
                            <span>{ev.note}</span>
                            <span className="font-mono-tabular shrink-0">{formatCents(ev.amountCents)}</span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}

              {paymentTransactions.length === 0 &&
                appointments.map((a) => (
                  <div
                    key={a.id}
                    className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-800/60 flex items-center justify-between gap-2 text-xs"
                  >
                    <div>
                      <p className="font-semibold text-slate-900 dark:text-white">{a.clinicianName}</p>
                      <p className="text-slate-500 font-mono-tabular">
                        {a.receiptId} · {a.dateISO}
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="font-bold font-mono-tabular text-slate-900 dark:text-white">
                        {formatCents(dollarsToCents(a.pricePaid))}
                      </p>
                      <p className="text-[11px] text-slate-500">{a.paymentStatus.replaceAll('_', ' ')}</p>
                    </div>
                  </div>
                ))}
            </div>
          </div>

          <div className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-6 shadow-sm space-y-3">
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              Access Activity Log
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Every access check on your clinical records is recorded to protect your confidentiality.
            </p>
            <div className="space-y-2">
              {auditLogs.slice(0, 6).map((log) => {
                const readableAction = log.action
                  .toLowerCase()
                  .split('_')
                  .map((w) => (w ? w[0].toUpperCase() + w.slice(1) : ''))
                  .join(' ');
                const readableRole = log.actorRole
                  ? log.actorRole[0].toUpperCase() + log.actorRole.slice(1).replaceAll('_', ' ')
                  : 'System';
                return (
                  <div
                    key={log.id}
                    className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-800/50 border border-slate-100 dark:border-slate-800 text-[11px] space-y-1"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-slate-900 dark:text-white">
                        {readableAction}
                      </span>
                      <span className="flex items-center gap-2 shrink-0">
                        <span
                          className={`font-semibold ${
                            log.allowed
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : 'text-rose-600 dark:text-rose-400'
                          }`}
                        >
                          {log.allowed ? 'Allowed' : 'Blocked'}
                        </span>
                        <span className="text-slate-400">· {readableRole}</span>
                      </span>
                    </div>
                    <p className="text-slate-500 dark:text-slate-400 leading-relaxed">{log.reason}</p>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
