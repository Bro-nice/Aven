import type {
  Appointment,
  AppointmentStatus,
  Clinician,
  PaymentLedgerStatus,
  PaymentRateTier,
  PaymentTransaction,
  UserRole,
} from './types.ts';

export const PLATFORM_FEE_BPS_STANDARD = 1000; // 10.00% on standard rate; 0% on student & sliding-scale
export const FREE_CANCEL_HOURS = 12;
export const LATE_CANCEL_REFUND_BPS = 5000; // 50% refund on patient cancel <12h before session
export const QUOTE_TTL_MS = 15 * 60 * 1000; // 15-minute locked quote window

export const PAYMENT_STATUS_TRANSITIONS: Record<
  PaymentLedgerStatus,
  ReadonlySet<PaymentLedgerStatus>
> = {
  held_in_escrow: new Set([
    'captured_to_clinician',
    'partially_refunded',
    'refunded',
    'disputed',
  ]),
  sliding_scale_subsidized: new Set([
    'captured_to_clinician',
    'partially_refunded',
    'refunded',
    'disputed',
  ]),
  captured_to_clinician: new Set(['partially_refunded', 'refunded', 'disputed']),
  partially_refunded: new Set(['refunded', 'disputed']),
  disputed: new Set(['captured_to_clinician', 'partially_refunded', 'refunded']),
  refunded: new Set([]),
};

export function canTransitionPaymentStatus(
  from: PaymentLedgerStatus,
  to: PaymentLedgerStatus
): boolean {
  return PAYMENT_STATUS_TRANSITIONS[from]?.has(to) ?? false;
}

export function dollarsToCents(amountDollars: number): number {
  if (!Number.isFinite(amountDollars) || amountDollars < 0) return 0;
  return Math.round(amountDollars * 100);
}

export function formatCents(cents: number, currency = 'USD'): string {
  const safeCents = Number.isFinite(cents) ? cents : 0;
  const amount = safeCents / 100;
  try {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency,
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(amount);
  } catch {
    return `$${amount.toFixed(2)}`;
  }
}

export function isValidIdempotencyKey(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  const trimmed = value.trim();
  if (trimmed.length < 16 || trimmed.length > 128) return false;
  return /^[A-Za-z0-9._:-]+$/.test(trimmed);
}

export interface PaymentBreakdownCents {
  rateTier: PaymentRateTier;
  baseFeeCents: number;
  discountCents: number;
  subsidyCents: number;
  platformFeeCents: number;
  clinicianPayoutCents: number;
  totalDueCents: number;
  label: string;
  refundPolicy: string;
}

export function calculatePaymentBreakdown(
  clinician: Pick<
    Clinician,
    'priceStandard' | 'priceStudent' | 'offersSlidingScale' | 'slidingScaleMin'
  >,
  studentDiscountEligible: boolean,
  useSlidingScale: boolean
): PaymentBreakdownCents {
  const refundPolicy =
    'Free 100% refund up to 12 hours before session start (or anytime if the clinician cancels or booking is pending). Late cancellations (<12h) receive a 50% refund.';

  const baseFeeCents = dollarsToCents(clinician.priceStandard);

  if (
    useSlidingScale &&
    clinician.offersSlidingScale &&
    clinician.slidingScaleMin !== undefined &&
    clinician.slidingScaleMin < clinician.priceStandard
  ) {
    const totalDueCents = dollarsToCents(clinician.slidingScaleMin);
    const subsidyCents = Math.max(0, baseFeeCents - totalDueCents);
    // Zero platform fee on sliding-scale care so 100% reaches clinician
    return {
      rateTier: 'sliding_scale',
      baseFeeCents,
      discountCents: subsidyCents,
      subsidyCents,
      platformFeeCents: 0,
      clinicianPayoutCents: totalDueCents,
      totalDueCents,
      label: 'Sliding-scale accessible rate',
      refundPolicy,
    };
  }

  if (studentDiscountEligible && clinician.priceStudent < clinician.priceStandard) {
    const totalDueCents = dollarsToCents(clinician.priceStudent);
    const discountCents = Math.max(0, baseFeeCents - totalDueCents);
    // Zero platform fee on verified student/youth rate
    return {
      rateTier: 'student',
      baseFeeCents,
      discountCents,
      subsidyCents: 0,
      platformFeeCents: 0,
      clinicianPayoutCents: totalDueCents,
      totalDueCents,
      label: 'Student & youth accessible rate',
      refundPolicy,
    };
  }

  const platformFeeCents = Math.round((baseFeeCents * PLATFORM_FEE_BPS_STANDARD) / 10000);
  const clinicianPayoutCents = Math.max(0, baseFeeCents - platformFeeCents);
  return {
    rateTier: 'standard',
    baseFeeCents,
    discountCents: 0,
    subsidyCents: 0,
    platformFeeCents,
    clinicianPayoutCents,
    totalDueCents: baseFeeCents,
    label: 'Standard transparent consultation rate',
    refundPolicy,
  };
}

export interface RefundDecision {
  allowed: boolean;
  refundPercent: number;
  refundCents: number;
  retainedFeeCents: number;
  subsidyReturnedCents: number;
  nextPaymentStatus: PaymentLedgerStatus;
  reason: string;
}

export function evaluateRefundPolicy(params: {
  appointmentDateISO: string;
  appointmentStartTime: string;
  appointmentStatus: AppointmentStatus;
  actorRole: UserRole;
  grossPaidCents: number;
  subsidyCents?: number;
  nowMs?: number;
}): RefundDecision {
  const grossPaidCents = Math.max(0, Math.round(params.grossPaidCents));
  const subsidyCents = Math.max(0, Math.round(params.subsidyCents || 0));

  if (params.appointmentStatus === 'cancelled' || params.appointmentStatus === 'completed') {
    return {
      allowed: false,
      refundPercent: 0,
      refundCents: 0,
      retainedFeeCents: grossPaidCents,
      subsidyReturnedCents: 0,
      nextPaymentStatus: 'refunded',
      reason: `Cannot issue automatic cancellation refund for a ${params.appointmentStatus} session.`,
    };
  }

  if (params.actorRole === 'clinician' || params.actorRole === 'admin') {
    return {
      allowed: true,
      refundPercent: 100,
      refundCents: grossPaidCents,
      retainedFeeCents: 0,
      subsidyReturnedCents: subsidyCents,
      nextPaymentStatus: 'refunded',
      reason:
        params.actorRole === 'clinician'
          ? 'Clinician cancelled session — 100% full refund issued.'
          : 'Operations approved full cancellation refund (100%).',
    };
  }

  if (params.appointmentStatus === 'pending') {
    return {
      allowed: true,
      refundPercent: 100,
      refundCents: grossPaidCents,
      retainedFeeCents: 0,
      subsidyReturnedCents: subsidyCents,
      nextPaymentStatus: 'refunded',
      reason: 'Cancelled before clinician confirmation — 100% full refund issued.',
    };
  }

  const nowMs = params.nowMs ?? Date.now();
  const sessionMs = Date.parse(`${params.appointmentDateISO}T${params.appointmentStartTime}:00Z`);
  if (Number.isNaN(sessionMs)) {
    return {
      allowed: true,
      refundPercent: 100,
      refundCents: grossPaidCents,
      retainedFeeCents: 0,
      subsidyReturnedCents: subsidyCents,
      nextPaymentStatus: 'refunded',
      reason: 'Standard full refund issued.',
    };
  }

  const hoursUntil = (sessionMs - nowMs) / (60 * 60 * 1000);
  if (hoursUntil >= FREE_CANCEL_HOURS) {
    return {
      allowed: true,
      refundPercent: 100,
      refundCents: grossPaidCents,
      retainedFeeCents: 0,
      subsidyReturnedCents: subsidyCents,
      nextPaymentStatus: 'refunded',
      reason: `Cancelled ${Math.floor(hoursUntil)}h in advance (≥12h policy) — 100% full refund issued.`,
    };
  }

  const refundCents = Math.floor((grossPaidCents * LATE_CANCEL_REFUND_BPS) / 10000);
  const retainedFeeCents = Math.max(0, grossPaidCents - refundCents);
  return {
    allowed: true,
    refundPercent: 50,
    refundCents,
    retainedFeeCents,
    subsidyReturnedCents: subsidyCents,
    nextPaymentStatus: refundCents === grossPaidCents ? 'refunded' : 'partially_refunded',
    reason: `Late cancellation (<12h notice) — 50% refund (${formatCents(refundCents)}) issued; ${formatCents(retainedFeeCents)} retained to protect clinician time.`,
  };
}

export function mapLedgerToAppointmentPaymentStatus(
  ledgerStatus: PaymentLedgerStatus
): Appointment['paymentStatus'] {
  switch (ledgerStatus) {
    case 'captured_to_clinician':
      return 'captured_to_clinician';
    case 'partially_refunded':
      return 'partially_refunded';
    case 'refunded':
      return 'refunded';
    case 'sliding_scale_subsidized':
      return 'sliding_scale_subsidized';
    default:
      return 'paid_escrow';
  }
}

export function getPaymentStatusLabel(status: PaymentLedgerStatus): string {
  switch (status) {
    case 'held_in_escrow':
      return 'Held in Escrow';
    case 'captured_to_clinician':
      return 'Released to Clinician';
    case 'partially_refunded':
      return 'Partially Refunded';
    case 'refunded':
      return 'Refunded';
    case 'sliding_scale_subsidized':
      return 'Sliding Scale (Subsidized)';
    case 'disputed':
      return 'Under Review';
  }
}

export interface PayoutSummary {
  escrowHeldCents: number;
  releasedCents: number;
  refundedCents: number;
  platformFeesCents: number;
  netPayoutCents: number;
  grossCollectedCents: number;
  transactionCount: number;
}

export function summarizeClinicianPayouts(transactions: PaymentTransaction[]): PayoutSummary {
  let escrowHeldCents = 0;
  let releasedCents = 0;
  let refundedCents = 0;
  let platformFeesCents = 0;
  let grossCollectedCents = 0;

  for (const tx of transactions) {
    grossCollectedCents += tx.grossPaidCents;
    refundedCents += tx.refundedCents;

    if (tx.status === 'refunded') {
      continue;
    }

    const retainedRatio =
      tx.grossPaidCents > 0 ? Math.max(0, tx.netRetainedCents) / tx.grossPaidCents : 0;
    const effectiveFee = Math.round(tx.platformFeeCents * retainedRatio);
    const effectivePayout = Math.max(0, tx.netRetainedCents - effectiveFee);
    platformFeesCents += effectiveFee;

    if (tx.status === 'captured_to_clinician') {
      releasedCents += effectivePayout;
    } else if (
      tx.status === 'held_in_escrow' ||
      tx.status === 'sliding_scale_subsidized' ||
      tx.status === 'partially_refunded' ||
      tx.status === 'disputed'
    ) {
      escrowHeldCents += effectivePayout;
    }
  }

  return {
    escrowHeldCents,
    releasedCents,
    refundedCents,
    platformFeesCents,
    netPayoutCents: escrowHeldCents + releasedCents,
    grossCollectedCents,
    transactionCount: transactions.length,
  };
}
