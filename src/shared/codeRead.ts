/**
 * Date code / serial read from a photo: the AI only COPIES the characters it sees (OCR). It never says what the code
 * means, whether it matches the bag, or whether the bag is genuine: decoding stays with the date-code tables.
 */
export interface CodeRead { code: string | null; confidence: number; note: string }

/** Keep letters and digits only (codes are printed with spaces, dashes or dots), upper-case, 3–16 characters. */
export function cleanCode(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const c = raw.toUpperCase().replace(/[^A-Z0-9]/g, '');
  return c.length >= 3 && c.length <= 16 ? c : null;
}

export function parseCodeRead(o: Record<string, unknown> | null): CodeRead {
  const code = cleanCode(o?.code);
  const conf = Number(o?.confidence);
  const note = typeof o?.note === 'string' ? o.note.replace(/\s+/g, ' ').trim().slice(0, 200) : '';
  return { code, confidence: code && Number.isFinite(conf) ? Math.max(0, Math.min(1, conf)) : 0, note };
}
