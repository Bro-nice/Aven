import crypto from 'node:crypto';
export {
  escapeCsvCell,
  escapePromptTag,
  extractJsonObject,
  isSafeExternalUrl,
  sanitizeChatHistory,
} from './sanitize.ts';

/**
 * Constant-time password hashing & verification using scrypt.
 */
export function hashSecret(secret: string, saltHex?: string): { hash: string; salt: string } {
  const salt = saltHex || crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(secret, salt, 64).toString('hex');
  return { hash: derived, salt };
}

export function verifySecret(secret: string, expectedHash: string, salt: string): boolean {
  if (!secret || !expectedHash || !salt) return false;
  const derived = crypto.scryptSync(secret, salt, 64);
  const expectedBuf = Buffer.from(expectedHash, 'hex');
  if (derived.length !== expectedBuf.length) return false;
  return crypto.timingSafeEqual(derived, expectedBuf);
}

/**
 * Generate cryptographically strong opaque receipt codes and tokens.
 */
export function generateReceiptId(year = new Date().getUTCFullYear()): string {
  const num = crypto.randomInt(100000, 999999);
  return `RCP-${year}-${num}`;
}

export function generateSessionToken(): string {
  return crypto.randomBytes(32).toString('base64url');
}

/**
 * Hash a bearer token before storing server-side in memory/maps so raw tokens
 * are never echoed or retained directly.
 */
export function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

export function generateVerificationCode(): string {
  return String(crypto.randomInt(100000, 999999));
}

export function generateEntityId(prefix: string): string {
  return `${prefix}_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`;
}

export function safeCompareSecrets(candidate: string, expected: string): boolean {
  if (!candidate || !expected) return false;
  const a = crypto.createHash('sha256').update(candidate).digest();
  const b = crypto.createHash('sha256').update(expected).digest();
  return crypto.timingSafeEqual(a, b);
}

/**
 * Sliding-window in-memory rate limiter for Express routes or pure logic testing.
 */
export class SlidingWindowRateLimiter {
  private hits = new Map<string, number[]>();
  private readonly maxRequests: number;
  private readonly windowMs: number;

  constructor(maxRequests: number, windowMs: number) {
    this.maxRequests = maxRequests;
    this.windowMs = windowMs;
  }

  allow(key: string, nowMs = Date.now()): { allowed: boolean; retryAfterMs: number } {
    const cutoff = nowMs - this.windowMs;
    const prev = this.hits.get(key) || [];
    const active = prev.filter((ts) => ts > cutoff);

    if (active.length >= this.maxRequests) {
      const oldest = active[0];
      const retryAfterMs = Math.max(1000, oldest + this.windowMs - nowMs);
      this.hits.set(key, active);
      return { allowed: false, retryAfterMs };
    }

    active.push(nowMs);
    this.hits.set(key, active);
    if (this.hits.size > 5000) {
      this.prune(nowMs);
    }
    return { allowed: true, retryAfterMs: 0 };
  }

  private prune(nowMs: number): void {
    const cutoff = nowMs - this.windowMs;
    for (const [key, timestamps] of this.hits.entries()) {
      const active = timestamps.filter((ts) => ts > cutoff);
      if (active.length === 0) {
        this.hits.delete(key);
      } else {
        this.hits.set(key, active);
      }
    }
  }
}
