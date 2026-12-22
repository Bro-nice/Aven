import type { Appointment, PaymentTransaction } from './types.ts';
import { escapeCsvCell } from './sanitize.ts';


export const DAY_LABELS = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'] as const;
export const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
] as const;

export function toISODate(date: Date): string {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  const d = String(date.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getTodayISODate(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function shiftISODate(iso: string, days: number): string {
  const d = new Date(`${iso}T12:00:00Z`);
  if (Number.isNaN(d.getTime())) return getTodayISODate();
  d.setUTCDate(d.getUTCDate() + days);
  return toISODate(d);
}

export function shiftMonthYear(
  year: number,
  monthIndex: number,
  delta: number
): { year: number; monthIndex: number } {
  const d = new Date(Date.UTC(year, monthIndex + delta, 1));
  return { year: d.getUTCFullYear(), monthIndex: d.getUTCMonth() };
}

export interface MonthCalendarCell {
  dateISO: string | null;
  dayNum: number | null;
}

/**
 * Generates a Monday-first calendar grid for any month/year.
 */
export function buildMonthGrid(year: number, monthIndex: number): MonthCalendarCell[] {
  const firstOfMonth = new Date(Date.UTC(year, monthIndex, 1));
  const daysInMonth = new Date(Date.UTC(year, monthIndex + 1, 0)).getUTCDate();
  const jsDow = firstOfMonth.getUTCDay(); // 0=Sun..6=Sat
  const leadingBlanks = jsDow === 0 ? 6 : jsDow - 1;

  const cells: MonthCalendarCell[] = [];
  for (let i = 0; i < leadingBlanks; i++) {
    cells.push({ dateISO: null, dayNum: null });
  }
  for (let day = 1; day <= daysInMonth; day++) {
    const dateISO = `${year}-${String(monthIndex + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    cells.push({ dateISO, dayNum: day });
  }
  return cells;
}

export function getWeekDaysFor(selectedISO: string): Array<{
  label: string;
  dateNum: number;
  dateISO: string;
}> {
  const base = new Date(`${selectedISO}T12:00:00Z`);
  if (Number.isNaN(base.getTime())) return [];
  const dow = base.getUTCDay();
  const mondayOffset = dow === 0 ? -6 : 1 - dow;
  const monday = new Date(base);
  monday.setUTCDate(base.getUTCDate() + mondayOffset);
  return Array.from({ length: 7 }, (_, i) => {
    const d = new Date(monday);
    d.setUTCDate(monday.getUTCDate() + i);
    return {
      label: DAY_LABELS[d.getUTCDay()],
      dateNum: d.getUTCDate(),
      dateISO: toISODate(d),
    };
  });
}

export function formatFriendlyDate(dateISO: string): string {
  const dt = new Date(`${dateISO}T12:00:00Z`);
  if (Number.isNaN(dt.getTime())) return dateISO;
  return dt.toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  });
}

export function formatFriendlyTime(hhmm: string): string {
  const [hStr, mStr] = hhmm.split(':');
  const h = Number(hStr);
  const m = Number(mStr);
  if (Number.isNaN(h) || Number.isNaN(m)) return hhmm;
  const period = h >= 12 ? 'PM' : 'AM';
  const hour12 = h % 12 === 0 ? 12 : h % 12;
  return `${hour12}:${String(m).padStart(2, '0')} ${period}`;
}

export function getUpcomingDates(startISO: string, count = 8): string[] {
  return Array.from({ length: count }, (_, i) => shiftISODate(startISO, i));
}

export function getMonthLabelFromISO(dateISO: string): string {
  const dt = new Date(`${dateISO}T12:00:00Z`);
  if (Number.isNaN(dt.getTime())) return '';
  return `${MONTH_NAMES[dt.getUTCMonth()]} ${dt.getUTCFullYear()}`;
}

/**
 * Generates a cross-OS RFC 5545 `.ics` calendar invite for Apple Calendar,
 * Google Calendar, Outlook, and desktop Linux calendars.
 * Respects Discreet Mode by obscuring clinician names and session details.
 */
export function generateAppointmentICS(
  appointment: Appointment,
  discreetMode: boolean
): string {
  const [y, mo, d] = appointment.dateISO.split('-').map(Number);
  const [hh, mm] = appointment.startTime.split(':').map(Number);
  const startUtc = new Date(Date.UTC(y, mo - 1, d, hh, mm, 0));
  const endUtc = new Date(startUtc.getTime() + appointment.durationMinutes * 60 * 1000);

  const fmt = (dt: Date) =>
    `${dt.getUTCFullYear()}${String(dt.getUTCMonth() + 1).padStart(2, '0')}${String(
      dt.getUTCDate()
    ).padStart(2, '0')}T${String(dt.getUTCHours()).padStart(2, '0')}${String(
      dt.getUTCMinutes()
    ).padStart(2, '0')}00Z`;

  const escapeICS = (text: string) =>
    text.replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/,/g, '\\,').replace(/;/g, '\\;');

  const summary = discreetMode
    ? 'Scheduled Personal Check-In'
    : `Aven Session — ${appointment.clinicianName}`;
  const description = discreetMode
    ? `Private appointment reminder (${appointment.durationMinutes} min). Open Aven for details.`
    : `${appointment.durationMinutes}-minute ${appointment.mode} consultation. Receipt: ${appointment.receiptId}.`;
  const location = discreetMode
    ? 'Private Calendar Item'
    : appointment.mode === 'in-person'
      ? appointment.clinicName || 'Verified Clinic'
      : 'Aven Encrypted Consultation Room';

  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Aven Wellbeing//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:${appointment.id}@aven.app`,
    `DTSTAMP:${fmt(new Date())}`,
    `DTSTART:${fmt(startUtc)}`,
    `DTEND:${fmt(endUtc)}`,
    `SUMMARY:${escapeICS(summary)}`,
    `DESCRIPTION:${escapeICS(description)}`,
    `LOCATION:${escapeICS(location)}`,
    'END:VEVENT',
    'END:VCALENDAR',
  ].join('\r\n');
}

/**
 * Generates a formula-safe CSV export of appointment receipts.
 */
export function generateAppointmentsCSV(
  appointments: Appointment[],
  paymentTransactions: PaymentTransaction[] = []
): string {
  const txByAppt = new Map(paymentTransactions.map((t) => [t.appointmentId, t]));
  const header = [
    'ReceiptID',
    'TransactionID',
    'Date',
    'Time',
    'Clinician',
    'Mode',
    'Status',
    'RateTier',
    'AmountUSD',
    'RefundedUSD',
    'NetUSD',
    'PaymentStatus',
  ]
    .map(escapeCsvCell)
    .join(',');
  const rows = appointments.map((a) => {
    const tx = txByAppt.get(a.id);
    const gross = tx ? (tx.grossPaidCents / 100).toFixed(2) : a.pricePaid.toFixed(2);
    const refunded = tx ? (tx.refundedCents / 100).toFixed(2) : a.paymentStatus === 'refunded' ? a.pricePaid.toFixed(2) : '0.00';
    const net = tx ? (tx.netRetainedCents / 100).toFixed(2) : a.paymentStatus === 'refunded' ? '0.00' : a.pricePaid.toFixed(2);
    return [
      a.receiptId,
      tx?.id || '',
      a.dateISO,
      a.startTime,
      a.clinicianName,
      a.mode,
      a.status,
      tx?.rateTier || (a.studentDiscountApplied ? 'student' : 'standard'),
      gross,
      refunded,
      net,
      tx?.status || a.paymentStatus,
    ]
      .map(escapeCsvCell)
      .join(',');
  });
  return [header, ...rows].join('\n');
}

