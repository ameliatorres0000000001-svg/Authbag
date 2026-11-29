// AI final verdict for the customer (owner decision, 2026-11-13): the AI scores each checkpoint 0–100 and the
// verdict is computed HERE, in code, from those scores — weighted, with hard rules — so the same scores always give
// the same verdict. The AI's own words never decide it. It is an AI result from photos, never a certificate.

export type AiVerdict = 'authentic' | 'counterfeit' | 'inconclusive';
export type ScoreStatus = 'matches' | 'differs' | 'unclear';
export interface ScoredFinding { step: string; status: ScoreStatus; confidence: number; score?: number | null }
export interface PhotoQ { quality: 'clear' | 'soft' | 'unclear'; step?: string }

/** Weight of each checkpoint in the final score (sums to 100). "model" (shape) and "extra" are shown but not weighted. */
export const STEP_WEIGHTS: Record<string, number> = { logo: 30, serial: 25, material: 20, hardware: 15, zipper: 10 };
/** Parts whose contradiction is strong evidence on its own (logo, code, hardware are model-specific). */
export const KEY_STEPS = ['logo', 'serial', 'hardware'] as const;
export const AUTHENTIC_MIN = 90;
/** A clear difference this low on a weighted checkpoint, seen with this confidence, is a strong contradiction. */
export const COUNTERFEIT_MAX_SCORE = 60;
export const COUNTERFEIT_MIN_CONF = 0.6;
/** One contradiction alone is enough only when it is extreme AND on a key part; otherwise two independent parts are needed. */
export const SINGLE_MAX_SCORE = 40;
export const SINGLE_MIN_CONF = 0.85;
/** AUTHENTIC needs this many independent, clearly seen checkpoints, of which at least 2 key parts, covering this share of the weights. */
export const AUTHENTIC_MIN_STEPS = 3;
export const AUTHENTIC_MIN_KEY = 2;
export const AUTHENTIC_MIN_COVERAGE = 60;

export interface StepScore { step: string; score: number | null; status: ScoreStatus; weight: number }
export type VerdictReason = 'insufficient' | 'blurry' | 'conflict' | 'mixed' | 'difference' | 'all_clear' | 'retake';
export interface VerdictResult {
  verdict: AiVerdict; score: number | null; reason: VerdictReason; steps: StepScore[];
  /** checkpoints that support / contradict the claim, and the weighted ones that could not be judged (→ next photos to take) */
  supporting: string[]; contradicting: string[]; missing: string[];
  /** share (0–100) of the checkpoint weights that were actually seen: how much evidence there is, not a probability */
  coverage: number;
}

const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? Math.max(0, Math.min(100, Math.round(v))) : null);

/** A step whose every photo is unreadable cannot be judged: it is "not visible", never a failed feature. */
function blindSteps(photos: PhotoQ[]): Set<string> {
  const by = new Map<string, PhotoQ[]>();
  for (const p of photos) if (p.step) by.set(p.step, [...(by.get(p.step) ?? []), p]);
  return new Set([...by].filter(([, ps]) => ps.every((p) => p.quality === 'unclear')).map(([k]) => k));
}

/** One score per checkpoint: the lowest scored finding of that step (one bad point is enough to pull it down). */
export function stepScores(findings: ScoredFinding[], photos: PhotoQ[] = []): StepScore[] {
  const order = ['logo', 'serial', 'material', 'hardware', 'zipper', 'model'];
  const blind = blindSteps(photos);
  const out: StepScore[] = [];
  for (const step of order) {
    const fs = findings.filter((f) => f.step === step);
    if (!fs.length) continue;
    // a finding made from only unreadable photos of that step is not evidence either way
    const seen = blind.has(step) ? [] : fs.filter((f) => f.status !== 'unclear' && num(f.score) !== null);
    const score = seen.length ? Math.min(...seen.map((f) => num(f.score) as number)) : null;
    const status: ScoreStatus = !blind.has(step) && fs.some((f) => f.status === 'differs') ? 'differs' : seen.length ? 'matches' : 'unclear';
    out.push({ step, score, status, weight: STEP_WEIGHTS[step] ?? 0 });
  }
  return out;
}

/** Weighted total over the weighted checkpoints that have a score (re-normalised to 100). */
export function weightedScore(steps: StepScore[]): number | null {
  const w = steps.filter((s) => s.weight > 0 && s.score !== null);
  const sum = w.reduce((a, s) => a + s.weight, 0);
  return sum ? Math.round(w.reduce((a, s) => a + (s.score as number) * s.weight, 0) / sum) : null;
}

/**
 * Evidence-based verdict (never an average alone, never the AI's words):
 *  - COUNTERFEIT: strong contradictions (score ≤60, confidence ≥0.6) on two independent weighted parts, or one extreme
 *    (≤40, ≥0.85) on a key part. A part that was not visible never counts as a contradiction.
 *  - AUTHENTIC: nothing differs, ≥3 independent parts clearly seen (≥2 of them key parts), they cover ≥60 % of the weights
 *    and score ≥90. A missing code (not every model has one) or one unreadable photo does not block it by itself.
 *  - INCONCLUSIVE: everything else, with the supporting / contradicting / missing parts listed for the next photos.
 */
export function computeVerdict(findings: ScoredFinding[], photos: PhotoQ[] = []): VerdictResult {
  const steps = stepScores(findings, photos);
  const score = weightedScore(steps);
  const weighted = steps.filter((s) => s.weight > 0);
  const seenW = weighted.filter((s) => s.score !== null);
  const coverage = Math.round(seenW.reduce((a, s) => a + s.weight, 0) / Object.values(STEP_WEIGHTS).reduce((a, b) => a + b, 0) * 100);
  const missing = Object.keys(STEP_WEIGHTS).filter((k) => !seenW.some((s) => s.step === k));
  const base = { score, steps, missing, coverage };

  const blind = blindSteps(photos);
  const strong = findings.filter((f) => (STEP_WEIGHTS[f.step] ?? 0) > 0 && !blind.has(f.step) && f.status === 'differs'
    && (num(f.score) ?? 100) <= COUNTERFEIT_MAX_SCORE && (Number(f.confidence) || 0) >= COUNTERFEIT_MIN_CONF);
  const strongSteps = [...new Set(strong.map((f) => f.step))];
  const extreme = strong.some((f) => (KEY_STEPS as readonly string[]).includes(f.step) && (num(f.score) ?? 100) <= SINGLE_MAX_SCORE && (Number(f.confidence) || 0) >= SINGLE_MIN_CONF);
  const contradicting = steps.filter((s) => s.status === 'differs').map((s) => s.step);
  const supporting = steps.filter((s) => s.weight > 0 && s.status === 'matches' && (s.score ?? 0) >= AUTHENTIC_MIN).map((s) => s.step);

  if (strongSteps.length >= 2 || extreme) return { ...base, verdict: 'counterfeit', reason: 'difference', supporting, contradicting };

  const keySeen = seenW.filter((s) => (KEY_STEPS as readonly string[]).includes(s.step)).length;
  const enough = seenW.length >= AUTHENTIC_MIN_STEPS && keySeen >= AUTHENTIC_MIN_KEY && coverage >= AUTHENTIC_MIN_COVERAGE;
  if (!enough) return { ...base, verdict: 'inconclusive', reason: seenW.length === 0 && photos.length > 0 && photos.every((p) => p.quality === 'unclear') ? 'blurry' : 'insufficient', supporting, contradicting };
  if (contradicting.length) return { ...base, verdict: 'inconclusive', reason: 'conflict', supporting, contradicting };
  if (score !== null && score >= AUTHENTIC_MIN) return { ...base, verdict: 'authentic', reason: 'all_clear', supporting, contradicting };
  return { ...base, verdict: 'inconclusive', reason: 'mixed', supporting, contradicting };
}
