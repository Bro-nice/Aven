import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Bookmark,
  CheckCircle2,
  Circle,
  Lock,
  ShieldAlert,
  Trash2,
  Unlock,
  UserRoundCheck,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { computeMoodJourneyAnalytics } from '../lib/analytics';
import { formatFriendlyDate } from '../lib/calendar';
import type { CarePlan, JournalEntry, WellbeingModule } from '../lib/types';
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
  onDeleteJournalEntry: (entryId: string) => Promise<void>;
  onToggleCarePlanItem: (itemId: string) => Promise<void>;
  onToggleSaveModule: (moduleId: string) => Promise<void>;
  onOpenFindCare: () => void;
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
  'What has been weighing on your mind lately?',
  'What would you like to talk through in your next session?',
  'What is one small kindness or boundary you gave yourself today?',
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
  onDeleteJournalEntry,
  onToggleCarePlanItem,
  onToggleSaveModule,
  onOpenFindCare,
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
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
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

  const handleSaveEntry = async (shareFlag: boolean) => {
    if (!journalText.trim()) return;
    setSavingJournal(true);
    const res = await onSaveJournal({
      moodLabel: selectedMood.label,
      moodEmoji: selectedMood.emoji,
      moodScoreVisual: selectedMood.score,
      promptUsed: PROMPTS[promptIndex],
      content: journalText.trim(),
      sharedWithClinician: shareFlag,
    });
    setSavingJournal(false);

    if (res.crisisTriggered) {
      onOpenCrisis();
      return;
    }

    if (res.ok && res.entry) {
      setJournalText('');
      setSharedWithClinician(shareFlag);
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
      {/* Header + Clean Pill Segmented Sub-Nav */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-[28px] font-bold tracking-tight text-slate-900 dark:text-white">
            My Wellbeing
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-0.5">
            A cozy spot for daily check-ins, little wins, and simple everyday guides.
          </p>
        </div>

        <div className="inline-flex rounded-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-1 shadow-sm self-start sm:self-auto">
          {(
            [
              { id: 'checkin', label: 'Daily Check-In' },
              { id: 'journey', label: 'Mood Journey' },
              { id: 'lessons', label: 'Guides' },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => {
                setSubTab(t.id);
                setActiveModule(null);
              }}
              className={`min-h-[40px] px-4 py-1.5 rounded-full text-xs font-semibold transition-colors whitespace-nowrap ${
                subTab === t.id
                  ? 'bg-[#2B6BF3] text-white'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {/* TAB 1: Daily Mood Check-In & Private Human-to-Human Journal (Moodly reference aesthetic) */}
      {subTab === 'checkin' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-7 rounded-[2rem] aven-pastel-mist border border-white/80 dark:border-slate-800 p-6 sm:p-8 aven-card space-y-6">
            <div>
              <h2 className="text-2xl sm:text-3xl font-serif-editorial italic text-slate-900 dark:text-white">
                How&apos;s your day going?
              </h2>
              <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 mt-1">
                Every kind of day belongs here—good, quiet, busy, or messy. Write for yourself, or share a note with someone you trust whenever you want.
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-2 rounded-xl bg-white/65 dark:bg-slate-900/50 border border-white/80 dark:border-slate-800 px-3.5 py-2">
                Friendly reminder: millions of people have a tired morning or a loud mind today. You&apos;re right in good company.
              </p>
            </div>

            {/* Expressive Mood Selector Carousel */}
            <div className="rounded-3xl bg-white/90 dark:bg-slate-900/90 backdrop-blur-sm p-3 flex items-center justify-between gap-1 overflow-x-auto border border-white dark:border-slate-800">
              {MOOD_OPTIONS.map((m) => {
                const active = selectedMood.label === m.label;
                return (
                  <button
                    key={m.label}
                    type="button"
                    onClick={() => setSelectedMood(m)}
                    className={`flex flex-col items-center justify-center min-w-[68px] min-h-[70px] py-2 px-2 rounded-2xl transition-all duration-150 ${
                      active
                        ? 'bg-blue-50 dark:bg-blue-950/60 ring-2 ring-[#2B6BF3] scale-[1.03] shadow-xs'
                        : 'hover:bg-slate-100/80 dark:hover:bg-slate-800/70 opacity-85 hover:opacity-100'
                    }`}
                  >
                    <span className="text-2xl leading-none">{m.emoji}</span>
                    <span className="text-[11px] font-semibold text-slate-800 dark:text-slate-200 mt-1.5">
                      {m.label}
                    </span>
                  </button>
                );
              })}
            </div>

            {/* Daily Mood Log Strip (matching Moodly screenshot) */}
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-slate-800 dark:text-slate-200">
                  Daily Mood Log
                </span>
                <button
                  type="button"
                  onClick={() => setSubTab('journey')}
                  className="font-semibold text-[#2B6BF3] hover:underline"
                >
                  View Mood Journey
                </button>
              </div>
              <div className="grid grid-cols-7 gap-2 text-center">
                {journeyAnalytics.sevenDayStrip.map((point) => (
                  <div
                    key={point.dateISO}
                    title={
                      point.hasEntry
                        ? `${formatFriendlyDate(point.dateISO)}: ${point.moodLabel}`
                        : `${formatFriendlyDate(point.dateISO)}: No log`
                    }
                    className={`rounded-2xl py-2.5 px-1 border transition-colors ${
                      point.hasEntry
                        ? 'bg-white/95 dark:bg-slate-900/90 border-white dark:border-slate-700 shadow-xs'
                        : 'bg-white/50 dark:bg-slate-900/40 border-white/40 dark:border-slate-800/50'
                    }`}
                  >
                    <span className="text-lg block leading-none h-5">{point.emoji || '·'}</span>
                    <span className="text-[10px] font-semibold text-slate-600 dark:text-slate-400 mt-1.5 block">
                      {point.dayShort}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            {/* Private Note Composer */}
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="journal-textarea"
                  className="text-sm font-semibold text-slate-900 dark:text-white"
                >
                  {PROMPTS[promptIndex]}
                </label>
                <button
                  type="button"
                  onClick={() => setPromptIndex((i) => (i + 1) % PROMPTS.length)}
                  className="text-xs font-semibold text-[#2B6BF3] hover:underline whitespace-nowrap"
                >
                  Another prompt
                </button>
              </div>

              <textarea
                id="journal-textarea"
                rows={4}
                placeholder="Write freely in your own words. Nothing here is read by bots or third parties..."
                value={journalText}
                onChange={(e) => setJournalText(e.target.value)}
                className="w-full rounded-2xl border border-slate-200/90 dark:border-slate-700 bg-white/95 dark:bg-slate-900/95 p-4 text-sm text-slate-900 dark:text-white placeholder:text-slate-400"
              />

              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
                <button
                  type="button"
                  onClick={() => setSharedWithClinician((s) => !s)}
                  className={`inline-flex items-center justify-center sm:justify-start gap-2 min-h-[44px] px-4 rounded-full text-xs font-semibold border transition-colors ${
                    sharedWithClinician
                      ? 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-300 text-emerald-800 dark:text-emerald-200'
                      : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                  }`}
                >
                  {sharedWithClinician ? (
                    <Unlock className="w-3.5 h-3.5" />
                  ) : (
                    <Lock className="w-3.5 h-3.5" />
                  )}
                  {sharedWithClinician ? 'Share with my clinician' : 'Private to me only'}
                </button>

                <div className="flex flex-wrap items-center gap-2 sm:justify-end">
                  <button
                    type="button"
                    disabled={savingJournal || !journalText.trim()}
                    onClick={() => handleSaveEntry(false)}
                    className="flex-1 sm:flex-initial min-h-[44px] px-5 rounded-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-800 dark:text-white hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 transition-colors"
                  >
                    Save Privately
                  </button>
                  <button
                    type="button"
                    disabled={savingJournal || !journalText.trim()}
                    onClick={() => handleSaveEntry(true)}
                    className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 min-h-[44px] px-5 rounded-full bg-[#2B6BF3] hover:bg-blue-700 text-white text-xs font-semibold shadow-sm disabled:opacity-50 transition-colors whitespace-nowrap"
                  >
                    <UserRoundCheck className="w-3.5 h-3.5" />
                    Save &amp; Share
                  </button>
                </div>
              </div>
            </div>
          </div>

          {/* Right Column: Personal Reflection Feed */}
          <div className="lg:col-span-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                Your Notes ({journalEntries.length})
              </h3>
              <span className="text-xs text-slate-500 dark:text-slate-400">
                Always your choice
              </span>
            </div>

            {journalEntries.length === 0 ? (
              <div className="rounded-[1.75rem] bg-white dark:bg-slate-900 border border-slate-200/70 dark:border-slate-800 p-8 text-center space-y-3 aven-card">
                <p className="text-sm text-slate-600 dark:text-slate-300">
                  No notes yet—feel free to save a tiny win, a random thought, or anything you&apos;d like to remember.
                </p>
              </div>
            ) : (
              journalEntries.map((entry) => (
                <article
                  key={entry.id}
                  className="rounded-[1.75rem] bg-white dark:bg-slate-900 border border-slate-200/70 dark:border-slate-800 p-5 aven-card space-y-3"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="text-2xl">{entry.moodEmoji}</span>
                      <div>
                        <p className="text-sm font-bold text-slate-900 dark:text-white">
                          {entry.moodLabel}
                        </p>
                        <p className="text-xs text-slate-500 font-mono-tabular">
                          {formatFriendlyDate(entry.dateISO)}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => onToggleJournalPrivacy(entry.id, !entry.sharedWithClinician)}
                        className={`inline-flex items-center gap-1 min-h-[36px] px-3 rounded-full text-[11px] font-semibold transition-colors ${
                          entry.sharedWithClinician
                            ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300'
                            : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        {entry.sharedWithClinician ? (
                          <Unlock className="w-3 h-3" />
                        ) : (
                          <Lock className="w-3 h-3" />
                        )}
                        {entry.sharedWithClinician ? 'Shared' : 'Private'}
                      </button>

                      {confirmDeleteId === entry.id ? (
                        <button
                          type="button"
                          onClick={async () => {
                            await onDeleteJournalEntry(entry.id);
                            setConfirmDeleteId(null);
                          }}
                          className="min-h-[36px] px-3 rounded-full bg-rose-600 text-white text-[11px] font-semibold"
                        >
                          Confirm
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(entry.id)}
                          aria-label={`Delete reflection from ${entry.dateISO}`}
                          className="min-h-[36px] min-w-[36px] rounded-full flex items-center justify-center text-slate-400 hover:text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/30 transition-colors"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>

                  <p className="text-xs sm:text-sm text-slate-700 dark:text-slate-200 leading-relaxed">
                    {entry.content}
                  </p>
                </article>
              ))
            )}

            <div className="rounded-[1.75rem] bg-blue-50/70 dark:bg-blue-950/30 border border-blue-200/60 dark:border-blue-800/40 p-5 flex items-center justify-between gap-4">
              <div className="min-w-0">
                <p className="text-xs font-bold text-slate-900 dark:text-white">
                  Prefer talking to a real person?
                </p>
                <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
                  Bring any shared note into a live session with a licensed clinician.
                </p>
              </div>
              <button
                type="button"
                onClick={onOpenFindCare}
                className="min-h-[40px] px-4 rounded-full bg-[#2B6BF3] text-white text-xs font-semibold whitespace-nowrap shrink-0"
              >
                Find Care
              </button>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: Mood Journey & Clinician Care Plan */}
      {subTab === 'journey' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-6 rounded-[2rem] aven-pastel-mist border border-white/80 dark:border-slate-800 p-6 sm:p-7 aven-card space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-lg font-bold text-slate-900 dark:text-white">Mood Journey</h2>
              <div className="inline-flex rounded-full bg-white/95 dark:bg-slate-900 p-1">
                {(['Weekly', 'Monthly', 'Yearly'] as const).map((r) => (
                  <button
                    key={r}
                    type="button"
                    onClick={() => setJourneyRange(r)}
                    className={`min-h-[36px] px-3.5 py-1 rounded-full text-xs font-semibold transition-colors ${
                      journeyRange === r
                        ? 'bg-[#2B6BF3] text-white'
                        : 'text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {r}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-7 gap-2 text-center">
              {journeyAnalytics.sevenDayStrip.map((point) => (
                <div
                  key={point.dateISO}
                  title={
                    point.hasEntry
                      ? `${formatFriendlyDate(point.dateISO)}: ${point.moodLabel}`
                      : `${formatFriendlyDate(point.dateISO)}: No entry`
                  }
                  className={`rounded-2xl py-2.5 px-1 border ${
                    point.hasEntry
                      ? 'bg-white/95 dark:bg-slate-900/90 border-white dark:border-slate-700'
                      : 'bg-white/45 dark:bg-slate-900/40 border-transparent'
                  }`}
                >
                  <span className="text-lg block">{point.emoji || '—'}</span>
                  <span className="text-[11px] text-slate-600 dark:text-slate-400 mt-1 block">
                    {point.dayShort}
                  </span>
                </div>
              ))}
            </div>

            <div className="grid grid-cols-3 gap-3 text-center">
              <div className="rounded-2xl bg-white/90 dark:bg-slate-900/90 p-3.5">
                <p className="text-[11px] text-slate-500">Entries</p>
                <p className="text-xl font-bold font-mono-tabular text-slate-900 dark:text-white mt-0.5">
                  {journeyAnalytics.totalEntriesInRange}
                </p>
              </div>
              <div className="rounded-2xl bg-white/90 dark:bg-slate-900/90 p-3.5">
                <p className="text-[11px] text-slate-500">Check-In Streak</p>
                <p className="text-xl font-bold font-mono-tabular text-[#2B6BF3] mt-0.5">
                  {journeyAnalytics.streakDays}d
                </p>
              </div>
              <div className="rounded-2xl bg-white/90 dark:bg-slate-900/90 p-3.5">
                <p className="text-[11px] text-slate-500">Shared Notes</p>
                <p className="text-xl font-bold font-mono-tabular text-emerald-700 dark:text-emerald-400 mt-0.5">
                  {journeyAnalytics.sharedWithClinicianCount}
                </p>
              </div>
            </div>

            <div className="rounded-3xl bg-white/95 dark:bg-slate-900/95 p-5 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <p className="text-sm font-bold text-slate-900 dark:text-white">
                  {journeyRange} Emotional Patterns
                </p>
                <span className="text-[11px] text-slate-500">From your logs</span>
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
                      'bg-[#8B5CF6]',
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

          <div className="lg:col-span-6 rounded-[2rem] bg-white dark:bg-slate-900 border border-slate-200/70 dark:border-slate-800 p-6 sm:p-7 aven-card space-y-5">
            {carePlan ? (
              <>
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-xs font-semibold text-[#2B6BF3]">
                      Created by {carePlan.clinicianName}
                    </p>
                    <h2 className="text-lg font-bold text-slate-900 dark:text-white mt-0.5">
                      Your Clinician-Guided Care Plan
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                      {carePlan.focusSummary}
                    </p>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="text-lg font-bold font-mono-tabular text-emerald-700 dark:text-emerald-400">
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
                        <CheckCircle2 className="w-5 h-5 text-[#22C59A] shrink-0 mt-0.5" />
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
                          <span className="text-[11px] font-medium text-[#2B6BF3]">
                            {item.frequency}
                          </span>
                        </div>
                        <p className="text-xs text-slate-600 dark:text-slate-300 mt-1">
                          {item.description}
                        </p>
                      </div>
                    </button>
                  ))}
                </div>

                <p className="text-xs text-slate-400">
                  Every step here is authored and updated directly by your licensed human clinician.
                </p>
              </>
            ) : (
              <p className="text-sm text-slate-500">No active care plan assigned yet.</p>
            )}
          </div>
        </div>
      )}

      {/* TAB 3: Self-Guided Guides (Matching original "Lessons" screenshot) */}
      {subTab === 'lessons' && (
        <>
          {activeModule ? (
            <div className="max-w-2xl mx-auto rounded-[2rem] aven-pastel-mist border border-white/80 dark:border-slate-800 p-6 sm:p-8 aven-card space-y-6">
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
                  <ArrowLeft className="w-4 h-4" /> All Guides
                </button>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      handleSpeakLesson(
                        `${activeModule.steps[stepIdx].heading}. ${activeModule.steps[stepIdx].body}`
                      )
                    }
                    aria-label={speaking ? 'Stop reading aloud' : 'Read step aloud'}
                    className="min-h-[40px] min-w-[40px] rounded-full bg-white dark:bg-slate-900 flex items-center justify-center text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700"
                  >
                    {speaking ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
                  </button>
                  <button
                    type="button"
                    onClick={() => onToggleSaveModule(activeModule.id)}
                    aria-label="Save wellbeing guide"
                    className="min-h-[40px] min-w-[40px] rounded-full bg-white dark:bg-slate-900 flex items-center justify-center text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700"
                  >
                    <Bookmark
                      className={`w-4 h-4 ${
                        savedResourceIds.includes(activeModule.id)
                          ? 'fill-[#2B6BF3] text-[#2B6BF3]'
                          : ''
                      }`}
                    />
                  </button>
                </div>
              </div>

              <div className="rounded-[1.75rem] bg-white dark:bg-slate-900 p-6 sm:p-8 shadow-sm space-y-5">
                <div className="flex flex-col items-center text-center gap-3 pb-2">
                  <ModuleEmblem palette={activeModule.palette} size={76} />
                  <p className="text-xs font-medium text-slate-500">
                    Lesson {String(stepIdx + 1).padStart(2, '0')} · {activeModule.category}
                  </p>
                  <h2 className="text-2xl sm:text-3xl font-serif-editorial font-semibold text-slate-900 dark:text-white">
                    {activeModule.steps[stepIdx].heading}
                  </h2>
                </div>

                <p className="text-sm sm:text-base text-slate-700 dark:text-slate-200 leading-relaxed">
                  {activeModule.steps[stepIdx].body}
                </p>

                {activeModule.steps[stepIdx].breathingSeconds && (
                  <div className="rounded-2xl bg-blue-50/70 dark:bg-blue-950/30 p-4 flex flex-wrap items-center justify-between gap-4">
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
                      className="min-h-[40px] px-4 rounded-full bg-[#2B6BF3] text-white text-xs font-semibold font-mono-tabular"
                    >
                      {breathingLeft && breathingLeft > 0
                        ? `${breathingLeft}s remaining`
                        : 'Start 30s Reset'}
                    </button>
                  </div>
                )}

                {activeModule.steps[stepIdx].reflectionPrompt && (
                  <div className="rounded-2xl bg-slate-50 dark:bg-slate-800/70 p-4 text-xs sm:text-sm text-slate-700 dark:text-slate-200">
                    <span className="font-semibold text-[#2B6BF3]">Note to discuss with a clinician: </span>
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
                  className="min-h-[44px] px-5 rounded-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-semibold disabled:opacity-40"
                >
                  Previous
                </button>
                <span className="text-xs font-mono-tabular font-semibold text-slate-600 dark:text-slate-300 bg-white dark:bg-slate-900 px-3.5 py-1.5 rounded-full shadow-sm">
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
                  className="min-h-[44px] px-5 rounded-full bg-[#2B6BF3] text-white text-xs font-semibold"
                >
                  {stepIdx < activeModule.steps.length - 1 ? 'Next Lesson' : 'Finish'}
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
                    className="rounded-[2rem] bg-white dark:bg-slate-900 border border-slate-200/75 dark:border-slate-800/90 p-6 aven-card aven-card-interactive flex flex-col items-center text-center justify-between gap-4 relative"
                  >
                    <button
                      type="button"
                      onClick={() => onToggleSaveModule(mod.id)}
                      aria-label={`Bookmark ${mod.title}`}
                      className="absolute top-4 right-4 min-h-[36px] min-w-[36px] rounded-full flex items-center justify-center text-slate-400 hover:text-[#2B6BF3]"
                    >
                      <Bookmark
                        className={`w-4 h-4 ${isSaved ? 'fill-[#2B6BF3] text-[#2B6BF3]' : ''}`}
                      />
                    </button>

                    <div className="flex flex-col items-center gap-3 pt-2">
                      <ModuleEmblem palette={mod.palette} size={64} />
                      <h3 className="text-base font-bold text-slate-900 dark:text-white">
                        {mod.title}
                      </h3>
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
                      className="w-full min-h-[44px] rounded-full bg-slate-100 dark:bg-slate-800 hover:bg-[#2B6BF3] hover:text-white text-xs font-semibold text-slate-800 dark:text-slate-100 transition-colors"
                    >
                      Read {mod.lessonCount} Lessons ({mod.durationMinutes}m)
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
