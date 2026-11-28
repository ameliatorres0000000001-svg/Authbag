import { test } from 'node:test';
import assert from 'node:assert/strict';
import { decideAsi, parseAsi, summariseSkills, type AsiComponent, type AsiSkill, type Evidence } from '../src/shared/asi.ts';

const c = (skill: AsiSkill, status: Evidence, confidence = 0.9, extra: Partial<AsiComponent> = {}): AsiComponent => ({
  skill, feature: `${skill} feature`, status, confidence, observed: '', expected: '', result: '', reasoning: '',
  reference_source: status === 'inconsistent' || status === 'consistent' ? 'ref_photo:logo' : null, next_inspection: status === 'not_visible' ? 'closer photo' : null, repair_suspected: false, ...extra,
});
const clear = (): AsiComponent[] => (['structure', 'material', 'stitching', 'hardware', 'logo', 'identifier', 'interior', 'era'] as AsiSkill[]).map((s) => c(s, 'consistent'));

test('clear photos, exact reference, everything consistent -> authentic', () => {
  const d = decideAsi(clear(), { referenceKind: 'exact_model' });
  assert.equal(d.assessment, 'authentic');
});

test('same clear photos but no exact-model reference -> inconclusive (a sharp photo is not proof)', () => {
  const d = decideAsi(clear(), { referenceKind: 'brand_standard' });
  assert.equal(d.assessment, 'inconclusive');
  assert.ok(d.reasons.includes('no_exact_reference'));
});

test('blurry photos: nothing visible is never counterfeit', () => {
  const blurry = (['structure', 'material', 'stitching', 'hardware', 'logo', 'identifier', 'interior', 'era'] as AsiSkill[]).map((s) => c(s, 'not_visible', 0.2));
  const d = decideAsi(blurry, { referenceKind: 'exact_model' });
  assert.equal(d.assessment, 'inconclusive');
  assert.equal(d.contradictions.length, 0);
  assert.ok(d.needed.length > 0);
});

test('missing identifier evidence does not become a fake verdict, and does not block authentic when the rest is clear', () => {
  const cs = clear().map((x) => (x.skill === 'identifier' ? c('identifier', 'not_visible', 0.1) : x));
  assert.equal(decideAsi(cs, { referenceKind: 'exact_model' }).assessment, 'authentic');
  const only = [c('identifier', 'not_visible', 0.1)];
  assert.equal(decideAsi(only, { referenceKind: 'exact_model' }).assessment, 'inconclusive');
});

test('a copied, correct-looking code is never proof: identifier alone cannot make it authentic', () => {
  const cs = [c('identifier', 'consistent', 0.99), c('structure', 'consistent'), c('hardware', 'not_visible', 0.2), c('logo', 'not_visible', 0.2), c('material', 'not_visible', 0.2)];
  assert.notEqual(decideAsi(cs, { referenceKind: 'exact_model' }).assessment, 'authentic');
});

test('counterfeit with a copied code: the wrong logo font still counts (two verified contradictions)', () => {
  const cs = clear().map((x) => (x.skill === 'logo' || x.skill === 'hardware' ? c(x.skill, 'inconsistent', 0.9) : x));
  const d = decideAsi(cs, { referenceKind: 'exact_model' });
  assert.equal(d.assessment, 'not_authentic');
  assert.ok(d.strength >= 90);
});

test('one strong verified contradiction on a model-specific part is enough; a weak one is not', () => {
  const strong = [...clear().filter((x) => x.skill !== 'logo'), c('logo', 'inconsistent', 0.9)];
  assert.equal(decideAsi(strong, { referenceKind: 'exact_model' }).assessment, 'not_authentic');
  const weak = [...clear().filter((x) => x.skill !== 'logo'), c('logo', 'inconsistent', 0.75)];
  const d = decideAsi(weak, { referenceKind: 'exact_model' });
  assert.equal(d.assessment, 'inconclusive'); // contradicted but not strong, and not a second independent signal
});

test('a contradiction with no traceable reference source is not "verified"', () => {
  const cs = [...clear().filter((x) => x.skill !== 'logo' && x.skill !== 'hardware'), c('logo', 'inconsistent', 0.95, { reference_source: null }), c('hardware', 'inconsistent', 0.95, { reference_source: null })];
  const d = decideAsi(cs, { referenceKind: 'exact_model' });
  assert.equal(d.assessment, 'inconclusive');
  assert.ok(d.reasons.includes('unverified_contradiction'));
});

test('brand-standard-only reference cannot declare NOT AUTHENTIC', () => {
  const cs = [c('logo', 'inconsistent', 0.95, { reference_source: 'brand_standard' }), c('hardware', 'inconsistent', 0.95, { reference_source: 'brand_standard' })];
  assert.equal(decideAsi(cs, { referenceKind: 'brand_standard' }).assessment, 'inconclusive');
});

test('repaired or replaced component: a difference there is not a contradiction', () => {
  const cs = [...clear().filter((x) => x.skill !== 'hardware' && x.skill !== 'stitching'), c('hardware', 'inconsistent', 0.95, { repair_suspected: true }), c('stitching', 'inconsistent', 0.9, { repair_suspected: true })];
  const d = decideAsi(cs, { referenceKind: 'exact_model' });
  assert.notEqual(d.assessment, 'not_authentic');
  assert.ok(d.reasons.includes('repair_suspected'));
});

test('low-light photos: some skills unseen, the rest consistent -> inconclusive, not counterfeit', () => {
  const cs = clear().map((x, i) => (i % 2 ? c(x.skill, 'insufficient_evidence', 0.3) : x));
  const d = decideAsi(cs, { referenceKind: 'exact_model' });
  assert.notEqual(d.assessment, 'not_authentic');
});

test('vintage vs modern: era inconsistency without a verified source stays inconclusive', () => {
  const cs = [...clear().filter((x) => x.skill !== 'era'), c('era', 'inconsistent', 0.9, { reference_source: null })];
  assert.equal(decideAsi(cs, { referenceKind: 'exact_model' }).assessment, 'inconclusive');
});

test('not applicable skills are left out of coverage', () => {
  const cs = clear().map((x) => (x.skill === 'interior' || x.skill === 'identifier' ? c(x.skill, 'not_applicable', 0) : x));
  const d = decideAsi(cs, { referenceKind: 'exact_model' });
  assert.equal(d.assessment, 'authentic');
  assert.equal(d.skills.find((s) => s.skill === 'interior')?.status, 'not_applicable');
});

test('summariseSkills: a confident contradiction wins over a consistent feature of the same skill', () => {
  const s = summariseSkills([c('hardware', 'consistent'), c('hardware', 'inconsistent', 0.9)]);
  assert.equal(s[0].status, 'inconsistent');
});

test('parseAsi keeps only listed skills/statuses, drops unknown sources and verdict words', () => {
  const reply = JSON.stringify({ summary: 'ok', components: [
    { skill: 'logo', feature: 'Heat stamp', status: 'inconsistent', confidence: 0.9, reference_source: 'ref_photo:logo', observed: 'o', expected: 'e', result: 'r', reasoning: 'x' },
    { skill: 'hardware', feature: 'Zip', status: 'inconsistent', confidence: 0.9, reference_source: 'record:invented', observed: '', expected: '', result: '', reasoning: '' },
    { skill: 'weird', feature: 'x', status: 'consistent', confidence: 1 },
    { skill: 'material', feature: 'Canvas', status: 'looks fake', confidence: 1 },
  ] });
  const p = parseAsi(reply, ['ref_photo:logo', 'brand_standard'], (s) => s.replace(/fake/gi, 'concerning'));
  assert.equal(p?.components.length, 2);
  assert.equal(p?.components[0].reference_source, 'ref_photo:logo');
  assert.equal(p?.components[1].reference_source, null);
  assert.equal(parseAsi('nothing', []), null);
});
