/** Google Cloud Translation (Basic, v2) request/response helpers. Pure, so they are tested without the network. */
export const GT_CODES: Record<string, string> = { km: 'km', en: 'en', th: 'th', ms: 'ms', id: 'id' };
export const GT_URL = 'https://translation.googleapis.com/language/translate/v2';

export function gtBody(text: string, to: string, from?: string | null): Record<string, unknown> {
  const b: Record<string, unknown> = { q: text, target: GT_CODES[to] ?? to, format: 'text' };
  if (from && GT_CODES[from]) b.source = GT_CODES[from];
  return b;
}

/** → translated text and the language Google detected (only when no source was given), or null when the answer is not usable. */
export function parseGt(o: unknown): { text: string; detected: string | null } | null {
  const t = (o as { data?: { translations?: { translatedText?: unknown; detectedSourceLanguage?: unknown }[] } })?.data?.translations?.[0];
  if (!t || typeof t.translatedText !== 'string' || !t.translatedText.trim()) return null;
  return { text: t.translatedText.trim(), detected: typeof t.detectedSourceLanguage === 'string' ? t.detectedSourceLanguage : null };
}
