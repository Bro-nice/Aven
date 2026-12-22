import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Calendar as CalendarIcon,
  CalendarPlus,
  ChevronLeft,
  ChevronRight,
  Clock,
  Download,
  Filter,
  MapPin,
  Plus,
  Receipt,
  Search,
  Video,
  X,
} from 'lucide-react';
import {
  buildMonthGrid,
  formatFriendlyDate,
  formatFriendlyTime,
  generateAppointmentICS,
  generateAppointmentsCSV,
  getTodayISODate,
  getWeekDaysFor,
  MONTH_NAMES,
  shiftISODate,
  shiftMonthYear,
} from '../lib/calendar';
import {
  dollarsToCents,
  evaluateRefundPolicy,
  formatCents,
  getPaymentStatusLabel,
} from '../lib/payments';
import type { Appointment, Clinician, ConsultationMode, PaymentTransaction } from '../lib/types';

interface AppointmentsViewProps {
  appointments: Appointment[];
  paymentTransactions?: PaymentTransaction[];
  clinicians: Clinician[];
  discreetNotifications: boolean;
  onBookNew: () => void;
  onJoinSession: (appt: Appointment) => void;
  onReschedule: (id: string, dateISO: string, startTime: string) => Promise<{ ok: boolean; error?: string }>;
  onCancel: (id: string) => Promise<void>;
  onOpenCrisis: () => void;
}

const HOURS = ['09:00', '10:00', '11:00', '12:00', '13:00', '14:00', '15:00', '16:00', '17:00'];

const TONE_STYLES: Record<Appointment['colorTone'], string> = {
  blue: 'bg-[#2B6BF3] text-white border-[#2B6BF3]',
  mint: 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-950 dark:text-emerald-100 border-emerald-300/80 dark:border-emerald-700',
  lavender: 'bg-purple-50 dark:bg-purple-950/50 text-purple-950 dark:text-purple-100 border-purple-300/80 dark:border-purple-700',
  rose: 'bg-rose-50 dark:bg-rose-950/50 text-rose-950 dark:text-rose-100 border-rose-300/80 dark:border-rose-700',
  amber: 'bg-amber-50 dark:bg-amber-950/50 text-amber-950 dark:text-amber-100 border-amber-300/80 dark:border-amber-700',
};

export const AppointmentsView: React.FC<AppointmentsViewProps> = ({
  appointments,
  paymentTransactions = [],
  clinicians,
  discreetNotifications,
  onBookNew,
  onJoinSession,
  onReschedule,
  onCancel,
  onOpenCrisis,
}) => {
  const [confirmCancelOpen, setConfirmCancelOpen] = useState(false);
  const [layoutMode, setLayoutMode] = useState<'calendar' | 'list'>('calendar');
  const [statusFilter, setStatusFilter] = useState<'all' | 'upcoming' | 'completed' | 'cancelled'>('all');
  const [modeFilter, setModeFilter] = useState<'all' | ConsultationMode>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedDay, setSelectedDay] = useState(() => getTodayISODate());
  const [viewMonth, setViewMonth] = useState(() => {
    const today = getTodayISODate();
    return { year: Number(today.slice(0, 4)), monthIndex: Number(today.slice(5, 7)) - 1 };
  });
  const [selectedAppt, setSelectedAppt] = useState<Appointment | null>(null);
  const [rescheduleDate, setRescheduleDate] = useState(() => shiftISODate(getTodayISODate(), 3));
  const [rescheduleTime, setRescheduleTime] = useState('15:00');
  const [rescheduleError, setRescheduleError] = useState<string | null>(null);
  const [busyAction, setBusyAction] = useState(false);

  useEffect(() => {
    if (!selectedAppt) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSelectedAppt(null);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [selectedAppt]);

  const filteredAppointments = useMemo(() => {
    return appointments.filter((a) => {
      if (statusFilter === 'upcoming' && !['confirmed', 'pending', 'in_session'].includes(a.status)) {
        return false;
      }
      if (statusFilter === 'completed' && a.status !== 'completed') return false;
      if (statusFilter === 'cancelled' && a.status !== 'cancelled') return false;
      if (modeFilter !== 'all' && a.mode !== modeFilter) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.trim().toLowerCase();
        if (
          !a.clinicianName.toLowerCase().includes(q) &&
          !a.reasonSummary.toLowerCase().includes(q) &&
          !a.receiptId.toLowerCase().includes(q)
        ) {
          return false;
        }
      }
      return true;
    });
  }, [appointments, statusFilter, modeFilter, searchQuery]);

  const txByAppointment = useMemo(
    () => new Map(paymentTransactions.map((t) => [t.appointmentId, t])),
    [paymentTransactions]
  );

  const handleDownloadSummary = () => {
    const csv = generateAppointmentsCSV(appointments, paymentTransactions);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'aven-appointments-receipts.csv';
    link.click();
    URL.revokeObjectURL(url);
  };

  const handleDownloadICS = (appt: Appointment) => {
    const ics = generateAppointmentICS(appt, discreetNotifications);
    const blob = new Blob([ics], { type: 'text/calendar;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = discreetNotifications
      ? `aven-reminder-${appt.dateISO}.ics`
      : `aven-session-${appt.dateISO}.ics`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const openEditor = (appt: Appointment) => {
    setSelectedAppt(appt);
    setRescheduleDate(appt.dateISO);
    setRescheduleTime(appt.startTime);
    setRescheduleError(null);
    setConfirmCancelOpen(false);
  };

  const submitReschedule = async () => {
    if (!selectedAppt) return;
    setBusyAction(true);
    setRescheduleError(null);
    const res = await onReschedule(selectedAppt.id, rescheduleDate, rescheduleTime);
    setBusyAction(false);
    if (!res.ok) {
      setRescheduleError(res.error || 'Unable to reschedule to this slot.');
      return;
    }
    setSelectedAppt(null);
  };

  const submitCancel = async () => {
    if (!selectedAppt) return;
    setBusyAction(true);
    await onCancel(selectedAppt.id);
    setBusyAction(false);
    setConfirmCancelOpen(false);
    setSelectedAppt(null);
  };

  const monthCells = useMemo(
    () => buildMonthGrid(viewMonth.year, viewMonth.monthIndex),
    [viewMonth]
  );
  const weekDays = useMemo(() => getWeekDaysFor(selectedDay), [selectedDay]);
  const weekDayISOs = useMemo(() => new Set(weekDays.map((w) => w.dateISO)), [weekDays]);

  return (
    <div className="space-y-5">
      {/* Top Action Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-[28px] font-bold tracking-tight text-slate-900 dark:text-white">
            Appointments
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-0.5">
            Your upcoming sessions, calendar export, and flexible 12-hour rescheduling.
          </p>
        </div>

        <button
          type="button"
          onClick={onBookNew}
          className="inline-flex items-center justify-center gap-2 min-h-[44px] px-6 py-2.5 rounded-full bg-[#2B6BF3] hover:bg-blue-700 text-white text-sm font-semibold shadow-sm transition-colors whitespace-nowrap shrink-0"
        >
          <Plus className="w-4 h-4" /> Book New
        </button>
      </div>

      {/* Toolbar Row matching Screenshot 1 */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center gap-1.5 min-h-[40px] px-3.5 py-1.5 rounded-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200 shadow-xs">
            <Filter className="w-3.5 h-3.5 text-slate-400 shrink-0" />
            <select
              aria-label="Filter appointment status"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as typeof statusFilter)}
              className="bg-transparent focus:outline-none cursor-pointer pr-1"
            >
              <option value="all">All Statuses</option>
              <option value="upcoming">Upcoming</option>
              <option value="completed">Completed</option>
              <option value="cancelled">Cancelled</option>
            </select>
          </div>

          <button
            type="button"
            onClick={() => setLayoutMode((m) => (m === 'calendar' ? 'list' : 'calendar'))}
            className="inline-flex items-center gap-1.5 min-h-[40px] px-4 py-1.5 rounded-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 shadow-xs transition-colors"
          >
            <CalendarIcon className="w-3.5 h-3.5 text-slate-400" />
            {layoutMode === 'calendar' ? 'Weekly Grid' : 'Receipts & List'}
          </button>

          <button
            type="button"
            onClick={handleDownloadSummary}
            className="inline-flex items-center gap-1.5 min-h-[40px] px-4 py-1.5 rounded-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 shadow-xs transition-colors"
          >
            <Download className="w-3.5 h-3.5 text-slate-400" />
            Download Receipts
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              aria-label="Search appointments"
              placeholder="Search clinician or receipt..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-56 sm:w-60 min-h-[40px] pl-9 pr-3.5 py-1.5 rounded-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs text-slate-800 dark:text-slate-200 shadow-xs"
            />
          </div>

          <button
            type="button"
            onClick={onOpenCrisis}
            className="inline-flex items-center gap-1.5 min-h-[40px] px-4 py-1.5 rounded-full bg-rose-50/70 dark:bg-rose-950/30 border border-rose-200/80 dark:border-rose-800/60 text-xs font-semibold text-rose-700 dark:text-rose-300 hover:bg-rose-100/80 dark:hover:bg-rose-950/60 transition-colors"
          >
            <AlertCircle className="w-3.5 h-3.5" />
            Urgent Support
          </button>
        </div>
      </div>

      {/* 2-Column Workspace matching Screenshot 1 */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left Rail: Mini Calendar + Clinician Appointment List */}
        <aside className="lg:col-span-4 xl:col-span-3 space-y-5">
          <div className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-5 shadow-sm space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                {MONTH_NAMES[viewMonth.monthIndex].slice(0, 3)} {viewMonth.year}
              </h2>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  aria-label="Previous month"
                  onClick={() => setViewMonth((m) => shiftMonthYear(m.year, m.monthIndex, -1))}
                  className="w-7 h-7 rounded-full bg-blue-50 dark:bg-slate-800 text-[#2B6BF3] flex items-center justify-center hover:bg-blue-100"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  aria-label="Next month"
                  onClick={() => setViewMonth((m) => shiftMonthYear(m.year, m.monthIndex, 1))}
                  className="w-7 h-7 rounded-full bg-[#2B6BF3] text-white flex items-center justify-center hover:bg-blue-700"
                >
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            <div className="grid grid-cols-7 gap-1 text-center text-[11px] font-medium text-slate-400">
              <span>Mon</span><span>Tue</span><span>Wed</span><span>Thu</span><span>Fri</span><span>Sat</span><span>Sun</span>
            </div>

            <div className="grid grid-cols-7 gap-1 text-center text-xs font-mono-tabular">
              {monthCells.map((cell, idx) => {
                if (!cell.dateISO || !cell.dayNum) {
                  return <span key={`blank-${idx}`} />;
                }
                const iso = cell.dateISO;
                const isSelected = selectedDay === iso;
                const inActiveWeek = weekDayISOs.has(iso);
                const hasAppt = appointments.some((a) => a.dateISO === iso && a.status !== 'cancelled');
                return (
                  <button
                    key={iso}
                    type="button"
                    onClick={() => setSelectedDay(iso)}
                    className={`relative h-8 rounded-full flex items-center justify-center transition-colors ${
                      isSelected
                        ? 'bg-[#2B6BF3] text-white font-bold'
                        : inActiveWeek
                          ? 'bg-blue-50/90 dark:bg-blue-950/40 text-slate-800 dark:text-slate-200'
                          : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                    }`}
                  >
                    {cell.dayNum}
                    {hasAppt && !isSelected && (
                      <span className="absolute bottom-1 left-1/2 -translate-x-1/2 w-1 h-1 rounded-full bg-[#2B6BF3]" />
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-5 shadow-sm space-y-4">
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">
              Specialist Schedule List
            </h2>
            <div className="space-y-3">
              {clinicians.slice(0, 3).map((clin) => {
                const nextAppt = appointments.find(
                  (a) => a.clinicianId === clin.id && a.status !== 'cancelled'
                );
                return (
                  <div key={clin.id} className="flex items-center justify-between gap-2.5">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <img
                        src={clin.photoUrl}
                        alt={`Portrait of ${clin.name}`}
                        width={40}
                        height={40}
                        loading="lazy"
                        decoding="async"
                        referrerPolicy="no-referrer"
                        className="w-10 h-10 rounded-full object-cover shrink-0 bg-slate-100"
                      />
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-slate-900 dark:text-white truncate">
                          {clin.name}
                        </p>
                        <p className="text-[11px] font-medium text-[#2B6BF3] truncate">
                          {clin.category}
                        </p>
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <p className="text-[11px] font-mono-tabular text-slate-500 dark:text-slate-400">
                        {nextAppt ? nextAppt.startTime : `${clin.availability.startHour}:00`}
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>
            <button
              type="button"
              onClick={onBookNew}
              className="w-full py-2.5 rounded-full bg-[#2B6BF3] hover:bg-blue-700 text-white text-xs font-semibold transition-colors"
            >
              See All Specialists
            </button>
          </div>
        </aside>

        {/* Right Main Schedule Grid or Receipts List */}
        <div className="lg:col-span-8 xl:col-span-9 rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-5 shadow-sm relative overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-100 dark:border-slate-800">
            <div className="flex items-center gap-3">
              <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                {MONTH_NAMES[Number(selectedDay.slice(5, 7)) - 1]} {selectedDay.slice(0, 4)}
              </h2>
              <button
                type="button"
                onClick={() => {
                  const anchor = getTodayISODate();
                  setSelectedDay(anchor);
                  setViewMonth({ year: Number(anchor.slice(0, 4)), monthIndex: Number(anchor.slice(5, 7)) - 1 });
                }}
                className="px-3 py-1 rounded-full bg-slate-100 dark:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200"
              >
                Today
              </button>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  aria-label="Previous week"
                  onClick={() =>
                    setSelectedDay((d) => {
                      const next = shiftISODate(d, -7);
                      setViewMonth({ year: Number(next.slice(0, 4)), monthIndex: Number(next.slice(5, 7)) - 1 });
                      return next;
                    })
                  }
                  className="w-7 h-7 rounded-full border border-slate-200 dark:border-slate-700 flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  aria-label="Next week"
                  onClick={() =>
                    setSelectedDay((d) => {
                      const next = shiftISODate(d, 7);
                      setViewMonth({ year: Number(next.slice(0, 4)), monthIndex: Number(next.slice(5, 7)) - 1 });
                      return next;
                    })
                  }
                  className="w-7 h-7 rounded-full border border-slate-200 dark:border-slate-700 flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            <div className="inline-flex rounded-full bg-slate-100 dark:bg-slate-800 p-1">
              {(['all', 'online', 'in-person'] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setModeFilter(m)}
                  className={`px-3 py-1 rounded-full text-xs font-medium transition-colors ${
                    modeFilter === m
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                      : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  {m === 'all' ? 'All Modes' : m === 'online' ? 'Online' : 'In-Person'}
                </button>
              ))}
            </div>
          </div>

          {layoutMode === 'calendar' ? (
            <div className="overflow-x-auto pt-4">
              <div className="min-w-[680px]">
                {/* Day Columns Header */}
                <div className="grid grid-cols-8 gap-2 pb-3 border-b border-slate-100 dark:border-slate-800 text-center">
                  <div className="text-[11px] font-mono-tabular text-slate-400 self-end">PST</div>
                  {weekDays.map((d) => {
                    const active = d.dateISO === selectedDay;
                    return (
                      <div key={d.dateISO} className="text-xs">
                        <span
                          className={`font-semibold ${
                            active ? 'text-[#2B6BF3]' : 'text-slate-500 dark:text-slate-400'
                          }`}
                        >
                          {d.label} {d.dateNum}
                        </span>
                      </div>
                    );
                  })}
                </div>

                {/* Time Grid Rows */}
                <div className="divide-y divide-slate-100 dark:divide-slate-800/80 relative">
                  {HOURS.map((hour) => {
                    const isBreakRow = hour === '13:00';
                    const isCurrentTime = hour === '10:00';
                    return (
                      <div key={hour} className="grid grid-cols-8 gap-2 min-h-[76px] relative">
                        <div className="py-3 pr-2 text-right text-[11px] font-mono-tabular text-slate-400">
                          {hour}
                        </div>

                        {isCurrentTime && (
                          <div className="pointer-events-none absolute left-[12.5%] right-0 top-1/2 border-t border-dashed border-[#2B6BF3]/55 z-0" />
                        )}

                        {weekDays.map((day) => {
                          const cellAppts = filteredAppointments.filter(
                            (a) =>
                              a.dateISO === day.dateISO &&
                              a.startTime.slice(0, 2) === hour.slice(0, 2) &&
                              a.status !== 'cancelled'
                          );

                          return (
                            <div
                              key={`${day.dateISO}-${hour}`}
                              className={`relative z-10 py-1.5 px-1 ${isBreakRow && cellAppts.length === 0 ? 'calendar-hatch rounded-lg my-1' : ''}`}
                            >
                              {cellAppts.map((appt) => {
                                const baseName = appt.clinicianName.split(',')[0].trim();
                                const parts = baseName.split(/\s+/);
                                const shortLabel =
                                  parts[0] === 'Dr.' && parts.length >= 3
                                    ? `Dr. ${parts[parts.length - 1]}`
                                    : baseName;
                                return (
                                  <button
                                    key={appt.id}
                                    type="button"
                                    onClick={() => openEditor(appt)}
                                    title={`${appt.clinicianName} · ${appt.startTime}`}
                                    className={`relative z-20 w-full text-left rounded-xl border px-2 py-2 transition-all duration-150 hover:-translate-y-0.5 hover:shadow-md shadow-xs ${TONE_STYLES[appt.colorTone]}`}
                                  >
                                    <p className="text-[11px] font-bold leading-snug truncate">
                                      {shortLabel}
                                    </p>
                                    <p className="text-[10px] font-mono-tabular opacity-85 mt-0.5">
                                      {appt.startTime} · {appt.durationMinutes}m
                                    </p>
                                    <p className="text-[10px] opacity-80 truncate mt-0.5">
                                      {appt.mode === 'in-person' ? 'In-person' : 'Online'}
                                    </p>
                                  </button>
                                );
                              })}
                            </div>
                          );
                        })}
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          ) : (
            /* List & Receipts View */
            <div className="pt-4 space-y-3">
              {filteredAppointments.length === 0 ? (
                <p className="text-sm text-slate-500 py-8 text-center">No appointments match this filter.</p>
              ) : (
                filteredAppointments.map((appt) => (
                  <div
                    key={appt.id}
                    className="rounded-2xl border border-slate-200/80 dark:border-slate-800 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                  >
                    <div className="flex items-start gap-3.5">
                      <img
                        src={appt.clinicianPhotoUrl}
                        alt={`Portrait of ${appt.clinicianName}`}
                        width={48}
                        height={48}
                        loading="lazy"
                        decoding="async"
                        referrerPolicy="no-referrer"
                        className="w-12 h-12 rounded-full object-cover shrink-0"
                      />
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                            {appt.clinicianName}
                          </h3>
                          <span className="text-xs text-slate-500">· {appt.status}</span>
                        </div>
                        <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5 font-mono-tabular">
                          {formatFriendlyDate(appt.dateISO)} at {formatFriendlyTime(appt.startTime)} ({appt.durationMinutes} min) ·{' '}
                          {appt.mode === 'online' ? 'Online Video Room' : appt.clinicName}
                        </p>
                        <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                          Receipt {appt.receiptId} · ${appt.pricePaid} ({appt.paymentStatus.replaceAll('_', ' ')})
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      {appt.status !== 'cancelled' && appt.status !== 'completed' && (
                        <button
                          type="button"
                          onClick={() => onJoinSession(appt)}
                          className="min-h-[40px] px-4 py-2 rounded-full bg-[#2B6BF3] hover:bg-blue-700 text-white text-xs font-semibold inline-flex items-center gap-1 transition-colors"
                        >
                          <Video className="w-3.5 h-3.5" /> Join
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => openEditor(appt)}
                        className="min-h-[40px] px-4 py-2 rounded-full border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
                      >
                        Manage
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          )}
        </div>
      </div>

      {/* Inline Floating Session Management / Reschedule / Receipt Modal (matching Screenshot 1 popover) */}
      {selectedAppt && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 backdrop-blur-sm p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="edit-schedule-title"
        >
          <div className="w-full max-w-md rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl p-6 space-y-5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-xs font-medium text-[#2B6BF3]">Manage Consultation</p>
                <h3 id="edit-schedule-title" className="text-lg font-bold text-slate-900 dark:text-white">
                  {selectedAppt.clinicianName}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setSelectedAppt(null)}
                aria-label="Close appointment management"
                className="min-h-[36px] min-w-[36px] rounded-full flex items-center justify-center text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="rounded-2xl bg-slate-50 dark:bg-slate-800/60 p-4 text-xs space-y-1.5">
              <p className="text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
                <Clock className="w-3.5 h-3.5 text-[#2B6BF3]" />
                {formatFriendlyDate(selectedAppt.dateISO)} ·{' '}
                <span className="font-mono-tabular">{formatFriendlyTime(selectedAppt.startTime)}</span> ({selectedAppt.durationMinutes}m)
              </p>
              <p className="text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
                {selectedAppt.mode === 'online' ? (
                  <Video className="w-3.5 h-3.5 text-[#2B6BF3]" />
                ) : (
                  <MapPin className="w-3.5 h-3.5 text-[#2B6BF3]" />
                )}
                {selectedAppt.mode === 'online' ? 'Online Consultation Room' : selectedAppt.clinicName}
              </p>
              <p className="text-slate-600 dark:text-slate-300 flex items-center gap-1.5">
                <Receipt className="w-3.5 h-3.5 text-emerald-600" />
                {(() => {
                  const tx = txByAppointment.get(selectedAppt.id);
                  const amount = tx ? formatCents(tx.grossPaidCents) : formatCents(dollarsToCents(selectedAppt.pricePaid));
                  const label = tx ? getPaymentStatusLabel(tx.status) : selectedAppt.paymentStatus.replaceAll('_', ' ');
                  return `Receipt ${selectedAppt.receiptId} · ${amount} (${label})`;
                })()}
              </p>
              <p className="text-slate-500 dark:text-slate-400 pt-1">{selectedAppt.refundPolicyNote}</p>
            </div>

            {selectedAppt.status !== 'cancelled' && selectedAppt.status !== 'completed' && (
              <>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      const target = selectedAppt;
                      setSelectedAppt(null);
                      onJoinSession(target);
                    }}
                    className="py-3 rounded-2xl bg-[#2B6BF3] hover:bg-blue-700 text-white text-xs font-semibold flex items-center justify-center gap-2"
                  >
                    <Video className="w-4 h-4" /> Enter Room
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDownloadICS(selectedAppt)}
                    className="py-3 rounded-2xl border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold flex items-center justify-center gap-1.5"
                  >
                    <CalendarPlus className="w-4 h-4 text-[#2B6BF3]" />
                    {discreetNotifications ? 'Add Discreet .ics' : 'Add to Calendar'}
                  </button>
                </div>

                <div className="space-y-3 border-t border-slate-100 dark:border-slate-800 pt-4">
                  <p className="text-xs font-bold text-slate-800 dark:text-slate-200">
                    Reschedule Date & Time
                  </p>
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="date"
                      aria-label="New appointment date"
                      value={rescheduleDate}
                      onChange={(e) => setRescheduleDate(e.target.value)}
                      className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-mono-tabular text-slate-900 dark:text-white"
                    />
                    <select
                      aria-label="New appointment time"
                      value={rescheduleTime}
                      onChange={(e) => setRescheduleTime(e.target.value)}
                      className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-mono-tabular text-slate-900 dark:text-white"
                    >
                      {HOURS.map((h) => (
                        <option key={h} value={h}>
                          {h}
                        </option>
                      ))}
                    </select>
                  </div>

                  {rescheduleError && (
                    <p className="text-xs text-rose-600 dark:text-rose-400">{rescheduleError}</p>
                  )}

                  {!confirmCancelOpen ? (
                    <div className="flex items-center justify-between gap-2 pt-1">
                      <button
                        type="button"
                        disabled={busyAction}
                        onClick={() => setConfirmCancelOpen(true)}
                        className="px-4 py-2 rounded-xl border border-rose-200 dark:border-rose-800 text-rose-600 dark:text-rose-400 text-xs font-semibold hover:bg-rose-50 dark:hover:bg-rose-950/40"
                      >
                        Cancel Session
                      </button>
                      <button
                        type="button"
                        disabled={busyAction}
                        onClick={submitReschedule}
                        className="px-5 py-2 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-semibold"
                      >
                        Save Reschedule
                      </button>
                    </div>
                  ) : (
                    (() => {
                      const tx = txByAppointment.get(selectedAppt.id);
                      const grossPaidCents = tx ? tx.grossPaidCents : dollarsToCents(selectedAppt.pricePaid);
                      const preview = evaluateRefundPolicy({
                        appointmentDateISO: selectedAppt.dateISO,
                        appointmentStartTime: selectedAppt.startTime,
                        appointmentStatus: selectedAppt.status,
                        actorRole: 'patient',
                        grossPaidCents,
                        subsidyCents: tx?.subsidyCents ?? 0,
                      });
                      return (
                        <div className="rounded-2xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/70 p-3.5 space-y-2.5 text-xs">
                          <p className="font-semibold text-rose-800 dark:text-rose-200">
                            Estimated refund: {formatCents(preview.refundCents)} ({preview.refundPercent}%)
                          </p>
                          <p className="text-rose-700 dark:text-rose-300 text-[11px]">{preview.reason}</p>
                          <div className="flex items-center justify-end gap-2">
                            <button
                              type="button"
                              disabled={busyAction}
                              onClick={() => setConfirmCancelOpen(false)}
                              className="px-3 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 font-semibold"
                            >
                              Keep Session
                            </button>
                            <button
                              type="button"
                              disabled={busyAction}
                              onClick={submitCancel}
                              className="px-3.5 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white font-semibold disabled:opacity-50"
                            >
                              {busyAction ? 'Processing...' : 'Confirm Cancel'}
                            </button>
                          </div>
                        </div>
                      );
                    })()
                  )}
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
