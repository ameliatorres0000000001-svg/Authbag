// How much the AI has to work with for one bag model. Pure counts → a level and a list of what is missing, so staff know which
// models the AI is ready for and what to teach next. The thresholds are a working guideline, NOT a measured accuracy: the AI's
// real track record (agreement with experts) is a separate card. A high level never turns an AI result into an expert outcome.

export const KEY_COMPONENTS = ['heat_stamp', 'date_code', 'hardware'] as const; // the checkpoints the verdict needs: logo, serial, hardware
export type Coverage = 'none' | 'low' | 'medium' | 'high';
export type Gap = 'heat_stamp' | 'date_code' | 'hardware' | 'photos' | 'points' | 'guide' | 'skills' | 'asi';

export interface CoverageInput {
  /** approved reference photos labelled as the original, of this exact model */
  refPhotos: number;
  /** which of KEY_COMPONENTS have at least one such photo */
  keyParts: string[];
  /** "look here" points written by a person (never ai_suggested) */
  points: number;
  guideApproved: boolean;
  /** active staff skills for this brand / model */
  skills: number;
  /** a verified ASI reference record exists */
  asi: boolean;
}
export interface CoverageResult { level: Coverage; gaps: Gap[] }

export function coverageOf(x: CoverageInput): CoverageResult {
  const keyHave = KEY_COMPONENTS.filter((k) => x.keyParts.includes(k)).length;
  const gaps: Gap[] = [];
  for (const k of KEY_COMPONENTS) if (!x.keyParts.includes(k)) gaps.push(k);
  if (x.refPhotos < 6) gaps.push('photos');
  if (x.points < 5) gaps.push('points');
  if (!x.guideApproved) gaps.push('guide');
  if (x.skills < 1) gaps.push('skills');
  if (!x.asi) gaps.push('asi');
  const knowledge = x.guideApproved || x.skills >= 1 || x.asi;
  let level: Coverage;
  if (x.refPhotos === 0 && x.skills === 0 && !x.asi && x.points === 0) level = 'none';
  else if (keyHave === 3 && x.refPhotos >= 6 && x.points >= 5 && knowledge) level = 'high';
  else if (keyHave >= 2 && x.refPhotos >= 3) level = 'medium';
  else level = 'low';
  return { level, gaps };
}
