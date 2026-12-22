import React, { useEffect } from 'react';
import { FileText, Lock, ShieldCheck, X } from 'lucide-react';

export type LegalDocType = 'privacy' | 'terms' | 'accessibility' | null;

interface LegalModalProps {
  doc: LegalDocType;
  onClose: () => void;
  onOpenCookieSettings: () => void;
}

export const LegalModal: React.FC<LegalModalProps> = ({
  doc,
  onClose,
  onOpenCookieSettings,
}) => {
  useEffect(() => {
    if (!doc) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [doc, onClose]);

  if (!doc) return null;

  const isPrivacy = doc === 'privacy';
  const isTerms = doc === 'terms';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 backdrop-blur-sm p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="legal-modal-title"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-6 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            {isPrivacy && <Lock className="w-5 h-5 text-[#2B6BF3]" />}
            {isTerms && <FileText className="w-5 h-5 text-[#2B6BF3]" />}
            {doc === 'accessibility' && <ShieldCheck className="w-5 h-5 text-emerald-600" />}
            <h2 id="legal-modal-title" className="text-lg font-bold text-slate-900 dark:text-white">
              {isPrivacy
                ? 'Privacy Policy & Data Rights'
                : isTerms
                  ? 'Terms of Service & Care Boundaries'
                  : 'Accessibility Statement (WCAG 2.2 AA)'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close legal dialog"
            className="min-h-[44px] min-w-[44px] rounded-full flex items-center justify-center text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="px-6 py-5 space-y-4 max-h-[65vh] overflow-y-auto text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
          {isPrivacy && (
            <>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Last updated: December 2026 · GDPR & CCPA aligned controls
              </p>
              <section className="space-y-1.5">
                <h3 className="font-bold text-slate-900 dark:text-white">Data Minimization</h3>
                <p>
                  Aven collects only what is needed to coordinate appointments, verify youth safeguarding requirements, and store reflections you explicitly submit. Emotional reflections and journal entries are never sold or shared with advertising networks.
                </p>
              </section>
              <section className="space-y-1.5">
                <h3 className="font-bold text-slate-900 dark:text-white">Confidentiality & Security Safeguards</h3>
                <p>
                  Session tokens stay in browser memory rather than persistent local storage. Payment quotes and receipts are verified with server-side HMAC-SHA256 digests, and HTTP-only, secure, partitioned cookies are used only to remember your privacy preference.
                </p>
              </section>
              <section className="space-y-1.5">
                <h3 className="font-bold text-slate-900 dark:text-white">Your Rights (Export & Delete)</h3>
                <p>
                  You can export a copy of your personal data as JSON/CSV or permanently delete private reflections and reset your account data anytime from <strong>Profile → Your Data Controls</strong>.
                </p>
              </section>
              <section className="space-y-1.5">
                <h3 className="font-bold text-slate-900 dark:text-white">Cookie & Storage Preferences</h3>
                <p>
                  Essential storage is required for session security, accessibility, and light/dark appearance. Optional analytics cookies remain disabled unless you explicitly opt in.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenCookieSettings();
                  }}
                  className="mt-1 inline-flex items-center px-4 min-h-[44px] rounded-xl bg-blue-50 dark:bg-blue-950/50 text-[#2B6BF3] dark:text-blue-300 text-xs font-semibold hover:bg-blue-100 transition-colors"
                >
                  Manage Cookie Preferences
                </button>
              </section>
            </>
          )}

          {isTerms && (
            <>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Last updated: December 2026
              </p>
              <section className="space-y-1.5">
                <h3 className="font-bold text-slate-900 dark:text-white">Platform Purpose & Non-Emergency Scope</h3>
                <p>
                  Aven connects individuals and families directly with real, licensed mental health professionals and gives you a private space for personal reflections and care notes. It does not diagnose, prescribe, or replace emergency medical care.
                </p>
              </section>
              <section className="space-y-1.5">
                <h3 className="font-bold text-slate-900 dark:text-white">Booking & Escrow Cancellation Policy</h3>
                <p>
                  Sessions booked through Aven hold funds safely until completion. Cancellations made 12 or more hours prior to the session qualify for a full refund; cancellations inside 12 hours qualify for a 50% refund under the transparent refund policy shown before confirming.
                </p>
              </section>
              <section className="space-y-1.5">
                <h3 className="font-bold text-slate-900 dark:text-white">Youth Safeguarding</h3>
                <p>
                  Age-appropriate confidentiality rules and guardian consent checks apply based on the selected jurisdiction. Immediate safety concerns are always escalated to verified human crisis helplines.
                </p>
              </section>
            </>
          )}

          {doc === 'accessibility' && (
            <>
              <section className="space-y-1.5">
                <h3 className="font-bold text-slate-900 dark:text-white">Our Commitment</h3>
                <p>
                  Aven is designed to meet WCAG 2.2 Level AA principles across keyboard navigation, screen readers, touch devices, and low-sensory motion preferences.
                </p>
              </section>
              <ul className="list-disc pl-5 space-y-1.5">
                <li>Full keyboard operability with high-contrast 3px focus indicators and a &ldquo;Skip to main content&rdquo; link.</li>
                <li>Every dialog and drawer closes cleanly with the <strong>Escape</strong> key.</li>
                <li>Touch targets on navigation, actions, and controls maintain comfortable ≥44px sizing on mobile devices.</li>
                <li>Form fields use ≥16px text on mobile screens to avoid forced pinch-zoom, plus semantic labels and inline validation.</li>
                <li>Automatic respect for <code>prefers-reduced-motion</code> and calm daylight/dark contrast themes.</li>
              </ul>
            </>
          )}
        </div>

        <div className="px-6 py-4 bg-slate-50 dark:bg-slate-950/60 border-t border-slate-100 dark:border-slate-800 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] px-5 rounded-xl bg-[#2B6BF3] hover:bg-blue-700 text-white text-sm font-semibold transition-colors"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
};
