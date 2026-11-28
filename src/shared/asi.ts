// Authenticity Structure Intelligence (ASI): eight independent analysis skills, an evidence status for every feature, and a
// decision engine that is plain code (never an average of scores, never the AI's own words).
//
// What it guarantees (owner brief, 2026-11-29):
//  - a blurry photo is NOT a fake and a sharp photo is NOT genuine: what cannot be seen is NOT_VISIBLE / INSUFFICIENT_EVIDENCE and never counts against the bag;
//  - NOT AUTHENTIC needs verified, traceable contradictions (a reference photo or a verified reference record), seen by more than one independent signal or one very strong signal on a model-specific part;
//  - AUTHENTIC needs an exact-model reference, several independent skills consistent and enough of the bag actually seen; a matching serial / date code never counts as proof;
//  - everything else is INCONCLUSIVE, with the photos that would really help.
// It is an AI assessment from photos: never an expert outcome, never a certificate, never stored as one (CLAUDE.md).

export const ASI_SKILLS = ['structure', 'material', 'stitching', 'hardware', 'logo', 'identifier', 'interior', 'era'] as const;
export type AsiSkill = (typeof ASI_SKILLS)[number];
export const EVIDENCE = ['consistent', 'inconsistent', 'not_visible', 'insufficient_evidence', 'not_applicable'] as const;
export type Evidence = (typeof EVIDENCE)[number];
export type AsiAssessment = 'authentic' | 'not_authentic' | 'inconclusive';
export type ReferenceKind = 'exact_model' | 'brand_standard' | 'none';

export const ENGINE_VERSION = 1;
/** Parts whose geometry is specific to the model: one strong, verified contradiction here is enough. */
export const HARD_SKILLS: readonly AsiSkill[] = ['structure', 'hardware', 'logo', 'identifier'];
/** A contradiction counts only from this confidence up. */
export const CONTRADICTION_MIN_CONF = 0.7;
export const STRONG_CONTRADICTION_CONF = 0.85;
export const CONSISTENT_MIN_CONF = 0.6;
export const AUTHENTIC_MIN_COVERAGE = 0.6;
export const AUTHENTIC_MIN_CONSISTENT_SKILLS = 4;

export interface AsiComponent {
  skill: AsiSkill;
  feature: string;
  status: Evidence;
  /** 0..1 — how sure the observation itself is. */
  confidence: number;
  observed: string;
  expected: string;
  result: string;
  reasoning: string;
  /** "ref_photo:<step>", "record:<id>" or "brand_standard"; null = the AI named no traceable source. */
  reference_source: string | null;
  next_inspection: string | null;
  /** The part looks repaired or replaced: a difference there is not a contradiction. */
  repair_suspected: boolean;
}
export interface AsiPhotoQuality { image: number; quality: 'clear' | 'soft' | 'unclear'; note: string }
export interface SkillSummary { skill: AsiSkill; status: Evidence; confidence: number; components: number }
export interface AsiDecision {
  assessment: AsiAssessment;
  /** Strength of the available evidence 0..100 — NOT a probability that the bag is authentic. */
  strength: number;
  reasons: ('verified_contradiction' | 'unverified_contradiction' | 'strong_single_signal' | 'consistent_exact_reference' | 'low_coverage' | 'no_exact_reference' | 'repair_suspected' | 'too_few_consistent')[];
  skills: SkillSummary[];
  coverage: number;
  contradictions: { skill: AsiSkill; feature: string; confidence: number }[];
  /** Photos / checks that would materially improve the analysis. */
  needed: { skill: AsiSkill; feature: string; next: string }[];
}

const clamp01 = (n: unknown) => Math.max(0, Math.min(1, Number(n) || 0));
const isVerifiedSource = (s: string | null) => !!s && (s.startsWith('ref_photo:') || s.startsWith('record:'));

/** One status per skill: a confident contradiction wins, then confident consistency, then what is missing. */
export function summariseSkills(components: AsiComponent[]): SkillSummary[] {
  const out: SkillSummary[] = [];
  for (const skill of ASI_SKILLS) {
    const cs = components.filter((c) => c.skill === skill);
    if (!cs.length) continue;
    const inc = cs.filter((c) => c.status === 'inconsistent' && !c.repair_suspected && c.confidence >= CONTRADICTION_MIN_CONF);
    const con = cs.filter((c) => c.status === 'consistent' && c.confidence >= CONSISTENT_MIN_CONF);
    let status: Evidence;
    if (inc.length) status = 'inconsistent';
    else if (con.length) status = 'consistent';
    else if (cs.every((c) => c.status === 'not_applicable')) status = 'not_applicable';
    else if (cs.some((c) => c.status === 'not_visible')) status = 'not_visible';
    else status = 'insufficient_evidence';
    const pool = status === 'inconsistent' ? inc : status === 'consistent' ? con : cs;
    out.push({ skill, status, confidence: pool.length ? Math.max(...pool.map((c) => c.confidence)) : 0, components: cs.length });
  }
  return out;
}

export function decideAsi(components: AsiComponent[], ctx: { referenceKind: ReferenceKind }): AsiDecision {
  const skills = summariseSkills(components);
  const applicable = skills.filter((s) => s.status !== 'not_applicable');
  const seen = applicable.filter((s) => s.status === 'consistent' || s.status === 'inconsistent');
  const coverage = applicable.length ? seen.length / applicable.length : 0;
  const reasons: AsiDecision['reasons'] = [];

  const hits = components.filter((c) => c.status === 'inconsistent' && c.confidence >= CONTRADICTION_MIN_CONF);
  if (hits.some((c) => c.repair_suspected)) reasons.push('repair_suspected');
  const real = hits.filter((c) => !c.repair_suspected);
  const verified = real.filter((c) => isVerifiedSource(c.reference_source));
  if (real.length > verified.length) reasons.push('unverified_contradiction');
  const verifiedSkills = new Set(verified.map((c) => c.skill));
  const strongHard = verified.some((c) => HARD_SKILLS.includes(c.skill) && c.confidence >= STRONG_CONTRADICTION_CONF);

  const needed = components
    .filter((c) => (c.status === 'not_visible' || c.status === 'insufficient_evidence') && c.next_inspection && (HARD_SKILLS.includes(c.skill) || c.skill === 'material'))
    .slice(0, 6).map((c) => ({ skill: c.skill, feature: c.feature, next: c.next_inspection as string }));
  const contradictions = verified.map((c) => ({ skill: c.skill, feature: c.feature, confidence: c.confidence }));

  // 1) NOT AUTHENTIC: strong, verified, traceable contradictions
  if (ctx.referenceKind !== 'none' && verified.length && (verifiedSkills.size >= 2 || strongHard)) {
    reasons.unshift('verified_contradiction');
    if (verifiedSkills.size < 2) reasons.push('strong_single_signal');
    // strength grows with each independent verified signal (1 − ∏(1 − confidence)) — evidence strength, not a probability
    const strength = Math.round(100 * (1 - verified.reduce((p, c) => p * (1 - c.confidence), 1)));
    return { assessment: 'not_authentic', strength, reasons, skills, coverage, contradictions, needed };
  }

  // 2) AUTHENTIC: nothing contradicts, the exact reference is there, enough independent skills agree and enough was seen
  const consistent = skills.filter((s) => s.status === 'consistent' && s.skill !== 'identifier'); // a matching code is never proof
  const hardOk = consistent.filter((s) => ['structure', 'hardware', 'logo'].includes(s.skill)).length;
  const anyInconsistent = hits.length > 0;
  if (ctx.referenceKind !== 'exact_model') reasons.push('no_exact_reference');
  if (coverage < AUTHENTIC_MIN_COVERAGE) reasons.push('low_coverage');
  if (consistent.length < AUTHENTIC_MIN_CONSISTENT_SKILLS || hardOk < 2) reasons.push('too_few_consistent');
  if (!anyInconsistent && ctx.referenceKind === 'exact_model' && coverage >= AUTHENTIC_MIN_COVERAGE && consistent.length >= AUTHENTIC_MIN_CONSISTENT_SKILLS && hardOk >= 2) {
    const mean = consistent.reduce((a, s) => a + s.confidence, 0) / consistent.length;
    return { assessment: 'authentic', strength: Math.round(100 * mean * coverage), reasons: ['consistent_exact_reference'], skills, coverage, contradictions: [], needed };
  }

  // 3) INCONCLUSIVE: missing or conflicting evidence. Strength = how much was actually seen.
  return { assessment: 'inconclusive', strength: Math.round(100 * coverage * 0.6), reasons, skills, coverage, contradictions, needed };
}

// ── parsing the AI's reply ─────────────────────────────────────────────────────────────────────────────────────

const txt = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '');

/**
 * Check the AI's JSON. Statuses and skills outside the lists are dropped; free text never keeps verdict words (the verdict is the code's);
 * a reference source the app did not hand to the AI (`allowed`) is removed, so a contradiction can never rest on an invented source.
 */
export function parseAsi(text: string, allowed: string[], clean: (s: string) => string = (s) => s): { components: AsiComponent[]; photos: AsiPhotoQuality[]; summary: string } | null {
  const a = text.indexOf('{'), b = text.lastIndexOf('}');
  let o: any;
  try { o = a >= 0 && b > a ? JSON.parse(text.slice(a, b + 1)) : null; } catch { return null; }
  if (!o || !Array.isArray(o.components)) return null;
  const ok = new Set(allowed);
  const components: AsiComponent[] = o.components.slice(0, 60).flatMap((c: any): AsiComponent[] => {
    if (!(ASI_SKILLS as readonly string[]).includes(c?.skill) || !(EVIDENCE as readonly string[]).includes(c?.status)) return [];
    const feature = clean(txt(c.feature, 100));
    if (!feature) return [];
    const src = txt(c.reference_source, 80);
    return [{
      skill: c.skill, feature, status: c.status, confidence: clamp01(c.confidence),
      observed: clean(txt(c.observed, 400)), expected: clean(txt(c.expected, 400)), result: clean(txt(c.result, 300)), reasoning: clean(txt(c.reasoning, 500)),
      reference_source: src && ok.has(src) ? src : null,
      next_inspection: clean(txt(c.next_inspection, 200)) || null,
      repair_suspected: c.repair_suspected === true,
    }];
  });
  if (!components.length) return null;
  const seen = new Set<number>();
  const photos: AsiPhotoQuality[] = (Array.isArray(o.photos) ? o.photos : []).flatMap((p: any): AsiPhotoQuality[] => {
    const n = Number(p?.image);
    if (!Number.isInteger(n) || n < 1 || seen.has(n)) return [];
    seen.add(n);
    return [{ image: n, quality: (['clear', 'soft', 'unclear'] as const).includes(p?.quality) ? p.quality : 'unclear', note: clean(txt(p?.note, 200)) }];
  }).slice(0, 12);
  return { components, photos, summary: clean(txt(o.summary, 800)) };
}
