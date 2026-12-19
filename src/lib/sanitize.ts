/**
 * Browser- & Node-safe sanitization helpers (zero node:* imports).
 */

export function escapeCsvCell(value: unknown): string {
  const raw = String(value ?? '');
  const trimmedLeading = raw.replace(/^[\t\r ]+/, '');
  const needsPrefix =
    raw.startsWith('=') ||
    raw.startsWith('+') ||
    raw.startsWith('-') ||
    raw.startsWith('@') ||
    raw.startsWith('\t') ||
    raw.startsWith('\r') ||
    trimmedLeading.startsWith('=') ||
    trimmedLeading.startsWith('+') ||
    trimmedLeading.startsWith('-') ||
    trimmedLeading.startsWith('@');

  const safe = needsPrefix ? `'${raw}` : raw;
  const escaped = safe.replace(/"/g, '""');
  return `"${escaped}"`;
}

export function isSafeExternalUrl(url: string): boolean {
  if (!url || typeof url !== 'string') return false;
  try {
    const parsed = new URL(url.trim());
    return parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export function sanitizeChatHistory(
  raw: unknown,
  maxTurns = 6,
  maxCharsPerTurn = 1000
): Array<{ role: 'user' | 'assistant'; text: string }> {
  if (!Array.isArray(raw)) return [];
  const cleaned: Array<{ role: 'user' | 'assistant'; text: string }> = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const candidate = item as Record<string, unknown>;
    const role =
      candidate.role === 'assistant'
        ? 'assistant'
        : candidate.role === 'user'
          ? 'user'
          : null;
    if (!role || typeof candidate.text !== 'string') continue;
    const text = candidate.text.trim().slice(0, maxCharsPerTurn);
    if (!text) continue;
    cleaned.push({ role, text });
  }
  return cleaned.slice(-maxTurns);
}

export function extractJsonObject(raw: string): string {
  const trimmed = (raw || '').trim();
  const fenced = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  if (fenced) return fenced[1].trim();
  const firstBrace = trimmed.indexOf('{');
  const lastBrace = trimmed.lastIndexOf('}');
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    return trimmed.slice(firstBrace, lastBrace + 1);
  }
  return trimmed;
}

/**
 * Neutralizes angle-bracket delimiter tags inside untrusted user text before
 * placing it inside structured XML-style prompt boundaries.
 */
export function escapePromptTag(text: string): string {
  return (text || '')
    .replace(/<\/?\s*(reflection|user_message|system|instructions?)\s*>/gi, (match) =>
      match.replace(/</g, '‹').replace(/>/g, '›')
    );
}

