import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  BadgeCheck,
  Calendar as CalendarIcon,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Heart,
  Lock,
  MapPin,
  Navigation,
  RefreshCw,
  Search,
  SlidersHorizontal,
  Star,
  Video,
  X,
} from 'lucide-react';
import type {
  AgeGroup,
  Appointment,
  Clinician,
  ClinicLocation,
  ConsultationMode,
  PatientProfile,
  PaymentQuote,
} from '../lib/types';
import { calculateSessionPrice, getAvailableSlotsForDate } from '../lib/booking';
import { calculatePaymentBreakdown, formatCents } from '../lib/payments';
import {
  formatFriendlyDate,
  formatFriendlyTime,
  getMonthLabelFromISO,
  getTodayISODate,
  getUpcomingDates,
  shiftISODate,
} from '../lib/calendar';
import { matchAndFilterClinicians } from '../lib/matching';
import type { SafeguardingPolicy } from '../lib/safeguarding';

interface FindCareViewProps {
  patient: PatientProfile;
  safeguarding: SafeguardingPolicy;
  clinicians: Clinician[];
  clinics: ClinicLocation[];
  appointments: Appointment[];
  savedClinicianIds: string[];
  initialAvailableNowOnly?: boolean;
  initialConcern?: string;
  initialClinicianId?: string | null;
  onClearInitialClinician: () => void;
  onToggleSaveClinician: (clinicianId: string) => Promise<void>;
  onRequestPaymentQuote: (payload: {
    clinicianId: string;
    dateISO: string;
    startTime: string;
    durationMinutes: number;
    mode: ConsultationMode;
    useSlidingScale: boolean;
  }) => Promise<{ ok: boolean; quote?: PaymentQuote; mode?: string; error?: string }>;
  onBookAppointment: (payload: {
    clinicianId: string;
    dateISO: string;
    startTime: string;
    durationMinutes: number;
    mode: ConsultationMode;
    type: 'urgent_support' | 'scheduled';
    reasonSummary: string;
    useSlidingScale: boolean;
    quote?: PaymentQuote;
    idempotencyKey?: string;
  }) => Promise<{ ok: boolean; receiptId?: string; error?: string; crisis?: boolean; guardianRequired?: boolean }>;
  onOpenCrisis: () => void;
  onOpenGuardianSetup: () => void;
}

export const FindCareView: React.FC<FindCareViewProps> = ({
  patient,
  safeguarding,
  clinicians,
  clinics,
  appointments,
  savedClinicianIds,
  initialAvailableNowOnly = false,
  initialConcern = '',
  initialClinicianId = null,
  onClearInitialClinician,
  onToggleSaveClinician,
  onRequestPaymentQuote,
  onBookAppointment,
  onOpenCrisis,
  onOpenGuardianSetup,
}) => {
  const [viewMode, setViewMode] = useState<'list' | 'map'>('list');
  const [availableNowOnly, setAvailableNowOnly] = useState(initialAvailableNowOnly);
  const [savedOnly, setSavedOnly] = useState(false);
  const [query, setQuery] = useState(initialConcern);
  const [language, setLanguage] = useState('All');
  const [specialization, setSpecialization] = useState('All');
  const [gender, setGender] = useState<'any' | 'Female' | 'Male'>('any');
  const [modeFilter, setModeFilter] = useState<'any' | ConsultationMode>('any');
  const [ageGroupFilter, setAgeGroupFilter] = useState<'all' | AgeGroup>('all');
  const [approach, setApproach] = useState('All');
  const [maxPrice, setMaxPrice] = useState<number>(150);
  const [useAssistantMatch, setUseAssistantMatch] = useState(true);

  const [selectedClinicId, setSelectedClinicId] = useState<string>(clinics[0]?.id || '');
  const [activeClinician, setActiveClinician] = useState<Clinician | null>(null);

  // Booking drawer state
  const [dateWindowStart, setDateWindowStart] = useState<string>(() => getTodayISODate());
  const [selectedDate, setSelectedDate] = useState<string>(() => getTodayISODate());
  const [selectedTime, setSelectedTime] = useState<string>('');
  const [duration, setDuration] = useState<number>(50);
  const [bookingMode, setBookingMode] = useState<ConsultationMode>('online');
  const [useSlidingScale, setUseSlidingScale] = useState(false);
  const [reasonSummary, setReasonSummary] = useState('');
  const [bookingError, setBookingError] = useState<string | null>(null);
  const [guardianBlocked, setGuardianBlocked] = useState(false);
  const [bookingSuccess, setBookingSuccess] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [lockedQuote, setLockedQuote] = useState<PaymentQuote | null>(null);
  const [quoteMode, setQuoteMode] = useState<string>('escrow_sandbox');
  const [quoteLoading, setQuoteLoading] = useState(false);
  const [quoteError, setQuoteError] = useState<string | null>(null);
  const [quoteNonce, setQuoteNonce] = useState(0);
  const [attemptKey, setAttemptKey] = useState<string>('');

  const createIdempotencyKey = () => {
    try {
      return `bk_${crypto.randomUUID()}`;
    } catch {
      return `bk_${Date.now()}_${Math.random().toString(36).slice(2, 12)}`;
    }
  };

  const dateWindow = useMemo(() => getUpcomingDates(dateWindowStart, 8), [dateWindowStart]);

  useEffect(() => {
    setAvailableNowOnly(initialAvailableNowOnly);
  }, [initialAvailableNowOnly]);

  useEffect(() => {
    if (initialConcern) setQuery(initialConcern);
  }, [initialConcern]);

  useEffect(() => {
    if (initialClinicianId) {
      const target = clinicians.find((c) => c.id === initialClinicianId);
      if (target) {
        setActiveClinician(target);
        setBookingMode(target.modes.includes('online') ? 'online' : 'in-person');
        setDuration(target.availability.sessionDurations[target.availability.sessionDurations.length - 1] || 50);
        setBookingError(null);
        setBookingSuccess(null);
        setGuardianBlocked(false);
        setUseSlidingScale(false);
      }
      onClearInitialClinician();
    }
  }, [initialClinicianId, clinicians, onClearInitialClinician]);

  useEffect(() => {
    if (!activeClinician) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setActiveClinician(null);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [activeClinician]);

  const matched = useMemo(() => {
    const base = matchAndFilterClinicians(clinicians, {
      query,
      specialization,
      language,
      gender,
      mode: modeFilter,
      ageGroup: ageGroupFilter,
      approach,
      maxPrice,
      availableNowOnly,
      studentDiscount: patient.studentEligible,
      concerns: useAssistantMatch ? patient.concerns : [],
    });
    return savedOnly ? base.filter((m) => savedClinicianIds.includes(m.clinician.id)) : base;
  }, [
    clinicians,
    query,
    specialization,
    language,
    gender,
    modeFilter,
    ageGroupFilter,
    approach,
    maxPrice,
    availableNowOnly,
    savedOnly,
    savedClinicianIds,
    patient.studentEligible,
    patient.concerns,
    useAssistantMatch,
  ]);

  const openSlots = useMemo(() => {
    if (!activeClinician) return [];
    return getAvailableSlotsForDate(activeClinician, appointments, selectedDate, duration);
  }, [activeClinician, appointments, selectedDate, duration]);

  useEffect(() => {
    if (openSlots.length > 0 && !openSlots.includes(selectedTime)) {
      setSelectedTime(openSlots[0]);
    } else if (openSlots.length === 0) {
      setSelectedTime('');
    }
  }, [openSlots, selectedTime]);

  useEffect(() => {
    if (!activeClinician || !selectedTime) {
      setLockedQuote(null);
      setQuoteError(null);
      return;
    }
    let cancelled = false;
    setQuoteLoading(true);
    setQuoteError(null);
    setAttemptKey(createIdempotencyKey());
    onRequestPaymentQuote({
      clinicianId: activeClinician.id,
      dateISO: selectedDate,
      startTime: selectedTime,
      durationMinutes: duration,
      mode: bookingMode,
      useSlidingScale,
    }).then((res) => {
      if (cancelled) return;
      setQuoteLoading(false);
      if (res.ok && res.quote) {
        setLockedQuote(res.quote);
        if (res.mode) setQuoteMode(res.mode);
      } else {
        setLockedQuote(null);
        setQuoteError(res.error || 'Could not lock quote.');
      }
    });
    return () => {
      cancelled = true;
    };
  }, [activeClinician, selectedDate, selectedTime, duration, bookingMode, useSlidingScale, quoteNonce, onRequestPaymentQuote]);

  const handleOpenProfile = (c: Clinician) => {
    setActiveClinician(c);
    setBookingMode(c.modes.includes('online') ? 'online' : 'in-person');
    setDuration(c.availability.sessionDurations[c.availability.sessionDurations.length - 1] || 50);
    setSelectedTime('');
    setBookingError(null);
    setGuardianBlocked(false);
    setBookingSuccess(null);
    setUseSlidingScale(false);
    setLockedQuote(null);
    setQuoteError(null);
    setAttemptKey(createIdempotencyKey());
  };

  const handleConfirmBooking = async () => {
    if (!activeClinician || !selectedTime) return;
    setSubmitting(true);
    setBookingError(null);
    setGuardianBlocked(false);
    const idempotencyKey = attemptKey || createIdempotencyKey();
    if (!attemptKey) setAttemptKey(idempotencyKey);
    const res = await onBookAppointment({
      clinicianId: activeClinician.id,
      dateISO: selectedDate,
      startTime: selectedTime,
      durationMinutes: duration,
      mode: bookingMode,
      type: availableNowOnly && activeClinician.availability.availableNow ? 'urgent_support' : 'scheduled',
      reasonSummary,
      useSlidingScale,
      quote: lockedQuote || undefined,
      idempotencyKey,
    });
    setSubmitting(false);

    if (!res.ok) {
      if (res.crisis) onOpenCrisis();
      if (res.guardianRequired) setGuardianBlocked(true);
      setBookingError(res.error || 'Unable to complete booking.');
      return;
    }

    setReasonSummary('');
    setAttemptKey(createIdempotencyKey());
    setBookingSuccess(
      `Booked ${formatFriendlyDate(selectedDate)} at ${formatFriendlyTime(selectedTime)} with ${activeClinician.name}${res.receiptId ? ` (Receipt ${res.receiptId})` : ''}. Funds are held safely in escrow until completion.`
    );
  };

  const selectedClinic = clinics.find((cl) => cl.id === selectedClinicId) || clinics[0];
  const clinicClinicians = clinicians.filter((c) => c.clinicId === selectedClinic?.id);

  return (
    <div className="space-y-6">
      {/* Header & Mode Switch */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-[28px] font-bold tracking-tight text-slate-900 dark:text-white">
            Talk with Real People
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-0.5">
            License-verified professionals who listen warmly and meet you right where you are—never paid promotion.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-1">
            <button
              type="button"
              onClick={() => {
                setViewMode('list');
                setSavedOnly(false);
                setAvailableNowOnly(true);
              }}
              className={`px-4 py-1.5 rounded-full text-xs font-semibold transition-colors whitespace-nowrap ${
                viewMode === 'list' && availableNowOnly && !savedOnly
                  ? 'bg-[#2B6BF3] text-white'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              Talk Now ({clinicians.filter((c) => c.availability.availableNow).length})
            </button>
            <button
              type="button"
              onClick={() => {
                setViewMode('list');
                setSavedOnly(false);
                setAvailableNowOnly(false);
              }}
              className={`px-4 py-1.5 rounded-full text-xs font-semibold transition-colors whitespace-nowrap ${
                viewMode === 'list' && !availableNowOnly && !savedOnly
                  ? 'bg-[#2B6BF3] text-white'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              All Schedules
            </button>
            <button
              type="button"
              onClick={() => {
                setViewMode('list');
                setSavedOnly(true);
                setAvailableNowOnly(false);
              }}
              className={`px-4 py-1.5 rounded-full text-xs font-semibold transition-colors whitespace-nowrap inline-flex items-center gap-1 ${
                viewMode === 'list' && savedOnly
                  ? 'bg-[#2B6BF3] text-white'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              <Heart className="w-3.5 h-3.5" />
              Saved ({savedClinicianIds.length})
            </button>
            <button
              type="button"
              onClick={() => setViewMode('map')}
              className={`px-4 py-1.5 rounded-full text-xs font-semibold transition-colors whitespace-nowrap inline-flex items-center gap-1 ${
                viewMode === 'map'
                  ? 'bg-[#2B6BF3] text-white'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              <MapPin className="w-3.5 h-3.5" />
              Clinics Map
            </button>
          </div>
        </div>
      </div>

      {/* Minor Guardian Consent Notice if applicable */}
      {safeguarding.requiresGuardianConsent && patient.guardianConsentStatus !== 'verified' && (
        <div className="rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/50 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
            <div>
              <p className="text-sm font-semibold text-amber-950 dark:text-amber-100">
                Guardian Consent Needed Before Booking ({patient.ageGroup} · {patient.country})
              </p>
              <p className="text-xs text-amber-800 dark:text-amber-200/90 mt-0.5">
                {safeguarding.legalBasisNote}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onOpenGuardianSetup}
            className="px-4 py-2 rounded-xl bg-amber-900 text-white text-xs font-semibold whitespace-nowrap shrink-0"
          >
            Complete Guardian Consent
          </button>
        </div>
      )}

      {viewMode === 'map' ? (
        /* Interactive In-Person Clinic Map Explorer (Part 8) */
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-5 shadow-sm">
            <div className="flex items-center justify-between mb-3">
              <div>
                <h2 className="text-base font-bold text-slate-900 dark:text-white">
                  Verified Consultation Clinics · {patient.city}
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Only public clinic facilities are shown—clinician home addresses are never exposed.
                </p>
              </div>
            </div>

            <div className="relative h-80 sm:h-96 rounded-2xl overflow-hidden border border-slate-200 dark:border-slate-800 bg-[#EAF1FB] dark:bg-slate-950">
              {/* Layered architectural district map illustration */}
              <svg className="absolute inset-0 w-full h-full" aria-hidden="true">
                <defs>
                  <pattern id="city-grid" width="48" height="48" patternUnits="userSpaceOnUse">
                    <path d="M 48 0 L 0 0 0 48" fill="none" stroke="#94A3B8" strokeWidth="0.5" opacity="0.35" />
                  </pattern>
                </defs>
                <rect width="100%" height="100%" fill="url(#city-grid)" />
                {/* Parkland zones */}
                <ellipse cx="22%" cy="68%" rx="14%" ry="18%" fill="#BBF7D0" opacity="0.45" />
                <ellipse cx="78%" cy="24%" rx="12%" ry="14%" fill="#BBF7D0" opacity="0.38" />
                {/* Waterway */}
                <path d="M -20 190 Q 210 130 500 205 T 960 155" stroke="#93C5FD" strokeWidth="26" fill="none" opacity="0.5" strokeLinecap="round" />
                {/* Main arterials */}
                <path d="M 160 0 L 210 420" stroke="#CBD5E1" strokeWidth="8" fill="none" opacity="0.8" />
                <path d="M 460 0 L 420 420" stroke="#CBD5E1" strokeWidth="8" fill="none" opacity="0.8" />
                <path d="M 0 110 L 900 130" stroke="#E2E8F0" strokeWidth="6" fill="none" opacity="0.9" />
                {/* Light rail transit line */}
                <path d="M 80 320 Q 340 240 780 90" stroke="#2B6BF3" strokeWidth="2.5" strokeDasharray="6 6" fill="none" opacity="0.45" />
              </svg>

              {clinics.map((clinic) => {
                const selected = clinic.id === selectedClinic?.id;
                return (
                  <button
                    key={clinic.id}
                    type="button"
                    onClick={() => setSelectedClinicId(clinic.id)}
                    style={{ left: `${clinic.mapX}%`, top: `${clinic.mapY}%` }}
                    className={`absolute -translate-x-1/2 -translate-y-1/2 px-3 py-1.5 rounded-full text-xs font-semibold shadow-md transition-transform flex items-center gap-1.5 ${
                      selected
                        ? 'bg-[#2B6BF3] text-white scale-105 z-10'
                        : 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white border border-slate-200 dark:border-slate-700 hover:scale-105'
                    }`}
                  >
                    <MapPin className="w-3.5 h-3.5 shrink-0" />
                    <span className="whitespace-nowrap">{clinic.neighborhood}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="lg:col-span-5 space-y-4">
            {selectedClinic && (
              <div className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-6 shadow-sm space-y-4">
                <div>
                  <p className="text-xs font-medium text-[#2B6BF3]">{selectedClinic.neighborhood}</p>
                  <h3 className="text-lg font-bold text-slate-900 dark:text-white mt-0.5">
                    {selectedClinic.name}
                  </h3>
                  <p className="text-sm text-slate-600 dark:text-slate-300 mt-1">
                    {selectedClinic.address}, {selectedClinic.city}
                  </p>
                </div>

                <div className="text-xs space-y-1.5 text-slate-600 dark:text-slate-300 border-t border-slate-100 dark:border-slate-800 pt-3">
                  <p><span className="font-semibold text-slate-900 dark:text-white">Hours:</span> {selectedClinic.hours}</p>
                  <p><span className="font-semibold text-slate-900 dark:text-white">Transit:</span> {selectedClinic.transitNote}</p>
                  <p><span className="font-semibold text-slate-900 dark:text-white">Accessibility:</span> {selectedClinic.accessibilityFeatures.join(' · ')}</p>
                </div>

                <a
                  href={`https://maps.google.com/?q=${encodeURIComponent(`${selectedClinic.address}, ${selectedClinic.city}`)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#2B6BF3] hover:underline"
                >
                  <Navigation className="w-3.5 h-3.5" /> Get Directions
                </a>

                <div className="border-t border-slate-100 dark:border-slate-800 pt-3 space-y-2.5">
                  <p className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Professionals Practicing Here ({clinicClinicians.length})
                  </p>
                  {clinicClinicians.map((clin) => (
                    <div
                      key={clin.id}
                      className="flex items-center justify-between gap-3 p-3 rounded-2xl bg-slate-50 dark:bg-slate-800/60"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <img
                          src={clin.photoUrl}
                          alt={`Portrait of ${clin.name}`}
                          width={40}
                          height={40}
                          loading="lazy"
                          decoding="async"
                          referrerPolicy="no-referrer"
                          className="w-10 h-10 rounded-full object-cover shrink-0"
                        />
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-slate-900 dark:text-white truncate">{clin.name}</p>
                          <p className="text-xs text-slate-500 truncate">{clin.category}</p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          handleOpenProfile(clin);
                          setBookingMode('in-person');
                        }}
                        className="px-3.5 py-2 rounded-xl bg-[#2B6BF3] text-white text-xs font-semibold shrink-0"
                      >
                        Book In-Person
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      ) : (
        <>
          {/* Filter Bar */}
          <div className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-4 sm:p-5 shadow-sm space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="search"
                  aria-label="Search specialists by name, concern, or approach"
                  placeholder="Search anxiety, CBT, Spanish..."
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  className="w-full min-h-[42px] pl-9 pr-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/80 dark:bg-slate-800/70 text-sm text-slate-900 dark:text-white transition-colors focus:bg-white dark:focus:bg-slate-900"
                />
              </div>

              <div className="relative">
                <select
                  aria-label="Filter by specialization"
                  value={specialization}
                  onChange={(e) => setSpecialization(e.target.value)}
                  className="w-full min-h-[42px] appearance-none pl-3.5 pr-9 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/80 dark:bg-slate-800/70 text-sm text-slate-900 dark:text-white transition-colors hover:border-slate-300 dark:hover:border-slate-600 cursor-pointer"
                >
                  <option value="All">All Specializations</option>
                  <option value="Anxiety">Anxiety</option>
                  <option value="Depression">Depression</option>
                  <option value="Academic Pressure">Academic Pressure</option>
                  <option value="Social Media">Social Media Distress</option>
                  <option value="Family">Family Conflict</option>
                  <option value="Self-Confidence">Self-Confidence</option>
                  <option value="Cyberbullying">Cyberbullying</option>
                  <option value="Sleep">Better Sleep</option>
                </select>
                <ChevronDown className="w-4 h-4 text-slate-400 pointer-events-none absolute right-3 top-1/2 -translate-y-1/2" />
              </div>

              <div className="relative">
                <select
                  aria-label="Filter by language"
                  value={language}
                  onChange={(e) => setLanguage(e.target.value)}
                  className="w-full min-h-[42px] appearance-none pl-3.5 pr-9 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/80 dark:bg-slate-800/70 text-sm text-slate-900 dark:text-white transition-colors hover:border-slate-300 dark:hover:border-slate-600 cursor-pointer"
                >
                  <option value="All">All Languages</option>
                  <option value="English">English</option>
                  <option value="Spanish">Spanish</option>
                  <option value="Mandarin">Mandarin</option>
                  <option value="Tagalog">Tagalog</option>
                  <option value="Hindi">Hindi</option>
                  <option value="Russian">Russian</option>
                </select>
                <ChevronDown className="w-4 h-4 text-slate-400 pointer-events-none absolute right-3 top-1/2 -translate-y-1/2" />
              </div>

              <div className="relative">
                <select
                  aria-label="Filter by consultation mode"
                  value={modeFilter}
                  onChange={(e) => setModeFilter(e.target.value as 'any' | ConsultationMode)}
                  className="w-full min-h-[42px] appearance-none pl-3.5 pr-9 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/80 dark:bg-slate-800/70 text-sm text-slate-900 dark:text-white transition-colors hover:border-slate-300 dark:hover:border-slate-600 cursor-pointer"
                >
                  <option value="any">Online & In-Person</option>
                  <option value="online">Online Video/Audio Only</option>
                  <option value="in-person">In-Person Clinic</option>
                </select>
                <ChevronDown className="w-4 h-4 text-slate-400 pointer-events-none absolute right-3 top-1/2 -translate-y-1/2" />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-slate-100 dark:border-slate-800">
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative">
                  <select
                    aria-label="Filter by gender preference"
                    value={gender}
                    onChange={(e) => setGender(e.target.value as 'any' | 'Female' | 'Male')}
                    className="min-h-[38px] appearance-none pl-3.5 pr-8 py-1.5 rounded-full border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200 hover:border-slate-300 dark:hover:border-slate-600 cursor-pointer transition-colors"
                  >
                    <option value="any">Any Gender</option>
                    <option value="Female">Female</option>
                    <option value="Male">Male</option>
                  </select>
                  <ChevronDown className="w-3.5 h-3.5 text-slate-400 pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2" />
                </div>

                <div className="relative">
                  <select
                    aria-label="Filter by age group expertise"
                    value={ageGroupFilter}
                    onChange={(e) => setAgeGroupFilter(e.target.value as 'all' | AgeGroup)}
                    className="min-h-[38px] appearance-none pl-3.5 pr-8 py-1.5 rounded-full border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200 hover:border-slate-300 dark:hover:border-slate-600 cursor-pointer transition-colors"
                  >
                    <option value="all">All Age Groups</option>
                    <option value="13-15">Ages 13–15</option>
                    <option value="16-17">Ages 16–17</option>
                    <option value="18-24">Ages 18–24</option>
                    <option value="25+">Ages 25+</option>
                  </select>
                  <ChevronDown className="w-3.5 h-3.5 text-slate-400 pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2" />
                </div>

                <div className="relative">
                  <select
                    aria-label="Filter by therapeutic approach"
                    value={approach}
                    onChange={(e) => setApproach(e.target.value)}
                    className="min-h-[38px] appearance-none pl-3.5 pr-8 py-1.5 rounded-full border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200 hover:border-slate-300 dark:hover:border-slate-600 cursor-pointer transition-colors"
                  >
                    <option value="All">All Approaches</option>
                    <option value="CBT">CBT</option>
                    <option value="ACT">ACT</option>
                    <option value="Mindfulness">Mindfulness-Based</option>
                    <option value="Person-Centered">Person-Centered</option>
                    <option value="Systemic">Systemic Family</option>
                  </select>
                  <ChevronDown className="w-3.5 h-3.5 text-slate-400 pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2" />
                </div>

                <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 px-2.5 min-h-[38px]">
                  <span className="font-mono-tabular font-medium">Max ${maxPrice}</span>
                  <input
                    type="range"
                    min={20}
                    max={150}
                    step={5}
                    value={maxPrice}
                    onChange={(e) => setMaxPrice(Number(e.target.value))}
                    className="w-24 accent-[#2B6BF3]"
                  />
                </label>
              </div>

              <button
                type="button"
                onClick={() => setUseAssistantMatch((v) => !v)}
                className={`inline-flex items-center gap-1.5 min-h-[38px] px-4 py-1.5 rounded-full text-xs font-semibold border transition-colors ${
                  useAssistantMatch
                    ? 'bg-blue-50 dark:bg-blue-950/50 border-[#2B6BF3]/40 text-[#2B6BF3] dark:text-blue-300'
                    : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                }`}
              >
                <SlidersHorizontal className="w-3.5 h-3.5" />
                My Topics Filter {useAssistantMatch ? 'On' : 'Off'}
              </button>
            </div>
          </div>

          {/* Clinician Cards Grid */}
          {matched.length === 0 ? (
            <div
              role="status"
              aria-live="polite"
              className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-10 text-center space-y-3"
            >
              <p className="text-base font-bold text-slate-900 dark:text-white">
                No verified clinicians match those exact filters right now.
              </p>
              <p className="text-sm text-slate-500 dark:text-slate-400 max-w-md mx-auto">
                We never fake live availability. Try showing scheduled future appointments or widening your budget, mode, or language filter.
              </p>
              <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    setAvailableNowOnly(false);
                    setSavedOnly(false);
                    setQuery('');
                    setSpecialization('All');
                    setLanguage('All');
                    setGender('any');
                    setModeFilter('any');
                    setAgeGroupFilter('all');
                    setApproach('All');
                    setMaxPrice(150);
                  }}
                  className="btn-primary min-h-[44px] text-xs"
                >
                  Show Next Available Appointments
                </button>
                <button
                  type="button"
                  onClick={onOpenCrisis}
                  className="btn-secondary min-h-[44px] text-xs"
                >
                  Immediate Support Resources
                </button>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {matched.map(({ clinician, matchReasons }) => {
                const isSaved = savedClinicianIds.includes(clinician.id);
                const price = calculateSessionPrice(clinician, patient.studentEligible, false);

                return (
                  <article
                    key={clinician.id}
                    className="rounded-[2rem] bg-white dark:bg-slate-900 border border-slate-200/75 dark:border-slate-800/90 p-6 aven-card aven-card-interactive flex flex-col gap-4"
                  >
                    <div className="space-y-4">
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex items-center gap-4">
                          <img
                            src={clinician.photoUrl}
                            alt={`Portrait of ${clinician.name}, ${clinician.category}`}
                            width={64}
                            height={64}
                            loading="lazy"
                            decoding="async"
                            referrerPolicy="no-referrer"
                            className="w-16 h-16 rounded-full object-cover bg-slate-100 shrink-0 portrait-halo"
                          />
                          <div>
                            <h3 className="text-base font-bold text-slate-900 dark:text-white leading-snug">
                              {clinician.name}
                            </h3>
                            <p className="text-xs font-semibold text-[#2B6BF3] flex items-center gap-1 mt-0.5">
                              <BadgeCheck className="w-3.5 h-3.5 shrink-0" />
                              {clinician.category}
                            </p>
                            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                              {clinician.experienceYears} yrs exp · {clinician.licenseNumber}
                            </p>
                          </div>
                        </div>

                        <button
                          type="button"
                          onClick={() => onToggleSaveClinician(clinician.id)}
                          aria-label={`${isSaved ? 'Remove' : 'Save'} ${clinician.name}`}
                          className="min-h-[36px] min-w-[36px] rounded-full flex items-center justify-center text-slate-400 hover:text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/30 transition-colors"
                        >
                          <Heart className={`w-4 h-4 ${isSaved ? 'fill-rose-500 text-rose-500' : ''}`} />
                        </button>
                      </div>

                      {useAssistantMatch && matchReasons.length > 0 && (
                        <div className="rounded-xl bg-slate-50/90 dark:bg-blue-950/25 border border-slate-100 dark:border-blue-900/40 px-3 py-2 text-[11px] leading-snug text-slate-600 dark:text-blue-200">
                          <span className="font-semibold text-[#2B6BF3] dark:text-blue-300">Good fit: </span>
                          {matchReasons.join(' · ')}
                        </div>
                      )}

                      <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed line-clamp-2">
                        {clinician.bio}
                      </p>

                      {/* Outlined Language & Specialization Tags */}
                      <div className="space-y-2">
                        <div className="flex flex-wrap gap-1.5">
                          {clinician.languages.map((lang) => (
                            <span
                              key={lang}
                              className="px-3 py-1 rounded-full border border-[#2B6BF3]/40 text-[#2B6BF3] dark:text-blue-300 text-[11px] font-medium"
                            >
                              {lang}
                            </span>
                          ))}
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          {clinician.specializations.slice(0, 3).map((spec) => (
                            <span
                              key={spec}
                              className="px-3 py-1 rounded-full border border-emerald-400/65 text-emerald-700 dark:text-emerald-300 text-[11px] font-medium"
                            >
                              {spec}
                            </span>
                          ))}
                        </div>
                      </div>
                    </div>

                    <div className="mt-auto pt-4 border-t border-slate-100 dark:border-slate-800 space-y-3">
                      <div className="flex items-end justify-between text-xs gap-2">
                        <div>
                          <span className="text-lg font-bold text-slate-900 dark:text-white font-mono-tabular">
                            ${price.finalPrice}
                          </span>
                          <span className="text-slate-500 dark:text-slate-400"> / session</span>
                          {clinician.offersSlidingScale && (
                            <span className="block text-[11px] text-emerald-600 dark:text-emerald-400 mt-0.5">
                              Sliding scale from ${clinician.slidingScaleMin}
                            </span>
                          )}
                        </div>

                        <div className="text-right">
                          <span className="font-semibold text-slate-700 dark:text-slate-200">
                            {clinician.availability.availableNow
                              ? `Ready (~${clinician.availability.expectedResponseMinutes}m)`
                              : 'By Appointment'}
                          </span>
                          <span className="block text-[11px] text-slate-400 mt-0.5">
                            {clinician.modes.join(' & ')}
                          </span>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => handleOpenProfile(clinician)}
                        className="w-full min-h-[44px] py-2.5 rounded-full bg-[#2B6BF3] hover:bg-blue-700 text-white text-sm font-semibold shadow-sm transition-colors"
                      >
                        View Profile &amp; Book
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </>
      )}

      {/* Detailed Clinician Profile & Live Booking Modal (Matching Screenshot 3) */}
      {activeClinician && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 backdrop-blur-sm p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="clinician-modal-name"
        >
          <div className="w-full max-w-4xl rounded-3xl bg-[#F8FAFC] dark:bg-slate-950 border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden max-h-[90vh] flex flex-col">
            <div className="px-6 py-4 bg-white dark:bg-slate-900 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
              <div className="flex items-center gap-2 text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                <BadgeCheck className="w-4 h-4" />
                Verified {activeClinician.category} · License {activeClinician.licenseNumber} ({activeClinician.licensingBody})
              </div>
              <button
                type="button"
                onClick={() => setActiveClinician(null)}
                aria-label="Close clinician profile"
                className="min-h-[36px] min-w-[36px] rounded-full flex items-center justify-center text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 overflow-y-auto grid grid-cols-1 lg:grid-cols-12 gap-6">
              {/* Left Profile Column matching Screenshot 3 */}
              <div className="lg:col-span-6 space-y-4">
                <div className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-6 text-center space-y-4 shadow-sm">
                  <div className="mx-auto w-28 h-28 rounded-full p-1 bg-white dark:bg-slate-800 shadow-md">
                    <img
                      src={activeClinician.photoUrl}
                      alt={`Portrait of ${activeClinician.name}`}
                      width={80}
                      height={80}
                      decoding="async"
                      referrerPolicy="no-referrer"
                      className="w-full h-full rounded-full object-cover"
                    />
                  </div>

                  <div>
                    <h2 id="clinician-modal-name" className="text-xl font-bold text-slate-900 dark:text-white">
                      {activeClinician.name}
                    </h2>
                    <p className="text-xs font-semibold text-[#2B6BF3] mt-1">
                      {activeClinician.credentials}
                    </p>
                  </div>

                  <div className="space-y-2 pt-1">
                    <p className="text-xs font-semibold text-slate-700 dark:text-slate-300">Languages Spoken:</p>
                    <div className="flex flex-wrap justify-center gap-2">
                      {activeClinician.languages.map((lang) => (
                        <span
                          key={lang}
                          className="px-3.5 py-1 rounded-full border border-[#2B6BF3] text-[#2B6BF3] dark:text-blue-300 text-xs font-medium"
                        >
                          {lang}
                        </span>
                      ))}
                    </div>
                  </div>

                  <div className="space-y-2 pt-1">
                    <p className="text-xs font-semibold text-slate-700 dark:text-slate-300">Specializations:</p>
                    <div className="flex flex-wrap justify-center gap-2">
                      {activeClinician.specializations.map((spec) => (
                        <span
                          key={spec}
                          className="px-3.5 py-1 rounded-full border border-emerald-400 text-emerald-700 dark:text-emerald-300 text-xs font-medium"
                        >
                          {spec}
                        </span>
                      ))}
                    </div>
                  </div>

                  <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed text-left pt-2 border-t border-slate-100 dark:border-slate-800">
                    {activeClinician.bio}
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 text-left bg-slate-50 dark:bg-slate-800/60 rounded-xl p-3">
                    <span className="font-semibold text-slate-700 dark:text-slate-200">Scope of practice: </span>
                    {activeClinician.scopeNote}
                  </p>
                </div>

                {/* Moderated Reviews */}
                <div className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-5 space-y-3">
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                    Verified Session Reviews
                  </h3>
                  {activeClinician.reviews.map((rev) => (
                    <div key={rev.id} className="text-xs space-y-1 border-b last:border-b-0 border-slate-100 dark:border-slate-800 pb-2.5 last:pb-0">
                      <div className="flex items-center justify-between text-slate-500">
                        <span className="font-semibold text-slate-800 dark:text-slate-200">{rev.authorAlias}</span>
                        <span className="inline-flex items-center gap-0.5 text-amber-500">
                          <Star className="w-3 h-3 fill-amber-400" /> {rev.rating}.0
                        </span>
                      </div>
                      <p className="text-slate-600 dark:text-slate-300">{rev.comment}</p>
                    </div>
                  ))}
                </div>
              </div>

              {/* Right Interactive Calendar & Sessions Completed Card matching Screenshot 3 */}
              <div className="lg:col-span-6 space-y-4">
                <div className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-5 shadow-sm space-y-4">
                  <div className="flex items-center justify-between">
                    <button
                      type="button"
                      aria-label="Previous 8 days"
                      onClick={() => setDateWindowStart((d) => shiftISODate(d, -7))}
                      className="w-7 h-7 rounded-full border border-slate-200 dark:border-slate-700 flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                    >
                      <ChevronLeft className="w-4 h-4" />
                    </button>
                    <span className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                      <CalendarIcon className="w-4 h-4 text-[#2B6BF3]" /> {getMonthLabelFromISO(selectedDate)}
                    </span>
                    <button
                      type="button"
                      aria-label="Next 8 days"
                      onClick={() => setDateWindowStart((d) => shiftISODate(d, 7))}
                      className="w-7 h-7 rounded-full border border-slate-200 dark:border-slate-700 flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                    >
                      <ChevronRight className="w-4 h-4" />
                    </button>
                  </div>

                  <div className="grid grid-cols-4 gap-2">
                    {dateWindow.map((d) => {
                      const active = selectedDate === d;
                      return (
                        <button
                          key={d}
                          type="button"
                          onClick={() => setSelectedDate(d)}
                          className={`py-2.5 px-1 rounded-xl text-[11px] font-bold font-mono-tabular transition-colors ${
                            active
                              ? 'bg-[#34D399] text-white shadow-sm'
                              : 'bg-slate-50 dark:bg-slate-800 text-[#2B6BF3] dark:text-blue-300 hover:bg-blue-50 dark:hover:bg-slate-700'
                          }`}
                        >
                          {formatFriendlyDate(d).replace(',', '')}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Select a Time */}
                <div className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-5 shadow-sm space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-bold text-slate-900 dark:text-white">Select a Time</span>
                    <div className="flex items-center gap-1.5">
                      {activeClinician.availability.sessionDurations.map((dur) => (
                        <button
                          key={dur}
                          type="button"
                          onClick={() => setDuration(dur)}
                          className={`px-2.5 py-1 rounded-lg text-xs font-semibold font-mono-tabular ${
                            duration === dur
                              ? 'bg-[#2B6BF3] text-white'
                              : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                          }`}
                        >
                          {dur}m
                        </button>
                      ))}
                    </div>
                  </div>

                  {openSlots.length === 0 ? (
                    <p className="text-xs text-slate-500 py-2">
                      No open slots left on {selectedDate} (day off or fully booked). Pick another date above.
                    </p>
                  ) : (
                    <div className="flex flex-wrap gap-2">
                      {openSlots.map((slot) => (
                        <button
                          key={slot}
                          type="button"
                          onClick={() => setSelectedTime(slot)}
                          className={`px-3.5 py-2 rounded-xl text-xs font-semibold font-mono-tabular border transition-colors ${
                            selectedTime === slot
                              ? 'border-[#2B6BF3] bg-blue-50 dark:bg-blue-950/50 text-[#2B6BF3] dark:text-blue-300'
                              : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                          }`}
                        >
                          {slot}
                        </button>
                      ))}
                    </div>
                  )}

                  {/* Mode & Pricing Transparency */}
                  <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-3">
                    <div className="flex items-center gap-2">
                      {activeClinician.modes.map((m) => (
                        <button
                          key={m}
                          type="button"
                          onClick={() => setBookingMode(m)}
                          className={`flex-1 py-2 px-3 rounded-xl text-xs font-semibold border flex items-center justify-center gap-1.5 ${
                            bookingMode === m
                              ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-900 border-transparent'
                              : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                          }`}
                        >
                          {m === 'online' ? <Video className="w-3.5 h-3.5" /> : <MapPin className="w-3.5 h-3.5" />}
                          {m === 'online' ? 'Online Video/Audio' : 'In-Person Clinic'}
                        </button>
                      ))}
                    </div>

                    {activeClinician.offersSlidingScale && (
                      <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={useSlidingScale}
                          onChange={(e) => setUseSlidingScale(e.target.checked)}
                          className="rounded text-[#2B6BF3]"
                        />
                        Apply sliding-scale accessible rate (${activeClinician.slidingScaleMin})
                      </label>
                    )}

                    <div>
                      <label htmlFor="booking-reason" className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                        Optional note for {activeClinician.name}
                      </label>
                      <input
                        id="booking-reason"
                        type="text"
                        placeholder="e.g., Preparing for exams, feeling overwhelmed..."
                        value={reasonSummary}
                        onChange={(e) => setReasonSummary(e.target.value)}
                        className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs text-slate-900 dark:text-white"
                      />
                    </div>
                  </div>
                </div>

                {/* Sessions Completed Card matching Screenshot 3 */}
                <div className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-5 shadow-sm flex items-center justify-between">
                  <div>
                    <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Sessions Completed</p>
                    <p className="text-3xl font-bold text-slate-900 dark:text-white font-mono-tabular mt-1">
                      {activeClinician.sessionsCompleted}
                    </p>
                  </div>
                  <div className="w-12 h-12 rounded-full bg-[#34D399]/20 text-[#10B981] flex items-center justify-center">
                    <CheckCircle2 className="w-7 h-7" />
                  </div>
                </div>

                {bookingError && (
                  <div className="rounded-2xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 p-3.5 text-xs text-rose-800 dark:text-rose-200 space-y-2">
                    <p>{bookingError}</p>
                    {guardianBlocked && (
                      <button
                        type="button"
                        onClick={() => {
                          setActiveClinician(null);
                          onOpenGuardianSetup();
                        }}
                        className="px-3 py-1.5 rounded-lg bg-amber-900 text-white text-[11px] font-semibold"
                      >
                        Go to Guardian Consent Setup
                      </button>
                    )}
                  </div>
                )}

                {bookingSuccess && (
                  <div className="rounded-2xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 p-3.5 text-xs text-emerald-800 dark:text-emerald-200">
                    {bookingSuccess}
                  </div>
                )}

                {(() => {
                  const localBreakdown = calculatePaymentBreakdown(
                    activeClinician,
                    patient.studentEligible,
                    useSlidingScale
                  );
                  const activeBase = lockedQuote?.baseFeeCents ?? localBreakdown.baseFeeCents;
                  const activeDiscount = lockedQuote?.discountCents ?? localBreakdown.discountCents;
                  const activePlatformFee = lockedQuote?.platformFeeCents ?? localBreakdown.platformFeeCents;
                  const activeClinicianPayout = lockedQuote?.clinicianPayoutCents ?? localBreakdown.clinicianPayoutCents;
                  const activeTotal = lockedQuote?.totalDueCents ?? localBreakdown.totalDueCents;
                  const activeTier = lockedQuote?.rateTier ?? localBreakdown.rateTier;
                  const expiresTime = lockedQuote
                    ? new Date(lockedQuote.expiresAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
                    : null;

                  return (
                    <div className="space-y-3">
                      <div className="rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700/80 p-4 space-y-2 text-xs">
                        <div className="flex items-center justify-between">
                          <span className="font-semibold text-slate-800 dark:text-slate-100 inline-flex items-center gap-1.5">
                            <Lock className="w-3.5 h-3.5 text-emerald-600" />
                            Escrow Checkout Summary
                          </span>
                          <button
                            type="button"
                            disabled={quoteLoading || !selectedTime}
                            onClick={() => setQuoteNonce((n) => n + 1)}
                            className="inline-flex items-center gap-1 text-[11px] font-medium text-[#2B6BF3] hover:underline disabled:opacity-50"
                          >
                            <RefreshCw className={`w-3 h-3 ${quoteLoading ? 'animate-spin' : ''}`} />
                            {lockedQuote ? `Locked till ${expiresTime}` : 'Refresh quote'}
                          </button>
                        </div>

                        <div className="space-y-1 pt-1 text-slate-600 dark:text-slate-300 font-mono-tabular">
                          <div className="flex justify-between">
                            <span>Standard consultation fee</span>
                            <span>{formatCents(activeBase)}</span>
                          </div>
                          {activeDiscount > 0 && (
                            <div className="flex justify-between text-emerald-700 dark:text-emerald-400">
                              <span>
                                {activeTier === 'sliding_scale'
                                  ? 'Sliding-scale community subsidy'
                                  : 'Student & youth discount'}
                              </span>
                              <span>−{formatCents(activeDiscount)}</span>
                            </div>
                          )}
                          <div className="flex justify-between">
                            <span>Platform fee ({activeTier === 'standard' ? '10%' : '0% waived'})</span>
                            <span>{formatCents(activePlatformFee)}</span>
                          </div>
                          <div className="flex justify-between text-[11px] text-slate-500 dark:text-slate-400">
                            <span>Clinician receives on completion</span>
                            <span>{formatCents(activeClinicianPayout)}</span>
                          </div>
                          <div className="flex justify-between font-bold text-slate-900 dark:text-white border-t border-slate-200 dark:border-slate-700 pt-2 mt-1 text-sm">
                            <span>Total held in escrow</span>
                            <span>{formatCents(activeTotal)}</span>
                          </div>
                        </div>

                        {quoteError && (
                          <p className="text-[11px] text-rose-600 dark:text-rose-400">{quoteError}</p>
                        )}
                        <p className="text-[11px] text-slate-500 dark:text-slate-400">
                          {quoteMode === 'stripe_configured'
                            ? 'Protected server-side pricing with duplicate-charge prevention.'
                            : 'Escrow preview ledger — no card details are collected here. Duplicate-charge protection and signed price quotes are active.'}
                        </p>
                      </div>

                      {!selectedTime && (
                        <p role="alert" className="text-xs text-amber-800 dark:text-amber-300 text-center">
                          Select an open date and time slot above to lock your price quote.
                        </p>
                      )}
                      <button
                        type="button"
                        disabled={!selectedTime || submitting || quoteLoading}
                        onClick={handleConfirmBooking}
                        className="w-full min-h-[48px] py-3 rounded-2xl bg-[#2B6BF3] hover:bg-blue-700 disabled:opacity-50 text-white text-sm font-semibold shadow-sm transition-colors"
                      >
                        {submitting
                          ? 'Securing Escrow Booking...'
                          : `Reserve Session — Hold ${formatCents(activeTotal)}`}
                      </button>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 text-center">
                        {localBreakdown.refundPolicy}
                      </p>
                    </div>
                  );
                })()}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
