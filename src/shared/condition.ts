/**
 * Condition grade A–D of a bag from photos (for second-hand sellers: how worn it looks). Computed in CODE from the
 * wear level the AI saw per area. It says nothing about whether the bag is genuine, and no price. An area the
 * photos do not show is "not visible", never counted as good or bad. Too little seen → no grade, with what to photograph.
 */
export const AREAS = ['corners', 'edges', 'handles', 'hardware', 'surface', 'lining', 'base'] as const;
export type Area = (typeof AREAS)[number];
export type Wear = 0 | 1 | 2 | 3; // none, light, moderate, heavy
export type Grade = 'A' | 'B' | 'C' | 'D';
export interface AreaRead { area: Area; wear: Wear | null; note: string }
export interface ConditionResult { grade: Grade | null; score: number | null; seen: Area[]; missing: Area[]; heavy: Area[]; reason: 'ok' | 'few_photos' }

export const WEIGHT: Record<Area, number> = { corners: 20, edges: 15, handles: 20, hardware: 10, surface: 20, lining: 5, base: 10 };
const POINTS: Record<Wear, number> = { 0: 100, 1: 80, 2: 50, 3: 15 };
/** at least this share of the weight must be seen to give a grade */
export const MIN_SEEN = 0.4;

export function computeCondition(reads: AreaRead[]): ConditionResult {
  const by = new Map<Area, Wear>();
  for (const r of reads) if (r.wear !== null && (AREAS as readonly string[]).includes(r.area)) by.set(r.area, r.wear);
  const seen = AREAS.filter((a) => by.has(a));
  const missing = AREAS.filter((a) => !by.has(a));
  const total = AREAS.reduce((n, a) => n + WEIGHT[a], 0);
  const seenW = seen.reduce((n, a) => n + WEIGHT[a], 0);
  const heavy = seen.filter((a) => by.get(a) === 3);
  if (seenW / total < MIN_SEEN) return { grade: null, score: null, seen, missing, heavy, reason: 'few_photos' };
  const score = Math.round(seen.reduce((n, a) => n + WEIGHT[a] * POINTS[by.get(a) as Wear], 0) / seenW);
  let grade: Grade = score >= 88 ? 'A' : score >= 70 ? 'B' : score >= 45 ? 'C' : 'D';
  if (heavy.length && (grade === 'A' || grade === 'B')) grade = 'C'; // one badly worn area is never hidden by good ones
  return { grade, score, seen, missing, heavy, reason: 'ok' };
}

/** Parse the AI's JSON: unknown areas dropped, wear must be 0–3 or null. */
export function parseAreas(o: { areas?: unknown } | null): AreaRead[] {
  const out: AreaRead[] = [];
  for (const x of Array.isArray(o?.areas) ? (o!.areas as any[]) : []) {
    if (!(AREAS as readonly string[]).includes(x?.area) || out.some((r) => r.area === x.area)) continue;
    const w = x.wear === null || x.wear === undefined ? null : Number(x.wear);
    out.push({ area: x.area, wear: w !== null && Number.isInteger(w) && w >= 0 && w <= 3 ? (w as Wear) : null, note: typeof x.note === 'string' ? x.note.replace(/\s+/g, ' ').trim().slice(0, 160) : '' });
  }
  return out;
}
