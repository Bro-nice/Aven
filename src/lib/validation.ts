import type {
  AgeGroup,
  AppointmentStatus,
  ConsultationMode,
  DayScoreResult,
  JournalEntry,
} from './types.ts';

export const ALLOWED_AGE_GROUPS: ReadonlySet<AgeGroup> = new Set([
  '13-15',
  '16-17',
  '18-24',
  '25+',
]);

export const ALLOWED_CONSULTATION_MODES: ReadonlySet<ConsultationMode> = new Set([
  'online',
  'in-person',
]);

export const ALLOWED_PREFERRED_MODES: ReadonlySet<ConsultationMode | 'either'> = new Set([
  'online',
  'in-person',
  'either',
]);

export const ALLOWED_MOOD_LABELS: ReadonlySet<JournalEntry['moodLabel']> = new Set([
  'Happy',
  'Grateful',
  'Calm',
  'Anxious',
  'Tired',
  'Overwhelmed',
  'Reflective',
]);

export const ALLOWED_DURATIONS: ReadonlySet<number> = new Set([15, 30, 45, 50, 60, 90]);

export const ALLOWED_COUNTRIES: ReadonlySet<string> = new Set([
  'United States',
  'United Kingdom',
  'Canada',
  'Nepal',
  'India',
  'Australia',
]);

export const ALLOWED_CARE_PLAN_CATEGORIES = new Set([
  'goal',
  'exercise',
  'resource',
  'follow_up',
  'referral',
] as const);

const APPOINTMENT_TRANSITIONS: Record<AppointmentStatus, ReadonlySet<AppointmentStatus>> = {
  pending: new Set(['confirmed', 'cancelled', 'rescheduled']),
  confirmed: new Set(['in_session', 'completed', 'cancelled', 'rescheduled']),
  in_session: new Set(['completed', 'cancelled']),
  rescheduled: new Set(['confirmed', 'cancelled', 'rescheduled']),
  completed: new Set([]),
  cancelled: new Set([]),
};

export function canTransitionAppointmentStatus(
  from: AppointmentStatus,
  to: AppointmentStatus
): boolean {
  return APPOINTMENT_TRANSITIONS[from]?.has(to) ?? false;
}

export function isValidISODate(dateISO: string): boolean {
  if (typeof dateISO !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(dateISO)) return false;
  const [y, m, d] = dateISO.split('-').map(Number);
  if (y < 2020 || y > 2035 || m < 1 || m > 12 || d < 1 || d > 31) return false;
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

export function isValidHHMM(time: string): boolean {
  if (typeof time !== 'string' || !/^\d{2}:\d{2}$/.test(time)) return false;
  const [h, m] = time.split(':').map(Number);
  return h >= 0 && h <= 23 && m >= 0 && m <= 59;
}

export function sanitizeString(value: unknown, maxLen: number): string {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, maxLen);
}

export function sanitizeStringArray(value: unknown, maxItems = 15, maxItemLen = 64): string[] {
  if (!Array.isArray(value)) return [];
  const out: string[] = [];
  const seen = new Set<string>();
  for (const item of value) {
    if (typeof item !== 'string') continue;
    const cleaned = item.trim().slice(0, maxItemLen);
    if (!cleaned || seen.has(cleaned.toLowerCase())) continue;
    seen.add(cleaned.toLowerCase());
    out.push(cleaned);
    if (out.length >= maxItems) break;
  }
  return out;
}

export function isValidEmail(email: string): boolean {
  if (typeof email !== 'string') return false;
  const trimmed = email.trim();
  if (trimmed.length < 5 || trimmed.length > 254) return false;
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(trimmed);
}

export function validateAvailabilityUpdate(body: Record<string, unknown>): {
  ok: boolean;
  error?: string;
  data?: {
    availableNow?: boolean;
    startHour?: number;
    endHour?: number;
    breakStartHour?: number;
    breakEndHour?: number;
    workingDays?: number[];
    priceStandard?: number;
    priceStudent?: number;
  };
} {
  const data: NonNullable<ReturnType<typeof validateAvailabilityUpdate>['data']> = {};

  if (body.availableNow !== undefined) {
    if (typeof body.availableNow !== 'boolean') {
      return { ok: false, error: 'availableNow must be a boolean.' };
    }
    data.availableNow = body.availableNow;
  }

  for (const key of ['startHour', 'endHour', 'breakStartHour', 'breakEndHour'] as const) {
    if (body[key] !== undefined) {
      const n = Number(body[key]);
      if (!Number.isInteger(n) || n < 0 || n > 23) {
        return { ok: false, error: `${key} must be an integer hour between 0 and 23.` };
      }
      data[key] = n;
    }
  }

  if (
    data.startHour !== undefined &&
    data.endHour !== undefined &&
    data.startHour >= data.endHour
  ) {
    return { ok: false, error: 'Shift startHour must be earlier than endHour.' };
  }

  if (
    data.breakStartHour !== undefined &&
    data.breakEndHour !== undefined &&
    data.breakStartHour >= data.breakEndHour
  ) {
    return { ok: false, error: 'Break startHour must be earlier than breakEndHour.' };
  }

  if (body.workingDays !== undefined) {
    if (!Array.isArray(body.workingDays)) {
      return { ok: false, error: 'workingDays must be an array of weekdays (0-6).' };
    }
    const validDays = Array.from(
      new Set(
        body.workingDays.map(Number).filter((d) => Number.isInteger(d) && d >= 0 && d <= 6)
      )
    );
    if (validDays.length === 0) {
      return { ok: false, error: 'At least one working day (0-6) is required.' };
    }
    data.workingDays = validDays;
  }

  for (const priceKey of ['priceStandard', 'priceStudent'] as const) {
    if (body[priceKey] !== undefined) {
      const p = Number(body[priceKey]);
      if (!Number.isFinite(p) || p < 0 || p > 1000) {
        return { ok: false, error: `${priceKey} must be a valid amount between 0 and 1000.` };
      }
      data[priceKey] = Math.round(p);
    }
  }

  return { ok: true, data };
}

/**
 * Strictly validate and normalize AI DayScore output so malformed model output
 * can never crash the UI or render out-of-range scores.
 */
export function normalizeDayScoreResult(raw: unknown): DayScoreResult | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;

  const numericScore = Number(obj.score);
  if (!Number.isFinite(numericScore)) return null;
  const score = Math.max(0, Math.min(100, Math.round(numericScore)));

  const emoji = sanitizeString(obj.emoji, 12) || '🙂';
  const title = sanitizeString(obj.title, 120);
  const summary = sanitizeString(obj.summary, 800);
  const strength = sanitizeString(obj.strength, 400);
  const tomorrow_challenge = sanitizeString(obj.tomorrow_challenge, 320);
  const encouragement = sanitizeString(obj.encouragement, 320);
  const improvements = sanitizeStringArray(obj.improvements, 5, 280);

  if (!title || !summary || !strength || !tomorrow_challenge || !encouragement) {
    return null;
  }

  return {
    score,
    emoji,
    title,
    summary,
    strength,
    improvements:
      improvements.length >= 1
        ? improvements
        : ['Choose one small, realistic priority for tomorrow morning before checking feeds.'],
    tomorrow_challenge,
    encouragement,
  };
}
