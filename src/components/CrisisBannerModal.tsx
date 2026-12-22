import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Copy,
  ExternalLink,
  Phone,
  ShieldCheck,
  Wind,
  X,
} from 'lucide-react';
import { VERIFIED_CRISIS_HELPLINES, getHelplineForCountry } from '../lib/safety';
import { isSafeExternalUrl } from '../lib/sanitize';

interface CrisisBannerModalProps {
  open: boolean;
  defaultCountry: string;
  triggerReason?: string;
  onClose: () => void;
}

const BREATH_CYCLE = [
  { label: 'Breathe in gently', seconds: 4 },
  { label: 'Hold softly', seconds: 2 },
  { label: 'Exhale slowly', seconds: 6 },
];

export const CrisisBannerModal: React.FC<CrisisBannerModalProps> = ({
  open,
  defaultCountry,
  triggerReason,
  onClose,
}) => {
  const [selectedCountry, setSelectedCountry] = useState(defaultCountry || 'United States');
  const [copied, setCopied] = useState(false);
  const [pacerActive, setPacerActive] = useState(false);
  const [phaseIdx, setPhaseIdx] = useState(0);
  const [secondsLeft, setSecondsLeft] = useState(BREATH_CYCLE[0].seconds);
  const [totalLeft, setTotalLeft] = useState(30);

  useEffect(() => {
    if (defaultCountry) setSelectedCountry(defaultCountry);
  }, [defaultCountry]);

  useEffect(() => {
    if (!open) {
      setPacerActive(false);
      return;
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  useEffect(() => {
    if (!pacerActive || !open) return;
    const timer = window.setInterval(() => {
      setTotalLeft((t) => {
        if (t <= 1) {
          setPacerActive(false);
          return 30;
        }
        return t - 1;
      });
      setSecondsLeft((s) => {
        if (s <= 1) {
          setPhaseIdx((p) => {
            const next = (p + 1) % BREATH_CYCLE.length;
            setSecondsLeft(BREATH_CYCLE[next].seconds);
            return next;
          });
          return 1;
        }
        return s - 1;
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [pacerActive, open]);

  if (!open) return null;

  const activeHelpline = getHelplineForCountry(selectedCountry);
  const telDigits = activeHelpline.crisisNumber.replace(/[^\d+]/g, '');
  const emergencyDigits = activeHelpline.emergencyNumber.replace(/[^\d+]/g, '');

  const handleCopyNumber = async () => {
    try {
      await navigator.clipboard.writeText(activeHelpline.crisisNumber);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-sm p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="crisis-modal-title"
    >
      <div className="w-full max-w-xl rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden">
        <div className="flex items-start justify-between gap-4 px-6 pt-6 pb-4 border-b border-slate-100 dark:border-slate-800">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-rose-50 dark:bg-rose-950/60 text-rose-600 dark:text-rose-400 flex items-center justify-center shrink-0">
              <AlertTriangle className="w-5 h-5" />
            </div>
            <div>
              <h2 id="crisis-modal-title" className="text-lg font-bold text-slate-900 dark:text-white">
                Immediate Human Support & Safety Resources
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                You do not have to carry this alone. Free, confidential help is available right now.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close safety support dialog"
            className="min-h-[40px] min-w-[40px] rounded-full flex items-center justify-center text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 space-y-5 max-h-[75vh] overflow-y-auto">
          {triggerReason && (
            <div className="rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200/80 dark:border-amber-800/50 p-4 text-sm text-amber-950 dark:text-amber-100">
              {triggerReason}
            </div>
          )}

          <div className="rounded-2xl bg-slate-50 dark:bg-slate-800/60 p-4 space-y-3 border border-slate-200/70 dark:border-slate-700/70">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label htmlFor="crisis-country-select" className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                Select Region for Verified Helplines
              </label>
              <select
                id="crisis-country-select"
                value={selectedCountry}
                onChange={(e) => setSelectedCountry(e.target.value)}
                className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-sm font-medium text-slate-900 dark:text-slate-100"
              >
                {VERIFIED_CRISIS_HELPLINES.map((h) => (
                  <option key={h.code} value={h.country}>
                    {h.country}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
              <div className="rounded-xl bg-white dark:bg-slate-900 p-4 border border-slate-200/80 dark:border-slate-700 space-y-2">
                <div>
                  <p className="text-xs text-slate-500 dark:text-slate-400">Crisis Lifeline</p>
                  <p className="text-sm font-semibold text-slate-900 dark:text-white mt-0.5">
                    {activeHelpline.crisisLineName}
                  </p>
                </div>
                <p className="text-xl font-bold text-[#2B6BF3] font-mono-tabular flex items-center gap-2">
                  <Phone className="w-4 h-4 shrink-0" />
                  {activeHelpline.crisisNumber}
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  {telDigits && (
                    <a
                      href={`tel:${telDigits}`}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#2B6BF3] text-white text-xs font-semibold hover:bg-blue-700"
                    >
                      <Phone className="w-3 h-3" /> Call Now
                    </a>
                  )}
                  <button
                    type="button"
                    onClick={handleCopyNumber}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-800"
                  >
                    {copied ? <Check className="w-3 h-3 text-emerald-600" /> : <Copy className="w-3 h-3" />}
                    {copied ? 'Copied' : 'Copy'}
                  </button>
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-300">{activeHelpline.textOrChat}</p>
                <p className="text-xs text-slate-400">{activeHelpline.hours}</p>
              </div>

              <div className="rounded-xl bg-white dark:bg-slate-900 p-4 border border-slate-200/80 dark:border-slate-700 space-y-2">
                <div>
                  <p className="text-xs text-slate-500 dark:text-slate-400">Immediate Danger / Emergency</p>
                  <p className="text-sm font-semibold text-slate-900 dark:text-white mt-0.5">
                    Local Emergency Services
                  </p>
                </div>
                <p className="text-xl font-bold text-rose-600 dark:text-rose-400 font-mono-tabular">
                  Call {activeHelpline.emergencyNumber}
                </p>
                {emergencyDigits && (
                  <a
                    href={`tel:${emergencyDigits}`}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-rose-600 text-white text-xs font-semibold hover:bg-rose-700"
                  >
                    <Phone className="w-3 h-3" /> Dial {activeHelpline.emergencyNumber}
                  </a>
                )}
                <p className="text-xs text-slate-600 dark:text-slate-300">
                  If you are in immediate physical danger, go to the nearest emergency room or ask a trusted person nearby to stay with you.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 text-xs text-slate-500 dark:text-slate-400">
              <span className="flex items-center gap-1.5">
                <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
                Routine appointment booking is not a substitute for emergency human crisis care.
              </span>
              {isSafeExternalUrl(activeHelpline.verifiedUrl) && (
                <a
                  href={activeHelpline.verifiedUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 font-medium text-[#2B6BF3] hover:underline"
                >
                  Verified Directory <ExternalLink className="w-3.5 h-3.5" />
                </a>
              )}
            </div>
          </div>

          {/* Built-in 30s Grounding Breath Reset */}
          <div className="rounded-2xl bg-sky-50/70 dark:bg-sky-950/30 border border-sky-200/70 dark:border-sky-800/40 p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-xl bg-white dark:bg-slate-900 text-sky-600 flex items-center justify-center shrink-0">
                <Wind className="w-4 h-4" />
              </div>
              <div>
                <p className="text-xs font-bold text-slate-900 dark:text-white">
                  {pacerActive
                    ? `${BREATH_CYCLE[phaseIdx].label} · ${secondsLeft}s`
                    : 'Need a 30-second steady breath?'}
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  {pacerActive
                    ? `Gentle pacing · ${totalLeft}s remaining`
                    : 'Optional calming rhythm while you decide your next step.'}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                if (pacerActive) {
                  setPacerActive(false);
                } else {
                  setPhaseIdx(0);
                  setSecondsLeft(BREATH_CYCLE[0].seconds);
                  setTotalLeft(30);
                  setPacerActive(true);
                }
              }}
              className="px-3.5 py-2 rounded-xl bg-sky-600 text-white text-xs font-semibold hover:bg-sky-700"
            >
              {pacerActive ? 'Pause' : 'Start 30s Breath'}
            </button>
          </div>

          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 p-4 text-sm text-slate-700 dark:text-slate-300 space-y-1.5">
            <p className="font-semibold text-slate-900 dark:text-white">Reach someone you trust</p>
            <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-400">
              If calling feels overwhelming, try texting a friend, sibling, teacher, school counselor, or family member:
              &ldquo;I&rsquo;m having a really hard night and shouldn&rsquo;t be alone right now. Can we talk or sit together?&rdquo;
            </p>
          </div>
        </div>

        <div className="px-6 py-4 bg-slate-50 dark:bg-slate-950/60 border-t border-slate-100 dark:border-slate-800 flex items-center justify-end gap-3">
          <button
            type="button"
            onClick={onClose}
            className="px-5 py-2.5 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-sm font-semibold hover:opacity-90 transition-opacity"
          >
            Return to Aven
          </button>
        </div>
      </div>
    </div>
  );
};
