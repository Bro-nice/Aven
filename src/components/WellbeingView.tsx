import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Bookmark,
  CheckCircle2,
  Circle,
  Lock,
  ShieldAlert,
  Sparkles,
  Trash2,
  Unlock,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { computeMoodJourneyAnalytics, getDayScoreTone } from '../lib/analytics';
import { formatFriendlyDate } from '../lib/calendar';
import type {
  CarePlan,
  DayScoreResult,
  JournalEntry,
  WellbeingModule,
} from '../lib/types';
import { ModuleEmblem } from './HomeView';

interface WellbeingViewProps {
  journalEntries: JournalEntry[];
  carePlan: CarePlan | null;
  modules: WellbeingModule[];
  savedResourceIds: string[];
  initialModuleId?: string | null;
  initialSubTab?: 'checkin' | 'journey' | 'lessons';
  onSaveJournal: (payload: {
    moodLabel: JournalEntry['moodLabel'];
    moodEmoji: string;
    moodScoreVisual: number;
    promptUsed: string;
    content: string;
    sharedWithClinician: boolean;
  }) => Promise<{ ok: boolean; entry?: JournalEntry; crisisTriggered?: boolean; error?: string }>;
  onToggleJournalPrivacy: (entryId: string, shared: boolean) => Promise<void>;
  onToggleChallenge: (entryId: string) => Promise<void>;
  onDeleteJournalEntry: (entryId: string) => Promise<void>;
  onRunDayScore: (entryId?: string, text?: string) => Promise<{
    dayScore?: DayScoreResult;
    crisisTriggered?: boolean;
    error?: string;
  }>;
  onToggleCarePlanItem: (itemId: string) => Promise<void>;
  onToggleSaveModule: (moduleId: string) => Promise<void>;
  onOpenCrisis: () => void;
}

const MOOD_OPTIONS: Array<{
  label: JournalEntry['moodLabel'];
  emoji: string;
  score: number;
}> = [
  { label: 'Happy', emoji: '😄', score: 5 },
  { label: 'Grateful', emoji: '🥰', score: 5 },
  { label: 'Calm', emoji: '😌', score: 4 },
  { label: 'Reflective', emoji: '🙂', score: 3 },
  { label: 'Tired', emoji: '😴', score: 2 },
  { label: 'Anxious', emoji: '😟', score: 2 },
  { label: 'Overwhelmed', emoji: '😣', score: 1 },
];

const PROMPTS = [
  'How are you feeling today?',
  'What has been on your mind?',
  'Would you like to reflect on something?',
  'What is one small boundary or kindness you gave yourself today?',
];

export const WellbeingView: React.FC<WellbeingViewProps> = ({
  journalEntries,
  carePlan,
  modules,
  savedResourceIds,
  initialModuleId,
  initialSubTab = 'checkin',
  onSaveJournal,
  onToggleJournalPrivacy,
  onToggleChallenge,
  onDeleteJournalEntry,
  onRunDayScore,
  onToggleCarePlanItem,
  onToggleSaveModule,
  onOpenCrisis,
}) => {
  const [subTab, setSubTab] = useState<'checkin' | 'journey' | 'lessons'>(
    initialModuleId ? 'lessons' : initialSubTab
  );
  const [selectedMood, setSelectedMood] = useState(MOOD_OPTIONS[1]);
  const [promptIndex, setPromptIndex] = useState(0);
  const [journalText, setJournalText] = useState('');
  const [sharedWithClinician, setSharedWithClinician] = useState(false);
  const [savingJournal, setSavingJournal] = useState(false);
  const [scoringEntryId, setScoringEntryId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [dayScoreError, setDayScoreError] = useState<string | null>(null);
  const [journeyRange, setJourneyRange] = useState<'Weekly' | 'Monthly' | 'Yearly'>('Weekly');

  // Lesson Reader State
  const [activeModule, setActiveModule] = useState<WellbeingModule | null>(
    initialModuleId ? modules.find((m) => m.id === initialModuleId) || null : null
  );
  const [stepIdx, setStepIdx] = useState(0);
  const [breathingLeft, setBreathingLeft] = useState<number | null>(null);
  const [speaking, setSpeaking] = useState(false);

  const journeyAnalytics = useMemo(
    () => computeMoodJourneyAnalytics(journalEntries, journeyRange),
    [journalEntries, journeyRange]
  );

  useEffect(() => {
    if (initialModuleId) {
      const found = modules.find((m) => m.id === initialModuleId) || null;
      if (found) {
        setActiveModule(found);
        setSubTab('lessons');
        setStepIdx(0);
      }
    } else if (initialSubTab) {
      setSubTab(initialSubTab);
    }
  }, [initialModuleId, initialSubTab, modules]);

  useEffect(() => {
    if (breathingLeft === null || breathingLeft <= 0) return;
    const t = window.setTimeout(() => setBreathingLeft((s) => (s ? s - 1 : 0)), 1000);
    return () => window.clearTimeout(t);
  }, [breathingLeft]);

  const handleSaveEntry = async (alsoRunDayScore: boolean) => {
    if (!journalText.trim()) return;
    setSavingJournal(true);
    setDayScoreError(null);
    const res = await onSaveJournal({
      moodLabel: selectedMood.label,
      moodEmoji: selectedMood.emoji,
      moodScoreVisual: selectedMood.score,
      promptUsed: PROMPTS[promptIndex],
      content: journalText.trim(),
      sharedWithClinician,
    });
    setSavingJournal(false);

    if (res.crisisTriggered) {
      onOpenCrisis();
      return;
    }

    if (res.ok && res.entry) {
      setJournalText('');
      if (alsoRunDayScore) {
        setScoringEntryId(res.entry.id);
        const ds = await onRunDayScore(res.entry.id, res.entry.content);
        setScoringEntryId(null);
        if (ds.crisisTriggered) {
          onOpenCrisis();
        } else if (ds.error) {
          setDayScoreError(ds.error);
        }
      }
    }
  };

  const handleSpeakLesson = (text: string) => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    if (speaking) {
      window.speechSynthesis.cancel();
      setSpeaking(false);
      return;
    }
    const utter = new SpeechSynthesisUtterance(text);
    utter.rate = 0.95;
    utter.onend = () => setSpeaking(false);
    setSpeaking(true);
    window.speechSynthesis.speak(utter);
  };

  const completedCount = carePlan ? carePlan.items.filter((i) => i.completed).length : 0;
  const totalCount = carePlan ? carePlan.items.length : 0;

  return (
    <div className="space-y-6">
      {/* Header + Sub-navigation */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-slate-900 dark:text-white">
            My Wellbeing
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Optional daily reflections, your clinician-guided care plan, and youth wellbeing lessons. Non-diagnostic.
          </p>
        </div>

        <div className="inline-flex rounded-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-1">
          {(
            [
              { id: 'checkin', label: 'Daily Check-In' },
              { id: 'journey', label: 'Mood Journey & Plan' },
              { id: 'lessons', label: 'Youth Lessons' },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => {
                setSubTab(t.id);
                setActiveModule(null);
              }}
              className={`px-4 py-1.5 rounded-full text-xs font-semibold transition-colors whitespace-nowrap ${
                subTab === t.id
                  ? 'bg-[#2B6BF3] text-white'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {/* TAB 1: Daily Emotional Check-In & DayScore AI (Matching Screenshot 4) */}
      {subTab === 'checkin' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-7 rounded-3xl mindlink-pastel-mist border border-slate-200/80 dark:border-slate-800 p-6 sm:p-8 shadow-sm space-y-6">
            <div>
              <h2 className="text-2xl font-serif-editorial italic text-slate-900 dark:text-white">
                How are you feeling today?
              </h2>
              <p className="text-xs text-slate-600 dark:text-slate-300 mt-1">
                Pick what fits closest right now—no pressure to be positive.
              </p>
            </div>

            {/* Expressive Mood Selector Strip (Screenshot 4) */}
            <div className="rounded-2xl bg-white/85 dark:bg-slate-900/85 backdrop-blur-sm p-3 flex items-center justify-between gap-1 overflow-x-auto border border-white/80 dark:border-slate-800">
              {MOOD_OPTIONS.map((m) => {
                const active = selectedMood.label === m.label;
                return (
                  <button
                    key={m.label}
                    type="button"
                    onClick={() => setSelectedMood(m)}
                    className={`flex flex-col items-center justify-center min-w-[64px] py-2 px-2 rounded-2xl transition-all ${
                      active
                        ? 'bg-[#2B6BF3]/12 ring-2 ring-[#2B6BF3] scale-105'
                        : 'hover:bg-slate-100/70 dark:hover:bg-slate-800/70 opacity-80'
                    }`}
                  >
                    <span className="text-2xl">{m.emoji}</span>
                    <span className="text-[11px] font-semibold text-slate-800 dark:text-slate-200 mt-1">
                      {m.label}
                    </span>
                  </button>
                );
              })}
            </div>

            {/* Reflection Prompt & Journal Input */}
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <label htmlFor="journal-textarea" className="text-sm font-semibold text-slate-900 dark:text-white">
                  {PROMPTS[promptIndex]}
                </label>
                <button
                  type="button"
                  onClick={() => setPromptIndex((i) => (i + 1) % PROMPTS.length)}
                  className="text-xs font-medium text-[#2B6BF3] hover:underline whitespace-nowrap"
                >
                  Change prompt
                </button>
              </div>

              <textarea
                id="journal-textarea"
                rows={4}
                placeholder="Write freely about your day—classes, sleep, social media, energy, wins, or struggles..."
                value={journalText}
                onChange={(e) => setJournalText(e.target.value)}
                className="w-full rounded-2xl border border-slate-200/90 dark:border-slate-700 bg-white/95 dark:bg-slate-900/95 p-4 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-2 focus:outline-[#2B6BF3]"
              />

              <div className="flex flex-wrap items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={() => setSharedWithClinician((s) => !s)}
                  className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-semibold border transition-colors ${
                    sharedWithClinician
                      ? 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-300 text-emerald-800 dark:text-emerald-200'
                      : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                  }`}
                >
                  {sharedWithClinician ? <Unlock className="w-3.5 h-3.5" /> : <Lock className="w-3.5 h-3.5" />}
                  {sharedWithClinician ? 'Shared with My Clinician' : 'Private to Me Only'}
                </button>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={savingJournal || !journalText.trim()}
                    onClick={() => handleSaveEntry(false)}
                    className="px-4 py-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-800 dark:text-white disabled:opacity-50"
                  >
                    Save Entry
                  </button>
                  <button
                    type="button"
                    disabled={savingJournal || !journalText.trim()}
                    onClick={() => handleSaveEntry(true)}
                    className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#2B6BF3] hover:bg-blue-700 text-white text-xs font-semibold disabled:opacity-50 transition-colors"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    Save & Get DayScore Reflection
                  </button>
                </div>
              </div>

              {dayScoreError && (
                <div className="rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 p-3 text-xs text-amber-900 dark:text-amber-200">
                  {dayScoreError}
                </div>
              )}
            </div>
          </div>

          {/* Right Column: Reflection Feed & DayScore AI Coaching */}
          <div className="lg:col-span-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                Your Reflections ({journalEntries.length})
              </h3>
              <span className="text-[11px] text-slate-500 dark:text-slate-400">
                Toggle privacy per entry anytime
              </span>
            </div>

            {journalEntries.length === 0 ? (
              <div className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-8 text-center text-xs text-slate-500">
                No reflections saved yet. Write a quick note on the left whenever it feels helpful.
              </div>
            ) : (
              journalEntries.map((entry) => (
                <article
                  key={entry.id}
                  className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-5 shadow-sm space-y-3"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="text-xl">{entry.moodEmoji}</span>
                      <div>
                        <p className="text-sm font-bold text-slate-900 dark:text-white">{entry.moodLabel}</p>
                        <p className="text-[11px] text-slate-500 font-mono-tabular">
                          {formatFriendlyDate(entry.dateISO)}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => onToggleJournalPrivacy(entry.id, !entry.sharedWithClinician)}
                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold ${
                          entry.sharedWithClinician
                            ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300'
                            : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        {entry.sharedWithClinician ? <Unlock className="w-3 h-3" /> : <Lock className="w-3 h-3" />}
                        {entry.sharedWithClinician ? 'Shared' : 'Private'}
                      </button>

                      {confirmDeleteId === entry.id ? (
                        <button
                          type="button"
                          onClick={async () => {
                            await onDeleteJournalEntry(entry.id);
                            setConfirmDeleteId(null);
                          }}
                          className="px-2 py-1 rounded-full bg-rose-600 text-white text-[10px] font-semibold"
                        >
                          Confirm
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(entry.id)}
                          aria-label={`Delete reflection from ${entry.dateISO}`}
                          className="p-1.5 rounded-full text-slate-400 hover:text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/30 transition-colors"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>

                  <p className="text-xs text-slate-700 dark:text-slate-200 leading-relaxed">{entry.content}</p>

                  {entry.dayScore ? (
                    (() => {
                      const tone = getDayScoreTone(entry.dayScore.score);
                      const circ = 113.1;
                      const dash = (entry.dayScore.score / 100) * circ;
                      return (
                        <div className={`rounded-2xl p-4 space-y-3 border border-slate-200/70 dark:border-slate-800 ${tone.bgClass}`}>
                          <div className="flex items-center justify-between gap-3">
                            <div className="min-w-0">
                              <p className={`text-[11px] font-semibold ${tone.textClass}`}>
                                {entry.dayScore.emoji} {tone.label}
                              </p>
                              <p className="text-xs font-bold text-slate-900 dark:text-white mt-0.5">
                                {entry.dayScore.title}
                              </p>
                            </div>
                            <div className="relative w-11 h-11 shrink-0 flex items-center justify-center">
                              <svg width="44" height="44" viewBox="0 0 44 44" aria-hidden="true">
                                <circle cx="22" cy="22" r="18" fill="none" stroke="currentColor" strokeWidth="4" className="text-white/80 dark:text-slate-700" />
                                <circle
                                  cx="22"
                                  cy="22"
                                  r="18"
                                  fill="none"
                                  stroke={tone.stroke}
                                  strokeWidth="4"
                                  strokeLinecap="round"
                                  strokeDasharray={`${dash} ${circ}`}
                                  transform="rotate(-90 22 22)"
                                />
                              </svg>
                              <span className="absolute text-[11px] font-bold font-mono-tabular text-slate-900 dark:text-white">
                                {entry.dayScore.score}
                              </span>
                            </div>
                          </div>
                          <p className="text-xs text-slate-700 dark:text-slate-200">{entry.dayScore.summary}</p>
                          <p className="text-xs text-emerald-700 dark:text-emerald-300">
                            <span className="font-semibold">Strength: </span>
                            {entry.dayScore.strength}
                          </p>
                          <div className="space-y-1">
                            <p className="text-[11px] font-semibold text-slate-700 dark:text-slate-300">
                              Suggestions for tomorrow:
                            </p>
                            <ul className="list-disc pl-4 space-y-0.5 text-[11px] text-slate-600 dark:text-slate-300">
                              {entry.dayScore.improvements.map((imp) => (
                                <li key={imp}>{imp}</li>
                              ))}
                            </ul>
                          </div>
                          <button
                            type="button"
                            onClick={() => onToggleChallenge(entry.id)}
                            className="w-full text-left text-[11px] text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900 rounded-xl p-2.5 flex items-start gap-2 border border-slate-200/70 dark:border-slate-700 hover:border-[#2B6BF3] transition-colors"
                          >
                            {entry.challengeCompleted ? (
                              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                            ) : (
                              <Circle className="w-4 h-4 text-[#2B6BF3] shrink-0 mt-0.5" />
                            )}
                            <span className={entry.challengeCompleted ? 'line-through text-slate-400' : ''}>
                              <strong className="font-semibold">Tomorrow&rsquo;s challenge: </strong>
                              {entry.dayScore.tomorrow_challenge}
                            </span>
                          </button>
                        </div>
                      );
                    })()
                  ) : (
                    <button
                      type="button"
                      disabled={scoringEntryId === entry.id}
                      onClick={async () => {
                        setScoringEntryId(entry.id);
                        setDayScoreError(null);
                        const ds = await onRunDayScore(entry.id, entry.content);
                        setScoringEntryId(null);
                        if (ds.crisisTriggered) onOpenCrisis();
                        else if (ds.error) setDayScoreError(ds.error);
                      }}
                      className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#2B6BF3] hover:underline"
                    >
                      <Sparkles className="w-3.5 h-3.5" />
                      {scoringEntryId === entry.id ? 'Reflecting with DayScore AI...' : 'Analyze day with DayScore AI'}
                    </button>
                  )}
                </article>
              ))
            )}
          </div>
        </div>
      )}

      {/* TAB 2: Mood Journey & Clinician Care Plan (Matching Screenshot 4) */}
      {subTab === 'journey' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Mood Journey Card */}
          <div className="lg:col-span-6 rounded-3xl mindlink-pastel-mist border border-slate-200/80 dark:border-slate-800 p-6 shadow-sm space-y-5">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold text-slate-900 dark:text-white">Mood Journey</h2>
              <div className="inline-flex rounded-full bg-white/90 dark:bg-slate-900 p-1">
                {(['Weekly', 'Monthly', 'Yearly'] as const).map((r) => (
                  <button
                    key={r}
                    type="button"
                    onClick={() => setJourneyRange(r)}
                    className={`px-3 py-1 rounded-full text-xs font-semibold ${
                      journeyRange === r
                        ? 'bg-[#D946EF] text-white'
                        : 'text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {r}
                  </button>
                ))}
              </div>
            </div>

            {/* Real 7-Day Daily Mood Log Strip computed from actual entries */}
            <div className="grid grid-cols-7 gap-2 text-center">
              {journeyAnalytics.sevenDayStrip.map((point) => (
                <div
                  key={point.dateISO}
                  title={point.hasEntry ? `${formatFriendlyDate(point.dateISO)}: ${point.moodLabel}` : `${formatFriendlyDate(point.dateISO)}: No entry`}
                  className={`rounded-2xl py-2.5 px-1 border ${
                    point.hasEntry
                      ? 'bg-white/95 dark:bg-slate-900/90 border-blue-100 dark:border-slate-700'
                      : 'bg-white/45 dark:bg-slate-900/40 border-transparent'
                  }`}
                >
                  <span className="text-lg block">{point.emoji || '·'}</span>
                  <span className="text-[11px] text-slate-600 dark:text-slate-400 mt-1 block">
                    {point.dayShort}
                  </span>
                </div>
              ))}
            </div>

            {/* Live Metrics Row */}
            <div className="grid grid-cols-3 gap-2.5 text-center">
              <div className="rounded-2xl bg-white/85 dark:bg-slate-900/80 p-3">
                <p className="text-[11px] text-slate-500">Entries</p>
                <p className="text-lg font-bold font-mono-tabular text-slate-900 dark:text-white">
                  {journeyAnalytics.totalEntriesInRange}
                </p>
              </div>
              <div className="rounded-2xl bg-white/85 dark:bg-slate-900/80 p-3">
                <p className="text-[11px] text-slate-500">Check-in Streak</p>
                <p className="text-lg font-bold font-mono-tabular text-[#2B6BF3]">
                  {journeyAnalytics.streakDays}d
                </p>
              </div>
              <div className="rounded-2xl bg-white/85 dark:bg-slate-900/80 p-3">
                <p className="text-[11px] text-slate-500">Avg DayScore</p>
                <p className="text-lg font-bold font-mono-tabular text-emerald-600 dark:text-emerald-400">
                  {journeyAnalytics.averageDayScore ?? '—'}
                </p>
              </div>
            </div>

            {/* Data-Driven Mood Distribution Bars (no hardcoded mock percentages!) */}
            <div className="rounded-3xl bg-white/90 dark:bg-slate-900/90 p-5 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <p className="text-sm font-bold text-slate-900 dark:text-white">
                  {journeyRange} Emotional Patterns
                </p>
                <span className="text-[11px] text-slate-500">Computed from your logs</span>
              </div>

              {journeyAnalytics.breakdown.length === 0 ? (
                <p className="text-xs text-slate-500 py-6 text-center">
                  {journeyAnalytics.insightSummary}
                </p>
              ) : (
                <div className="space-y-3">
                  {journeyAnalytics.breakdown.map((item, idx) => {
                    const barColors = [
                      'bg-[#2B6BF3]',
                      'bg-[#22C59A]',
                      'bg-[#A855F7]',
                      'bg-[#F59E0B]',
                      'bg-[#EC4899]',
                    ];
                    return (
                      <div key={item.label} className="space-y-1">
                        <div className="flex items-center justify-between text-xs font-medium text-slate-700 dark:text-slate-200">
                          <span>
                            {item.emoji} {item.label}{' '}
                            <span className="text-slate-400">({item.count})</span>
                          </span>
                          <span className="font-mono-tabular font-bold">{item.percentage}%</span>
                        </div>
                        <div className="h-2.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                          <div
                            className={`h-full rounded-full transition-all duration-300 ${barColors[idx % barColors.length]}`}
                            style={{ width: `${item.percentage}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                  <p className="text-xs text-slate-500 dark:text-slate-400 pt-1">
                    {journeyAnalytics.insightSummary}
                  </p>
                </div>
              )}
            </div>
          </div>

          {/* Clinician-Managed Personalized Care Plan */}
          <div className="lg:col-span-6 rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-6 shadow-sm space-y-5">
            {carePlan ? (
              <>
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-xs font-semibold text-[#2B6BF3]">
                      Managed by {carePlan.clinicianName}
                    </p>
                    <h2 className="text-lg font-bold text-slate-900 dark:text-white mt-0.5">
                      Your Personalized Care Plan
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                      {carePlan.focusSummary}
                    </p>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="text-lg font-bold font-mono-tabular text-emerald-600 dark:text-emerald-400">
                      {completedCount}/{totalCount}
                    </p>
                    <p className="text-[11px] text-slate-400">Review {carePlan.nextReviewDate}</p>
                  </div>
                </div>

                <div className="space-y-3">
                  {carePlan.items.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => onToggleCarePlanItem(item.id)}
                      className={`w-full text-left p-4 rounded-2xl border transition-colors flex items-start gap-3 ${
                        item.completed
                          ? 'bg-emerald-50/50 dark:bg-emerald-950/20 border-emerald-200/80 dark:border-emerald-800/50'
                          : 'bg-slate-50 dark:bg-slate-800/50 border-slate-200/80 dark:border-slate-800 hover:border-[#2B6BF3]/50'
                      }`}
                    >
                      {item.completed ? (
                        <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
                      ) : (
                        <Circle className="w-5 h-5 text-slate-400 shrink-0 mt-0.5" />
                      )}
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span
                            className={`text-sm font-semibold ${
                              item.completed
                                ? 'line-through text-slate-500 dark:text-slate-400'
                                : 'text-slate-900 dark:text-white'
                            }`}
                          >
                            {item.title}
                          </span>
                          <span className="text-[11px] font-medium text-[#2B6BF3]">{item.frequency}</span>
                        </div>
                        <p className="text-xs text-slate-600 dark:text-slate-300 mt-1">{item.description}</p>
                      </div>
                    </button>
                  ))}
                </div>

                <p className="text-[11px] text-slate-400">
                  Clinical recommendations are controlled solely by your treating clinician. You can mark activities practiced at your own pace.
                </p>
              </>
            ) : (
              <p className="text-sm text-slate-500">No active care plan assigned yet.</p>
            )}
          </div>
        </div>
      )}

      {/* TAB 3: Youth & Gen Z Wellbeing Lessons (Matching Screenshot 2) */}
      {subTab === 'lessons' && (
        <>
          {activeModule ? (
            <div className="max-w-2xl mx-auto rounded-3xl mindlink-pastel-mist border border-slate-200/80 dark:border-slate-800 p-6 sm:p-8 shadow-sm space-y-6">
              <div className="flex items-center justify-between">
                <button
                  type="button"
                  onClick={() => {
                    if (speaking && 'speechSynthesis' in window) window.speechSynthesis.cancel();
                    setSpeaking(false);
                    setActiveModule(null);
                  }}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:text-[#2B6BF3]"
                >
                  <ArrowLeft className="w-4 h-4" /> All Lessons
                </button>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      handleSpeakLesson(
                        `${activeModule.steps[stepIdx].heading}. ${activeModule.steps[stepIdx].body}`
                      )
                    }
                    aria-label={speaking ? 'Stop audio narration' : 'Listen to lesson step'}
                    className="min-h-[36px] min-w-[36px] rounded-full bg-white dark:bg-slate-900 flex items-center justify-center text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700"
                  >
                    {speaking ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
                  </button>
                  <button
                    type="button"
                    onClick={() => onToggleSaveModule(activeModule.id)}
                    aria-label="Save wellbeing lesson"
                    className="min-h-[36px] min-w-[36px] rounded-full bg-white dark:bg-slate-900 flex items-center justify-center text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700"
                  >
                    <Bookmark
                      className={`w-4 h-4 ${
                        savedResourceIds.includes(activeModule.id) ? 'fill-[#2B6BF3] text-[#2B6BF3]' : ''
                      }`}
                    />
                  </button>
                </div>
              </div>

              <div className="rounded-3xl bg-white dark:bg-slate-900 p-6 sm:p-8 shadow-sm space-y-5">
                <div className="flex items-center gap-3">
                  <ModuleEmblem palette={activeModule.palette} />
                  <div>
                    <p className="text-xs font-medium text-slate-500">
                      Step {stepIdx + 1} of {activeModule.steps.length} · {activeModule.category}
                    </p>
                    <h2 className="text-xl sm:text-2xl font-serif-editorial font-semibold text-slate-900 dark:text-white mt-0.5">
                      {activeModule.steps[stepIdx].heading}
                    </h2>
                  </div>
                </div>

                <p className="text-sm sm:text-base text-slate-700 dark:text-slate-200 leading-relaxed">
                  {activeModule.steps[stepIdx].body}
                </p>

                {activeModule.steps[stepIdx].breathingSeconds && (
                  <div className="rounded-2xl bg-blue-50/70 dark:bg-blue-950/30 p-4 flex items-center justify-between gap-4">
                    <div>
                      <p className="text-xs font-bold text-slate-900 dark:text-white">
                        Guided Breathing Pause
                      </p>
                      <p className="text-xs text-slate-600 dark:text-slate-300">
                        Inhale 4s · Hold 4s · Exhale 6s
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        setBreathingLeft(activeModule.steps[stepIdx].breathingSeconds || 30)
                      }
                      className="px-4 py-2 rounded-xl bg-[#2B6BF3] text-white text-xs font-semibold font-mono-tabular"
                    >
                      {breathingLeft && breathingLeft > 0 ? `${breathingLeft}s remaining` : 'Start 30s Reset'}
                    </button>
                  </div>
                )}

                {activeModule.steps[stepIdx].reflectionPrompt && (
                  <div className="rounded-2xl bg-slate-50 dark:bg-slate-800/70 p-4 text-xs text-slate-700 dark:text-slate-200">
                    <span className="font-semibold text-[#2B6BF3]">Self-Reflection Prompt: </span>
                    {activeModule.steps[stepIdx].reflectionPrompt}
                  </div>
                )}

                <p className="text-[11px] text-slate-400 flex items-center gap-1.5 pt-2 border-t border-slate-100 dark:border-slate-800">
                  <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
                  {activeModule.disclaimer}
                </p>
              </div>

              <div className="flex items-center justify-between">
                <button
                  type="button"
                  disabled={stepIdx === 0}
                  onClick={() => setStepIdx((i) => Math.max(0, i - 1))}
                  className="px-4 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-semibold disabled:opacity-40"
                >
                  Previous
                </button>
                <span className="text-xs font-mono-tabular font-semibold text-slate-600 dark:text-slate-300 bg-white dark:bg-slate-900 px-3 py-1 rounded-full">
                  {stepIdx + 1}/{activeModule.steps.length}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    if (stepIdx < activeModule.steps.length - 1) {
                      setStepIdx((i) => i + 1);
                    } else {
                      setActiveModule(null);
                    }
                  }}
                  className="px-4 py-2 rounded-xl bg-[#2B6BF3] text-white text-xs font-semibold"
                >
                  {stepIdx < activeModule.steps.length - 1 ? 'Next Step' : 'Finish'}
                </button>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
              {modules.map((mod) => {
                const isSaved = savedResourceIds.includes(mod.id);
                return (
                  <div
                    key={mod.id}
                    className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-6 shadow-sm flex flex-col justify-between gap-4"
                  >
                    <div className="space-y-3">
                      <div className="flex items-start justify-between">
                        <ModuleEmblem palette={mod.palette} />
                        <button
                          type="button"
                          onClick={() => onToggleSaveModule(mod.id)}
                          aria-label={`Bookmark ${mod.title}`}
                          className="min-h-[36px] min-w-[36px] rounded-full flex items-center justify-center text-slate-400 hover:text-[#2B6BF3]"
                        >
                          <Bookmark className={`w-4 h-4 ${isSaved ? 'fill-[#2B6BF3] text-[#2B6BF3]' : ''}`} />
                        </button>
                      </div>
                      <h3 className="text-base font-bold text-slate-900 dark:text-white">{mod.title}</h3>
                      <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                        {mod.subtitle}
                      </p>
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        setActiveModule(mod);
                        setStepIdx(0);
                      }}
                      className="w-full py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-[#2B6BF3] hover:text-white text-xs font-semibold text-slate-800 dark:text-slate-100 transition-colors"
                    >
                      Open {mod.lessonCount} Lessons ({mod.durationMinutes}m)
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </>
      )}
    </div>
  );
};
