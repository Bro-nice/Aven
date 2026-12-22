import 'dotenv/config';
import express from 'express';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import {
  calculateSessionPrice,
  getAvailableSlotsForDate,
  isSlotAvailableForClinician,
} from './src/lib/booking.ts';
import { createAuditEntry, enforceRecordAccess, matchAndFilterClinicians } from './src/lib/matching.ts';
import { logServerEvent } from './src/lib/logger.ts';
import {
  calculatePaymentBreakdown,
  canTransitionPaymentStatus,
  dollarsToCents,
  evaluateRefundPolicy,
  isValidIdempotencyKey,
  mapLedgerToAppointmentPaymentStatus,
  QUOTE_TTL_MS,
  summarizeClinicianPayouts,
} from './src/lib/payments.ts';
import {
  computeReceiptIntegrityDigest,
  hashRequestFingerprint,
  signPaymentQuote,
  verifyPaymentQuote,
  verifyPaymentWebhookSignature,
  verifyReceiptIntegrityDigest,
} from './src/lib/paymentCrypto.ts';
import {
  detectCrisisSignals,
  getHelplineForCountry,
  VERIFIED_CRISIS_HELPLINES,
} from './src/lib/safety.ts';
import { evaluateSafeguarding } from './src/lib/safeguarding.ts';
import {
  generateEntityId,
  generateReceiptId,
  generateSessionToken,
  generateVerificationCode,
  hashSecret,
  hashToken,
  safeCompareSecrets,
  SlidingWindowRateLimiter,
  verifySecret,
} from './src/lib/security.ts';
import {
  SEED_APPOINTMENTS,
  SEED_AUDIT_LOGS,
  SEED_CARE_PLAN,
  SEED_CLINICIANS,
  SEED_CLINICS,
  SEED_JOURNAL_ENTRIES,
  SEED_NOTIFICATIONS,
  SEED_PATIENT,
  SEED_WELLBEING_MODULES,
} from './src/lib/seedData.ts';
import type {
  Appointment,
  AppointmentStatus,
  AuditLogEntry,
  CarePlan,
  Clinician,
  ClinicLocation,
  ConsultationMode,
  JournalEntry,
  PatientProfile,
  PaymentLedgerStatus,
  PaymentQuote,
  PaymentTransaction,
  PlatformNotification,
  UserRole,
  WellbeingModule,
} from './src/lib/types.ts';
import {
  ALLOWED_AGE_GROUPS,
  ALLOWED_CARE_PLAN_CATEGORIES,
  ALLOWED_CONSULTATION_MODES,
  ALLOWED_COUNTRIES,
  ALLOWED_DURATIONS,
  ALLOWED_MOOD_LABELS,
  ALLOWED_PREFERRED_MODES,
  canTransitionAppointmentStatus,
  isValidEmail,
  isValidHHMM,
  isValidISODate,
  sanitizeString,
  sanitizeStringArray,
  validateAvailabilityUpdate,
} from './src/lib/validation.ts';

interface WorkspaceAuthRecord {
  passcodeHash: string;
  passcodeSalt: string;
  claimedAt: string;
}

interface PendingGuardianConsent {
  email: string;
  codeHash: string;
  codeSalt: string;
  expiresAt: number;
  attempts: number;
}

interface IdempotencyRecord {
  fingerprint: string;
  status: number;
  payload: unknown;
  createdAt: number;
}

interface AvenStore {
  patient: PatientProfile;
  clinicians: Clinician[];
  clinics: ClinicLocation[];
  appointments: Appointment[];
  paymentTransactions: PaymentTransaction[];
  idempotencyRecords: Record<string, IdempotencyRecord>;
  processedWebhookEvents: string[];
  journalEntries: JournalEntry[];
  carePlan: CarePlan;
  wellbeingModules: WellbeingModule[];
  notifications: PlatformNotification[];
  auditLogs: AuditLogEntry[];
  savedResourceIds: string[];
  savedClinicianIds: string[];
  workspaceAuth?: WorkspaceAuthRecord | null;
  pendingGuardianConsent?: PendingGuardianConsent | null;
}

interface ActiveSession {
  role: UserRole;
  actorId: string;
  expiresAt: number;
}

const SESSION_TTL_MS = 8 * 60 * 60 * 1000;
const IDEMPOTENCY_TTL_MS = 24 * 60 * 60 * 1000;
const sessions = new Map<string, ActiveSession>();

// Read signing secret from env; fall back to CSPRNG in-memory key for preview (never hardcoded).
const PAYMENT_SIGNING_SECRET =
  (process.env.PAYMENT_SIGNING_SECRET || '').trim() || crypto.randomBytes(32).toString('hex');

const DATA_DIR = path.resolve(process.cwd(), 'data');
const STORE_PATH = path.join(DATA_DIR, 'mindlink-store.json');

const bookingRateLimiter = new SlidingWindowRateLimiter(20, 60_000);
const paymentRateLimiter = new SlidingWindowRateLimiter(30, 60_000);
const authRateLimiter = new SlidingWindowRateLimiter(12, 60_000);
const telemetryRateLimiter = new SlidingWindowRateLimiter(30, 60_000);

let writeLock: Promise<void> = Promise.resolve();
function withStoreLock<T>(fn: () => Promise<T>): Promise<T> {
  const next = writeLock.then(fn, fn);
  writeLock = next.then(
    () => undefined,
    () => undefined
  );
  return next;
}

function buildTransactionFromAppointment(
  appt: Appointment,
  clinicians: Clinician[]
): PaymentTransaction {
  const clinician = clinicians.find((c) => c.id === appt.clinicianId);
  const useSlidingScale = appt.paymentStatus === 'sliding_scale_subsidized';
  const breakdown = clinician
    ? calculatePaymentBreakdown(clinician, appt.studentDiscountApplied, useSlidingScale)
    : null;
  const grossPaidCents = dollarsToCents(appt.pricePaid);
  const refundedCents = appt.paymentStatus === 'refunded' ? grossPaidCents : 0;
  const netRetainedCents = Math.max(0, grossPaidCents - refundedCents);
  const status: PaymentLedgerStatus =
    appt.paymentStatus === 'refunded'
      ? 'refunded'
      : appt.paymentStatus === 'partially_refunded'
        ? 'partially_refunded'
        : appt.paymentStatus === 'sliding_scale_subsidized'
          ? 'sliding_scale_subsidized'
          : appt.paymentStatus === 'captured_to_clinician' || appt.status === 'completed'
            ? 'captured_to_clinician'
            : 'held_in_escrow';

  const tx: PaymentTransaction = {
    id: appt.paymentTransactionId || `pay_seed_${appt.id.replace(/[^a-zA-Z0-9_-]/g, '')}`,
    receiptId: appt.receiptId,
    appointmentId: appt.id,
    patientId: appt.patientId,
    clinicianId: appt.clinicianId,
    clinicianName: appt.clinicianName,
    currency: 'USD',
    rateTier: breakdown?.rateTier || (appt.studentDiscountApplied ? 'student' : 'standard'),
    baseFeeCents: breakdown?.baseFeeCents ?? grossPaidCents,
    discountCents: breakdown ? Math.max(0, breakdown.baseFeeCents - grossPaidCents) : 0,
    subsidyCents: useSlidingScale && breakdown ? breakdown.subsidyCents : 0,
    platformFeeCents: breakdown?.platformFeeCents ?? 0,
    clinicianPayoutCents: breakdown
      ? Math.max(0, grossPaidCents - breakdown.platformFeeCents)
      : grossPaidCents,
    grossPaidCents,
    refundedCents,
    netRetainedCents,
    status,
    provider: 'aven_escrow_sandbox',
    integrityDigest: '',
    refundPolicySummary: appt.refundPolicyNote,
    events: [
      {
        id: generateEntityId('ev'),
        timestamp: appt.createdAt,
        type: 'escrow_held',
        amountCents: grossPaidCents,
        actorRole: 'patient',
        note: 'Initial session fee recorded in escrow ledger.',
      },
      ...(status === 'captured_to_clinician'
        ? [
            {
              id: generateEntityId('ev'),
              timestamp: appt.updatedAt,
              type: 'payout_released' as const,
              amountCents: Math.max(0, netRetainedCents - (breakdown?.platformFeeCents ?? 0)),
              actorRole: 'system' as const,
              note: 'Released following completed consultation.',
            },
          ]
        : status === 'refunded'
          ? [
              {
                id: generateEntityId('ev'),
                timestamp: appt.updatedAt,
                type: 'full_refund' as const,
                amountCents: refundedCents,
                actorRole: 'system' as const,
                note: appt.refundPolicyNote || 'Full refund processed.',
              },
            ]
          : []),
    ],
    createdAt: appt.createdAt,
    updatedAt: appt.updatedAt,
  };
  tx.integrityDigest = computeReceiptIntegrityDigest(tx, PAYMENT_SIGNING_SECRET);
  return tx;
}

function createInitialStore(): AvenStore {
  const clinicians = structuredClone(SEED_CLINICIANS);
  const appointments = structuredClone(SEED_APPOINTMENTS);
  const paymentTransactions = appointments.map((appt) => {
    const tx = buildTransactionFromAppointment(appt, clinicians);
    appt.paymentTransactionId = tx.id;
    return tx;
  });
  return {
    patient: structuredClone(SEED_PATIENT),
    clinicians,
    clinics: structuredClone(SEED_CLINICS),
    appointments,
    paymentTransactions,
    idempotencyRecords: {},
    processedWebhookEvents: [],
    journalEntries: structuredClone(SEED_JOURNAL_ENTRIES),
    carePlan: structuredClone(SEED_CARE_PLAN),
    wellbeingModules: structuredClone(SEED_WELLBEING_MODULES),
    notifications: structuredClone(SEED_NOTIFICATIONS),
    auditLogs: structuredClone(SEED_AUDIT_LOGS),
    savedResourceIds: ['mod_social_media', 'mod_academic_pressure'],
    savedClinicianIds: ['clin_maya_lin'],
    workspaceAuth: null,
    pendingGuardianConsent: null,
  };
}

function normalizeStore(raw: Partial<AvenStore>): AvenStore {
  const fallback = createInitialStore();
  const clinicians = Array.isArray(raw.clinicians) ? raw.clinicians : fallback.clinicians;
  const appointments = Array.isArray(raw.appointments) ? raw.appointments : fallback.appointments;
  const paymentTransactions = Array.isArray(raw.paymentTransactions)
    ? raw.paymentTransactions.slice()
    : [];

  // Ensure every appointment has a linked ledger record (backfill legacy JSON stores safely)
  const existingApptIds = new Set(paymentTransactions.map((t) => t.appointmentId));
  for (const appt of appointments) {
    if (!existingApptIds.has(appt.id)) {
      const tx = buildTransactionFromAppointment(appt, clinicians);
      appt.paymentTransactionId = tx.id;
      paymentTransactions.push(tx);
    } else if (!appt.paymentTransactionId) {
      const match = paymentTransactions.find((t) => t.appointmentId === appt.id);
      if (match) appt.paymentTransactionId = match.id;
    }
  }

  // Migrate legacy local clinician JPG URLs to optimized 256x256 WebP assets
  const upgradePortraitUrl = (url: string): string =>
    typeof url === 'string' && url.startsWith('/src/assets/images/clinician_') && url.endsWith('.jpg')
      ? `${url.slice(0, -4)}.webp`
      : url;

  for (const c of clinicians) {
    c.photoUrl = upgradePortraitUrl(c.photoUrl);
  }
  for (const a of appointments) {
    a.clinicianPhotoUrl = upgradePortraitUrl(a.clinicianPhotoUrl);
  }

  return {
    patient: raw.patient ?? fallback.patient,
    clinicians,
    clinics: Array.isArray(raw.clinics) ? raw.clinics : fallback.clinics,
    appointments,
    paymentTransactions,
    idempotencyRecords:
      raw.idempotencyRecords && typeof raw.idempotencyRecords === 'object'
        ? raw.idempotencyRecords
        : {},
    processedWebhookEvents: Array.isArray(raw.processedWebhookEvents)
      ? raw.processedWebhookEvents
      : [],
    journalEntries: (Array.isArray(raw.journalEntries) ? raw.journalEntries : fallback.journalEntries).map(
      (entry) => {
        const clean = { ...(entry as JournalEntry & Record<string, unknown>) };
        delete clean.dayScore;
        delete clean.challengeCompleted;
        return clean as JournalEntry;
      }
    ),
    carePlan: raw.carePlan ?? fallback.carePlan,
    wellbeingModules: Array.isArray(raw.wellbeingModules)
      ? raw.wellbeingModules
      : fallback.wellbeingModules,
    notifications: Array.isArray(raw.notifications) ? raw.notifications : fallback.notifications,
    auditLogs: Array.isArray(raw.auditLogs) ? raw.auditLogs : fallback.auditLogs,
    savedResourceIds: Array.isArray(raw.savedResourceIds)
      ? raw.savedResourceIds
      : fallback.savedResourceIds,
    savedClinicianIds: Array.isArray(raw.savedClinicianIds)
      ? raw.savedClinicianIds
      : fallback.savedClinicianIds,
    workspaceAuth: raw.workspaceAuth ?? null,
    pendingGuardianConsent: raw.pendingGuardianConsent ?? null,
  };
}

async function readStore(): Promise<AvenStore> {
  try {
    const raw = await fs.readFile(STORE_PATH, 'utf8');
    const parsed = JSON.parse(raw) as Partial<AvenStore>;
    const hadMissingLedger =
      !Array.isArray(parsed.paymentTransactions) ||
      (Array.isArray(parsed.appointments) &&
        parsed.paymentTransactions.length < parsed.appointments.length);
    const hadLegacyJpg = raw.includes('/src/assets/images/clinician_') && raw.includes('.jpg"');
    const normalized = normalizeStore(parsed);
    if (hadMissingLedger || hadLegacyJpg) {
      await writeStore(normalized).catch(() => {});
    }
    return normalized;
  } catch (err) {
    const isNotFound =
      err instanceof Error && 'code' in err && (err as NodeJS.ErrnoException).code === 'ENOENT';
    if (!isNotFound) {
      // Preserve corrupted file for recovery rather than silently destroying data
      try {
        await fs.mkdir(DATA_DIR, { recursive: true });
        const backupPath = path.join(DATA_DIR, `mindlink-store.corrupt.${Date.now()}.json`);
        await fs.copyFile(STORE_PATH, backupPath);
      } catch {
        // Ignore backup failure
      }
    }
    const initial = createInitialStore();
    await writeStore(initial);
    return initial;
  }
}

async function writeStore(store: AvenStore): Promise<void> {
  // FIFO retention bounds to prevent unbounded JSON file growth
  if (store.auditLogs.length > 500) {
    store.auditLogs = store.auditLogs.slice(-500);
  }
  if (store.notifications.length > 100) {
    store.notifications = store.notifications.slice(0, 100);
  }
  if (store.processedWebhookEvents.length > 500) {
    store.processedWebhookEvents = store.processedWebhookEvents.slice(-500);
  }
  const nowMs = Date.now();
  const idempEntries = Object.entries(store.idempotencyRecords || {}).filter(
    ([, rec]) => rec && nowMs - rec.createdAt < IDEMPOTENCY_TTL_MS
  );
  store.idempotencyRecords = Object.fromEntries(idempEntries.slice(-300));
  await fs.mkdir(DATA_DIR, { recursive: true });
  const tmpPath = `${STORE_PATH}.${process.pid}.${Date.now()}.tmp`;
  await fs.writeFile(tmpPath, JSON.stringify(store, null, 2), 'utf8');
  await fs.rename(tmpPath, STORE_PATH);

  // Rolling daily backup snapshot (non-blocking, retains latest 7 days)
  try {
    const backupDir = path.join(DATA_DIR, 'backups');
    const dateKey = new Date().toISOString().slice(0, 10);
    const dailyBackupPath = path.join(backupDir, `aven-store-${dateKey}.json`);
    await fs.mkdir(backupDir, { recursive: true });
    const exists = await fs.access(dailyBackupPath).then(() => true).catch(() => false);
    if (!exists) {
      await fs.copyFile(STORE_PATH, dailyBackupPath);
      const files = (await fs.readdir(backupDir)).filter((f) => f.startsWith('aven-store-') && f.endsWith('.json')).sort();
      while (files.length > 7) {
        const oldest = files.shift();
        if (oldest) await fs.unlink(path.join(backupDir, oldest)).catch(() => {});
      }
    }
  } catch {
    // Non-fatal: never block writes if backup directory cannot be updated
  }
}

function issueSession(role: UserRole, actorId: string): { token: string; expiresAt: number } {
  const token = generateSessionToken();
  const key = hashToken(token);
  const expiresAt = Date.now() + SESSION_TTL_MS;
  sessions.set(key, { role, actorId, expiresAt });

  // Opportunistic expired session cleanup
  if (sessions.size > 1000) {
    const now = Date.now();
    for (const [k, s] of sessions.entries()) {
      if (s.expiresAt <= now) sessions.delete(k);
    }
  }
  return { token, expiresAt };
}

function revokeSession(req: express.Request): void {
  const raw = extractBearerToken(req);
  if (!raw) return;
  sessions.delete(hashToken(raw));
}

function extractBearerToken(req: express.Request): string | null {
  const auth = req.headers.authorization;
  if (typeof auth !== 'string' || !auth.startsWith('Bearer ')) return null;
  const token = auth.slice(7).trim();
  return token.length >= 20 ? token : null;
}

function getAuthenticatedSession(req: express.Request): ActiveSession | null {
  const raw = extractBearerToken(req);
  if (!raw) return null;
  const key = hashToken(raw);
  const session = sessions.get(key);
  if (!session) return null;
  if (session.expiresAt <= Date.now()) {
    sessions.delete(key);
    return null;
  }
  return session;
}

function requireAuth(req: express.Request, res: express.Response): ActiveSession | null {
  const session = getAuthenticatedSession(req);
  if (!session) {
    res.status(401).json({ error: 'AUTH_REQUIRED', message: 'Valid session token is required.' });
    return null;
  }
  return session;
}

function requireRole(
  req: express.Request,
  res: express.Response,
  allowed: UserRole[]
): ActiveSession | null {
  const session = requireAuth(req, res);
  if (!session) return null;
  if (!allowed.includes(session.role)) {
    res.status(403).json({ error: 'FORBIDDEN', message: 'Insufficient permissions for this action.' });
    return null;
  }
  return session;
}

function getClientIp(req: express.Request): string {
  const fwd = req.headers['x-forwarded-for'];
  if (typeof fwd === 'string' && fwd.trim()) {
    return fwd.split(',')[0].trim();
  }
  return req.socket.remoteAddress || 'unknown';
}

function checkRateLimit(
  limiter: SlidingWindowRateLimiter,
  req: express.Request,
  res: express.Response,
  scope: string
): boolean {
  const result = limiter.allow(`${scope}:${getClientIp(req)}`);
  if (!result.allowed) {
    res.setHeader('Retry-After', String(Math.ceil(result.retryAfterMs / 1000)));
    res.status(429).json({
      error: 'RATE_LIMITED',
      message: 'Too many requests in a short window. Please pause briefly and try again.',
    });
    return false;
  }
  return true;
}

function getAuthorizedPatientIdsForClinician(store: AvenStore, clinicianId: string): string[] {
  const ids = new Set<string>();
  for (const appt of store.appointments) {
    if (appt.clinicianId === clinicianId && appt.status !== 'cancelled') {
      ids.add(appt.patientId);
    }
  }
  if (store.carePlan.clinicianId === clinicianId) {
    ids.add(store.carePlan.patientId);
  }
  return Array.from(ids);
}

function filterAuditLogsForSession(logs: AuditLogEntry[], session: ActiveSession, store: AvenStore): AuditLogEntry[] {
  if (session.role === 'admin') {
    return logs.slice(-30).reverse();
  }
  if (session.role === 'clinician') {
    const authorizedPatients = new Set(getAuthorizedPatientIdsForClinician(store, session.actorId));
    return logs
      .filter((l) => l.actorId === session.actorId || authorizedPatients.has(l.resourceId))
      .slice(-30)
      .reverse();
  }
  return logs
    .filter((l) => l.actorId === session.actorId || l.resourceId === session.actorId || l.resourceType === 'care_plan' || l.resourceType === 'clinical_record')
    .slice(-20)
    .reverse();
}

function verifyWorkspacePasscode(candidate: string, store: AvenStore): boolean {
  const envPasscode = (process.env.CLINICIAN_PORTAL_PASSCODE || '').trim();
  if (envPasscode) {
    return safeCompareSecrets(candidate, envPasscode);
  }
  if (store.workspaceAuth?.passcodeHash && store.workspaceAuth?.passcodeSalt) {
    return verifySecret(candidate, store.workspaceAuth.passcodeHash, store.workspaceAuth.passcodeSalt);
  }
  return false;
}

function isWorkspaceAuthConfigured(store: AvenStore): boolean {
  const envPasscode = (process.env.CLINICIAN_PORTAL_PASSCODE || '').trim();
  return Boolean(
    envPasscode || (store.workspaceAuth?.passcodeHash && store.workspaceAuth?.passcodeSalt)
  );
}

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  app.use(
    express.json({
      limit: '512kb',
      verify: (req, _res, buf) => {
        const expressReq = req as express.Request & { rawBody?: Buffer };
        if (expressReq.originalUrl?.startsWith('/api/webhooks/payments')) {
          expressReq.rawBody = Buffer.from(buf);
        }
      },
    })
  );

  // Hardened security headers (HSTS, strict CSP, no X-Frame-Options for iframe preview compatibility)
  const isProdRuntime = process.env.NODE_ENV === 'production';
  const cspHeader = isProdRuntime
    ? "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com data:; img-src 'self' data: blob:; connect-src 'self'; media-src 'self' blob:; worker-src 'self'; manifest-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self';"
    : "default-src 'self'; script-src 'self' 'unsafe-inline' 'unsafe-eval'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com data:; img-src 'self' data: blob:; connect-src 'self' ws: wss:; media-src 'self' blob:; worker-src 'self'; manifest-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self';";

  app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(self), microphone=(self), geolocation=()');
    res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
    res.setHeader('X-DNS-Prefetch-Control', 'off');
    res.setHeader('Content-Security-Policy', cspHeader);

    const isHttps =
      req.secure ||
      String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim() === 'https';
    if (isHttps || isProdRuntime) {
      res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains; preload');
    }

    if (req.path.startsWith('/api/')) {
      res.setHeader('Cache-Control', 'no-store');
    } else if (req.path.startsWith('/assets/')) {
      res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    } else if (/\.(webp|svg|ico|png|jpg|jpeg|woff2)$/i.test(req.path)) {
      res.setHeader('Cache-Control', 'public, max-age=604800, stale-while-revalidate=86400');
    } else if (req.path === '/' || req.path.endsWith('.html')) {
      res.setHeader('Cache-Control', 'no-cache');
    }
    next();
  });

  // Strict allowlisted CORS policy for API endpoints (never wildcard on authenticated routes)
  const allowedOriginsSet = new Set(
    (process.env.ALLOWED_ORIGINS || '')
      .split(',')
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean)
  );
  app.use('/api', (req, res, next) => {
    const origin = req.headers.origin;
    res.setHeader('Vary', 'Origin');
    if (origin) {
      const forwardedHost = String(req.headers['x-forwarded-host'] || '').split(',')[0].trim();
      const expectedHost = forwardedHost || String(req.headers.host || '').trim();
      let permitted = allowedOriginsSet.has(origin.toLowerCase());
      if (!permitted && expectedHost) {
        try {
          permitted = new URL(origin).host.toLowerCase() === expectedHost.toLowerCase();
        } catch {
          permitted = false;
        }
      }
      if (permitted) {
        res.setHeader('Access-Control-Allow-Origin', origin);
        res.setHeader('Access-Control-Allow-Credentials', 'true');
        res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type, Idempotency-Key');
        res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PATCH, DELETE, OPTIONS');
      } else if (req.method === 'OPTIONS') {
        res.status(403).json({ error: 'CORS_FORBIDDEN', message: 'Origin is not permitted.' });
        return;
      }
    }
    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }
    next();
  });

  // Structured JSON API request logging (zero secrets, zero clinical payloads)
  app.use((req, res, next) => {
    if (!req.path.startsWith('/api/') || req.path === '/api/health') {
      next();
      return;
    }
    const startMs = Date.now();
    res.on('finish', () => {
      logServerEvent(res.statusCode >= 500 ? 'error' : res.statusCode >= 400 ? 'warn' : 'info', 'http_request', {
        method: req.method,
        path: req.path,
        status: res.statusCode,
        durationMs: Date.now() - startMs,
      });
    });
    next();
  });

  // Helper: parse cookie header safely without extra dependencies
  const parseCookies = (header?: string): Record<string, string> => {
    const out: Record<string, string> = {};
    if (!header) return out;
    for (const part of header.split(';')) {
      const idx = part.indexOf('=');
      if (idx === -1) continue;
      const key = part.slice(0, idx).trim();
      const val = part.slice(idx + 1).trim();
      if (key) {
        try {
          out[key] = decodeURIComponent(val);
        } catch {
          out[key] = val;
        }
      }
    }
    return out;
  };

  // Helper: CSRF Origin check matching forwarded host or Host header on cookie-backed mutations
  const isSameOriginRequest = (req: express.Request): boolean => {
    const origin = req.headers.origin;
    if (!origin) return true; // Non-browser / same-origin curl without Origin
    const forwardedHost = String(req.headers['x-forwarded-host'] || '').split(',')[0].trim();
    const expectedHost = forwardedHost || String(req.headers.host || '').trim();
    if (!expectedHost) return false;
    try {
      const parsedOrigin = new URL(origin);
      return parsedOrigin.host.toLowerCase() === expectedHost.toLowerCase();
    } catch {
      return false;
    }
  };

  // Ensure initial store exists without blocking startup if filesystem is temporarily read-only
  try {
    await withStoreLock(() => readStore());
  } catch (err) {
    logServerEvent('warn', 'store_init_failed', { error: err });
  }

  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok', service: 'aven-api' });
  });

  // --- Privacy Consent Preferences (HttpOnly; Secure; SameSite=None; Partitioned) ---
  app.get('/api/consent', (req, res) => {
    const cookies = parseCookies(req.headers.cookie);
    const raw = cookies.aven_consent;
    if (!raw) {
      res.json({ decided: false, essential: true, analytics: false });
      return;
    }
    res.json({
      decided: true,
      essential: true,
      analytics: raw === 'essential_and_diagnostics',
    });
  });

  app.post('/api/consent', async (req, res) => {
    if (!isSameOriginRequest(req)) {
      res.status(403).json({ error: 'ORIGIN_MISMATCH', message: 'Cross-origin consent update blocked.' });
      return;
    }
    const analyticsOptIn = Boolean(req.body?.analytics);
    const cookieValue = analyticsOptIn ? 'essential_and_diagnostics' : 'essential_only';
    const decidedAt = new Date().toISOString();
    res.setHeader(
      'Set-Cookie',
      `aven_consent=${cookieValue}; Path=/; Max-Age=${60 * 60 * 24 * 180}; HttpOnly; Secure; SameSite=None; Partitioned`
    );
    await withStoreLock(async () => {
      const store = await readStore();
      store.auditLogs.push(
        createAuditEntry({
          actorRole: 'patient',
          actorId: store.patient.id,
          action: 'RECORD_PRIVACY_CONSENT',
          resourceType: 'auth',
          resourceId: store.patient.id,
          allowed: true,
          reason: `Cookie consent recorded (${cookieValue}) at ${decidedAt}.`,
        })
      );
      await writeStore(store).catch(() => {});
    }).catch(() => {});
    res.json({
      decided: true,
      essential: true,
      analytics: analyticsOptIn,
      decidedAt,
    });
  });

  // --- Client Error Telemetry (rate-limited, scrubbed, no PII) ---
  app.post('/api/client-errors', (req, res) => {
    if (!checkRateLimit(telemetryRateLimiter, req, res, 'client-errors')) return;
    const event = sanitizeString(req.body?.event, 80) || 'client_error';
    const message = sanitizeString(req.body?.message, 240) || 'Unknown client error';
    const route = sanitizeString(req.body?.route, 120) || '/';
    const isDevSocketNoise =
      process.env.NODE_ENV !== 'production' &&
      /websocket closed without opened|failed to connect to websocket/i.test(message);
    if (isDevSocketNoise) {
      res.status(202).json({ accepted: true, ignored: true });
      return;
    }
    logServerEvent('error', 'client_reported_error', {
      clientEvent: event,
      errorMessage: message,
      route,
    });
    res.status(202).json({ accepted: true });
  });

  // --- Auth & Scoped Session Routes (replaces spoofed x-mindlink-* headers) ---

  app.get('/api/auth/status', async (_req, res) => {
    const store = await readStore();
    const envConfigured = Boolean((process.env.CLINICIAN_PORTAL_PASSCODE || '').trim());
    res.json({
      workspaceConfigured: isWorkspaceAuthConfigured(store),
      managedByEnv: envConfigured,
    });
  });

  app.post('/api/auth/demo', async (req, res) => {
    if (!checkRateLimit(authRateLimiter, req, res, 'demo-auth')) return;
    const store = await readStore();
    const { token, expiresAt } = issueSession('patient', store.patient.id);
    res.json({
      token,
      expiresAt,
      role: 'patient',
      actorId: store.patient.id,
    });
  });

  app.post('/api/auth/workspace/claim', async (req, res) => {
    if (!checkRateLimit(authRateLimiter, req, res, 'workspace-claim')) return;
    const passcode = typeof req.body?.passcode === 'string' ? req.body.passcode.trim() : '';
    const requestedRole = req.body?.role === 'admin' ? 'admin' : 'clinician';
    const requestedClinicianId = sanitizeString(req.body?.clinicianId, 80);

    if (passcode.length < 8 || passcode.length > 128) {
      res.status(400).json({
        error: 'INVALID_PASSCODE',
        message: 'Choose a workspace passcode between 8 and 128 characters.',
      });
      return;
    }

    const result = await withStoreLock(async () => {
      const store = await readStore();
      if (isWorkspaceAuthConfigured(store)) {
        return {
          status: 409,
          payload: {
            error: 'ALREADY_CONFIGURED',
            message: 'Workspace passcode is already configured. Please sign in.',
          },
        };
      }

      const { hash, salt } = hashSecret(passcode);
      store.workspaceAuth = {
        passcodeHash: hash,
        passcodeSalt: salt,
        claimedAt: new Date().toISOString(),
      };

      const actorId =
        requestedRole === 'admin'
          ? 'admin_ops'
          : store.clinicians.some((c) => c.id === requestedClinicianId && c.verificationStatus === 'verified')
            ? requestedClinicianId
            : store.clinicians.find((c) => c.verificationStatus === 'verified')?.id || 'clin_maya_lin';

      store.auditLogs.push(
        createAuditEntry({
          actorRole: requestedRole,
          actorId,
          action: 'CLAIM_WORKSPACE_AUTH',
          resourceType: 'auth',
          resourceId: 'workspace',
          allowed: true,
          reason: 'One-time first-run workspace passcode configured using scrypt hash.',
        })
      );
      await writeStore(store);

      const { token, expiresAt } = issueSession(requestedRole, actorId);
      return { status: 201, payload: { token, expiresAt, role: requestedRole, actorId } };
    });

    res.status(result.status).json(result.payload);
  });

  app.post('/api/auth/workspace/login', async (req, res) => {
    if (!checkRateLimit(authRateLimiter, req, res, 'workspace-login')) return;
    const passcode = typeof req.body?.passcode === 'string' ? req.body.passcode.trim() : '';
    const requestedRole = req.body?.role === 'admin' ? 'admin' : 'clinician';
    const requestedClinicianId = sanitizeString(req.body?.clinicianId, 80);

    if (!passcode) {
      res.status(400).json({ error: 'PASSCODE_REQUIRED', message: 'Enter your workspace passcode.' });
      return;
    }

    const store = await readStore();
    if (!isWorkspaceAuthConfigured(store)) {
      res.status(412).json({
        error: 'SETUP_REQUIRED',
        message: 'Workspace passcode has not been set up yet.',
      });
      return;
    }

    const valid = verifyWorkspacePasscode(passcode, store);
    await withStoreLock(async () => {
      const latest = await readStore();
      latest.auditLogs.push(
        createAuditEntry({
          actorRole: requestedRole,
          actorId: requestedRole === 'admin' ? 'admin_ops' : requestedClinicianId || 'unknown',
          action: 'WORKSPACE_LOGIN',
          resourceType: 'auth',
          resourceId: 'workspace',
          allowed: valid,
          reason: valid ? 'Authenticated workspace session issued.' : 'Invalid workspace passcode.',
        })
      );
      await writeStore(latest);
    });

    if (!valid) {
      res.status(401).json({ error: 'INVALID_CREDENTIALS', message: 'Incorrect workspace passcode.' });
      return;
    }

    let actorId = 'admin_ops';
    if (requestedRole === 'clinician') {
      const verified = store.clinicians.find(
        (c) => c.id === requestedClinicianId && c.verificationStatus === 'verified'
      );
      if (!verified) {
        res.status(400).json({ error: 'INVALID_CLINICIAN', message: 'Select a verified clinician.' });
        return;
      }
      actorId = verified.id;
    }

    const { token, expiresAt } = issueSession(requestedRole, actorId);
    res.json({ token, expiresAt, role: requestedRole, actorId });
  });

  app.post('/api/auth/logout', (req, res) => {
    revokeSession(req);
    res.json({ ok: true });
  });

  app.get('/api/auth/me', (req, res) => {
    const session = requireAuth(req, res);
    if (!session) return;
    res.json({ role: session.role, actorId: session.actorId, expiresAt: session.expiresAt });
  });

  // --- Bootstrap (strictly scoped by server-verified session) ---

  app.get('/api/bootstrap', async (req, res) => {
    const session = requireAuth(req, res);
    if (!session) return;

    const store = await readStore();
    const { role, actorId } = session;
    const safeguarding = evaluateSafeguarding(store.patient.ageGroup, store.patient.country);

    const visibleClinicians = store.clinicians.filter((c) => c.verificationStatus === 'verified');
    const authorizedPatients =
      role === 'clinician' ? getAuthorizedPatientIdsForClinician(store, actorId) : [];

    const visibleJournals =
      role === 'patient'
        ? store.journalEntries.filter((j) => j.patientId === actorId)
        : role === 'clinician' && authorizedPatients.includes(store.patient.id)
          ? store.journalEntries.filter(
              (j) => j.patientId === store.patient.id && j.sharedWithClinician
            )
          : [];

    const visibleAppointments =
      role === 'patient'
        ? store.appointments.filter((a) => a.patientId === actorId)
        : role === 'clinician'
          ? store.appointments.filter((a) => a.clinicianId === actorId)
          : [];

    const visiblePayments =
      role === 'patient'
        ? store.paymentTransactions.filter((t) => t.patientId === actorId)
        : role === 'clinician'
          ? store.paymentTransactions.filter((t) => t.clinicianId === actorId)
          : store.paymentTransactions;

    res.json({
      session: { role, actorId },
      patient: role === 'patient' ? store.patient : null,
      safeguarding: role === 'patient' ? safeguarding : null,
      clinicians: visibleClinicians,
      clinics: store.clinics,
      appointments: visibleAppointments,
      paymentTransactions: visiblePayments,
      journalEntries: visibleJournals,
      carePlan:
        (role === 'patient' && store.carePlan.patientId === actorId) ||
        (role === 'clinician' && authorizedPatients.includes(store.carePlan.patientId))
          ? store.carePlan
          : null,
      wellbeingModules: store.wellbeingModules,
      notifications:
        role === 'patient' ? store.notifications.filter((n) => n.userId === actorId) : [],
      savedResourceIds: role === 'patient' ? store.savedResourceIds : [],
      savedClinicianIds: role === 'patient' ? store.savedClinicianIds : [],
      crisisHelplines: VERIFIED_CRISIS_HELPLINES,
      auditLogs: filterAuditLogsForSession(store.auditLogs, session, store),
    });
  });

  // --- Patient Profile & Safeguarding ---

  app.patch('/api/patient/profile', async (req, res) => {
    const session = requireRole(req, res, ['patient']);
    if (!session) return;

    const result = await withStoreLock(async () => {
      const store = await readStore();
      if (store.patient.id !== session.actorId) {
        return { status: 403, payload: { error: 'FORBIDDEN' } };
      }

      const body = (req.body ?? {}) as Record<string, unknown>;
      const nextAge =
        typeof body.ageGroup === 'string' && ALLOWED_AGE_GROUPS.has(body.ageGroup as PatientProfile['ageGroup'])
          ? (body.ageGroup as PatientProfile['ageGroup'])
          : store.patient.ageGroup;
      const nextCountry =
        typeof body.country === 'string' && ALLOWED_COUNTRIES.has(body.country)
          ? body.country
          : store.patient.country;
      const nextPreferredMode =
        typeof body.preferredMode === 'string' &&
        ALLOWED_PREFERRED_MODES.has(body.preferredMode as PatientProfile['preferredMode'])
          ? (body.preferredMode as PatientProfile['preferredMode'])
          : store.patient.preferredMode;

      const policy = evaluateSafeguarding(nextAge, nextCountry);

      let nextGuardianEmail = store.patient.guardianEmail;
      if (body.guardianEmail !== undefined) {
        const candidate = sanitizeString(body.guardianEmail, 254);
        if (candidate && !isValidEmail(candidate)) {
          return { status: 400, payload: { error: 'Please provide a valid guardian email address.' } };
        }
        nextGuardianEmail = candidate || undefined;
      }

      // Security safeguard: generic profile patch NEVER allows self-setting guardianConsentStatus='verified'
      const nextGuardianConsentStatus: PatientProfile['guardianConsentStatus'] =
        policy.requiresGuardianConsent
          ? store.patient.guardianConsentStatus === 'verified' && nextAge === store.patient.ageGroup
            ? 'verified'
            : 'pending'
          : 'not_required';

      store.patient = {
        ...store.patient,
        displayName:
          typeof body.displayName === 'string' && sanitizeString(body.displayName, 80)
            ? sanitizeString(body.displayName, 80)
            : store.patient.displayName,
        preferredPronouns:
          typeof body.preferredPronouns === 'string'
            ? sanitizeString(body.preferredPronouns, 40)
            : store.patient.preferredPronouns,
        ageGroup: nextAge,
        country: nextCountry,
        city:
          typeof body.city === 'string' && sanitizeString(body.city, 80)
            ? sanitizeString(body.city, 80)
            : store.patient.city,
        preferredLanguage:
          typeof body.preferredLanguage === 'string' && sanitizeString(body.preferredLanguage, 40)
            ? sanitizeString(body.preferredLanguage, 40)
            : store.patient.preferredLanguage,
        preferredMode: nextPreferredMode,
        concerns:
          body.concerns !== undefined
            ? sanitizeStringArray(body.concerns, 12, 60)
            : store.patient.concerns,
        accessibilityNeeds:
          body.accessibilityNeeds !== undefined
            ? sanitizeStringArray(body.accessibilityNeeds, 10, 80)
            : store.patient.accessibilityNeeds,
        discreetNotifications:
          typeof body.discreetNotifications === 'boolean'
            ? body.discreetNotifications
            : store.patient.discreetNotifications,
        guardianEmail: nextGuardianEmail,
        guardianConsentStatus: nextGuardianConsentStatus,
        privacyAcknowledgedAt:
          body.privacyAcknowledged === true
            ? new Date().toISOString()
            : store.patient.privacyAcknowledgedAt,
        onboardingCompleted:
          typeof body.onboardingCompleted === 'boolean'
            ? body.onboardingCompleted
            : store.patient.onboardingCompleted,
      };
      await writeStore(store);
      return { status: 200, payload: { patient: store.patient, safeguarding: policy } };
    });

    res.status(result.status).json(result.payload);
  });

  app.post('/api/patient/guardian-consent', async (req, res) => {
    if (!checkRateLimit(authRateLimiter, req, res, 'guardian-request')) return;
    const session = requireRole(req, res, ['patient']);
    if (!session) return;

    const email = sanitizeString(req.body?.guardianEmail, 254);
    if (!isValidEmail(email)) {
      res.status(400).json({ error: 'Enter a valid parent or legal guardian email address.' });
      return;
    }

    const result = await withStoreLock(async () => {
      const store = await readStore();
      if (store.patient.id !== session.actorId) {
        return { status: 403, payload: { error: 'FORBIDDEN' } };
      }

      const code = generateVerificationCode();
      const { hash, salt } = hashSecret(code);
      const expiresAt = Date.now() + 24 * 60 * 60 * 1000;

      store.patient.guardianEmail = email;
      store.patient.guardianConsentStatus = 'pending';
      store.pendingGuardianConsent = {
        email,
        codeHash: hash,
        codeSalt: salt,
        expiresAt,
        attempts: 0,
      };
      store.auditLogs.push(
        createAuditEntry({
          actorRole: 'patient',
          actorId: session.actorId,
          action: 'REQUEST_GUARDIAN_CONSENT',
          resourceType: 'auth',
          resourceId: store.patient.id,
          allowed: true,
          reason: `2-step guardian consent code generated for ${email}.`,
        })
      );
      await writeStore(store);

      return {
        status: 202,
        payload: {
          status: 'pending_verification',
          guardianEmail: email,
          expiresAt,
          // In production, deliver via transactional email provider instead of returning inline.
          previewVerificationCode: code,
          patient: store.patient,
          safeguarding: evaluateSafeguarding(store.patient.ageGroup, store.patient.country),
        },
      };
    });

    res.status(result.status).json(result.payload);
  });

  app.post('/api/patient/guardian-consent/confirm', async (req, res) => {
    if (!checkRateLimit(authRateLimiter, req, res, 'guardian-confirm')) return;
    const session = requireRole(req, res, ['patient']);
    if (!session) return;

    const code = sanitizeString(req.body?.code, 12).replace(/\D/g, '');
    if (code.length !== 6) {
      res.status(400).json({ error: 'Enter the 6-digit guardian verification code.' });
      return;
    }

    const result = await withStoreLock(async () => {
      const store = await readStore();
      if (store.patient.id !== session.actorId) {
        return { status: 403, payload: { error: 'FORBIDDEN' } };
      }
      const pending = store.pendingGuardianConsent;
      if (!pending || pending.expiresAt <= Date.now()) {
        store.pendingGuardianConsent = null;
        await writeStore(store);
        return {
          status: 400,
          payload: { error: 'Verification code expired or missing. Request a new code.' },
        };
      }
      if (pending.attempts >= 5) {
        store.pendingGuardianConsent = null;
        await writeStore(store);
        return {
          status: 429,
          payload: { error: 'Too many invalid attempts. Please request a fresh verification code.' },
        };
      }

      const valid = verifySecret(code, pending.codeHash, pending.codeSalt);
      if (!valid) {
        pending.attempts += 1;
        store.auditLogs.push(
          createAuditEntry({
            actorRole: 'patient',
            actorId: session.actorId,
            action: 'CONFIRM_GUARDIAN_CONSENT',
            resourceType: 'auth',
            resourceId: store.patient.id,
            allowed: false,
            reason: `Invalid guardian consent verification code (attempt ${pending.attempts}/5).`,
          })
        );
        await writeStore(store);
        return { status: 400, payload: { error: 'Incorrect verification code. Please double-check and retry.' } };
      }

      store.patient.guardianEmail = pending.email;
      store.patient.guardianConsentStatus = 'verified';
      store.pendingGuardianConsent = null;
      store.auditLogs.push(
        createAuditEntry({
          actorRole: 'patient',
          actorId: session.actorId,
          action: 'VERIFY_GUARDIAN_CONSENT',
          resourceType: 'auth',
          resourceId: store.patient.id,
          allowed: true,
          reason: `Guardian consent confirmed via 6-digit verification code (${pending.email}).`,
        })
      );
      await writeStore(store);
      return {
        status: 200,
        payload: {
          patient: store.patient,
          safeguarding: evaluateSafeguarding(store.patient.ageGroup, store.patient.country),
        },
      };
    });

    res.status(result.status).json(result.payload);
  });

  app.get('/api/patient/export', async (req, res) => {
    const session = requireRole(req, res, ['patient']);
    if (!session) return;
    const store = await readStore();
    res.json({
      exportedAt: new Date().toISOString(),
      patient: store.patient,
      appointments: store.appointments.filter((a) => a.patientId === session.actorId),
      paymentTransactions: store.paymentTransactions.filter((t) => t.patientId === session.actorId),
      journalEntries: store.journalEntries.filter((j) => j.patientId === session.actorId),
      carePlan: store.carePlan.patientId === session.actorId ? store.carePlan : null,
      savedResourceIds: store.savedResourceIds,
      savedClinicianIds: store.savedClinicianIds,
    });
  });

  app.delete('/api/patient/journals', async (req, res) => {
    const session = requireRole(req, res, ['patient']);
    if (!session) return;
    const mode = req.body?.mode === 'all' ? 'all' : 'private_only';

    const result = await withStoreLock(async () => {
      const store = await readStore();
      const before = store.journalEntries.length;
      store.journalEntries = store.journalEntries.filter((j) => {
        if (j.patientId !== session.actorId) return true;
        if (mode === 'all') return false;
        return j.sharedWithClinician;
      });
      const removedCount = before - store.journalEntries.length;
      store.auditLogs.push(
        createAuditEntry({
          actorRole: 'patient',
          actorId: session.actorId,
          action: 'DELETE_JOURNAL_ENTRIES',
          resourceType: 'journal',
          resourceId: session.actorId,
          allowed: true,
          reason: `Patient deleted ${removedCount} journal entries (${mode}).`,
        })
      );
      await writeStore(store);
      return { removedCount };
    });

    res.json(result);
  });

  // GDPR/CCPA Right to Erasure: permanently wipe personal reflections, notifications, saved lists & reset profile
  app.delete('/api/patient/account', async (req, res) => {
    const session = requireRole(req, res, ['patient']);
    if (!session) return;
    if (req.body?.confirm !== 'DELETE_MY_DATA') {
      res.status(400).json({
        error: 'CONFIRMATION_REQUIRED',
        message: 'Type DELETE_MY_DATA to confirm permanent deletion.',
      });
      return;
    }

    const result = await withStoreLock(async () => {
      const store = await readStore();
      const removedJournals = store.journalEntries.filter((j) => j.patientId === session.actorId).length;
      store.journalEntries = store.journalEntries.filter((j) => j.patientId !== session.actorId);
      store.notifications = store.notifications.filter((n) => n.userId !== session.actorId);
      store.savedResourceIds = [];
      store.savedClinicianIds = [];
      store.pendingGuardianConsent = null;
      store.patient = {
        ...store.patient,
        displayName: 'Guest',
        concerns: [],
        accessibilityNeeds: [],
        guardianEmail: undefined,
        guardianConsentStatus: 'not_required',
        onboardingCompleted: false,
      };
      store.auditLogs.push(
        createAuditEntry({
          actorRole: 'patient',
          actorId: session.actorId,
          action: 'DELETE_ACCOUNT_DATA',
          resourceType: 'clinical_record',
          resourceId: session.actorId,
          allowed: true,
          reason: `Patient exercised right to erasure (${removedJournals} journals wiped, profile reset).`,
        })
      );
      await writeStore(store);
      return { removedJournals };
    });

    revokeSession(req);
    res.setHeader(
      'Set-Cookie',
      'aven_consent=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=None; Partitioned'
    );
    logServerEvent('info', 'patient_data_erased', { removedJournals: result.removedJournals });
    res.json({ deleted: true, ...result });
  });

  // --- Public Verified Clinician Discovery ---

  app.get('/api/clinicians', async (req, res) => {
    const store = await readStore();
    const session = getAuthenticatedSession(req);
    const q = req.query;
    const maxPrice = q.maxPrice !== undefined ? Number(q.maxPrice) : undefined;
    const matched = matchAndFilterClinicians(store.clinicians, {
      query: typeof q.query === 'string' ? q.query.slice(0, 120) : undefined,
      specialization: typeof q.specialization === 'string' ? q.specialization.slice(0, 80) : undefined,
      language: typeof q.language === 'string' ? q.language.slice(0, 40) : undefined,
      ageGroup: typeof q.ageGroup === 'string' ? (q.ageGroup as PatientProfile['ageGroup']) : undefined,
      gender: typeof q.gender === 'string' ? (q.gender as Clinician['gender'] | 'any') : undefined,
      mode: typeof q.mode === 'string' ? (q.mode as ConsultationMode | 'any') : undefined,
      maxPrice: maxPrice !== undefined && Number.isFinite(maxPrice) ? maxPrice : undefined,
      availableNowOnly: q.availableNowOnly === 'true',
      approach: typeof q.approach === 'string' ? q.approach.slice(0, 60) : undefined,
      studentDiscount: q.studentDiscount === 'true',
      concerns: session?.role === 'patient' ? store.patient.concerns : [],
    });
    const rawLimit = Number(q.limit);
    const rawOffset = Number(q.offset);
    const limit = Number.isInteger(rawLimit) && rawLimit > 0 ? Math.min(rawLimit, 100) : 50;
    const offset = Number.isInteger(rawOffset) && rawOffset >= 0 ? rawOffset : 0;
    const page = matched.slice(offset, offset + limit);
    res.json({
      clinicians: page,
      pagination: {
        total: matched.length,
        limit,
        offset,
        hasMore: offset + page.length < matched.length,
      },
    });
  });

  app.get('/api/clinicians/:id/slots', async (req, res) => {
    const store = await readStore();
    const clinician = store.clinicians.find(
      (c) => c.id === req.params.id && c.verificationStatus === 'verified'
    );
    if (!clinician) {
      res.status(404).json({ error: 'Verified clinician not found.' });
      return;
    }
    const dateISO = typeof req.query.date === 'string' ? req.query.date : new Date().toISOString().slice(0, 10);
    if (!isValidISODate(dateISO)) {
      res.status(400).json({ error: 'Invalid date format. Expected YYYY-MM-DD.' });
      return;
    }
    const duration = Number(req.query.duration || 50);
    if (!ALLOWED_DURATIONS.has(duration)) {
      res.status(400).json({ error: 'Unsupported session duration.' });
      return;
    }
    const slots = getAvailableSlotsForDate(clinician, store.appointments, dateISO, duration);
    res.json({ clinicianId: clinician.id, dateISO, duration, slots });
  });

  app.post('/api/clinicians/saved/toggle', async (req, res) => {
    const session = requireRole(req, res, ['patient']);
    if (!session) return;
    const clinicianId = sanitizeString(req.body?.clinicianId, 80);
    const result = await withStoreLock(async () => {
      const store = await readStore();
      const exists = store.clinicians.some(
        (c) => c.id === clinicianId && c.verificationStatus === 'verified'
      );
      if (!exists) return { status: 404, payload: { error: 'Verified clinician not found.' } };
      if (store.savedClinicianIds.includes(clinicianId)) {
        store.savedClinicianIds = store.savedClinicianIds.filter((id) => id !== clinicianId);
      } else {
        store.savedClinicianIds.push(clinicianId);
      }
      await writeStore(store);
      return { status: 200, payload: { savedClinicianIds: store.savedClinicianIds } };
    });
    res.status(result.status).json(result.payload);
  });

  // --- Systematic Secured Payment Quotes, Ledger, Integrity Checks, Payouts & Webhooks ---

  app.post('/api/payments/quote', async (req, res) => {
    if (!checkRateLimit(paymentRateLimiter, req, res, 'payment-quote')) return;
    const session = requireRole(req, res, ['patient']);
    if (!session) return;

    const body = (req.body ?? {}) as Record<string, unknown>;
    const clinicianId = sanitizeString(body.clinicianId, 80);
    const dateISO = sanitizeString(body.dateISO, 10);
    const startTime = sanitizeString(body.startTime, 5);
    const durationMinutes = Number(body.durationMinutes ?? 50);
    const mode: ConsultationMode =
      typeof body.mode === 'string' && ALLOWED_CONSULTATION_MODES.has(body.mode as ConsultationMode)
        ? (body.mode as ConsultationMode)
        : 'online';
    const useSlidingScale = Boolean(body.useSlidingScale);

    if (!isValidISODate(dateISO) || !isValidHHMM(startTime)) {
      res.status(400).json({ error: 'Invalid date or time format for quote.' });
      return;
    }
    if (!ALLOWED_DURATIONS.has(durationMinutes)) {
      res.status(400).json({ error: 'Unsupported session duration requested.' });
      return;
    }

    const store = await readStore();
    const clinician = store.clinicians.find(
      (c) => c.id === clinicianId && c.verificationStatus === 'verified'
    );
    if (!clinician) {
      res.status(404).json({ error: 'Verified clinician not found.' });
      return;
    }

    const breakdown = calculatePaymentBreakdown(
      clinician,
      store.patient.studentEligible,
      useSlidingScale
    );
    const unsignedQuote: Omit<PaymentQuote, 'signature'> = {
      quoteId: generateEntityId('qt'),
      clinicianId: clinician.id,
      dateISO,
      startTime,
      durationMinutes,
      mode: mode === 'in-person' && clinician.modes.includes('in-person') ? 'in-person' : 'online',
      rateTier: breakdown.rateTier,
      currency: 'USD',
      baseFeeCents: breakdown.baseFeeCents,
      discountCents: breakdown.discountCents,
      subsidyCents: breakdown.subsidyCents,
      platformFeeCents: breakdown.platformFeeCents,
      clinicianPayoutCents: breakdown.clinicianPayoutCents,
      totalDueCents: breakdown.totalDueCents,
      refundPolicy: breakdown.refundPolicy,
      expiresAt: Date.now() + QUOTE_TTL_MS,
    };

    const quote: PaymentQuote = {
      ...unsignedQuote,
      signature: signPaymentQuote(unsignedQuote, PAYMENT_SIGNING_SECRET),
    };

    res.json({
      quote,
      mode: (process.env.STRIPE_SECRET_KEY || '').trim() ? 'stripe_configured' : 'escrow_sandbox',
    });
  });

  app.get('/api/payments', async (req, res) => {
    const session = requireAuth(req, res);
    if (!session) return;

    const store = await readStore();
    const visible =
      session.role === 'patient'
        ? store.paymentTransactions.filter((t) => t.patientId === session.actorId)
        : session.role === 'clinician'
          ? store.paymentTransactions.filter((t) => t.clinicianId === session.actorId)
          : store.paymentTransactions;

    res.json({
      transactions: visible.slice().sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
      summary: summarizeClinicianPayouts(visible),
      providerMode: (process.env.STRIPE_SECRET_KEY || '').trim() ? 'stripe_configured' : 'escrow_sandbox',
    });
  });

  app.get('/api/payments/:id/verify', async (req, res) => {
    const session = requireAuth(req, res);
    if (!session) return;

    const store = await readStore();
    const tx = store.paymentTransactions.find((t) => t.id === req.params.id);
    if (!tx) {
      res.status(404).json({ error: 'Payment transaction not found.' });
      return;
    }

    const authorized =
      session.role === 'admin' ||
      (session.role === 'patient' && tx.patientId === session.actorId) ||
      (session.role === 'clinician' && tx.clinicianId === session.actorId);
    if (!authorized) {
      res.status(403).json({ error: 'FORBIDDEN' });
      return;
    }

    const valid = verifyReceiptIntegrityDigest(tx, PAYMENT_SIGNING_SECRET);
    res.json({
      valid,
      transactionId: tx.id,
      receiptId: tx.receiptId,
      status: tx.status,
      digestPreview: `${tx.integrityDigest.slice(0, 12)}…${tx.integrityDigest.slice(-8)}`,
      checkedAt: new Date().toISOString(),
    });
  });

  app.post('/api/payments/:id/release', async (req, res) => {
    if (!checkRateLimit(paymentRateLimiter, req, res, 'payment-release')) return;
    const session = requireRole(req, res, ['clinician', 'admin']);
    if (!session) return;

    const result = await withStoreLock(async () => {
      const store = await readStore();
      const idx = store.paymentTransactions.findIndex((t) => t.id === req.params.id);
      if (idx === -1) return { status: 404, payload: { error: 'Payment transaction not found.' } };

      const tx = store.paymentTransactions[idx];
      if (session.role === 'clinician' && tx.clinicianId !== session.actorId) {
        return { status: 403, payload: { error: 'FORBIDDEN' } };
      }

      const appt = store.appointments.find((a) => a.id === tx.appointmentId);
      if (!appt || appt.status !== 'completed') {
        return {
          status: 409,
          payload: { error: 'Escrow payout can only be released after the session is completed.' },
        };
      }

      if (!canTransitionPaymentStatus(tx.status, 'captured_to_clinician')) {
        return {
          status: 409,
          payload: { error: `Cannot release payout from status ${tx.status}.` },
        };
      }

      const nowIso = new Date().toISOString();
      const payoutCents = Math.max(0, tx.netRetainedCents - tx.platformFeeCents);
      tx.status = 'captured_to_clinician';
      tx.updatedAt = nowIso;
      tx.events.push({
        id: generateEntityId('ev'),
        timestamp: nowIso,
        type: 'payout_released',
        amountCents: payoutCents,
        actorRole: session.role,
        note: `Released ${payoutCents} cents from escrow to clinician after completed session.`,
      });
      tx.integrityDigest = computeReceiptIntegrityDigest(tx, PAYMENT_SIGNING_SECRET);

      appt.paymentStatus = 'captured_to_clinician';
      appt.updatedAt = nowIso;

      store.auditLogs.push(
        createAuditEntry({
          actorRole: session.role,
          actorId: session.actorId,
          action: 'RELEASE_ESCROW_PAYOUT',
          resourceType: 'payment',
          resourceId: tx.id,
          allowed: true,
          reason: `Released payout (${payoutCents} cents) for receipt ${tx.receiptId}.`,
        })
      );
      await writeStore(store);
      return { status: 200, payload: { transaction: tx, appointment: appt } };
    });

    res.status(result.status).json(result.payload);
  });

  app.post('/api/payments/:id/refund', async (req, res) => {
    if (!checkRateLimit(paymentRateLimiter, req, res, 'payment-refund')) return;
    const session = requireRole(req, res, ['clinician', 'admin']);
    if (!session) return;

    const reason = sanitizeString(req.body?.reason, 240) || 'Refund issued from workspace ledger.';
    const requestedCents = req.body?.amountCents !== undefined ? Number(req.body.amountCents) : undefined;

    const result = await withStoreLock(async () => {
      const store = await readStore();
      const idx = store.paymentTransactions.findIndex((t) => t.id === req.params.id);
      if (idx === -1) return { status: 404, payload: { error: 'Payment transaction not found.' } };

      const tx = store.paymentTransactions[idx];
      if (session.role === 'clinician' && tx.clinicianId !== session.actorId) {
        return { status: 403, payload: { error: 'FORBIDDEN' } };
      }

      const maxRefundable = Math.max(0, tx.grossPaidCents - tx.refundedCents);
      if (maxRefundable <= 0) {
        return { status: 409, payload: { error: 'No refundable balance remains on this receipt.' } };
      }

      const refundCents =
        requestedCents !== undefined
          ? Math.round(requestedCents)
          : maxRefundable;

      if (!Number.isFinite(refundCents) || refundCents <= 0 || refundCents > maxRefundable) {
        return {
          status: 400,
          payload: { error: `Refund amount must be between 1 and ${maxRefundable} cents.` },
        };
      }

      const nextStatus: PaymentLedgerStatus =
        refundCents === maxRefundable ? 'refunded' : 'partially_refunded';
      if (!canTransitionPaymentStatus(tx.status, nextStatus)) {
        return { status: 409, payload: { error: `Cannot refund payment in status ${tx.status}.` } };
      }

      const nowIso = new Date().toISOString();
      tx.refundedCents += refundCents;
      tx.netRetainedCents = Math.max(0, tx.grossPaidCents - tx.refundedCents);
      tx.status = nextStatus;
      tx.refundReason = reason;
      tx.updatedAt = nowIso;
      tx.events.push({
        id: generateEntityId('ev'),
        timestamp: nowIso,
        type: nextStatus === 'refunded' ? 'full_refund' : 'partial_refund',
        amountCents: refundCents,
        actorRole: session.role,
        note: reason,
      });
      tx.integrityDigest = computeReceiptIntegrityDigest(tx, PAYMENT_SIGNING_SECRET);

      const appt = store.appointments.find((a) => a.id === tx.appointmentId);
      if (appt) {
        appt.paymentStatus = mapLedgerToAppointmentPaymentStatus(nextStatus);
        appt.refundPolicyNote = reason;
        appt.updatedAt = nowIso;
      }

      store.auditLogs.push(
        createAuditEntry({
          actorRole: session.role,
          actorId: session.actorId,
          action: nextStatus === 'refunded' ? 'PAYMENT_FULL_REFUND' : 'PAYMENT_PARTIAL_REFUND',
          resourceType: 'payment',
          resourceId: tx.id,
          allowed: true,
          reason: `Refunded ${refundCents} cents on receipt ${tx.receiptId}.`,
        })
      );
      await writeStore(store);
      return { status: 200, payload: { transaction: tx, appointment: appt || null } };
    });

    res.status(result.status).json(result.payload);
  });

  app.post('/api/webhooks/payments', async (req, res) => {
    const webhookSecret = (process.env.PAYMENT_WEBHOOK_SECRET || '').trim();
    if (!webhookSecret) {
      res.status(503).json({
        error: 'WEBHOOK_NOT_CONFIGURED',
        message: 'Set PAYMENT_WEBHOOK_SECRET before enabling payment webhooks.',
      });
      return;
    }

    const rawBody = (req as express.Request & { rawBody?: Buffer }).rawBody;
    const signatureHeader =
      typeof req.headers['stripe-signature'] === 'string'
        ? req.headers['stripe-signature']
        : typeof req.headers['x-aven-signature'] === 'string'
          ? req.headers['x-aven-signature']
          : undefined;

    const sigCheck = verifyPaymentWebhookSignature({
      rawBody: rawBody || JSON.stringify(req.body || {}),
      signatureHeader,
      secret: webhookSecret,
    });
    if (!sigCheck.valid) {
      res.status(401).json({ error: 'INVALID_SIGNATURE', message: sigCheck.reason });
      return;
    }

    const eventId = sanitizeString(req.body?.id, 120);
    const eventType = sanitizeString(req.body?.type, 80);
    const paymentId = sanitizeString(req.body?.paymentId, 80);
    if (!eventId || !eventType || !paymentId) {
      res.status(400).json({ error: 'INVALID_WEBHOOK_PAYLOAD' });
      return;
    }

    const result = await withStoreLock(async () => {
      const store = await readStore();
      if (store.processedWebhookEvents.includes(eventId)) {
        return { status: 200, payload: { ok: true, deduplicated: true } };
      }

      const tx = store.paymentTransactions.find((t) => t.id === paymentId);
      if (!tx) {
        return { status: 404, payload: { error: 'TRANSACTION_NOT_FOUND' } };
      }

      const targetStatus: PaymentLedgerStatus | null =
        eventType === 'payment.captured'
          ? 'captured_to_clinician'
          : eventType === 'payment.refunded'
            ? 'refunded'
            : eventType === 'payment.disputed'
              ? 'disputed'
              : null;

      if (targetStatus && canTransitionPaymentStatus(tx.status, targetStatus)) {
        const nowIso = new Date().toISOString();
        if (targetStatus === 'refunded') {
          tx.refundedCents = tx.grossPaidCents;
          tx.netRetainedCents = 0;
        }
        tx.status = targetStatus;
        tx.updatedAt = nowIso;
        tx.events.push({
          id: generateEntityId('ev'),
          timestamp: nowIso,
          type: 'webhook_received',
          amountCents: tx.netRetainedCents,
          actorRole: 'system',
          note: `Verified webhook event ${eventType} (${eventId}).`,
        });
        tx.integrityDigest = computeReceiptIntegrityDigest(tx, PAYMENT_SIGNING_SECRET);

        const appt = store.appointments.find((a) => a.id === tx.appointmentId);
        if (appt) {
          appt.paymentStatus = mapLedgerToAppointmentPaymentStatus(targetStatus);
          appt.updatedAt = nowIso;
        }
      }

      store.processedWebhookEvents.push(eventId);
      store.auditLogs.push(
        createAuditEntry({
          actorRole: 'admin',
          actorId: 'webhook_verifier',
          action: 'PAYMENT_WEBHOOK',
          resourceType: 'payment',
          resourceId: tx.id,
          allowed: true,
          reason: `Verified webhook ${eventType} (${eventId}).`,
        })
      );
      await writeStore(store);
      return { status: 200, payload: { ok: true, deduplicated: false } };
    });

    res.status(result.status).json(result.payload);
  });

  // --- Appointments (strictly validated + idempotent + signed quote + refund policy enforced) ---

  app.post('/api/appointments', async (req, res) => {
    if (!checkRateLimit(bookingRateLimiter, req, res, 'booking')) return;
    const session = requireRole(req, res, ['patient']);
    if (!session) return;

    const rawIdempKey = req.headers['idempotency-key'];
    const idempotencyKey =
      rawIdempKey !== undefined
        ? isValidIdempotencyKey(rawIdempKey)
          ? rawIdempKey.trim()
          : null
        : undefined;
    if (idempotencyKey === null) {
      res.status(400).json({
        error: 'INVALID_IDEMPOTENCY_KEY',
        message: 'Idempotency-Key must be 16-128 characters using letters, digits, ., _, :, or -.',
      });
      return;
    }

    const result = await withStoreLock(async () => {
      const store = await readStore();
      if (store.patient.id !== session.actorId) {
        return { status: 403, payload: { error: 'FORBIDDEN' } };
      }

      const body = (req.body ?? {}) as Record<string, unknown>;
      const clinicianId = sanitizeString(body.clinicianId, 80);
      const dateISO = sanitizeString(body.dateISO, 10);
      const startTime = sanitizeString(body.startTime, 5);
      const durationMinutes = Number(body.durationMinutes ?? 50);
      const timezone = sanitizeString(body.timezone, 64) || 'America/Los_Angeles';
      const mode: ConsultationMode =
        typeof body.mode === 'string' && ALLOWED_CONSULTATION_MODES.has(body.mode as ConsultationMode)
          ? (body.mode as ConsultationMode)
          : 'online';
      const type: Appointment['type'] =
        body.type === 'urgent_support' ? 'urgent_support' : 'scheduled';
      const reasonSummary = sanitizeString(body.reasonSummary, 500);
      const useSlidingScale = Boolean(body.useSlidingScale);

      const requestFingerprint = hashRequestFingerprint({
        actorId: session.actorId,
        clinicianId,
        dateISO,
        startTime,
        durationMinutes,
        mode,
        type,
        useSlidingScale,
      });

      if (idempotencyKey) {
        const scopedKey = `${session.actorId}:${idempotencyKey}`;
        const existingRecord = store.idempotencyRecords[scopedKey];
        if (existingRecord && Date.now() - existingRecord.createdAt < IDEMPOTENCY_TTL_MS) {
          if (existingRecord.fingerprint !== requestFingerprint) {
            return {
              status: 409,
              payload: {
                error: 'IDEMPOTENCY_KEY_REUSED',
                message: 'This idempotency key was already used with different booking details.',
              },
            };
          }
          return {
            status: existingRecord.status,
            payload: existingRecord.payload,
            replayed: true,
          };
        }
      }

      if (!isValidISODate(dateISO) || !isValidHHMM(startTime)) {
        return { status: 400, payload: { error: 'Invalid date or time format.' } };
      }
      if (!ALLOWED_DURATIONS.has(durationMinutes)) {
        return { status: 400, payload: { error: 'Unsupported session duration requested.' } };
      }

      const crisisCheck = detectCrisisSignals(reasonSummary);
      if (crisisCheck.triggered && crisisCheck.severity === 'urgent') {
        return {
          status: 422,
          payload: {
            error: 'IMMEDIATE_CRISIS_ESCALATION',
            message:
              'Routine appointment booking is not a substitute for emergency support. Please reach immediate human assistance below.',
            crisis: crisisCheck,
            helpline: getHelplineForCountry(store.patient.country),
          },
        };
      }

      const clinician = store.clinicians.find((c) => c.id === clinicianId);
      if (!clinician || clinician.verificationStatus !== 'verified') {
        return {
          status: 400,
          payload: { error: 'Selected professional is not verified for clinical bookings.' },
        };
      }

      const safeguarding = evaluateSafeguarding(store.patient.ageGroup, store.patient.country);
      if (safeguarding.requiresGuardianConsent && store.patient.guardianConsentStatus !== 'verified') {
        return {
          status: 403,
          payload: {
            error: 'GUARDIAN_CONSENT_REQUIRED',
            message: safeguarding.legalBasisNote,
            safeguarding,
          },
        };
      }

      if (type === 'urgent_support' && !clinician.availability.availableNow) {
        return {
          status: 409,
          payload: {
            error:
              'This professional is not currently marked Available Now. Please select an open scheduled slot or another available clinician.',
          },
        };
      }

      const resolvedMode: ConsultationMode =
        mode === 'in-person' && clinician.modes.includes('in-person') ? 'in-person' : 'online';

      // Verify signed quote if provided (protects against price drift & tampered totals)
      const authoritativeBreakdown = calculatePaymentBreakdown(
        clinician,
        store.patient.studentEligible,
        useSlidingScale
      );
      let verifiedQuoteId: string | undefined;
      if (body.quote !== undefined) {
        const check = verifyPaymentQuote(body.quote, PAYMENT_SIGNING_SECRET);
        if (!check.valid || !check.parsed) {
          return {
            status: 409,
            payload: {
              error: 'QUOTE_INVALID_OR_EXPIRED',
              message: check.reason || 'Your checkout quote expired or changed. Please refresh.',
            },
          };
        }
        const q = check.parsed;
        if (
          q.clinicianId !== clinician.id ||
          q.dateISO !== dateISO ||
          q.startTime !== startTime ||
          q.durationMinutes !== durationMinutes ||
          q.mode !== resolvedMode ||
          q.rateTier !== authoritativeBreakdown.rateTier ||
          q.totalDueCents !== authoritativeBreakdown.totalDueCents
        ) {
          return {
            status: 409,
            payload: {
              error: 'QUOTE_MISMATCH',
              message: 'Session pricing or details changed since this quote was issued. Please refresh and confirm.',
            },
          };
        }
        verifiedQuoteId = q.quoteId;
      }

      const slotCheck = isSlotAvailableForClinician(
        clinician,
        store.appointments,
        dateISO,
        startTime,
        durationMinutes
      );
      if (!slotCheck.available) {
        return {
          status: 409,
          payload: { error: slotCheck.reason || 'Selected time slot is no longer available.' },
        };
      }

      const legacyPrice = calculateSessionPrice(
        clinician,
        store.patient.studentEligible,
        useSlidingScale
      );
      const clinic = clinician.clinicId
        ? store.clinics.find((cl) => cl.id === clinician.clinicId)
        : undefined;

      const tones: Appointment['colorTone'][] = ['blue', 'mint', 'lavender', 'rose', 'amber'];
      const nowIso = new Date().toISOString();
      const appointmentId = generateEntityId('appt');
      const receiptId = generateReceiptId();
      const transactionId = generateEntityId('pay');
      const initialLedgerStatus: PaymentLedgerStatus =
        authoritativeBreakdown.rateTier === 'sliding_scale'
          ? 'sliding_scale_subsidized'
          : 'held_in_escrow';

      const transaction: PaymentTransaction = {
        id: transactionId,
        receiptId,
        appointmentId,
        patientId: store.patient.id,
        clinicianId: clinician.id,
        clinicianName: clinician.name,
        currency: 'USD',
        rateTier: authoritativeBreakdown.rateTier,
        baseFeeCents: authoritativeBreakdown.baseFeeCents,
        discountCents: authoritativeBreakdown.discountCents,
        subsidyCents: authoritativeBreakdown.subsidyCents,
        platformFeeCents: authoritativeBreakdown.platformFeeCents,
        clinicianPayoutCents: authoritativeBreakdown.clinicianPayoutCents,
        grossPaidCents: authoritativeBreakdown.totalDueCents,
        refundedCents: 0,
        netRetainedCents: authoritativeBreakdown.totalDueCents,
        status: initialLedgerStatus,
        provider: (process.env.STRIPE_SECRET_KEY || '').trim() ? 'stripe' : 'aven_escrow_sandbox',
        idempotencyKey,
        quoteId: verifiedQuoteId,
        integrityDigest: '',
        refundPolicySummary: authoritativeBreakdown.refundPolicy,
        events: [
          ...(verifiedQuoteId
            ? [
                {
                  id: generateEntityId('ev'),
                  timestamp: nowIso,
                  type: 'quoted' as const,
                  amountCents: authoritativeBreakdown.totalDueCents,
                  actorRole: 'system' as const,
                  note: `Signed quote ${verifiedQuoteId} verified server-side.`,
                },
              ]
            : []),
          {
            id: generateEntityId('ev'),
            timestamp: nowIso,
            type: 'escrow_held',
            amountCents: authoritativeBreakdown.totalDueCents,
            actorRole: 'patient',
            note:
              authoritativeBreakdown.rateTier === 'sliding_scale'
                ? 'Sliding-scale payment held in escrow; community subsidy applied.'
                : 'Session fee authorized and held in escrow ledger.',
          },
        ],
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      transaction.integrityDigest = computeReceiptIntegrityDigest(
        transaction,
        PAYMENT_SIGNING_SECRET
      );

      const appointment: Appointment = {
        id: appointmentId,
        patientId: store.patient.id,
        patientName: store.patient.displayName,
        clinicianId: clinician.id,
        clinicianName: clinician.name,
        clinicianPhotoUrl: clinician.photoUrl,
        clinicianCategory: clinician.category,
        dateISO,
        startTime,
        durationMinutes,
        timezone,
        mode: resolvedMode,
        clinicName: resolvedMode === 'in-person' && clinic ? clinic.name : undefined,
        type,
        status: type === 'urgent_support' ? 'confirmed' : 'pending',
        reasonSummary: reasonSummary || 'General wellbeing consultation',
        pricePaid: Number((authoritativeBreakdown.totalDueCents / 100).toFixed(2)),
        studentDiscountApplied: store.patient.studentEligible && authoritativeBreakdown.rateTier === 'student',
        paymentStatus: mapLedgerToAppointmentPaymentStatus(initialLedgerStatus),
        paymentTransactionId: transactionId,
        refundPolicyNote: legacyPrice.refundPolicy,
        receiptId,
        colorTone: tones[store.appointments.length % tones.length],
        createdAt: nowIso,
        updatedAt: nowIso,
      };

      store.appointments.push(appointment);
      store.paymentTransactions.unshift(transaction);
      store.notifications.unshift({
        id: generateEntityId('notif'),
        userId: store.patient.id,
        createdAt: nowIso,
        read: false,
        category: 'billing',
        fullTitle:
          appointment.status === 'confirmed'
            ? `Immediate session confirmed with ${clinician.name}`
            : `Request sent to ${clinician.name} for ${appointment.dateISO} at ${appointment.startTime}`,
        fullBody: `Receipt ${appointment.receiptId} ($${appointment.pricePaid.toFixed(2)} held in escrow). ${authoritativeBreakdown.refundPolicy}`,
        discreetTitle: 'Schedule update on Aven',
        discreetBody: `Your ${appointment.dateISO} · ${appointment.startTime} calendar request is recorded.`,
      });
      store.auditLogs.push(
        createAuditEntry({
          actorRole: 'patient',
          actorId: store.patient.id,
          action: 'PAYMENT_ESCROW_AUTHORIZED',
          resourceType: 'payment',
          resourceId: transaction.id,
          allowed: true,
          reason: `Held ${transaction.grossPaidCents} cents (${transaction.rateTier}) for receipt ${receiptId}.`,
        })
      );

      const responsePayload = { appointment, transaction };
      if (idempotencyKey) {
        store.idempotencyRecords[`${session.actorId}:${idempotencyKey}`] = {
          fingerprint: requestFingerprint,
          status: 201,
          payload: responsePayload,
          createdAt: Date.now(),
        };
      }
      await writeStore(store);
      return { status: 201, payload: responsePayload, replayed: false };
    });

    if (result.replayed) {
      res.setHeader('Idempotency-Replayed', 'true');
    }
    res.status(result.status).json(result.payload);
  });

  app.patch('/api/appointments/:id', async (req, res) => {
    const session = requireRole(req, res, ['patient', 'clinician']);
    if (!session) return;

    const result = await withStoreLock(async () => {
      const store = await readStore();
      const idx = store.appointments.findIndex((a) => a.id === req.params.id);
      if (idx === -1) {
        return { status: 404, payload: { error: 'Appointment not found.' } };
      }

      const existing = store.appointments[idx];
      const isOwningPatient = session.role === 'patient' && existing.patientId === session.actorId;
      const isAssignedClinician =
        session.role === 'clinician' && existing.clinicianId === session.actorId;
      if (!isOwningPatient && !isAssignedClinician) {
        store.auditLogs.push(
          createAuditEntry({
            actorRole: session.role,
            actorId: session.actorId,
            action: 'UPDATE_APPOINTMENT',
            resourceType: 'appointment',
            resourceId: existing.id,
            allowed: false,
            reason: 'Unauthorized caller attempted to modify another user appointment.',
          })
        );
        await writeStore(store);
        return { status: 403, payload: { error: 'FORBIDDEN' } };
      }

      const body = (req.body ?? {}) as Record<string, unknown>;
      const action = sanitizeString(body.action, 32);
      const dateISO = sanitizeString(body.dateISO, 10);
      const startTime = sanitizeString(body.startTime, 5);
      const requestedStatus = sanitizeString(body.status, 32) as AppointmentStatus;
      const clinician = store.clinicians.find((c) => c.id === existing.clinicianId);
      let updatedTx: PaymentTransaction | null = null;
      let refundDecision = null;

      if (action === 'reschedule') {
        if (!isValidISODate(dateISO) || !isValidHHMM(startTime) || !clinician) {
          return { status: 400, payload: { error: 'Valid date and time are required to reschedule.' } };
        }
        if (!canTransitionAppointmentStatus(existing.status, 'confirmed')) {
          return { status: 409, payload: { error: `Cannot reschedule a ${existing.status} appointment.` } };
        }
        const slotCheck = isSlotAvailableForClinician(
          clinician,
          store.appointments,
          dateISO,
          startTime,
          existing.durationMinutes,
          existing.id
        );
        if (!slotCheck.available) {
          return {
            status: 409,
            payload: { error: slotCheck.reason || 'New slot conflicts with another booking.' },
          };
        }
        // Patients rescheduling a pending request cannot self-confirm it; only clinicians confirm.
        const nextStatus: AppointmentStatus =
          existing.status === 'pending' && session.role === 'patient' ? 'pending' : 'confirmed';
        store.appointments[idx] = {
          ...existing,
          dateISO,
          startTime,
          status: nextStatus,
          updatedAt: new Date().toISOString(),
        };
      } else if (action === 'cancel' || (requestedStatus === 'cancelled' && isAssignedClinician)) {
        if (!canTransitionAppointmentStatus(existing.status, 'cancelled')) {
          return { status: 409, payload: { error: `Cannot cancel a ${existing.status} appointment.` } };
        }

        const tx = store.paymentTransactions.find((t) => t.appointmentId === existing.id);
        const grossPaidCents = tx ? tx.grossPaidCents : dollarsToCents(existing.pricePaid);
        refundDecision = evaluateRefundPolicy({
          appointmentDateISO: existing.dateISO,
          appointmentStartTime: existing.startTime,
          appointmentStatus: existing.status,
          actorRole: session.role,
          grossPaidCents,
          subsidyCents: tx?.subsidyCents ?? 0,
        });

        const nowIso = new Date().toISOString();
        if (tx && refundDecision.allowed && canTransitionPaymentStatus(tx.status, refundDecision.nextPaymentStatus)) {
          tx.refundedCents = Math.min(tx.grossPaidCents, refundDecision.refundCents);
          tx.netRetainedCents = Math.max(0, tx.grossPaidCents - tx.refundedCents);
          tx.status = refundDecision.nextPaymentStatus;
          tx.refundReason = refundDecision.reason;
          tx.updatedAt = nowIso;
          tx.events.push({
            id: generateEntityId('ev'),
            timestamp: nowIso,
            type: refundDecision.nextPaymentStatus === 'refunded' ? 'full_refund' : 'partial_refund',
            amountCents: refundDecision.refundCents,
            actorRole: session.role,
            note: refundDecision.reason,
          });
          tx.integrityDigest = computeReceiptIntegrityDigest(tx, PAYMENT_SIGNING_SECRET);
          updatedTx = tx;
        }

        store.appointments[idx] = {
          ...existing,
          status: 'cancelled',
          paymentStatus: mapLedgerToAppointmentPaymentStatus(refundDecision.nextPaymentStatus),
          refundPolicyNote: refundDecision.reason,
          updatedAt: nowIso,
        };
      } else if (requestedStatus && isAssignedClinician) {
        if (!canTransitionAppointmentStatus(existing.status, requestedStatus)) {
          return {
            status: 409,
            payload: { error: `Invalid transition from ${existing.status} to ${requestedStatus}.` },
          };
        }
        store.appointments[idx] = {
          ...existing,
          status: requestedStatus,
          updatedAt: new Date().toISOString(),
        };
      } else {
        return {
          status: 400,
          payload: { error: 'Unsupported appointment action or insufficient role for status change.' },
        };
      }

      store.notifications.unshift({
        id: generateEntityId('notif'),
        userId: existing.patientId,
        createdAt: new Date().toISOString(),
        read: false,
        category: refundDecision ? 'billing' : 'appointment',
        fullTitle: `Appointment updated: ${store.appointments[idx].clinicianName} (${store.appointments[idx].status})`,
        fullBody: refundDecision
          ? refundDecision.reason
          : `${store.appointments[idx].dateISO} at ${store.appointments[idx].startTime}`,
        discreetTitle: 'Calendar item updated',
        discreetBody: `Status changed for ${store.appointments[idx].dateISO}.`,
      });
      store.auditLogs.push(
        createAuditEntry({
          actorRole: session.role,
          actorId: session.actorId,
          action: action ? `APPOINTMENT_${action.toUpperCase()}` : `APPOINTMENT_${requestedStatus.toUpperCase()}`,
          resourceType: refundDecision ? 'payment' : 'appointment',
          resourceId: updatedTx?.id || existing.id,
          allowed: true,
          reason: refundDecision
            ? refundDecision.reason
            : `Updated appointment status to ${store.appointments[idx].status}.`,
        })
      );

      await writeStore(store);
      return {
        status: 200,
        payload: {
          appointment: store.appointments[idx],
          transaction: updatedTx,
          refundDecision,
        },
      };
    });

    res.status(result.status).json(result.payload);
  });

  // --- Private Wellbeing Journal & Clinician-Guided Care Plan ---

  app.post('/api/wellbeing/journal', async (req, res) => {
    const session = requireRole(req, res, ['patient']);
    if (!session) return;

    const result = await withStoreLock(async () => {
      const store = await readStore();
      const body = (req.body ?? {}) as Record<string, unknown>;
      const moodLabel =
        typeof body.moodLabel === 'string' &&
        ALLOWED_MOOD_LABELS.has(body.moodLabel as JournalEntry['moodLabel'])
          ? (body.moodLabel as JournalEntry['moodLabel'])
          : 'Reflective';
      const moodEmoji = sanitizeString(body.moodEmoji, 12) || '🙂';
      const rawScore = Number(body.moodScoreVisual ?? 3);
      const moodScoreVisual = Number.isFinite(rawScore)
        ? Math.max(1, Math.min(5, Math.round(rawScore)))
        : 3;
      const promptUsed = sanitizeString(body.promptUsed, 200) || 'How are you feeling today?';
      const content = sanitizeString(body.content, 5000);
      const sharedWithClinician = Boolean(body.sharedWithClinician);

      if (!content) {
        return { status: 400, payload: { error: 'Please write a short reflection before saving.' } };
      }

      const crisisCheck = detectCrisisSignals(content);
      const entry: JournalEntry = {
        id: generateEntityId('jrn'),
        patientId: session.actorId,
        dateISO: new Date().toISOString().slice(0, 10),
        moodLabel,
        moodEmoji,
        moodScoreVisual,
        promptUsed,
        content,
        sharedWithClinician,
        createdAt: new Date().toISOString(),
      };

      store.journalEntries.unshift(entry);
      await writeStore(store);
      return {
        status: 201,
        payload: {
          entry,
          crisis: crisisCheck.triggered ? crisisCheck : null,
          helpline: crisisCheck.triggered ? getHelplineForCountry(store.patient.country) : null,
        },
      };
    });

    res.status(result.status).json(result.payload);
  });

  app.patch('/api/wellbeing/journal/:id/privacy', async (req, res) => {
    const session = requireRole(req, res, ['patient']);
    if (!session) return;

    const result = await withStoreLock(async () => {
      const store = await readStore();
      const idx = store.journalEntries.findIndex(
        (j) => j.id === req.params.id && j.patientId === session.actorId
      );
      if (idx === -1) return { status: 404, payload: { error: 'Entry not found.' } };
      store.journalEntries[idx].sharedWithClinician = Boolean(req.body?.sharedWithClinician);
      await writeStore(store);
      return { status: 200, payload: { entry: store.journalEntries[idx] } };
    });
    res.status(result.status).json(result.payload);
  });

  app.delete('/api/wellbeing/journal/:id', async (req, res) => {
    const session = requireRole(req, res, ['patient']);
    if (!session) return;

    const result = await withStoreLock(async () => {
      const store = await readStore();
      const idx = store.journalEntries.findIndex(
        (j) => j.id === req.params.id && j.patientId === session.actorId
      );
      if (idx === -1) return { status: 404, payload: { error: 'Entry not found.' } };
      store.journalEntries.splice(idx, 1);
      await writeStore(store);
      return { status: 200, payload: { ok: true } };
    });
    res.status(result.status).json(result.payload);
  });

  app.post('/api/wellbeing/care-plan/toggle', async (req, res) => {
    const session = requireRole(req, res, ['patient']);
    if (!session) return;

    const result = await withStoreLock(async () => {
      const store = await readStore();
      if (store.carePlan.patientId !== session.actorId) {
        return { status: 403, payload: { error: 'FORBIDDEN' } };
      }
      const itemId = sanitizeString(req.body?.itemId, 80);
      const item = store.carePlan.items.find((i) => i.id === itemId);
      if (!item) return { status: 404, payload: { error: 'Care plan item not found.' } };
      item.completed = !item.completed;
      item.updatedAt = new Date().toISOString();
      await writeStore(store);
      return { status: 200, payload: { carePlan: store.carePlan } };
    });
    res.status(result.status).json(result.payload);
  });

  app.post('/api/wellbeing/resources/toggle', async (req, res) => {
    const session = requireRole(req, res, ['patient']);
    if (!session) return;

    const result = await withStoreLock(async () => {
      const store = await readStore();
      const moduleId = sanitizeString(req.body?.moduleId, 80);
      if (!moduleId) return { status: 400, payload: { error: 'moduleId required' } };
      if (!store.wellbeingModules.some((m) => m.id === moduleId)) {
        return { status: 404, payload: { error: 'Wellbeing module not found.' } };
      }
      if (store.savedResourceIds.includes(moduleId)) {
        store.savedResourceIds = store.savedResourceIds.filter((id) => id !== moduleId);
      } else {
        store.savedResourceIds.push(moduleId);
      }
      await writeStore(store);
      return { status: 200, payload: { savedResourceIds: store.savedResourceIds } };
    });
    res.status(result.status).json(result.payload);
  });

  // --- Clinician Workspace Routes (strictly server-verified role & ownership) ---

  app.post('/api/clinician/care-plan/items', async (req, res) => {
    const session = requireRole(req, res, ['clinician']);
    if (!session) return;

    const { role, actorId } = session;
    const result = await withStoreLock(async () => {
      const store = await readStore();
      const authorizedPatients = getAuthorizedPatientIdsForClinician(store, actorId);
      const decision = enforceRecordAccess({
        actorRole: role,
        actorId,
        targetPatientId: store.carePlan.patientId,
        authorizedPatientIdsForClinician: authorizedPatients,
      });

      store.auditLogs.push(
        createAuditEntry({
          actorRole: role,
          actorId,
          action: 'ADD_CARE_PLAN_ITEM',
          resourceType: 'care_plan',
          resourceId: store.carePlan.id,
          allowed: decision.allowed,
          reason: decision.reason,
        })
      );

      if (!decision.allowed) {
        await writeStore(store);
        return { status: 403, payload: { error: 'FORBIDDEN', reason: decision.reason } };
      }

      const clinician = store.clinicians.find((c) => c.id === actorId);
      const title = sanitizeString(req.body?.title, 120);
      const description = sanitizeString(req.body?.description, 500);
      const frequency = sanitizeString(req.body?.frequency, 60) || 'Daily';
      const rawCat = sanitizeString(req.body?.category, 24);
      const category = ALLOWED_CARE_PLAN_CATEGORIES.has(rawCat as 'exercise')
        ? (rawCat as CarePlan['items'][number]['category'])
        : 'exercise';

      if (!title || !description) {
        return { status: 400, payload: { error: 'Title and description are required.' } };
      }

      store.carePlan.items.push({
        id: generateEntityId('cp_item'),
        title,
        category,
        description,
        frequency,
        completed: false,
        assignedByClinicianName: clinician?.name || 'Treating Clinician',
        updatedAt: new Date().toISOString(),
      });
      await writeStore(store);
      return { status: 201, payload: { carePlan: store.carePlan } };
    });

    res.status(result.status).json(result.payload);
  });

  app.patch('/api/clinician/availability', async (req, res) => {
    const session = requireRole(req, res, ['clinician']);
    if (!session) return;

    const validation = validateAvailabilityUpdate((req.body ?? {}) as Record<string, unknown>);
    if (!validation.ok || !validation.data) {
      res.status(400).json({ error: validation.error || 'Invalid availability update.' });
      return;
    }

    const result = await withStoreLock(async () => {
      const store = await readStore();
      const clinician = store.clinicians.find((c) => c.id === session.actorId);
      if (!clinician) return { status: 404, payload: { error: 'Clinician not found.' } };

      const updates = validation.data!;
      const nextStart = updates.startHour ?? clinician.availability.startHour;
      const nextEnd = updates.endHour ?? clinician.availability.endHour;
      if (nextStart >= nextEnd) {
        return { status: 400, payload: { error: 'Shift startHour must be earlier than endHour.' } };
      }

      clinician.availability = {
        ...clinician.availability,
        availableNow: updates.availableNow ?? clinician.availability.availableNow,
        startHour: nextStart,
        endHour: nextEnd,
        breakStartHour: updates.breakStartHour ?? clinician.availability.breakStartHour,
        breakEndHour: updates.breakEndHour ?? clinician.availability.breakEndHour,
        workingDays: updates.workingDays ?? clinician.availability.workingDays,
      };
      if (updates.priceStandard !== undefined) clinician.priceStandard = updates.priceStandard;
      if (updates.priceStudent !== undefined) clinician.priceStudent = updates.priceStudent;

      store.auditLogs.push(
        createAuditEntry({
          actorRole: session.role,
          actorId: session.actorId,
          action: 'UPDATE_AVAILABILITY',
          resourceType: 'auth',
          resourceId: clinician.id,
          allowed: true,
          reason: `Updated shift ${nextStart}:00-${nextEnd}:00, availableNow=${clinician.availability.availableNow}.`,
        })
      );
      await writeStore(store);
      return { status: 200, payload: { clinician } };
    });

    res.status(result.status).json(result.payload);
  });

  app.get('/api/clinician/patient-records/:patientId', async (req, res) => {
    const session = requireRole(req, res, ['clinician', 'admin']);
    if (!session) return;

    const { role, actorId } = session;
    const result = await withStoreLock(async () => {
      const store = await readStore();
      const targetPatientId = sanitizeString(req.params.patientId, 80);
      const authorizedPatients =
        role === 'clinician' ? getAuthorizedPatientIdsForClinician(store, actorId) : [];

      const decision = enforceRecordAccess({
        actorRole: role,
        actorId,
        targetPatientId,
        authorizedPatientIdsForClinician: authorizedPatients,
      });

      store.auditLogs.push(
        createAuditEntry({
          actorRole: role,
          actorId,
          action: 'READ_PATIENT_RECORDS',
          resourceType: 'clinical_record',
          resourceId: targetPatientId,
          allowed: decision.allowed,
          reason: decision.reason,
        })
      );
      await writeStore(store);

      if (!decision.allowed) {
        return {
          status: 403,
          payload: { error: 'UNAUTHORIZED_ACCESS_BLOCKED', reason: decision.reason },
        };
      }

      const sharedJournals = store.journalEntries.filter(
        (j) => j.patientId === targetPatientId && j.sharedWithClinician
      );
      const patientAppointments = store.appointments.filter(
        (a) => a.patientId === targetPatientId && a.clinicianId === actorId
      );

      return {
        status: 200,
        payload: {
          patientSummary: {
            id: store.patient.id,
            displayName: store.patient.displayName,
            ageGroup: store.patient.ageGroup,
            concerns: store.patient.concerns,
            guardianConsentStatus: store.patient.guardianConsentStatus,
          },
          sharedJournals,
          appointments: patientAppointments,
          carePlan: store.carePlan.patientId === targetPatientId ? store.carePlan : null,
        },
      };
    });

    res.status(result.status).json(result.payload);
  });

  app.get('/api/audit-logs', async (req, res) => {
    const session = requireAuth(req, res);
    if (!session) return;
    const store = await readStore();
    const filtered = filterAuditLogsForSession(store.auditLogs, session, store);
    const rawLimit = Number(req.query.limit);
    const rawOffset = Number(req.query.offset);
    const limit = Number.isInteger(rawLimit) && rawLimit > 0 ? Math.min(rawLimit, 100) : 30;
    const offset = Number.isInteger(rawOffset) && rawOffset >= 0 ? rawOffset : 0;
    const page = filtered.slice(offset, offset + limit);
    res.json({
      auditLogs: page,
      pagination: {
        total: filtered.length,
        limit,
        offset,
        hasMore: offset + page.length < filtered.length,
      },
    });
  });

  app.patch('/api/notifications/read-all', async (req, res) => {
    const session = requireRole(req, res, ['patient']);
    if (!session) return;
    const notifications = await withStoreLock(async () => {
      const store = await readStore();
      store.notifications = store.notifications.map((n) =>
        n.userId === session.actorId ? { ...n, read: true } : n
      );
      await writeStore(store);
      return store.notifications.filter((n) => n.userId === session.actorId);
    });
    res.json({ notifications });
  });

  // Clean JSON error handling for malformed payloads & unexpected API errors
  app.use((err: unknown, req: express.Request, res: express.Response, next: express.NextFunction) => {
    if (err instanceof SyntaxError && 'body' in err) {
      logServerEvent('warn', 'invalid_json_payload', { path: req.path, method: req.method });
      res.status(400).json({ error: 'INVALID_JSON', message: 'Request body must be valid JSON.' });
      return;
    }
    logServerEvent('error', 'unhandled_express_error', { path: req.path, method: req.method, error: err });
    if (req.path.startsWith('/api/')) {
      res.status(500).json({ error: 'INTERNAL_ERROR', message: 'An unexpected server error occurred.' });
      return;
    }
    next(err);
  });

  const distDir = path.resolve(process.cwd(), 'dist');
  const distIndexPath = path.join(distDir, 'index.html');
  let serveStatic = process.env.NODE_ENV === 'production';

  if (!serveStatic) {
    try {
      const { createServer: createViteServer } = await import('vite');
      const vite = await createViteServer({
        server: { middlewareMode: true, hmr: false },
        appType: 'spa',
      });
      app.use(vite.middlewares);
    } catch (err) {
      console.warn('Vite middleware unavailable; falling back to static dist/ build:', err);
      serveStatic = true;
    }
  }

  if (serveStatic) {
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(distIndexPath, (err) => {
        if (err && !res.headersSent) {
          res.status(503).send('Application build not found.');
        }
      });
    });
  }

  const rawPort = Number(process.env.PORT);
  const port = Number.isInteger(rawPort) && rawPort > 0 && rawPort <= 65535 ? rawPort : 3000;
  const server = app.listen(port, '0.0.0.0', () => {
    console.log(`Aven server listening on http://0.0.0.0:${port}`);
  });

  server.on('error', (err) => {
    console.error('Server failed to bind port:', err);
    process.exit(1);
  });

  const shutdown = (signal: string) => {
    console.log(`Received ${signal}; shutting down gracefully.`);
    server.close(() => {
      process.exit(0);
    });
    setTimeout(() => {
      process.exit(0);
    }, 5000).unref();
  };

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}

startServer().catch((err) => {
  console.error('Failed to start Aven server:', err);
  process.exit(1);
});
