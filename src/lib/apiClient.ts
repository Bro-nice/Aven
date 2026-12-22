import { createStructuredLog } from './logger';

export interface FetchRetryOptions extends RequestInit {
  timeoutMs?: number;
  retries?: number;
}

const RETRYABLE_STATUSES = new Set([502, 503, 504]);

function isSafeToRetry(method?: string): boolean {
  const upper = (method || 'GET').toUpperCase();
  return upper === 'GET' || upper === 'HEAD' || upper === 'OPTIONS';
}

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function fetchWithRetry(
  input: RequestInfo | URL,
  options: FetchRetryOptions = {}
): Promise<Response> {
  const { timeoutMs = 15_000, retries = 2, ...init } = options;
  const maxAttempts = isSafeToRetry(init.method) ? Math.max(1, retries + 1) : 1;

  let lastError: unknown;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    const parentSignal = init.signal;
    const onParentAbort = () => controller.abort();
    if (parentSignal) {
      if (parentSignal.aborted) {
        clearTimeout(timer);
        throw new DOMException('Request aborted', 'AbortError');
      }
      parentSignal.addEventListener('abort', onParentAbort, { once: true });
    }

    try {
      const resp = await fetch(input, { ...init, signal: controller.signal });
      clearTimeout(timer);
      if (parentSignal) parentSignal.removeEventListener('abort', onParentAbort);

      if (RETRYABLE_STATUSES.has(resp.status) && attempt < maxAttempts) {
        await wait(250 * Math.pow(2, attempt - 1));
        continue;
      }
      return resp;
    } catch (err) {
      clearTimeout(timer);
      if (parentSignal) parentSignal.removeEventListener('abort', onParentAbort);
      lastError = err;
      if (attempt < maxAttempts && !(parentSignal && parentSignal.aborted)) {
        await wait(250 * Math.pow(2, attempt - 1));
        continue;
      }
      throw lastError;
    }
  }
  throw lastError instanceof Error ? lastError : new Error('Network request failed.');
}

const BENIGN_DEV_SOCKET_PATTERN =
  /websocket closed without opened|failed to connect to websocket|\[vite\].*websocket/i;

export function isBenignDevSocketError(error: unknown): boolean {
  const message =
    error instanceof Error
      ? error.message
      : typeof error === 'string'
        ? error
        : error && typeof error === 'object' && 'message' in error
          ? String((error as { message?: unknown }).message ?? '')
          : '';
  return BENIGN_DEV_SOCKET_PATTERN.test(message);
}

export function reportClientError(
  event: string,
  error: unknown,
  context?: Record<string, unknown>
): void {
  const message = error instanceof Error ? error.message : String(error);
  const stack = error instanceof Error ? error.stack?.slice(0, 600) : undefined;
  const entry = createStructuredLog('aven-web', 'error', event, {
    message,
    ...(stack ? { stack } : {}),
    ...(context || {}),
  });
  console.error(JSON.stringify(entry));

  // Best-effort beacon to server structured log (non-blocking, no PII)
  try {
    const payload = JSON.stringify({
      event,
      message: message.slice(0, 240),
      route: typeof window !== 'undefined' ? window.location.pathname : '/',
    });
    if (typeof navigator !== 'undefined' && typeof navigator.sendBeacon === 'function') {
      const blob = new Blob([payload], { type: 'application/json' });
      navigator.sendBeacon('/api/client-errors', blob);
    } else if (typeof fetch !== 'undefined') {
      void fetch('/api/client-errors', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: payload,
        keepalive: true,
      }).catch(() => undefined);
    }
  } catch {
    // Never throw from telemetry reporting
  }
}
