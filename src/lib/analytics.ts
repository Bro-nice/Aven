import type { JournalEntry } from './types';
import { DAY_LABELS, shiftISODate } from './calendar';

export interface MoodBreakdownItem {
  label: JournalEntry['moodLabel'];
  emoji: string;
  count: number;
  percentage: number;
}

export interface TimelineDayPoint {
  dateISO: string;
  dayShort: string;
  emoji: string | null;
  moodLabel: JournalEntry['moodLabel'] | null;
  score: number | null;
  hasEntry: boolean;
}

export interface MoodJourneyAnalytics {
  totalEntriesInRange: number;
  sharedWithClinicianCount: number;
  averageVisualMood: number | null;
  streakDays: number;
  breakdown: MoodBreakdownItem[];
  sevenDayStrip: TimelineDayPoint[];
  dominantMood: MoodBreakdownItem | null;
  insightSummary: string;
}

export function getRangeDays(range: 'Weekly' | 'Monthly' | 'Yearly'): number {
  if (range === 'Weekly') return 7;
  if (range === 'Monthly') return 30;
  return 365;
}

/**
 * Computes completely real, dynamic mood analytics from actual journal entries.
 * Never fabricates hardcoded percentages or placeholder history.
 */
export function computeMoodJourneyAnalytics(
  entries: JournalEntry[],
  range: 'Weekly' | 'Monthly' | 'Yearly',
  referenceDateISO?: string
): MoodJourneyAnalytics {
  const refISO =
    referenceDateISO ||
    (entries.length > 0
      ? [...entries].sort((a, b) => b.dateISO.localeCompare(a.dateISO))[0].dateISO
      : new Date().toISOString().slice(0, 10));

  const windowDays = getRangeDays(range);
  const cutoffISO = shiftISODate(refISO, -(windowDays - 1));

  const inRange = entries.filter((e) => e.dateISO >= cutoffISO && e.dateISO <= refISO);

  // Count mood frequency in range
  const counts = new Map<
    JournalEntry['moodLabel'],
    { emoji: string; count: number }
  >();
  for (const e of inRange) {
    const existing = counts.get(e.moodLabel);
    if (existing) {
      existing.count += 1;
    } else {
      counts.set(e.moodLabel, { emoji: e.moodEmoji, count: 1 });
    }
  }

  const total = inRange.length;
  const sharedWithClinicianCount = inRange.filter((e) => e.sharedWithClinician).length;
  const breakdown: MoodBreakdownItem[] = Array.from(counts.entries())
    .map(([label, meta]) => ({
      label,
      emoji: meta.emoji,
      count: meta.count,
      percentage: total > 0 ? Math.round((meta.count / total) * 100) : 0,
    }))
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));

  // Build 7-day strip ending at refISO
  const entryByDate = new Map<string, JournalEntry>();
  for (const e of [...entries].sort((a, b) => b.createdAt.localeCompare(a.createdAt))) {
    if (!entryByDate.has(e.dateISO)) {
      entryByDate.set(e.dateISO, e);
    }
  }

  const sevenDayStrip: TimelineDayPoint[] = [];
  for (let offset = 6; offset >= 0; offset--) {
    const dateISO = shiftISODate(refISO, -offset);
    const dt = new Date(`${dateISO}T12:00:00Z`);
    const dayShort = DAY_LABELS[dt.getUTCDay()].slice(0, 1) + DAY_LABELS[dt.getUTCDay()].slice(1).toLowerCase();
    const match = entryByDate.get(dateISO);
    sevenDayStrip.push({
      dateISO,
      dayShort,
      emoji: match?.moodEmoji ?? null,
      moodLabel: match?.moodLabel ?? null,
      score: match?.moodScoreVisual ?? null,
      hasEntry: Boolean(match),
    });
  }

  // Consecutive check-in streak ending on refISO (or day before if refISO has no entry)
  const loggedDates = new Set(entries.map((e) => e.dateISO));
  let streakDays = 0;
  let cursor = loggedDates.has(refISO) ? refISO : shiftISODate(refISO, -1);
  while (loggedDates.has(cursor)) {
    streakDays += 1;
    cursor = shiftISODate(cursor, -1);
  }

  const averageVisualMood =
    total > 0
      ? Number(
          (
            inRange.reduce((acc, e) => acc + e.moodScoreVisual, 0) / total
          ).toFixed(1)
        )
      : null;

  const dominantMood = breakdown[0] ?? null;

  let insightSummary: string;
  if (total === 0) {
    insightSummary = `No check-ins logged in the past ${windowDays} days yet. Write a quick reflection whenever you're ready.`;
  } else if (dominantMood) {
    const tiedTop = breakdown.filter((b) => b.count === dominantMood.count);
    if (tiedTop.length > 1) {
      insightSummary = `Across ${total} reflection${total === 1 ? '' : 's'} in this ${range.toLowerCase()} view, ${tiedTop.length} moods appeared equally often (${dominantMood.percentage}% each).`;
    } else {
      insightSummary = `Across ${total} reflection${total === 1 ? '' : 's'} in this ${range.toLowerCase()} view, "${dominantMood.label}" appeared most often (${dominantMood.percentage}%).`;
    }
  } else {
    insightSummary = `${total} reflection${total === 1 ? '' : 's'} logged in this window.`;
  }

  return {
    totalEntriesInRange: total,
    sharedWithClinicianCount,
    averageVisualMood,
    streakDays,
    breakdown,
    sevenDayStrip,
    dominantMood,
    insightSummary,
  };
}
