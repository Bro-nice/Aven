import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowUpRight,
  BadgeCheck,
  Calendar,
  Check,
  CheckCircle2,
  ChevronDown,
  Clock,
  Lock,
  Plus,
  ShieldCheck,
  Stethoscope,
  Video,
  X,
} from 'lucide-react';
import { formatFriendlyDate, formatFriendlyTime } from '../lib/calendar';
import type {
  Appointment,
  CarePlan,
  Clinician,
  JournalEntry,
  PatientProfile,
  WellbeingModule,
} from '../lib/types';
import type { SafeguardingPolicy } from '../lib/safeguarding';
import { BreathingWidget } from './BreathingWidget';

interface HomeViewProps {
  patient: PatientProfile;
  safeguarding: SafeguardingPolicy;
  clinicians: Clinician[];
  appointments: Appointment[];
  carePlan: CarePlan | null;
  journalEntries: JournalEntry[];
  modules: WellbeingModule[];
  onTalkNow: (concern?: string) => void;
  onOpenClinician: (clinicianId: string) => void;
  onOpenFindCare: () => void;
  onOpenAppointments: () => void;
  onOpenWellbeing: (moduleId?: string, tab?: 'checkin' | 'journey' | 'lessons') => void;
  onOpenProfile: () => void;
  onJoinConsultation: (appt: Appointment) => void;
  onOpenCrisis: () => void;
  onOpenClinicianPortal: () => void;
}

export const ModuleEmblem: React.FC<{ palette: WellbeingModule['palette']; size?: number }> = ({
  palette,
  size = 54,
}) => {
  const grads: Record<WellbeingModule['palette'], [string, string, string]> = {
    coral: ['#FB7185', '#FBBF24', 'rgba(251, 113, 133, 0.35)'],
    violet: ['#8B5CF6', '#EC4899', 'rgba(139, 92, 246, 0.35)'],
    teal: ['#14B8A6', '#3B82F6', 'rgba(20, 184, 166, 0.35)'],
    amber: ['#F59E0B', '#F97316', 'rgba(245, 158, 11, 0.35)'],
    sky: ['#38BDF8', '#6366F1', 'rgba(56, 189, 248, 0.35)'],
    rose: ['#F43F5E', '#A855F7', 'rgba(244, 63, 94, 0.35)'],
  };
  const [c1, c2, glow] = grads[palette];
  const gid = `emblem_grad_${palette}_${size}`;

  return (
    <div
      className="relative flex items-center justify-center shrink-0"
      style={{ width: size, height: size }}
      aria-hidden="true"
    >
      <div
        className="absolute inset-1 rounded-full blur-md opacity-70"
        style={{ background: glow }}
      />
      <svg width={size} height={size} viewBox="0 0 48 48" fill="none" className="relative">
        <defs>
          <linearGradient id={gid} x1="4" y1="4" x2="44" y2="44" gradientUnits="userSpaceOnUse">
            <stop stopColor={c1} />
            <stop offset="1" stopColor={c2} />
          </linearGradient>
        </defs>
        {palette === 'coral' && (
          <path
            d="M24 5L28.8 14.2L39.2 12.6L34.2 21.8L42.5 29L31.8 31.8L32.2 42.2L24 35.4L15.8 42.2L16.2 31.8L5.5 29L13.8 21.8L8.8 12.6L19.2 14.2L24 5Z"
            fill={`url(#${gid})`}
          />
        )}
        {palette === 'violet' && (
          <path
            d="M24 4L29.2 18.8L44 24L29.2 29.2L24 44L18.8 29.2L4 24L18.8 18.8L24 4Z"
            fill={`url(#${gid})`}
          />
        )}
        {palette === 'teal' && (
          <polygon points="24,4 41,14 41,34 24,44 7,34 7,14" fill={`url(#${gid})`} />
        )}
        {palette === 'amber' && (
          <g fill={`url(#${gid})`}>
            <circle cx="17" cy="24" r="10" />
            <path d="M29 9.5C37 9.5 43.5 16 43.5 24C43.5 32 37 38.5 29 38.5V9.5Z" />
          </g>
        )}
        {(palette === 'sky' || palette === 'rose') && (
          <rect x="7" y="7" width="34" height="34" rx="13" fill={`url(#${gid})`} />
        )}
      </svg>
    </div>
  );
};

export const HomeView: React.FC<HomeViewProps> = ({
  patient,
  safeguarding,
  clinicians,
  appointments,
  carePlan,
  journalEntries,
  modules,
  onTalkNow,
  onOpenClinician,
  onOpenFindCare,
  onOpenAppointments,
  onOpenWellbeing,
  onOpenProfile,
  onJoinConsultation,
  onOpenCrisis,
  onOpenClinicianPortal,
}) => {
  const verifiedClinicians = clinicians.filter((c) => c.verificationStatus === 'verified');
  const availableNowClinicians = verifiedClinicians.filter((c) => c.availability.availableNow);
  const upcomingAppt = appointments.find(
    (a) => a.status === 'confirmed' || a.status === 'pending'
  );
  const completedTasks = carePlan ? carePlan.items.filter((i) => i.completed).length : 0;
  const totalTasks = carePlan ? carePlan.items.length : 0;
  const progressPct = totalTasks > 0 ? Math.round((completedTasks / totalTasks) * 100) : 0;
  const latestMood = journalEntries[0];

  const [relatableIds, setRelatableIds] = useState<string[]>(() => {
    try {
      const saved = window.localStorage.getItem('aven_shared_moments_v1');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });
  const [momentCategory, setMomentCategory] = useState<'All' | 'Everyday' | 'Online life' | 'Small win'>('All');
  const [expandedMomentId, setExpandedMomentId] = useState<string | null>(null);
  const [composerOpen, setComposerOpen] = useState(false);
  const [draftMoment, setDraftMoment] = useState('');
  const [draftTag, setDraftTag] = useState<'Everyday' | 'Online life' | 'Small win'>('Everyday');
  const [customMoments, setCustomMoments] = useState<
    Array<{ id: string; tag: 'Everyday' | 'Online life' | 'Small win'; text: string; note: string; concern?: string; isUser?: boolean }>
  >(() => {
    try {
      const saved = window.localStorage.getItem('aven_custom_moments_v1');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  useEffect(() => {
    try {
      window.localStorage.setItem('aven_shared_moments_v1', JSON.stringify(relatableIds));
    } catch {
      // Ignore storage quota errors
    }
  }, [relatableIds]);

  useEffect(() => {
    try {
      window.localStorage.setItem('aven_custom_moments_v1', JSON.stringify(customMoments));
    } catch {
      // Ignore storage quota errors
    }
  }, [customMoments]);

  const toggleMoment = (id: string) => {
    setRelatableIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleAddCustomMoment = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = draftMoment.trim();
    if (!cleaned) return;
    const newItem = {
      id: `user-${Date.now()}`,
      tag: draftTag,
      text: cleaned,
      note: 'Saved privately in your browser as a reminder of how ordinary your week really is.',
      isUser: true,
    };
    setCustomMoments((prev) => [newItem, ...prev]);
    setRelatableIds((prev) => [...prev, newItem.id]);
    setDraftMoment('');
    setComposerOpen(false);
    setMomentCategory('All');
    setExpandedMomentId(newItem.id);
  };

  const quickConcerns: Array<{ label: string; concern?: string }> = [
    { label: 'Busy mind', concern: 'Anxiety' },
    { label: 'Study or work stress', concern: 'Academic Pressure' },
    { label: 'Too much scrolling', concern: 'Social Media Distress' },
    { label: 'Feeling disconnected', concern: 'Loneliness' },
    { label: 'Better sleep', concern: 'Better Sleep' },
    { label: 'Just want to talk' },
  ];

  const baseMoments: Array<{
    id: string;
    tag: 'Everyday' | 'Online life' | 'Small win';
    text: string;
    note: string;
    concern?: string;
    isUser?: boolean;
  }> = [
    {
      id: 'reply-text',
      tag: 'Everyday',
      text: 'Had a day where even replying to one simple text felt like a whole project.',
      note: 'Low-energy evenings happen to nearly everyone. Answering tomorrow—or saying "catching up soon"—is completely fine.',
      concern: 'Loneliness',
    },
    {
      id: 'highlight-reel',
      tag: 'Online life',
      text: "Caught myself comparing a regular Tuesday morning to someone's highlight reel.",
      note: 'Feeds only show polished five-second clips, never the quiet ordinary hours behind them.',
      concern: 'Social Media Distress',
    },
    {
      id: 'phone-walk',
      tag: 'Small win',
      text: 'Took a ten-minute walk without checking my phone and came back feeling lighter.',
      note: 'Tiny resets like fresh air or stretching often shift the whole tone of an afternoon.',
      concern: 'Better Sleep',
    },
  ];

  const allMoments = [...customMoments, ...baseMoments];
  const visibleMoments =
    momentCategory === 'All'
      ? allMoments
      : allMoments.filter((m) => m.tag === momentCategory);

  return (
    <div className="space-y-8">
      {/* Hero Section — Warm, everyday belonging for everyone */}
      <section className="rounded-[2rem] aven-pastel-mist border border-white/80 dark:border-slate-800 p-6 sm:p-10 lg:p-12 aven-card">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-center">
          <div className="lg:col-span-7 space-y-5">
            <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-slate-600 dark:text-slate-300">
              <span>Good to see you, {patient.displayName}</span>
              <span aria-hidden="true">·</span>
              <span>A space made for everyone</span>
              <span aria-hidden="true">·</span>
              <span>100% real people</span>
            </div>

            <h1 className="text-3xl sm:text-4xl lg:text-[46px] font-bold tracking-tight text-slate-900 dark:text-white leading-[1.12]">
              A good place to breathe, talk, and feel like yourself.
            </h1>

            <p className="text-sm sm:text-base text-slate-600 dark:text-slate-300 max-w-xl leading-relaxed">
              Every week brings its own ups and downs—and you&apos;re in good company. Talk things through with real, caring people, keep private notes for yourself, and pick up simple everyday habits at your own pace.
            </p>

            <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-3 pt-1">
              <button
                type="button"
                onClick={() => onTalkNow()}
                className="min-h-[48px] px-7 py-3 rounded-full bg-[#2B6BF3] hover:bg-blue-700 text-white text-sm font-semibold transition-colors whitespace-nowrap"
              >
                Talk with Someone
              </button>
              <button
                type="button"
                onClick={onOpenFindCare}
                className="min-h-[48px] px-6 py-3 rounded-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-100 text-sm font-semibold hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
              >
                Meet Everyone
              </button>
            </div>

            <div className="pt-2 space-y-2">
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                What feels closest to your week right now?
              </p>
              <div className="flex flex-wrap gap-2">
                {quickConcerns.map((item) => (
                  <button
                    key={item.label}
                    type="button"
                    onClick={() => onTalkNow(item.concern)}
                    className="min-h-[40px] px-4 py-1.5 rounded-full bg-white/90 dark:bg-slate-900/85 border border-slate-200/80 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:border-[#2B6BF3] hover:text-[#2B6BF3] transition-colors whitespace-nowrap"
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Right Column: Live Human Availability Snapshot */}
          <div className="lg:col-span-5">
            <div className="rounded-[1.75rem] bg-white dark:bg-slate-900 border border-slate-200/70 dark:border-slate-800 p-5 sm:p-6 shadow-sm space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <p className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                    Here to listen today
                  </p>
                  <h2 className="text-lg font-bold text-slate-900 dark:text-white mt-0.5 tabular-nums">
                    {availableNowClinicians.length} People Ready to Talk
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={onOpenCrisis}
                  className="inline-flex items-center gap-1.5 min-h-[34px] px-3.5 py-1.5 rounded-full bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300 text-xs font-semibold hover:bg-rose-100 dark:hover:bg-rose-900/50 transition-colors shrink-0 whitespace-nowrap"
                >
                  <AlertCircle className="w-3.5 h-3.5" />
                  Need help now?
                </button>
              </div>

              <div className="space-y-2.5">
                {availableNowClinicians.slice(0, 3).map((clin) => (
                  <button
                    key={clin.id}
                    type="button"
                    onClick={() => onOpenClinician(clin.id)}
                    className="w-full flex items-center justify-between gap-3 p-3 rounded-2xl bg-slate-50/90 dark:bg-slate-800/60 hover:bg-blue-50/70 dark:hover:bg-slate-800 border border-slate-100 dark:border-slate-800 hover:border-[#2B6BF3]/25 text-left transition-all duration-200"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <img
                        src={clin.photoUrl}
                        alt={`Portrait of ${clin.name}, ${clin.category}`}
                        width={46}
                        height={46}
                        decoding="async"
                        fetchPriority="high"
                        referrerPolicy="no-referrer"
                        className="w-11 h-11 rounded-full object-cover shrink-0 bg-slate-200 ring-2 ring-white dark:ring-slate-900"
                      />
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                          {clin.name}
                        </p>
                        <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                          {clin.category} · ~{clin.availability.expectedResponseMinutes}m reply
                        </p>
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <p className="text-sm font-bold text-[#2B6BF3] font-mono-tabular">
                        ${patient.studentEligible ? clin.priceStudent : clin.priceStandard}
                      </p>
                      <p className="text-[11px] text-emerald-700 dark:text-emerald-400 font-medium">
                        Available
                      </p>
                    </div>
                  </button>
                ))}
              </div>

              <div className="pt-1 flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                <span className="flex items-center gap-1.5">
                  <ShieldCheck className="w-4 h-4 text-[#22C59A]" />
                  License-verified people only
                </span>
                <button
                  type="button"
                  onClick={onOpenFindCare}
                  className="font-semibold text-[#2B6BF3] hover:underline inline-flex items-center gap-1 whitespace-nowrap"
                >
                  See all <ArrowUpRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Shared Everyday Moments — Clean, zero-emoji interactive belonging hub */}
      <section className="space-y-4" aria-label="Shared everyday moments">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-3">
          <div>
            <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
              You&apos;re in Good Company
            </h2>
            <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-0.5">
              Ordinary moments people share every week—tap any card to read more or mark what resonates.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div
              role="tablist"
              aria-label="Filter everyday moments"
              className="inline-flex items-center rounded-full bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-1"
            >
              {(['All', 'Everyday', 'Online life', 'Small win'] as const).map((cat) => {
                const selected = momentCategory === cat;
                return (
                  <button
                    key={cat}
                    type="button"
                    role="tab"
                    aria-selected={selected}
                    onClick={() => setMomentCategory(cat)}
                    className={`min-h-[34px] px-3.5 py-1 rounded-full text-xs font-medium transition-colors whitespace-nowrap ${
                      selected
                        ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-900'
                        : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    {cat}
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              onClick={() => setComposerOpen((open) => !open)}
              className="inline-flex items-center gap-1.5 min-h-[42px] px-4 rounded-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:border-[#2B6BF3]/50 hover:text-[#2B6BF3] transition-colors whitespace-nowrap"
            >
              {composerOpen ? <X className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
              {composerOpen ? 'Close' : 'Add a moment'}
            </button>
          </div>
        </div>

        {composerOpen && (
          <form
            onSubmit={handleAddCustomMoment}
            className="rounded-[1.75rem] bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 p-5 aven-card space-y-3"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label htmlFor="custom-moment-input" className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                Write one relatable moment from your week
              </label>
              <div className="inline-flex gap-1.5">
                {(['Everyday', 'Online life', 'Small win'] as const).map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setDraftTag(t)}
                    className={`min-h-[30px] px-3 rounded-full text-[11px] font-medium border transition-colors ${
                      draftTag === t
                        ? 'bg-[#2B6BF3]/10 border-[#2B6BF3]/40 text-[#2B6BF3] dark:text-blue-300'
                        : 'border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                    }`}
                  >
                    {t}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-col sm:flex-row gap-2.5">
              <input
                id="custom-moment-input"
                type="text"
                maxLength={140}
                value={draftMoment}
                onChange={(e) => setDraftMoment(e.target.value)}
                placeholder="e.g., Put my phone on silent during dinner and actually enjoyed the quiet."
                className="flex-1 min-h-[44px] px-4 rounded-full border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 text-sm text-slate-900 dark:text-white placeholder:text-slate-400"
              />
              <button
                type="submit"
                disabled={!draftMoment.trim()}
                className="min-h-[44px] px-6 rounded-full bg-[#2B6BF3] hover:bg-blue-700 disabled:opacity-45 text-white text-xs font-semibold transition-colors whitespace-nowrap"
              >
                Save Moment
              </button>
            </div>
            <p className="text-[11px] text-slate-400">
              Stored privately on this device only—never posted publicly or sent anywhere.
            </p>
          </form>
        )}

        <div className="grid grid-cols-1 md:grid-cols-3 gap-5 items-start">
          {visibleMoments.map((moment) => {
            const active = relatableIds.includes(moment.id);
            const expanded = expandedMomentId === moment.id;
            return (
              <article
                key={moment.id}
                className={`rounded-[1.75rem] bg-white dark:bg-slate-900 border p-5 aven-card aven-card-interactive flex flex-col gap-4 transition-colors ${
                  expanded
                    ? 'border-[#2B6BF3]/40 dark:border-blue-500/40'
                    : 'border-slate-200/75 dark:border-slate-800/90'
                }`}
              >
                <button
                  type="button"
                  aria-expanded={expanded}
                  onClick={() => setExpandedMomentId(expanded ? null : moment.id)}
                  className="text-left space-y-2.5 w-full group"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                      {moment.isUser ? `Your note · ${moment.tag}` : moment.tag}
                    </span>
                    <ChevronDown
                      className={`w-4 h-4 text-slate-400 group-hover:text-slate-600 dark:group-hover:text-slate-200 transition-transform duration-200 ${
                        expanded ? 'rotate-180 text-[#2B6BF3]' : ''
                      }`}
                    />
                  </div>
                  <p className="text-[15px] font-medium text-slate-800 dark:text-slate-100 leading-relaxed">
                    &ldquo;{moment.text}&rdquo;
                  </p>
                </button>

                {expanded && (
                  <div className="rounded-2xl bg-slate-50/90 dark:bg-slate-800/60 border border-slate-100 dark:border-slate-700/70 p-3.5 space-y-2.5">
                    <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                      {moment.note}
                    </p>
                    <div className="flex flex-wrap items-center gap-3 text-xs font-semibold">
                      <button
                        type="button"
                        onClick={() => onTalkNow(moment.concern)}
                        className="text-[#2B6BF3] hover:underline inline-flex items-center gap-1"
                      >
                        Talk it through <ArrowUpRight className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onOpenWellbeing(undefined, 'checkin')}
                        className="text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:underline"
                      >
                        Jot a note
                      </button>
                    </div>
                  </div>
                )}

                <div className="flex items-center justify-between pt-3 border-t border-slate-100 dark:border-slate-800 mt-auto">
                  <span className="text-[11px] text-slate-400">
                    {active ? 'Marked as relatable' : 'Tap card for a perspective'}
                  </span>
                  <button
                    type="button"
                    onClick={() => toggleMoment(moment.id)}
                    aria-pressed={active}
                    className={`inline-flex items-center gap-1.5 min-h-[34px] px-3.5 py-1 rounded-full text-xs font-semibold border transition-colors shrink-0 ${
                      active
                        ? 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300'
                        : 'bg-slate-50 dark:bg-slate-800/70 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-slate-300 dark:hover:border-slate-600'
                    }`}
                  >
                    {active && <Check className="w-3.5 h-3.5" />}
                    {active ? 'Same here' : 'Me too'}
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      </section>

      {/* Interactive 4-7-8 Calm-Down Breathing Break */}
      <BreathingWidget />

      {/* Featured Human Professionals */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <h2 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-white">
              Meet Real People Who Listen
            </h2>
            <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-0.5">
              Verified professionals who speak your language and meet you right where you are.
            </p>
          </div>
          <button
            type="button"
            onClick={onOpenFindCare}
            className="text-xs font-semibold text-[#2B6BF3] hover:underline whitespace-nowrap"
          >
            View everyone
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {verifiedClinicians.slice(0, 3).map((clin) => (
            <article
              key={clin.id}
              className="rounded-[2rem] bg-white dark:bg-slate-900 border border-slate-200/70 dark:border-slate-800/90 p-6 aven-card aven-card-interactive flex flex-col items-center text-center gap-4"
            >
              <img
                src={clin.photoUrl}
                alt={`Portrait of ${clin.name}, ${clin.category}`}
                width={96}
                height={96}
                loading="lazy"
                decoding="async"
                referrerPolicy="no-referrer"
                className="w-24 h-24 rounded-full object-cover bg-slate-100 portrait-halo"
              />

              <div className="space-y-1">
                <h3 className="text-lg font-bold text-slate-900 dark:text-white flex items-center justify-center gap-1.5">
                  {clin.name}
                  <BadgeCheck className="w-4 h-4 text-[#2B6BF3] shrink-0" />
                </h3>
                <p className="text-xs font-semibold text-[#2B6BF3] dark:text-blue-300">
                  {clin.category}
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {clin.experienceYears} years experience ·{' '}
                  <span className="font-mono-tabular font-semibold text-slate-700 dark:text-slate-200">
                    ${patient.studentEligible ? clin.priceStudent : clin.priceStandard}
                  </span>{' '}
                  / session
                </p>
              </div>

              <div className="space-y-2.5 w-full pt-1">
                <div>
                  <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1.5">
                    Languages Spoken
                  </p>
                  <div className="flex flex-wrap justify-center gap-1.5">
                    {clin.languages.slice(0, 3).map((lang) => (
                      <span
                        key={lang}
                        className="px-3 py-0.5 rounded-full border border-[#2B6BF3]/50 text-[#2B6BF3] dark:text-blue-300 text-[11px] font-medium"
                      >
                        {lang}
                      </span>
                    ))}
                  </div>
                </div>

                <div>
                  <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1.5">
                    Specializations
                  </p>
                  <div className="flex flex-wrap justify-center gap-1.5">
                    {clin.specializations.slice(0, 3).map((spec) => (
                      <span
                        key={spec}
                        className="px-3 py-0.5 rounded-full border border-[#22C59A]/70 text-emerald-700 dark:text-emerald-300 text-[11px] font-medium"
                      >
                        {spec}
                      </span>
                    ))}
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={() => onOpenClinician(clin.id)}
                className="w-full min-h-[44px] mt-auto rounded-full bg-[#2B6BF3] hover:bg-blue-700 text-white text-sm font-semibold transition-colors"
              >
                Book Now
              </button>
            </article>
          ))}
        </div>
      </section>

      {/* 2-Column Care & Personal Check-In Row */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-stretch">
        {/* Upcoming Session Card */}
        <div className="rounded-[2rem] bg-white dark:bg-slate-900 border border-slate-200/70 dark:border-slate-800 p-6 sm:p-7 aven-card flex flex-col justify-between gap-5">
          <div className="flex items-center justify-between gap-2">
            <div>
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Your Next Conversation
              </p>
              <h2 className="text-lg font-bold text-slate-900 dark:text-white mt-0.5">
                {upcomingAppt ? upcomingAppt.clinicianName : 'No conversation scheduled yet'}
              </h2>
            </div>
            <button
              type="button"
              onClick={onOpenAppointments}
              className="text-xs font-semibold text-[#2B6BF3] hover:underline flex items-center gap-1 whitespace-nowrap"
            >
              <Calendar className="w-3.5 h-3.5" />
              Schedule
            </button>
          </div>

          {upcomingAppt ? (
            <div className="rounded-2xl bg-slate-50 dark:bg-slate-800/60 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 border border-slate-100 dark:border-slate-800">
              <div className="flex items-center gap-3.5 min-w-0">
                <img
                  src={upcomingAppt.clinicianPhotoUrl}
                  alt={`Portrait of ${upcomingAppt.clinicianName}`}
                  width={48}
                  height={48}
                  loading="lazy"
                  decoding="async"
                  referrerPolicy="no-referrer"
                  className="w-12 h-12 rounded-full object-cover bg-slate-200 shrink-0"
                />
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-slate-900 dark:text-white">
                    {formatFriendlyDate(upcomingAppt.dateISO)} ·{' '}
                    <span className="font-mono-tabular">{formatFriendlyTime(upcomingAppt.startTime)}</span>
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                    {upcomingAppt.mode === 'online' ? 'Online Video Room' : upcomingAppt.clinicName} · {upcomingAppt.durationMinutes} min
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => onJoinConsultation(upcomingAppt)}
                className="inline-flex items-center justify-center gap-1.5 min-h-[44px] px-5 rounded-full bg-[#2B6BF3] hover:bg-blue-700 text-white text-xs font-semibold transition-colors whitespace-nowrap shrink-0"
              >
                <Video className="w-3.5 h-3.5" />
                Join Room
              </button>
            </div>
          ) : (
            <div className="rounded-2xl bg-slate-50 dark:bg-slate-800/50 p-6 text-center space-y-3">
              <p className="text-sm text-slate-600 dark:text-slate-300">
                Whenever you feel ready, book a calm one-on-one session with a licensed professional.
              </p>
              <button
                type="button"
                onClick={onOpenFindCare}
                className="min-h-[44px] px-5 rounded-full bg-[#2B6BF3] text-white text-xs font-semibold"
              >
                Find a Professional
              </button>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
            <span className="flex items-center gap-1.5">
              <Clock className="w-3.5 h-3.5" />
              Free reschedule up to 12 hours before
            </span>
            <button
              type="button"
              onClick={onOpenProfile}
              className="hover:text-slate-800 dark:hover:text-slate-200 underline"
            >
              Privacy &amp; Consent
            </button>
          </div>
        </div>

        {/* Personal Check-In & Clinician Care Plan — Moodly inspired */}
        <div className="rounded-[2rem] aven-pastel-mist border border-white/80 dark:border-slate-800 p-6 sm:p-7 aven-card flex flex-col justify-between gap-5">
          <div className="flex items-center justify-between gap-2">
            <div>
              <p className="text-xs font-medium text-slate-600 dark:text-slate-300">
                Everyday Notes &amp; Little Steps
              </p>
              <h2 className="text-xl font-bold text-slate-900 dark:text-white mt-0.5 font-serif-editorial italic">
                How&apos;s your day going?
              </h2>
            </div>
            <button
              type="button"
              onClick={() => onOpenWellbeing(undefined, 'checkin')}
              className="text-xs font-semibold text-[#2B6BF3] hover:underline whitespace-nowrap"
            >
              Open Check-In
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <button
              type="button"
              onClick={() => onOpenWellbeing(undefined, 'checkin')}
              className="p-4 rounded-2xl bg-white/90 dark:bg-slate-900/90 border border-white dark:border-slate-800 text-left hover:border-[#2B6BF3]/40 aven-card-interactive"
            >
              <p className="text-xs text-slate-500 dark:text-slate-400">Latest Check-In</p>
              <div className="flex items-center gap-2.5 mt-2">
                <span className="text-2xl">{latestMood?.moodEmoji || '🙂'}</span>
                <div className="min-w-0">
                  <p className="text-sm font-bold text-slate-900 dark:text-white truncate">
                    {latestMood?.moodLabel || 'Ready when you are'}
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    {latestMood?.sharedWithClinician ? 'Shared with clinician' : 'Private to you'}
                  </p>
                </div>
              </div>
            </button>

            <button
              type="button"
              onClick={() => onOpenWellbeing(undefined, 'journey')}
              className="p-4 rounded-2xl bg-white/90 dark:bg-slate-900/90 border border-white dark:border-slate-800 text-left hover:border-[#22C59A]/50 aven-card-interactive flex items-center justify-between gap-2"
            >
              <div>
                <p className="text-xs text-slate-500 dark:text-slate-400">Care Plan Steps</p>
                <p className="text-xl font-bold text-slate-900 dark:text-white font-mono-tabular mt-1">
                  {completedTasks}/{totalTasks}
                </p>
                <p className="text-[11px] text-emerald-700 dark:text-emerald-400 font-medium mt-0.5 flex items-center gap-1">
                  <CheckCircle2 className="w-3 h-3" /> Clinician-guided
                </p>
              </div>
              <div className="relative w-12 h-12 shrink-0 flex items-center justify-center">
                <svg width="48" height="48" viewBox="0 0 48 48" aria-hidden="true">
                  <circle
                    cx="24"
                    cy="24"
                    r="19"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="5"
                    className="text-slate-200 dark:text-slate-700"
                  />
                  <circle
                    cx="24"
                    cy="24"
                    r="19"
                    fill="none"
                    stroke="#22C59A"
                    strokeWidth="5"
                    strokeLinecap="round"
                    strokeDasharray={`${(progressPct / 100) * 119.38} 119.38`}
                    transform="rotate(-90 24 24)"
                  />
                </svg>
                <span className="absolute text-[10px] font-bold font-mono-tabular text-slate-700 dark:text-slate-200">
                  {progressPct}%
                </span>
              </div>
            </button>
          </div>

          <p className="text-xs text-slate-600 dark:text-slate-300 flex items-center gap-1.5">
            <Lock className="w-3.5 h-3.5 text-slate-500 shrink-0" />
            Every reflection stays private until you choose to share it with your real clinician.
          </p>
        </div>
      </section>

      {/* Self-Guided Reading Cards — Inspired by original "Lessons" screenshot */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <h2 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-white">
              Everyday Guides
            </h2>
            <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-0.5">
              Easy, practical reads for busy weeks, better rest, and feeling grounded.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onOpenWellbeing(undefined, 'lessons')}
            className="text-xs font-semibold text-[#2B6BF3] hover:underline whitespace-nowrap"
          >
            Explore all guides
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
          {modules.map((mod) => (
            <button
              key={mod.id}
              type="button"
              onClick={() => onOpenWellbeing(mod.id, 'lessons')}
              className="group rounded-[1.75rem] bg-white dark:bg-slate-900 border border-slate-200/70 dark:border-slate-800/90 p-6 text-center aven-card aven-card-interactive hover:border-[#2B6BF3]/40 flex flex-col items-center gap-4"
            >
              <ModuleEmblem palette={mod.palette} size={58} />
              <div>
                <h3 className="text-base font-bold text-slate-900 dark:text-white group-hover:text-[#2B6BF3] transition-colors">
                  {mod.title}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                  {mod.lessonCount} lessons · {mod.durationMinutes} min
                </p>
              </div>
            </button>
          ))}
        </div>
      </section>

      {/* Quiet Human Trust & Testimonials */}
      <section aria-label="Care standards and member experiences" className="grid grid-cols-1 md:grid-cols-2 gap-5">
        <figure className="rounded-[1.75rem] bg-white dark:bg-slate-900 border border-slate-200/70 dark:border-slate-800 p-6 space-y-2 aven-card">
          <blockquote className="text-sm text-slate-700 dark:text-slate-200 leading-relaxed">
            &ldquo;It felt like sitting down for a calm, honest chat rather than walking into a clinic. I left feeling lighter and way more like myself.&rdquo;
          </blockquote>
          <figcaption className="text-xs text-slate-500 dark:text-slate-400 font-medium">
            Maya K., Graduate Student
          </figcaption>
        </figure>
        <figure className="rounded-[1.75rem] bg-white dark:bg-slate-900 border border-slate-200/70 dark:border-slate-800 p-6 space-y-2 aven-card">
          <blockquote className="text-sm text-slate-700 dark:text-slate-200 leading-relaxed">
            &ldquo;Everything here feels normal, welcoming, and respectful. Knowing real people are behind every conversation made all the difference.&rdquo;
          </blockquote>
          <figcaption className="text-xs text-slate-500 dark:text-slate-400 font-medium">
            David &amp; Priya R., Parents
          </figcaption>
        </figure>
      </section>

      {/* Separate Clinician Workspace Entry */}
      <section className="rounded-[1.5rem] bg-white/90 dark:bg-slate-900/90 border border-slate-200/70 dark:border-slate-800 px-6 py-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <div className="w-10 h-10 rounded-full bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-slate-700 dark:text-slate-200 shrink-0">
            <Stethoscope className="w-5 h-5" />
          </div>
          <div>
            <p className="text-sm font-semibold text-slate-900 dark:text-white">
              Licensed Psychologist, Counselor, or Psychiatrist?
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Manage your live availability, patient bookings, care plans, and notes in a separate portal.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onOpenClinicianPortal}
          className="min-h-[44px] px-5 rounded-full border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
        >
          Open Clinician Portal
        </button>
      </section>
    </div>
  );
};
