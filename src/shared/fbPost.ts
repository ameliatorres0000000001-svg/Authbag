// Rules for Facebook Page posts. Pure code, tested in test/fbPost.test.ts.
// The AI only drafts; these checks run in code, and a staff member approves before anything is sent.

export const FB_MIN_AHEAD_MS = 10 * 60_000;
export const FB_MAX_AHEAD_MS = 30 * 86_400_000;
const PHNOM_PENH_OFFSET_MS = 7 * 3_600_000;

/** Facebook only accepts a scheduled time between 10 minutes and 30 days ahead. */
export function scheduleCheck(at: Date, now: Date = new Date()): 'ok' | 'too_soon' | 'too_far' | 'invalid' {
  const t = at.getTime();
  if (!Number.isFinite(t)) return 'invalid';
  if (t < now.getTime() + FB_MIN_AHEAD_MS) return 'too_soon';
  if (t > now.getTime() + FB_MAX_AHEAD_MS) return 'too_far';
  return 'ok';
}

/** The next time it is `hour:minute` in Cambodia (UTC+7, no daylight saving), at least ~11 minutes from now. */
export function nextSlot(now: Date, hour: number, minute = 0): Date {
  const local = new Date(now.getTime() + PHNOM_PENH_OFFSET_MS);
  let t = Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate(), hour, minute) - PHNOM_PENH_OFFSET_MS;
  if (t < now.getTime() + FB_MIN_AHEAD_MS + 60_000) t += 86_400_000;
  return new Date(t);
}

/** Wording that says or implies a bag is genuine, or promises it: the shop never posts it (a caption with it is blocked). */
const CLAIMS = ['authentic', 'genuine', 'original', 'guarantee', '100%', '១០០%', '១០០ %', 'ពិតប្រាកដ', 'ធានា', 'មិនក្លែង', 'របស់ពិត', 'កាបូបពិត', 'កាបូបដើម', 'ម៉ាកពិត', 'អូតិនទិក', 'ហ្សែនយូអ៊ីន'];
const PRICE = /[$฿៛€]|\d\s?(?:usd|thb|baht|riel|dollars?)\b|(?:usd|thb)\s?\d|ដុល្លារ|រៀល|បាត\b/i;

export interface CaptionCheck { blocked: string[]; priceWarning: boolean }

/** `blocked`: claim words found (the post cannot be sent until they are removed). `priceWarning`: a price seems to be written (allowed, but staff should look). */
export function checkCaption(caption: string): CaptionCheck {
  const low = caption.toLowerCase();
  const blocked = CLAIMS.filter((w) => low.includes(w.toLowerCase()));
  return { blocked, priceWarning: PRICE.test(caption) };
}
