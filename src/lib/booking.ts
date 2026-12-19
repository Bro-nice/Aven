import type { Appointment, Clinician } from './types.ts';

function timeToMinutes(hhmm: string): number {
  if (typeof hhmm !== 'string' || !/^\d{2}:\d{2}$/.test(hhmm)) return -1;
  const [hStr, mStr] = hhmm.split(':');
  const h = Number(hStr);
  const m = Number(mStr);
  if (!Number.isInteger(h) || !Number.isInteger(m) || h < 0 || h > 23 || m < 0 || m > 59) return -1;
  return h * 60 + m;
}

export function hasSlotConflict(
  appointments: Appointment[],
  clinicianId: string,
  dateISO: string,
  startTime: string,
  durationMinutes: number,
  excludeAppointmentId?: string
): boolean {
  const reqStart = timeToMinutes(startTime);
  if (reqStart < 0 || !Number.isFinite(durationMinutes) || durationMinutes <= 0) return true;
  const reqEnd = reqStart + durationMinutes;

  return appointments.some((appt) => {
    if (appt.id === excludeAppointmentId) return false;
    if (appt.clinicianId !== clinicianId) return false;
    if (appt.dateISO !== dateISO) return false;
    if (appt.status === 'cancelled') return false;

    const existingStart = timeToMinutes(appt.startTime);
    const existingEnd = existingStart + appt.durationMinutes;
    return reqStart < existingEnd && existingStart < reqEnd;
  });
}

export function isSlotAvailableForClinician(
  clinician: Clinician,
  appointments: Appointment[],
  dateISO: string,
  startTime: string,
  durationMinutes: number,
  excludeAppointmentId?: string
): { available: boolean; reason?: string } {
  if (clinician.verificationStatus !== 'verified') {
    return { available: false, reason: 'Clinician credential verification is pending.' };
  }

  if (!Number.isInteger(durationMinutes) || durationMinutes < 15 || durationMinutes > 180) {
    return { available: false, reason: 'Invalid session duration.' };
  }

  const parsedDate = new Date(`${dateISO}T12:00:00Z`);
  if (Number.isNaN(parsedDate.getTime())) {
    return { available: false, reason: 'Invalid date format.' };
  }

  if (clinician.availability.blockedDates.includes(dateISO)) {
    return { available: false, reason: 'Clinician is on scheduled time off on this date.' };
  }

  const dayOfWeek = parsedDate.getUTCDay();
  if (!clinician.availability.workingDays.includes(dayOfWeek)) {
    return { available: false, reason: 'Clinician does not hold sessions on this day.' };
  }

  const startMins = timeToMinutes(startTime);
  if (startMins < 0) {
    return { available: false, reason: 'Invalid start time format.' };
  }
  const endMins = startMins + durationMinutes;
  const workStart = clinician.availability.startHour * 60;
  const workEnd = clinician.availability.endHour * 60;

  if (startMins < workStart || endMins > workEnd) {
    return { available: false, reason: 'Outside clinician working hours.' };
  }

  if (
    clinician.availability.breakStartHour !== undefined &&
    clinician.availability.breakEndHour !== undefined
  ) {
    const breakStart = clinician.availability.breakStartHour * 60;
    const breakEnd = clinician.availability.breakEndHour * 60;
    if (startMins < breakEnd && breakStart < endMins) {
      return { available: false, reason: 'Overlaps with clinician scheduled break.' };
    }
  }

  if (hasSlotConflict(appointments, clinician.id, dateISO, startTime, durationMinutes, excludeAppointmentId)) {
    return { available: false, reason: 'This time slot is already booked.' };
  }

  return { available: true };
}

export function getAvailableSlotsForDate(
  clinician: Clinician,
  appointments: Appointment[],
  dateISO: string,
  durationMinutes = 50
): string[] {
  const slots: string[] = [];
  for (let h = clinician.availability.startHour; h < clinician.availability.endHour; h++) {
    const hh = String(h).padStart(2, '0');
    const candidate = `${hh}:00`;
    const check = isSlotAvailableForClinician(clinician, appointments, dateISO, candidate, durationMinutes);
    if (check.available) {
      slots.push(candidate);
    }
  }
  return slots;
}

export interface PriceBreakdown {
  baseFee: number;
  discountAmount: number;
  finalPrice: number;
  label: string;
  refundPolicy: string;
}

export function calculateSessionPrice(
  clinician: Clinician,
  studentDiscountEligible: boolean,
  useSlidingScale: boolean
): PriceBreakdown {
  const refundPolicy =
    'Free cancellation or rescheduling up to 12 hours before your session. Full refund if the clinician cancels.';

  if (useSlidingScale && clinician.offersSlidingScale && clinician.slidingScaleMin) {
    return {
      baseFee: clinician.priceStandard,
      discountAmount: clinician.priceStandard - clinician.slidingScaleMin,
      finalPrice: clinician.slidingScaleMin,
      label: 'Sliding-scale accessible rate',
      refundPolicy,
    };
  }

  if (studentDiscountEligible && clinician.priceStudent < clinician.priceStandard) {
    return {
      baseFee: clinician.priceStandard,
      discountAmount: clinician.priceStandard - clinician.priceStudent,
      finalPrice: clinician.priceStudent,
      label: 'Student & youth accessible rate',
      refundPolicy,
    };
  }

  return {
    baseFee: clinician.priceStandard,
    discountAmount: 0,
    finalPrice: clinician.priceStandard,
    label: 'Standard transparent consultation rate',
    refundPolicy,
  };
}
