export type UserRole = 'patient' | 'clinician' | 'admin';

export type AgeGroup = '13-15' | '16-17' | '18-24' | '25+';

export type ProfessionalCategory =
  | 'Clinical Psychologist'
  | 'Counseling Psychologist'
  | 'Psychiatrist'
  | 'Psychotherapist'
  | 'Licensed Counselor';

export type ConsultationMode = 'online' | 'in-person';

export type AppointmentStatus =
  | 'pending'
  | 'confirmed'
  | 'in_session'
  | 'completed'
  | 'cancelled'
  | 'rescheduled';

export interface ClinicLocation {
  id: string;
  name: string;
  neighborhood: string;
  address: string;
  city: string;
  hours: string;
  transitNote: string;
  accessibilityFeatures: string[];
  mapX: number; // 0..100 percentage on interactive district map
  mapY: number; // 0..100 percentage on interactive district map
  phone: string;
}

export interface ModeratedReview {
  id: string;
  authorAlias: string;
  verifiedSession: boolean;
  date: string;
  rating: number;
  comment: string;
}

export interface ClinicianAvailability {
  availableNow: boolean;
  expectedResponseMinutes: number;
  workingDays: number[]; // 0=Sun..6=Sat
  startHour: number; // 24h e.g. 9
  endHour: number; // 24h e.g. 18
  breakStartHour?: number;
  breakEndHour?: number;
  blockedDates: string[]; // YYYY-MM-DD
  sessionDurations: number[]; // e.g. [30, 50]
}

export interface Clinician {
  id: string;
  name: string;
  credentials: string;
  category: ProfessionalCategory;
  scopeNote: string;
  licenseNumber: string;
  licensingBody: string;
  verificationStatus: 'verified' | 'pending';
  photoUrl: string;
  gender: 'Female' | 'Male' | 'Non-binary';
  experienceYears: number;
  languages: string[];
  specializations: string[];
  ageGroupsServed: AgeGroup[];
  approaches: string[];
  modes: ConsultationMode[];
  clinicId?: string;
  city: string;
  priceStandard: number;
  priceStudent: number;
  offersSlidingScale: boolean;
  slidingScaleMin?: number;
  sessionsCompleted: number;
  bio: string;
  availability: ClinicianAvailability;
  reviews: ModeratedReview[];
}

export interface PatientProfile {
  id: string;
  displayName: string;
  preferredPronouns?: string;
  ageGroup: AgeGroup;
  country: string;
  city: string;
  preferredLanguage: string;
  preferredMode: ConsultationMode | 'either';
  concerns: string[];
  accessibilityNeeds: string[];
  studentEligible: boolean;
  discreetNotifications: boolean;
  guardianConsentStatus: 'not_required' | 'pending' | 'verified';
  guardianEmail?: string;
  privacyAcknowledgedAt?: string;
  onboardingCompleted: boolean;
}

export interface Appointment {
  id: string;
  patientId: string;
  patientName: string;
  clinicianId: string;
  clinicianName: string;
  clinicianPhotoUrl: string;
  clinicianCategory: ProfessionalCategory;
  dateISO: string; // YYYY-MM-DD
  startTime: string; // HH:mm 24h
  durationMinutes: number;
  timezone: string;
  mode: ConsultationMode;
  clinicName?: string;
  type: 'urgent_support' | 'scheduled' | 'follow_up';
  status: AppointmentStatus;
  reasonSummary: string;
  pricePaid: number;
  studentDiscountApplied: boolean;
  paymentStatus: 'paid_escrow' | 'partially_refunded' | 'refunded' | 'sliding_scale_subsidized' | 'captured_to_clinician';
  paymentTransactionId?: string;
  refundPolicyNote: string;
  receiptId: string;
  colorTone: 'blue' | 'mint' | 'lavender' | 'rose' | 'amber';
  createdAt: string;
  updatedAt: string;
}

export type PaymentRateTier = 'standard' | 'student' | 'sliding_scale';

export type PaymentLedgerStatus =
  | 'held_in_escrow'
  | 'captured_to_clinician'
  | 'partially_refunded'
  | 'refunded'
  | 'sliding_scale_subsidized'
  | 'disputed';

export interface PaymentLedgerEvent {
  id: string;
  timestamp: string;
  type:
    | 'quoted'
    | 'authorized'
    | 'escrow_held'
    | 'payout_released'
    | 'partial_refund'
    | 'full_refund'
    | 'dispute_opened'
    | 'webhook_received';
  amountCents: number;
  actorRole: UserRole | 'system';
  note: string;
}

export interface PaymentTransaction {
  id: string;
  receiptId: string;
  appointmentId: string;
  patientId: string;
  clinicianId: string;
  clinicianName: string;
  currency: 'USD';
  rateTier: PaymentRateTier;
  baseFeeCents: number;
  discountCents: number;
  subsidyCents: number;
  platformFeeCents: number;
  clinicianPayoutCents: number;
  grossPaidCents: number;
  refundedCents: number;
  netRetainedCents: number;
  status: PaymentLedgerStatus;
  provider: 'aven_escrow_sandbox' | 'stripe';
  idempotencyKey?: string;
  quoteId?: string;
  integrityDigest: string;
  refundPolicySummary: string;
  refundReason?: string;
  events: PaymentLedgerEvent[];
  createdAt: string;
  updatedAt: string;
}

export interface PaymentQuote {
  quoteId: string;
  clinicianId: string;
  dateISO: string;
  startTime: string;
  durationMinutes: number;
  mode: ConsultationMode;
  rateTier: PaymentRateTier;
  currency: 'USD';
  baseFeeCents: number;
  discountCents: number;
  subsidyCents: number;
  platformFeeCents: number;
  clinicianPayoutCents: number;
  totalDueCents: number;
  refundPolicy: string;
  expiresAt: number;
  signature: string;
}

export interface JournalEntry {
  id: string;
  patientId: string;
  dateISO: string;
  moodLabel: 'Happy' | 'Grateful' | 'Calm' | 'Anxious' | 'Tired' | 'Overwhelmed' | 'Reflective';
  moodEmoji: string;
  moodScoreVisual: number; // 1..5 personal reflection scale
  promptUsed: string;
  content: string;
  sharedWithClinician: boolean;
  createdAt: string;
}

export interface CarePlanItem {
  id: string;
  title: string;
  category: 'goal' | 'exercise' | 'resource' | 'follow_up' | 'referral';
  description: string;
  frequency: string;
  completed: boolean;
  assignedByClinicianName: string;
  updatedAt: string;
}

export interface CarePlan {
  id: string;
  patientId: string;
  clinicianId: string;
  clinicianName: string;
  focusSummary: string;
  nextReviewDate: string;
  items: CarePlanItem[];
}

export interface LessonStep {
  stepNumber: number;
  heading: string;
  body: string;
  reflectionPrompt?: string;
  breathingSeconds?: number;
}

export interface WellbeingModule {
  id: string;
  title: string;
  category:
    | 'Social Media & Digital Pressure'
    | 'Self-Esteem & Personal Identity'
    | 'Academic & Career Pressure'
    | 'Emotional Wellbeing';
  lessonCount: number;
  durationMinutes: number;
  palette: 'coral' | 'violet' | 'teal' | 'amber' | 'sky' | 'rose';
  subtitle: string;
  disclaimer: string;
  steps: LessonStep[];
}

export interface AuditLogEntry {
  id: string;
  timestamp: string;
  actorRole: UserRole;
  actorId: string;
  action: string;
  resourceType: 'clinical_record' | 'appointment' | 'journal' | 'care_plan' | 'auth' | 'payment';
  resourceId: string;
  allowed: boolean;
  reason: string;
}

export interface PlatformNotification {
  id: string;
  userId: string;
  createdAt: string;
  read: boolean;
  category: 'appointment' | 'care_plan' | 'safety' | 'billing';
  fullTitle: string;
  fullBody: string;
  discreetTitle: string;
  discreetBody: string;
}

export interface CrisisHelpline {
  country: string;
  code: string;
  emergencyNumber: string;
  crisisLineName: string;
  crisisNumber: string;
  textOrChat: string;
  hours: string;
  verifiedUrl: string;
}
