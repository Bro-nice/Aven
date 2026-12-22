import React from 'react';
import {
  AlertCircle,
  ArrowUpRight,
  BadgeCheck,
  Calendar,
  CheckCircle2,
  Clock,
  Lock,
  ShieldCheck,
  Stethoscope,
  Video,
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

  const quickConcerns = [
    'Anxiety',
    'Academic Pressure',
    'Social Media Distress',
    'Loneliness',
    'Better Sleep',
  ];

  return (
    <div className="space-y-8">
      {/* Hero Section — Soft pastel mist matching original calm Moodly/Youcare aesthetic */}
      <section className="rounded-[2rem] aven-pastel-mist border border-white/80 dark:border-slate-800 p-6 sm:p-10 lg:p-12 aven-card">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-center">
          <div className="lg:col-span-7 space-y-5">
            <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-slate-600 dark:text-slate-300">
              <span>Good to see you, {patient.displayName}</span>
              <span aria-hidden="true">·</span>
              <span>{safeguarding.isMinor ? 'Youth safeguards on' : 'Private human care'}</span>
              <span aria-hidden="true">·</span>
              <span>100% real professionals</span>
            </div>

            <h1 className="text-3xl sm:text-4xl lg:text-[46px] font-bold tracking-tight text-slate-900 dark:text-white leading-[1.12]">
              Real human care for your mind and everyday life.
            </h1>

            <p className="text-sm sm:text-base text-slate-600 dark:text-slate-300 max-w-xl leading-relaxed">
              No bots, no automated answers. Connect face-to-face with license-verified psychologists, counselors, and psychiatrists online or nearby—with clear student pricing and private control over every note you write.
            </p>

            <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-3 pt-1">
              <button
                type="button"
                onClick={() => onTalkNow()}
                className="min-h-[48px] px-7 py-3 rounded-full bg-[#2B6BF3] hover:bg-blue-700 text-white text-sm font-semibold shadow-sm transition-colors whitespace-nowrap"
              >
                Talk to a Real Clinician
              </button>
              <button
                type="button"
                onClick={onOpenFindCare}
                className="min-h-[48px] px-6 py-3 rounded-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-100 text-sm font-semibold hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
              >
                Browse Verified Directory
              </button>
            </div>

            <div className="pt-2 space-y-2">
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                What would you like to talk through with someone?
              </p>
              <div className="flex flex-wrap gap-2">
                {quickConcerns.map((concern) => (
                  <button
                    key={concern}
                    type="button"
                    onClick={() => onTalkNow(concern)}
                    className="min-h-[40px] px-4 py-1.5 rounded-full bg-white/90 dark:bg-slate-900/85 border border-slate-200/80 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:border-[#2B6BF3] hover:text-[#2B6BF3] transition-colors whitespace-nowrap"
                  >
                    {concern}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Right Column: Live Human Availability Snapshot */}
          <div className="lg:col-span-5">
            <div className="rounded-[1.75rem] bg-white dark:bg-slate-900 border border-slate-200/70 dark:border-slate-800 p-5 sm:p-6 shadow-sm space-y-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                    Open for live sessions
                  </p>
                  <h2 className="text-lg font-bold text-slate-900 dark:text-white mt-0.5 tabular-nums">
                    {availableNowClinicians.length} Clinicians Available Now
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={onOpenCrisis}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300 text-xs font-semibold hover:bg-rose-100 dark:hover:bg-rose-900/50 transition-colors shrink-0 whitespace-nowrap"
                >
                  <AlertCircle className="w-3.5 h-3.5" />
                  Crisis Help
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

      {/* Featured Human Professionals — Inspired by original "Mind You, RPsy" card design */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <h2 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-white">
              Meet Real Professionals
            </h2>
            <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-0.5">
              Choose a licensed person who speaks your language and fits your pace.
            </p>
          </div>
          <button
            type="button"
            onClick={onOpenFindCare}
            className="text-xs font-semibold text-[#2B6BF3] hover:underline whitespace-nowrap"
          >
            View full directory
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
                Your Next Human Session
              </p>
              <h2 className="text-lg font-bold text-slate-900 dark:text-white mt-0.5">
                {upcomingAppt ? upcomingAppt.clinicianName : 'No upcoming appointment yet'}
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
                Private Journal &amp; Care Plan
              </p>
              <h2 className="text-xl font-bold text-slate-900 dark:text-white mt-0.5 font-serif-editorial italic">
                How are you feeling today?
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
              Self-Guided Wellbeing Guides
            </h2>
            <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-0.5">
              Practical reading written for everyday stress, sleep, digital pressure, and emotions.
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
            &ldquo;Talking to a real therapist who actually takes student rates—and knowing my notes stay private until I share them—made booking my first session feel calm.&rdquo;
          </blockquote>
          <figcaption className="text-xs text-slate-500 dark:text-slate-400 font-medium">
            Maya K., Graduate Student · Online Care Member
          </figcaption>
        </figure>
        <figure className="rounded-[1.75rem] bg-white dark:bg-slate-900 border border-slate-200/70 dark:border-slate-800 p-6 space-y-2 aven-card">
          <blockquote className="text-sm text-slate-700 dark:text-slate-200 leading-relaxed">
            &ldquo;Verified board licenses, clear guardian consent safeguards, and easy rescheduling made getting real human support for our teenager simple.&rdquo;
          </blockquote>
          <figcaption className="text-xs text-slate-500 dark:text-slate-400 font-medium">
            David &amp; Priya R., Parents · Family Care Members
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
