import crypto from 'node:crypto';
import type { PaymentQuote, PaymentTransaction } from './types.ts';
import { safeCompareSecrets } from './security.ts';

/**
 * Canonical string representation for HMAC-SHA256 quote signing.
 * Any tampering with price, clinician, date, slot, duration, mode, tier, or expiry invalidates the signature.
 */
function canonicalQuotePayload(quote: Omit<PaymentQuote, 'signature'>): string {
  return [
    'v1',
    quote.quoteId,
    quote.clinicianId,
    quote.dateISO,
    quote.startTime,
    String(quote.durationMinutes),
    quote.mode,
    quote.rateTier,
    quote.currency,
    String(quote.baseFeeCents),
    String(quote.discountCents),
    String(quote.subsidyCents),
    String(quote.platformFeeCents),
    String(quote.clinicianPayoutCents),
    String(quote.totalDueCents),
    String(quote.expiresAt),
  ].join('|');
}

export function signPaymentQuote(
  quote: Omit<PaymentQuote, 'signature'>,
  secret: string
): string {
  return crypto
    .createHmac('sha256', secret)
    .update(canonicalQuotePayload(quote))
    .digest('hex');
}

export function verifyPaymentQuote(
  quote: unknown,
  secret: string,
  nowMs = Date.now()
): { valid: boolean; reason?: string; parsed?: PaymentQuote } {
  if (!quote || typeof quote !== 'object') {
    return { valid: false, reason: 'Quote payload is missing or invalid.' };
  }
  const q = quote as Partial<PaymentQuote>;
  if (
    typeof q.quoteId !== 'string' ||
    typeof q.clinicianId !== 'string' ||
    typeof q.dateISO !== 'string' ||
    typeof q.startTime !== 'string' ||
    typeof q.durationMinutes !== 'number' ||
    typeof q.mode !== 'string' ||
    typeof q.rateTier !== 'string' ||
    q.currency !== 'USD' ||
    typeof q.baseFeeCents !== 'number' ||
    typeof q.discountCents !== 'number' ||
    typeof q.subsidyCents !== 'number' ||
    typeof q.platformFeeCents !== 'number' ||
    typeof q.clinicianPayoutCents !== 'number' ||
    typeof q.totalDueCents !== 'number' ||
    typeof q.expiresAt !== 'number' ||
    typeof q.signature !== 'string'
  ) {
    return { valid: false, reason: 'Quote is missing required pricing fields.' };
  }

  if (q.expiresAt <= nowMs) {
    return { valid: false, reason: 'Price quote has expired. Please refresh your checkout quote.' };
  }

  const unsigned: Omit<PaymentQuote, 'signature'> = {
    quoteId: q.quoteId,
    clinicianId: q.clinicianId,
    dateISO: q.dateISO,
    startTime: q.startTime,
    durationMinutes: q.durationMinutes,
    mode: q.mode as PaymentQuote['mode'],
    rateTier: q.rateTier as PaymentQuote['rateTier'],
    currency: 'USD',
    baseFeeCents: q.baseFeeCents,
    discountCents: q.discountCents,
    subsidyCents: q.subsidyCents,
    platformFeeCents: q.platformFeeCents,
    clinicianPayoutCents: q.clinicianPayoutCents,
    totalDueCents: q.totalDueCents,
    refundPolicy: typeof q.refundPolicy === 'string' ? q.refundPolicy : '',
    expiresAt: q.expiresAt,
  };

  const expected = signPaymentQuote(unsigned, secret);
  if (!safeCompareSecrets(q.signature, expected)) {
    return { valid: false, reason: 'Price quote signature verification failed.' };
  }

  return { valid: true, parsed: { ...unsigned, signature: q.signature } };
}

/**
 * Computes a server-side HMAC-SHA256 integrity digest over immutable receipt fields.
 */
export function computeReceiptIntegrityDigest(
  tx: Pick<
    PaymentTransaction,
    | 'id'
    | 'receiptId'
    | 'appointmentId'
    | 'patientId'
    | 'clinicianId'
    | 'currency'
    | 'rateTier'
    | 'grossPaidCents'
    | 'refundedCents'
    | 'netRetainedCents'
    | 'status'
  >,
  secret: string
): string {
  const payload = [
    'rcp_v1',
    tx.id,
    tx.receiptId,
    tx.appointmentId,
    tx.patientId,
    tx.clinicianId,
    tx.currency,
    tx.rateTier,
    String(tx.grossPaidCents),
    String(tx.refundedCents),
    String(tx.netRetainedCents),
    tx.status,
  ].join('|');
  return crypto.createHmac('sha256', secret).update(payload).digest('hex');
}

export function verifyReceiptIntegrityDigest(
  tx: PaymentTransaction,
  secret: string
): boolean {
  if (!tx.integrityDigest || typeof tx.integrityDigest !== 'string') return false;
  const expected = computeReceiptIntegrityDigest(tx, secret);
  return safeCompareSecrets(tx.integrityDigest, expected);
}

/**
 * Verifies a Stripe-compatible webhook signature header (`t=<unix>,v1=<hex>`).
 * Rejects missing headers, malformed signatures, invalid HMACs, and stale timestamps (>5 min replay window).
 */
export function verifyPaymentWebhookSignature(params: {
  rawBody: string | Buffer;
  signatureHeader: string | undefined;
  secret: string;
  toleranceSeconds?: number;
  nowSeconds?: number;
}): { valid: boolean; reason?: string } {
  if (!params.secret) {
    return { valid: false, reason: 'Webhook secret is not configured.' };
  }
  if (!params.signatureHeader || typeof params.signatureHeader !== 'string') {
    return { valid: false, reason: 'Missing webhook signature header.' };
  }

  let timestamp = '';
  const signatures: string[] = [];
  for (const part of params.signatureHeader.split(',')) {
    const [k, v] = part.split('=').map((s) => s.trim());
    if (k === 't' && v) timestamp = v;
    if (k === 'v1' && v) signatures.push(v);
  }

  if (!timestamp || !/^\d+$/.test(timestamp) || signatures.length === 0) {
    return { valid: false, reason: 'Malformed webhook signature header.' };
  }

  const tsNum = Number(timestamp);
  const nowSec = params.nowSeconds ?? Math.floor(Date.now() / 1000);
  const tolerance = params.toleranceSeconds ?? 300;
  if (Math.abs(nowSec - tsNum) > tolerance) {
    return { valid: false, reason: 'Webhook timestamp outside allowed replay window.' };
  }

  const bodyStr = Buffer.isBuffer(params.rawBody)
    ? params.rawBody.toString('utf8')
    : params.rawBody;
  const signedPayload = `${timestamp}.${bodyStr}`;
  const expected = crypto.createHmac('sha256', params.secret).update(signedPayload).digest('hex');

  const matched = signatures.some((sig) => safeCompareSecrets(sig, expected));
  if (!matched) {
    return { valid: false, reason: 'Invalid webhook HMAC signature.' };
  }

  return { valid: true };
}

export function hashRequestFingerprint(payload: Record<string, unknown>): string {
  const canonical = JSON.stringify(payload, Object.keys(payload).sort());
  return crypto.createHash('sha256').update(canonical).digest('hex');
}
