export type LogLevel = 'info' | 'warn' | 'error';

const REDACTED_KEYS = new Set([
  'authorization',
  'cookie',
  'set-cookie',
  'token',
  'accesstoken',
  'refreshtoken',
  'secret',
  'password',
  'passcode',
  'apikey',
  'api_key',
  'signature',
  'stripe-signature',
  'guardianemail',
  'email',
  'content',
  'message',
  'reasonsummary',
  'journal',
]);

export function redactSensitiveData(value: unknown, depth = 0): unknown {
  if (depth > 4) return '[TRUNCATED]';
  if (value === null || value === undefined) return value;
  if (typeof value === 'string') {
    if (/^Bearer\s+\S+/i.test(value)) return 'Bearer [REDACTED]';
    if (value.length > 300) return `${value.slice(0, 300)}...[TRUNCATED]`;
    return value;
  }
  if (typeof value === 'number' || typeof value === 'boolean') return value;
  if (value instanceof Error) {
    return {
      name: value.name,
      message: redactSensitiveData(value.message, depth + 1),
    };
  }
  if (Array.isArray(value)) {
    return value.slice(0, 20).map((item) => redactSensitiveData(item, depth + 1));
  }
  if (typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      const normalized = k.toLowerCase().replace(/[^a-z0-9_-]/g, '');
      if (REDACTED_KEYS.has(normalized) || normalized.includes('secret') || normalized.includes('token') || normalized.includes('passcode') || normalized.includes('password')) {
        out[k] = '[REDACTED]';
      } else {
        out[k] = redactSensitiveData(v, depth + 1);
      }
    }
    return out;
  }
  return String(value);
}

export interface StructuredLogEntry {
  ts: string;
  level: LogLevel;
  service: string;
  event: string;
  meta?: Record<string, unknown>;
}

export function createStructuredLog(
  service: string,
  level: LogLevel,
  event: string,
  meta?: Record<string, unknown>
): StructuredLogEntry {
  return {
    ts: new Date().toISOString(),
    level,
    service,
    event,
    ...(meta ? { meta: redactSensitiveData(meta) as Record<string, unknown> } : {}),
  };
}

export function logServerEvent(
  level: LogLevel,
  event: string,
  meta?: Record<string, unknown>
): void {
  const entry = createStructuredLog('aven-api', level, event, meta);
  const line = JSON.stringify(entry);
  if (level === 'error') {
    console.error(line);
  } else if (level === 'warn') {
    console.warn(line);
  } else {
    console.log(line);
  }
}
