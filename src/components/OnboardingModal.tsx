import React, { useEffect, useState } from 'react';
import { Check, Heart, Lock, Shield, ArrowRight } from 'lucide-react';
import type { AgeGroup, ConsultationMode, PatientProfile } from '../lib/types';
import { evaluateSafeguarding } from '../lib/safeguarding';

interface OnboardingModalProps {
  open: boolean;
  patient: PatientProfile;
  onComplete: (updates: Partial<PatientProfile> & { privacyAcknowledged?: boolean }) => Promise<void>;
  onSkip: () => void;
}

const CONCERN_OPTIONS = [
  'Anxiety',
  'Depression',
  'Stress',
  'Loneliness',
  'Self-confidence',
  'Academic pressure',
  'Social media-related distress',
  'Relationship problems',
  'Family problems',
  'Emotional wellbeing',
  'Sleep difficulties',
  "I don't know what I am experiencing",
];

const ACCESSIBILITY_OPTIONS = [
  'Live captions during video',
  'Audio-only / camera-optional',
  'Text-first gentle pace',
  'Discreet notifications',
  'Low-sensory calm layout',
];

export const OnboardingModal: React.FC<OnboardingModalProps> = ({
  open,
  patient,
  onComplete,
  onSkip,
}) => {
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [displayName, setDisplayName] = useState(patient.displayName);
  const [ageGroup, setAgeGroup] = useState<AgeGroup>(patient.ageGroup);
  const [country, setCountry] = useState(patient.country);
  const [preferredLanguage, setPreferredLanguage] = useState(patient.preferredLanguage);
  const [preferredMode, setPreferredMode] = useState<ConsultationMode | 'either'>(patient.preferredMode);
  const [concerns, setConcerns] = useState<string[]>(patient.concerns);
  const [accessibilityNeeds, setAccessibilityNeeds] = useState<string[]>(patient.accessibilityNeeds);
  const [discreetNotifications, setDiscreetNotifications] = useState(patient.discreetNotifications);
  const [privacyAccepted, setPrivacyAccepted] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onSkip();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onSkip]);

  if (!open) return null;

  const safeguarding = evaluateSafeguarding(ageGroup, country);

  const toggleItem = (list: string[], value: string, setter: (v: string[]) => void) => {
    setter(list.includes(value) ? list.filter((i) => i !== value) : [...list, value]);
  };

  const handleFinish = async () => {
    setSaving(true);
    try {
      await onComplete({
        displayName: displayName.trim() || 'Guest',
        ageGroup,
        country,
        preferredLanguage,
        preferredMode,
        concerns,
        accessibilityNeeds,
        discreetNotifications,
        privacyAcknowledged: privacyAccepted,
        onboardingCompleted: true,
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 backdrop-blur-sm p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="onboarding-title"
    >
      <div className="w-full max-w-2xl rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden">
        <div className="px-6 pt-6 pb-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-4">
          <div>
            <p className="text-xs font-medium text-[#2B6BF3]">Step {step} of 3 · Calm, private setup</p>
            <h2 id="onboarding-title" className="text-xl font-bold text-slate-900 dark:text-white mt-0.5">
              You deserve to be heard.
            </h2>
          </div>
          <button
            type="button"
            onClick={onSkip}
            className="text-xs font-medium text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200 px-3 py-2 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
          >
            Explore first
          </button>
        </div>

        <div className="p-6 space-y-5 max-h-[70vh] overflow-y-auto">
          {step === 1 && (
            <div className="space-y-4">
              <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                Share only what helps us tailor age-appropriate support and verified local professionals. You never have to share clinical details before you&rsquo;re ready.
              </p>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="onb-name" className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                    First name or preferred nickname
                  </label>
                  <input
                    id="onb-name"
                    type="text"
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 px-3.5 py-2.5 text-sm text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label htmlFor="onb-age" className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                    Age group (ensures youth safeguards)
                  </label>
                  <select
                    id="onb-age"
                    value={ageGroup}
                    onChange={(e) => {
                      const nextAge = e.target.value as AgeGroup;
                      setAgeGroup(nextAge);
                      if (nextAge === '13-15' || nextAge === '16-17') {
                        setDiscreetNotifications(true);
                      }
                    }}
                    className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 px-3.5 py-2.5 text-sm text-slate-900 dark:text-white"
                  >
                    <option value="13-15">13–15 (Early Teen)</option>
                    <option value="16-17">16–17 (Older Teen)</option>
                    <option value="18-24">18–24 (Young Adult / Student)</option>
                    <option value="25+">25+ (Adult)</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="onb-country" className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                    Country / Jurisdiction
                  </label>
                  <select
                    id="onb-country"
                    value={country}
                    onChange={(e) => setCountry(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 px-3.5 py-2.5 text-sm text-slate-900 dark:text-white"
                  >
                    <option value="United States">United States</option>
                    <option value="United Kingdom">United Kingdom</option>
                    <option value="Canada">Canada</option>
                    <option value="Nepal">Nepal</option>
                    <option value="India">India</option>
                    <option value="Australia">Australia</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="onb-lang" className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                    Preferred Language
                  </label>
                  <select
                    id="onb-lang"
                    value={preferredLanguage}
                    onChange={(e) => setPreferredLanguage(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 px-3.5 py-2.5 text-sm text-slate-900 dark:text-white"
                  >
                    <option value="English">English</option>
                    <option value="Spanish">Spanish</option>
                    <option value="Hindi">Hindi</option>
                    <option value="Mandarin">Mandarin</option>
                    <option value="Tagalog">Tagalog</option>
                  </select>
                </div>
              </div>

              <div>
                <p className="text-xs font-semibold text-slate-700 dark:text-slate-300 mb-2">
                  How would you prefer to connect?
                </p>
                <div className="grid grid-cols-3 gap-2">
                  {(['online', 'in-person', 'either'] as const).map((mode) => (
                    <button
                      key={mode}
                      type="button"
                      onClick={() => setPreferredMode(mode)}
                      className={`py-2.5 px-3 rounded-xl text-xs font-semibold border transition-colors ${
                        preferredMode === mode
                          ? 'bg-[#2B6BF3] text-white border-[#2B6BF3]'
                          : 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                      }`}
                    >
                      {mode === 'online' ? 'Online Video/Chat' : mode === 'in-person' ? 'In-Person Clinic' : 'Open to Either'}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {step === 2 && (
            <div className="space-y-5">
              <div>
                <p className="text-sm font-semibold text-slate-900 dark:text-white">
                  What brings you here? (Optional — pick any that feel true)
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  No labels or diagnoses are assigned from this list.
                </p>
                <div className="flex flex-wrap gap-2 mt-3">
                  {CONCERN_OPTIONS.map((item) => {
                    const selected = concerns.includes(item);
                    return (
                      <button
                        key={item}
                        type="button"
                        onClick={() => toggleItem(concerns, item, setConcerns)}
                        className={`px-3.5 py-2 rounded-full text-xs font-medium border transition-colors ${
                          selected
                            ? 'bg-blue-50 dark:bg-blue-950/60 border-[#2B6BF3] text-[#2B6BF3] dark:text-blue-300'
                            : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:border-slate-300'
                        }`}
                      >
                        {item}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <p className="text-sm font-semibold text-slate-900 dark:text-white">
                  Accessibility & comfort preferences
                </p>
                <div className="flex flex-wrap gap-2 mt-2.5">
                  {ACCESSIBILITY_OPTIONS.map((item) => {
                    const selected = accessibilityNeeds.includes(item);
                    return (
                      <button
                        key={item}
                        type="button"
                        onClick={() => toggleItem(accessibilityNeeds, item, setAccessibilityNeeds)}
                        className={`px-3.5 py-2 rounded-full text-xs font-medium border transition-colors ${
                          selected
                            ? 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-500 text-emerald-700 dark:text-emerald-300'
                            : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                        }`}
                      >
                        {item}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {step === 3 && (
            <div className="space-y-4">
              <div className="rounded-2xl bg-blue-50/70 dark:bg-blue-950/30 border border-blue-200/70 dark:border-blue-800/40 p-4 space-y-2">
                <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
                  <Shield className="w-4 h-4 text-[#2B6BF3]" />
                  Privacy, Confidentiality & Legal Limits ({ageGroup} · {country})
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                  {safeguarding.legalBasisNote}
                </p>
                <ul className="space-y-1.5 pt-1">
                  {safeguarding.confidentialityLimits.map((limit) => (
                    <li key={limit} className="flex items-start gap-2 text-xs text-slate-700 dark:text-slate-300">
                      <Check className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" />
                      <span>{limit}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <label className="flex items-start gap-3 p-4 rounded-2xl border border-slate-200 dark:border-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={discreetNotifications}
                  onChange={(e) => setDiscreetNotifications(e.target.checked)}
                  className="mt-1 rounded border-slate-300 text-[#2B6BF3]"
                />
                <div>
                  <span className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
                    <Lock className="w-3.5 h-3.5 text-slate-500" />
                    Enable discreet notifications on shared devices
                  </span>
                  <span className="block text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    Hides clinician names and therapy details from lock-screen alerts (e.g. &ldquo;Calendar reminder · 11:00 AM&rdquo;).
                  </span>
                </div>
              </label>

              <label className="flex items-start gap-3 p-4 rounded-2xl border border-slate-200 dark:border-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={privacyAccepted}
                  onChange={(e) => setPrivacyAccepted(e.target.checked)}
                  className="mt-1 rounded border-slate-300 text-[#2B6BF3]"
                />
                <span className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                  I understand how confidentiality and safeguarding limits work on Aven, that Aven never sells emotional data or uses it for advertising, and that self-guided lessons support—never replace—care from a licensed human professional.
                </span>
              </label>
            </div>
          )}
        </div>

        <div className="px-6 py-4 bg-slate-50 dark:bg-slate-950/60 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between">
          {step > 1 ? (
            <button
              type="button"
              onClick={() => setStep((s) => (s === 3 ? 2 : 1))}
              className="px-4 py-2 rounded-xl text-sm font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-200/60 dark:hover:bg-slate-800"
            >
              Back
            </button>
          ) : (
            <span className="text-xs text-slate-400 flex items-center gap-1">
              <Heart className="w-3.5 h-3.5" /> No pressure — change anytime
            </span>
          )}

          {step < 3 ? (
            <button
              type="button"
              onClick={() => setStep((s) => (s === 1 ? 2 : 3))}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#2B6BF3] text-white text-sm font-semibold hover:bg-blue-700 transition-colors"
            >
              Continue <ArrowRight className="w-4 h-4" />
            </button>
          ) : (
            <button
              type="button"
              disabled={!privacyAccepted || saving}
              onClick={handleFinish}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#2B6BF3] text-white text-sm font-semibold hover:bg-blue-700 disabled:opacity-50 transition-colors"
            >
              {saving ? 'Saving...' : 'Enter Aven'}
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
