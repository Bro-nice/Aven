import React from 'react';
import {
  AlertCircle,
  ArrowUpRight,
  Calendar,
  CheckCircle2,
  Circle,
  Clock,
  Lock,
  MessageSquareHeart,
  ShieldCheck,
  Sparkles,
  Stethoscope,
  Video,
} from 'lucide-react';
import { formatFriendlyDate, formatFriendlyTime } from '../lib/calendar';
import { getLatestTomorrowChallenge } from '../lib/analytics';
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
  onToggleChallenge: (entryId: string) => void;
  onOpenProfile: () => void;
  onJoinConsultation: (appt: Appointment) => void;
  onOpenAssistant: () => void;
  onOpenCrisis: () => void;
  onOpenClinicianPortal: () => void;
}

export const ModuleEmblem: React.FC<{ palette: WellbeingModule['palette'] }> = ({ palette }) => {
  const grads: Record<WellbeingModule['palette'], [string, string]> = {
    coral: ['#FB7185', '#FBBF24'],
    violet: ['#8B5CF6', '#EC4899'],
    teal: ['#14B8A6', '#3B82F6'],
    amber: ['#F59E0B', '#F97316'],
    sky: ['#38BDF8', '#6366F1'],
    rose: ['#F43F5E', '#A855F7'],
  };
  const [c1, c2] = grads[palette];
  const gid = `grad_${palette}`;

  return (
    <svg width="46" height="46" viewBox="0 0 48 48" fill="none" aria-hidden="true">
      <defs>
        <linearGradient id={gid} x1="0" y1="0" x2="48" y2="48" gradientUnits="userSpaceOnUse">
          <stop stopColor={c1} />
          <stop offset="1" stopColor={c2} />
        </linearGradient>
      </defs>
      {palette === 'coral' && (
        <path
          d="M24 5L28.5 14.5L39 13L33.5 22L42 29L31.5 31.5L32 42L24 35L16 42L16.5 31.5L6 29L14.5 22L9 13L19.5 14.5L24 5Z"
          fill={`url(#${gid})`}
        />
      )}
      {palette === 'violet' && (
        <path
          d="M24 4L29 19L44 24L29 29L24 44L19 29L4 24L19 19L24 4Z"
          fill={`url(#${gid})`}
        />
      )}
      {palette === 'teal' && (
        <polygon points="24,4 41,14 41,34 24,44 7,34 7,14" fill={`url(#${gid})`} />
      )}
      {palette === 'amber' && (
        <g fill={`url(#${gid})`}>
          <circle cx="17" cy="24" r="10" />
          <path d="M29 10C36.732 10 43 16.268 43 24C43 31.732 36.732 38 29 38V10Z" />
        </g>
      )}
      {(palette === 'sky' || palette === 'rose') && (
        <rect x="8" y="8" width="32" height="32" rx="12" fill={`url(#${gid})`} />
      )}
    </svg>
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
  onToggleChallenge,
  onOpenProfile,
  onJoinConsultation,
  onOpenAssistant,
  onOpenCrisis,
  onOpenClinicianPortal,
}) => {
  const availableNowClinicians = clinicians.filter(
    (c) => c.verificationStatus === 'verified' && c.availability.availableNow
  );
  const upcomingAppt = appointments.find(
    (a) => a.status === 'confirmed' || a.status === 'pending'
  );
  const completedTasks = carePlan ? carePlan.items.filter((i) => i.completed).length : 0;
  const totalTasks = carePlan ? carePlan.items.length : 0;
  const progressPct = totalTasks > 0 ? Math.round((completedTasks / totalTasks) * 100) : 0;
  const latestMood = journalEntries[0];
  const activeChallenge = getLatestTomorrowChallenge(journalEntries);

  const quickConcerns = [
    'Anxiety',
    'Academic Pressure',
    'Social Media Distress',
    'Loneliness',
    'Better Sleep',
  ];

  return (
    <div className="space-y-8">
      {/* Hero Focal Anchor */}
      <section className="rounded-3xl mindlink-pastel-mist border border-slate-200/80 dark:border-slate-800 p-6 sm:p-10 shadow-[0_4px_24px_rgba(15,23,42,0.04)]">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
          <div className="lg:col-span-7 space-y-5">
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
              <span>Welcome back, {patient.displayName}</span>
              <span aria-hidden="true">·</span>
              <span>{safeguarding.isMinor ? 'Youth Safeguards Active' : 'Private Care Space'}</span>
              <span aria-hidden="true">·</span>
              <span>{patient.discreetNotifications ? 'Discreet Alerts On' : 'Standard Alerts'}</span>
            </div>

            <h1 className="text-3xl sm:text-4xl lg:text-[42px] font-bold tracking-tight text-slate-900 dark:text-white leading-[1.15]">
              You deserve to be heard. Getting help should be easier.
            </h1>

            <p className="text-sm sm:text-base text-slate-600 dark:text-slate-300 max-w-2xl leading-relaxed">
              Connect with verified psychologists, counselors, and psychiatrists on your terms—online or at nearby clinics, with clear student and sliding-scale pricing.
            </p>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <button
                type="button"
                onClick={() => onTalkNow()}
                className="px-6 py-3.5 rounded-2xl bg-[#2B6BF3] hover:bg-blue-700 text-white text-sm font-semibold shadow-sm transition-colors"
              >
                I Want to Talk to Someone Now
              </button>
              <button
                type="button"
                onClick={onOpenFindCare}
                className="px-5 py-3.5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-100 text-sm font-semibold hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
              >
                Schedule for Later
              </button>
              <button
                type="button"
                onClick={onOpenAssistant}
                className="inline-flex items-center gap-2 px-4 py-3.5 rounded-2xl text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-white/70 dark:hover:bg-slate-800/70 transition-colors"
              >
                <MessageSquareHeart className="w-4 h-4 text-[#2B6BF3]" />
                AI Companion
              </button>
            </div>

            <div className="pt-2">
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400 mb-2">
                Quick match by what&rsquo;s on your mind:
              </p>
              <div className="flex flex-wrap gap-2">
                {quickConcerns.map((concern) => (
                  <button
                    key={concern}
                    type="button"
                    onClick={() => onTalkNow(concern)}
                    className="px-3.5 py-1.5 rounded-full bg-white/85 dark:bg-slate-900/80 border border-slate-200/80 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:border-[#2B6BF3] hover:text-[#2B6BF3] transition-colors"
                  >
                    {concern}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Right Immediate Availability Snapshot Card */}
          <div className="lg:col-span-5">
            <div className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-5 sm:p-6 shadow-sm space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                    Confirmed Live Availability
                  </p>
                  <h2 className="text-lg font-bold text-slate-900 dark:text-white mt-0.5 tabular-nums">
                    {availableNowClinicians.length} Verified Clinicians Ready
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={onOpenCrisis}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300 text-xs font-semibold hover:bg-rose-100 dark:hover:bg-rose-900/50 transition-colors"
                >
                  <AlertCircle className="w-3.5 h-3.5" />
                  Crisis Help
                </button>
              </div>

              <div className="space-y-3">
                {availableNowClinicians.slice(0, 3).map((clin) => (
                  <button
                    key={clin.id}
                    type="button"
                    onClick={() => onOpenClinician(clin.id)}
                    className="w-full flex items-center justify-between gap-3 p-3 rounded-2xl bg-slate-50 dark:bg-slate-800/60 hover:bg-blue-50/70 dark:hover:bg-slate-800 border border-slate-100 dark:border-slate-800 text-left transition-colors"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <img
                        src={clin.photoUrl}
                        alt={clin.name}
                        referrerPolicy="no-referrer"
                        className="w-11 h-11 rounded-full object-cover shrink-0 bg-slate-200"
                      />
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                          {clin.name}
                        </p>
                        <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                          {clin.category} · ~{clin.availability.expectedResponseMinutes}m response
                        </p>
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <p className="text-sm font-bold text-[#2B6BF3] font-mono-tabular">
                        ${patient.studentEligible ? clin.priceStudent : clin.priceStandard}
                      </p>
                      <p className="text-[11px] text-emerald-600 dark:text-emerald-400 font-medium">
                        Available
                      </p>
                    </div>
                  </button>
                ))}
              </div>

              <div className="pt-1 flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                <span className="flex items-center gap-1.5">
                  <ShieldCheck className="w-4 h-4 text-emerald-600" />
                  100% license-verified clinicians
                </span>
                <button
                  type="button"
                  onClick={onOpenFindCare}
                  className="font-semibold text-[#2B6BF3] hover:underline inline-flex items-center gap-1"
                >
                  Browse all <ArrowUpRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 2-Column Care & Wellbeing Row */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Upcoming Session Card */}
        <div className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-6 shadow-[0_4px_24px_rgba(15,23,42,0.04)] flex flex-col justify-between gap-5">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Your Next Consultation</p>
              <h2 className="text-lg font-bold text-slate-900 dark:text-white mt-0.5">
                {upcomingAppt ? upcomingAppt.clinicianName : 'No upcoming appointment yet'}
              </h2>
            </div>
            <button
              type="button"
              onClick={onOpenAppointments}
              className="text-xs font-semibold text-[#2B6BF3] hover:underline flex items-center gap-1"
            >
              <Calendar className="w-3.5 h-3.5" />
              View Schedule
            </button>
          </div>

          {upcomingAppt ? (
            <div className="rounded-2xl bg-slate-50 dark:bg-slate-800/60 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 border border-slate-100 dark:border-slate-800">
              <div className="flex items-center gap-3.5">
                <img
                  src={upcomingAppt.clinicianPhotoUrl}
                  alt={upcomingAppt.clinicianName}
                  referrerPolicy="no-referrer"
                  className="w-12 h-12 rounded-full object-cover bg-slate-200 shrink-0"
                />
                <div>
                  <p className="text-sm font-semibold text-slate-900 dark:text-white">
                    {formatFriendlyDate(upcomingAppt.dateISO)} ·{' '}
                    <span className="font-mono-tabular">{formatFriendlyTime(upcomingAppt.startTime)}</span>
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    {upcomingAppt.mode === 'online' ? 'Online Consultation Room' : upcomingAppt.clinicName} · {upcomingAppt.durationMinutes} min
                  </p>
                  <p className="text-xs text-slate-600 dark:text-slate-300 mt-1 line-clamp-1">
                    {upcomingAppt.reasonSummary}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => onJoinConsultation(upcomingAppt)}
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#2B6BF3] hover:bg-blue-700 text-white text-xs font-semibold transition-colors"
                >
                  <Video className="w-3.5 h-3.5" />
                  Join Room
                </button>
              </div>
            </div>
          ) : (
            <div className="rounded-2xl bg-slate-50 dark:bg-slate-800/50 p-5 text-center space-y-3">
              <p className="text-sm text-slate-600 dark:text-slate-300">
                Whenever you feel ready, you can book an immediate check-in or schedule a calm future slot.
              </p>
              <button
                type="button"
                onClick={onOpenFindCare}
                className="px-4 py-2 rounded-xl bg-[#2B6BF3] text-white text-xs font-semibold"
              >
                Find a Professional
              </button>
            </div>
          )}

          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400 pt-1">
            <span className="flex items-center gap-1.5">
              <Clock className="w-3.5 h-3.5" />
              Free reschedule up to 12 hours prior
            </span>
            <button type="button" onClick={onOpenProfile} className="hover:text-slate-800 dark:hover:text-slate-200 underline">
              Privacy & Consent Settings
            </button>
          </div>
        </div>

        {/* Wellbeing Snapshot & Care Plan Progress */}
        <div className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-6 shadow-[0_4px_24px_rgba(15,23,42,0.04)] flex flex-col justify-between gap-5">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Personal Wellbeing</p>
              <h2 className="text-lg font-bold text-slate-900 dark:text-white mt-0.5 font-serif-editorial italic">
                How are you feeling today?
              </h2>
            </div>
            <button
              type="button"
              onClick={() => onOpenWellbeing()}
              className="text-xs font-semibold text-[#2B6BF3] hover:underline"
            >
              Open Check-In
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <button
              type="button"
              onClick={() => onOpenWellbeing()}
              className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-100 dark:border-slate-800 text-left hover:border-blue-300 transition-colors"
            >
              <p className="text-xs text-slate-500 dark:text-slate-400">Latest Check-In</p>
              <div className="flex items-center gap-2.5 mt-2">
                <span className="text-2xl">{latestMood?.moodEmoji || '🙂'}</span>
                <div>
                  <p className="text-sm font-bold text-slate-900 dark:text-white">
                    {latestMood?.moodLabel || 'Ready when you are'}
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    {latestMood?.sharedWithClinician ? 'Shared with clinician' : 'Private journal'}
                  </p>
                </div>
              </div>
            </button>

            <button
              type="button"
              onClick={() => onOpenWellbeing(undefined, 'journey')}
              className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-100 dark:border-slate-800 text-left hover:border-emerald-300 transition-colors flex items-center justify-between"
            >
              <div>
                <p className="text-xs text-slate-500 dark:text-slate-400">Care Plan Steps</p>
                <p className="text-xl font-bold text-slate-900 dark:text-white font-mono-tabular mt-1">
                  {completedTasks} / {totalTasks}
                </p>
                <p className="text-[11px] text-emerald-600 dark:text-emerald-400 font-medium mt-0.5 flex items-center gap-1">
                  <CheckCircle2 className="w-3 h-3" /> Clinician-guided
                </p>
              </div>
              <div className="relative w-12 h-12 shrink-0 flex items-center justify-center">
                <svg width="48" height="48" viewBox="0 0 48 48" aria-hidden="true">
                  <circle cx="24" cy="24" r="19" fill="none" stroke="currentColor" strokeWidth="5" className="text-slate-200 dark:text-slate-700" />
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

          {activeChallenge ? (
            <button
              type="button"
              onClick={() => onToggleChallenge(activeChallenge.entryId)}
              className={`w-full text-left rounded-2xl p-3.5 border flex items-start gap-3 transition-colors ${
                activeChallenge.completed
                  ? 'bg-emerald-50/70 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800/60'
                  : 'bg-blue-50/50 dark:bg-blue-950/25 border-blue-200/70 dark:border-blue-800/50 hover:border-[#2B6BF3]'
              }`}
            >
              {activeChallenge.completed ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
              ) : (
                <Circle className="w-4 h-4 text-[#2B6BF3] shrink-0 mt-0.5" />
              )}
              <div className="min-w-0 flex-1">
                <p className="text-[11px] font-semibold text-[#2B6BF3] dark:text-blue-300 flex items-center gap-1">
                  <Sparkles className="w-3 h-3" />
                  {activeChallenge.completed ? 'DayScore Challenge Completed' : "Tomorrow's Small Challenge"}
                </p>
                <p className={`text-xs mt-0.5 ${activeChallenge.completed ? 'line-through text-slate-500' : 'text-slate-700 dark:text-slate-200'}`}>
                  {activeChallenge.challenge}
                </p>
              </div>
            </button>
          ) : (
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Reflections are optional and non-diagnostic. You decide whether each entry stays private or is shared with your clinician.
            </p>
          )}
        </div>
      </section>

      {/* Why Aven Trust Strip */}
      <section className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="rounded-2xl bg-white/85 dark:bg-slate-900/85 border border-slate-200/80 dark:border-slate-800 px-5 py-4 flex items-start gap-3">
          <ShieldCheck className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
          <div>
            <p className="text-xs font-bold text-slate-900 dark:text-white">License-Verified First</p>
            <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
              Every clinician displays their license number and scope—ranked by fit, never paid ads.
            </p>
          </div>
        </div>
        <div className="rounded-2xl bg-white/85 dark:bg-slate-900/85 border border-slate-200/80 dark:border-slate-800 px-5 py-4 flex items-start gap-3">
          <Lock className="w-5 h-5 text-[#2B6BF3] shrink-0 mt-0.5" />
          <div>
            <p className="text-xs font-bold text-slate-900 dark:text-white">Private & Discreet by Default</p>
            <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
              Zero ad-tracking. Private journals stay locked unless shared. Press Shift+Esc to Quick Hide.
            </p>
          </div>
        </div>
        <div className="rounded-2xl bg-white/85 dark:bg-slate-900/85 border border-slate-200/80 dark:border-slate-800 px-5 py-4 flex items-start gap-3">
          <Sparkles className="w-5 h-5 text-purple-600 shrink-0 mt-0.5" />
          <div>
            <p className="text-xs font-bold text-slate-900 dark:text-white">Clear Accessible Rates</p>
            <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
              Upfront student and sliding-scale options with free cancellation up to 12 hours prior.
            </p>
          </div>
        </div>
      </section>

      {/* Gen Z & Teenager Wellbeing Lessons Spotlight (Matching Screenshot 2) */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <h2 className="text-xl font-bold text-slate-900 dark:text-white">
              Youth & Gen Z Wellbeing Guides
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Evidence-informed reflections for digital pressure, body image, academic stress, and everyday emotions.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onOpenWellbeing()}
            className="text-xs font-semibold text-[#2B6BF3] hover:underline"
          >
            Explore all lessons
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {modules.map((mod) => (
            <button
              key={mod.id}
              type="button"
              onClick={() => onOpenWellbeing(mod.id)}
              className="group rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-5 text-left shadow-[0_4px_20px_rgba(15,23,42,0.03)] hover:border-[#2B6BF3]/50 transition-all flex flex-col items-start gap-4"
            >
              <ModuleEmblem palette={mod.palette} />
              <div>
                <h3 className="text-base font-bold text-slate-900 dark:text-white group-hover:text-[#2B6BF3] transition-colors">
                  {mod.title}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                  {mod.lessonCount} interactive steps · {mod.durationMinutes} min
                </p>
              </div>
            </button>
          ))}
        </div>
      </section>

      {/* Separate Clinician Workspace Entry */}
      <section className="rounded-2xl bg-white/80 dark:bg-slate-900/80 border border-slate-200/80 dark:border-slate-800 px-6 py-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-slate-700 dark:text-slate-200">
            <Stethoscope className="w-5 h-5" />
          </div>
          <div>
            <p className="text-sm font-semibold text-slate-900 dark:text-white">
              Licensed Psychiatrist, Psychologist, or Therapist?
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Manage live availability, incoming booking requests, care plans, and clinical records in a separate workspace.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onOpenClinicianPortal}
          className="px-4 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
        >
          Open Clinician Portal
        </button>
      </section>
    </div>
  );
};
