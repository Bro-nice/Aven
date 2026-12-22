import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import test from 'node:test';
import {
  calculatePaymentBreakdown,
  canTransitionPaymentStatus,
  evaluateRefundPolicy,
  formatCents,
  isValidIdempotencyKey,
  summarizeClinicianPayouts,
} from './payments.ts';
import {
  computeReceiptIntegrityDigest,
  hashRequestFingerprint,
  signPaymentQuote,
  verifyPaymentQuote,
  verifyPaymentWebhookSignature,
  verifyReceiptIntegrityDigest,
} from './paymentCrypto.ts';
import type { PaymentQuote, PaymentTransaction } from './types.ts';

const TEST_SIGNING_SECRET = 'test-signing-secret-do-not-use-in-prod-0123456789';
const TEST_WEBHOOK_SECRET = 'test-webhook-secret-do-not-use-in-prod-9876543210';

test('calculatePaymentBreakdown uses integer cents and waives platform fee for student/sliding-scale rates', () => {
  const clinician = {
    priceStandard: 100,
    priceStudent: 55,
    offersSlidingScale: true,
    slidingScaleMin: 30,
  };

  const standard = calculatePaymentBreakdown(clinician, false, false);
  assert.equal(standard.rateTier, 'standard');
  assert.equal(standard.baseFeeCents, 10000);
  assert.equal(standard.discountCents, 0);
  assert.equal(standard.platformFeeCents, 1000);
  assert.equal(standard.clinicianPayoutCents, 9000);
  assert.equal(standard.totalDueCents, 10000);

  const student = calculatePaymentBreakdown(clinician, true, false);
  assert.equal(student.rateTier, 'student');
  assert.equal(student.baseFeeCents, 10000);
  assert.equal(student.discountCents, 4500);
  assert.equal(student.platformFeeCents, 0);
  assert.equal(student.clinicianPayoutCents, 5500);
  assert.equal(student.totalDueCents, 5500);

  const sliding = calculatePaymentBreakdown(clinician, true, true);
  assert.equal(sliding.rateTier, 'sliding_scale');
  assert.equal(sliding.subsidyCents, 7000);
  assert.equal(sliding.platformFeeCents, 0);
  assert.equal(sliding.totalDueCents, 3000);
  assert.equal(formatCents(sliding.totalDueCents), '$30.00');
});

test('payment state machine prevents invalid backward or post-refund transitions', () => {
  assert.equal(canTransitionPaymentStatus('held_in_escrow', 'captured_to_clinician'), true);
  assert.equal(canTransitionPaymentStatus('held_in_escrow', 'partially_refunded'), true);
  assert.equal(canTransitionPaymentStatus('held_in_escrow', 'refunded'), true);
  assert.equal(canTransitionPaymentStatus('partially_refunded', 'refunded'), true);
  assert.equal(canTransitionPaymentStatus('refunded', 'captured_to_clinician'), false);
  assert.equal(canTransitionPaymentStatus('refunded', 'held_in_escrow'), false);
  assert.equal(canTransitionPaymentStatus('captured_to_clinician', 'held_in_escrow'), false);
});

test('evaluateRefundPolicy enforces 12-hour window, pending free cancel, and clinician full refund', () => {
  const nowMs = Date.parse('2026-12-20T10:00:00Z');

  // Pending booking -> 100% refund even close to start
  const pending = evaluateRefundPolicy({
    appointmentDateISO: '2026-12-20',
    appointmentStartTime: '12:00',
    appointmentStatus: 'pending',
    actorRole: 'patient',
    grossPaidCents: 5000,
    nowMs,
  });
  assert.equal(pending.allowed, true);
  assert.equal(pending.refundPercent, 100);
  assert.equal(pending.refundCents, 5000);
  assert.equal(pending.nextPaymentStatus, 'refunded');

  // Patient cancel >=12h before -> 100% refund
  const early = evaluateRefundPolicy({
    appointmentDateISO: '2026-12-21',
    appointmentStartTime: '10:00',
    appointmentStatus: 'confirmed',
    actorRole: 'patient',
    grossPaidCents: 8000,
    nowMs,
  });
  assert.equal(early.refundPercent, 100);
  assert.equal(early.refundCents, 8000);
  assert.equal(early.retainedFeeCents, 0);

  // Patient cancel <12h before -> 50% refund
  const late = evaluateRefundPolicy({
    appointmentDateISO: '2026-12-20',
    appointmentStartTime: '16:00',
    appointmentStatus: 'confirmed',
    actorRole: 'patient',
    grossPaidCents: 8001,
    subsidyCents: 2000,
    nowMs,
  });
  assert.equal(late.refundPercent, 50);
  assert.equal(late.refundCents, 4000);
  assert.equal(late.retainedFeeCents, 4001);
  assert.equal(late.subsidyReturnedCents, 2000);
  assert.equal(late.nextPaymentStatus, 'partially_refunded');

  // Clinician cancel <12h -> 100% refund
  const clinCancel = evaluateRefundPolicy({
    appointmentDateISO: '2026-12-20',
    appointmentStartTime: '11:00',
    appointmentStatus: 'confirmed',
    actorRole: 'clinician',
    grossPaidCents: 8000,
    nowMs,
  });
  assert.equal(clinCancel.refundPercent, 100);
  assert.equal(clinCancel.refundCents, 8000);

  // Completed session -> blocked
  const completed = evaluateRefundPolicy({
    appointmentDateISO: '2026-12-19',
    appointmentStartTime: '10:00',
    appointmentStatus: 'completed',
    actorRole: 'patient',
    grossPaidCents: 8000,
    nowMs,
  });
  assert.equal(completed.allowed, false);
});

test('HMAC quote signing rejects tampered prices and expired quotes', () => {
  const nowMs = 1_800_000_000_000;
  const unsigned: Omit<PaymentQuote, 'signature'> = {
    quoteId: 'qt_abc123',
    clinicianId: 'clin_maya_lin',
    dateISO: '2026-12-25',
    startTime: '10:00',
    durationMinutes: 50,
    mode: 'online',
    rateTier: 'student',
    currency: 'USD',
    baseFeeCents: 8500,
    discountCents: 4000,
    subsidyCents: 0,
    platformFeeCents: 0,
    clinicianPayoutCents: 4500,
    totalDueCents: 4500,
    refundPolicy: '12h free cancel',
    expiresAt: nowMs + 60_000,
  };
  const signature = signPaymentQuote(unsigned, TEST_SIGNING_SECRET);
  const validQuote: PaymentQuote = { ...unsigned, signature };

  assert.equal(verifyPaymentQuote(validQuote, TEST_SIGNING_SECRET, nowMs).valid, true);
  assert.equal(
    verifyPaymentQuote({ ...validQuote, totalDueCents: 100 }, TEST_SIGNING_SECRET, nowMs).valid,
    false
  );
  assert.equal(
    verifyPaymentQuote(validQuote, TEST_SIGNING_SECRET, nowMs + 120_000).valid,
    false
  );
  assert.equal(
    verifyPaymentQuote(validQuote, 'wrong-secret', nowMs).valid,
    false
  );
});

test('receipt integrity digest detects any amount or status tampering', () => {
  const base: PaymentTransaction = {
    id: 'pay_1',
    receiptId: 'RCP-2026-100001',
    appointmentId: 'appt_1',
    patientId: 'patient_chloe',
    clinicianId: 'clin_maya_lin',
    clinicianName: 'Dr. Maya Lin',
    currency: 'USD',
    rateTier: 'student',
    baseFeeCents: 8500,
    discountCents: 4000,
    subsidyCents: 0,
    platformFeeCents: 0,
    clinicianPayoutCents: 4500,
    grossPaidCents: 4500,
    refundedCents: 0,
    netRetainedCents: 4500,
    status: 'held_in_escrow',
    provider: 'aven_escrow_sandbox',
    integrityDigest: '',
    refundPolicySummary: '12h policy',
    events: [],
    createdAt: '2026-12-19T00:00:00Z',
    updatedAt: '2026-12-19T00:00:00Z',
  };
  base.integrityDigest = computeReceiptIntegrityDigest(base, TEST_SIGNING_SECRET);

  assert.equal(verifyReceiptIntegrityDigest(base, TEST_SIGNING_SECRET), true);
  assert.equal(
    verifyReceiptIntegrityDigest({ ...base, grossPaidCents: 100 }, TEST_SIGNING_SECRET),
    false
  );
  assert.equal(
    verifyReceiptIntegrityDigest({ ...base, status: 'refunded' }, TEST_SIGNING_SECRET),
    false
  );
});

test('webhook signature verification validates HMAC and blocks replay attacks', () => {
  const rawBody = JSON.stringify({ id: 'evt_1', type: 'payment.captured', paymentId: 'pay_1' });
  const nowSec = 1_800_000_000;
  const sig = crypto
    .createHmac('sha256', TEST_WEBHOOK_SECRET)
    .update(`${nowSec}.${rawBody}`)
    .digest('hex');

  assert.equal(
    verifyPaymentWebhookSignature({
      rawBody,
      signatureHeader: `t=${nowSec},v1=${sig}`,
      secret: TEST_WEBHOOK_SECRET,
      nowSeconds: nowSec + 10,
    }).valid,
    true
  );

  // Tampered body
  assert.equal(
    verifyPaymentWebhookSignature({
      rawBody: rawBody.replace('pay_1', 'pay_evil'),
      signatureHeader: `t=${nowSec},v1=${sig}`,
      secret: TEST_WEBHOOK_SECRET,
      nowSeconds: nowSec + 10,
    }).valid,
    false
  );

  // Stale timestamp (>5 min)
  assert.equal(
    verifyPaymentWebhookSignature({
      rawBody,
      signatureHeader: `t=${nowSec},v1=${sig}`,
      secret: TEST_WEBHOOK_SECRET,
      nowSeconds: nowSec + 600,
    }).valid,
    false
  );
});

test('idempotency validation, fingerprints, and payout summaries work accurately', () => {
  assert.equal(isValidIdempotencyKey('short'), false);
  assert.equal(isValidIdempotencyKey('bad spaces key 1234567890'), false);
  assert.equal(isValidIdempotencyKey('bk_01234567-89ab-cdef-0123-456789abcdef'), true);

  const fp1 = hashRequestFingerprint({ a: 1, b: 'x' });
  const fp2 = hashRequestFingerprint({ b: 'x', a: 1 });
  const fp3 = hashRequestFingerprint({ a: 2, b: 'x' });
  assert.equal(fp1, fp2);
  assert.notEqual(fp1, fp3);

  const txs: PaymentTransaction[] = [
    {
      id: 'pay_a',
      receiptId: 'R1',
      appointmentId: 'a1',
      patientId: 'p1',
      clinicianId: 'c1',
      clinicianName: 'C1',
      currency: 'USD',
      rateTier: 'standard',
      baseFeeCents: 10000,
      discountCents: 0,
      subsidyCents: 0,
      platformFeeCents: 1000,
      clinicianPayoutCents: 9000,
      grossPaidCents: 10000,
      refundedCents: 0,
      netRetainedCents: 10000,
      status: 'captured_to_clinician',
      provider: 'aven_escrow_sandbox',
      integrityDigest: 'd',
      refundPolicySummary: '',
      events: [],
      createdAt: '',
      updatedAt: '',
    },
    {
      id: 'pay_b',
      receiptId: 'R2',
      appointmentId: 'a2',
      patientId: 'p1',
      clinicianId: 'c1',
      clinicianName: 'C1',
      currency: 'USD',
      rateTier: 'student',
      baseFeeCents: 8000,
      discountCents: 3000,
      subsidyCents: 0,
      platformFeeCents: 0,
      clinicianPayoutCents: 5000,
      grossPaidCents: 5000,
      refundedCents: 0,
      netRetainedCents: 5000,
      status: 'held_in_escrow',
      provider: 'aven_escrow_sandbox',
      integrityDigest: 'd',
      refundPolicySummary: '',
      events: [],
      createdAt: '',
      updatedAt: '',
    },
    {
      id: 'pay_c',
      receiptId: 'R3',
      appointmentId: 'a3',
      patientId: 'p1',
      clinicianId: 'c1',
      clinicianName: 'C1',
      currency: 'USD',
      rateTier: 'standard',
      baseFeeCents: 10000,
      discountCents: 0,
      subsidyCents: 0,
      platformFeeCents: 1000,
      clinicianPayoutCents: 9000,
      grossPaidCents: 10000,
      refundedCents: 10000,
      netRetainedCents: 0,
      status: 'refunded',
      provider: 'aven_escrow_sandbox',
      integrityDigest: 'd',
      refundPolicySummary: '',
      events: [],
      createdAt: '',
      updatedAt: '',
    },
  ];

  const summary = summarizeClinicianPayouts(txs);
  assert.equal(summary.releasedCents, 9000);
  assert.equal(summary.escrowHeldCents, 5000);
  assert.equal(summary.platformFeesCents, 1000);
  assert.equal(summary.refundedCents, 10000);
  assert.equal(summary.netPayoutCents, 14000);
});
