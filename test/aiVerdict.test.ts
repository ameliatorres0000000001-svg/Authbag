import { test } from 'node:test';
import assert from 'node:assert/strict';
import { computeVerdict, weightedScore, stepScores } from '../src/shared/aiVerdict.ts';

const f = (step: string, score: number | null, status: 'matches' | 'differs' | 'unclear' = 'matches', confidence = 0.9) => ({ step, score, status, confidence });
const all = (n: number) => ['logo', 'serial', 'material', 'hardware', 'zipper'].map((s) => f(s, n));

test('all key parts clear and 90+ → authentic with the weighted score', () => {
  const r = computeVerdict([f('logo', 98), f('serial', 95), f('material', 96), f('hardware', 94), f('zipper', 92)]);
  assert.equal(r.verdict, 'authentic');
  assert.equal(r.score, Math.round((98 * 30 + 95 * 25 + 96 * 20 + 94 * 15 + 92 * 10) / 100));
});

test('one extreme, confident deviation on a key part → counterfeit', () => {
  const r = computeVerdict([...all(97).filter((x) => x.step !== 'logo'), f('logo', 35, 'differs', 0.9)]);
  assert.equal(r.verdict, 'counterfeit');
  assert.equal(r.reason, 'difference');
});

test('one moderate contradiction alone is not counterfeit; two independent ones are', () => {
  const one = computeVerdict([...all(97).filter((x) => x.step !== 'logo'), f('logo', 55, 'differs', 0.7)]);
  assert.equal(one.verdict, 'inconclusive');
  assert.ok(one.contradicting.includes('logo'));
  const two = computeVerdict([...all(97).filter((x) => !['logo', 'hardware'].includes(x.step)), f('logo', 55, 'differs', 0.7), f('hardware', 50, 'differs', 0.7)]);
  assert.equal(two.verdict, 'counterfeit');
});

test('a doubtful (not confident) difference never says counterfeit', () => {
  const r = computeVerdict([...all(97).filter((x) => x.step !== 'logo'), f('logo', 40, 'differs', 0.4)]);
  assert.equal(r.verdict, 'inconclusive');
});

test('no serial on the bag does not block authentic when other independent parts are clear', () => {
  const r = computeVerdict(all(96).filter((x) => x.step !== 'serial'));
  assert.equal(r.verdict, 'authentic');
  assert.deepEqual(r.missing, ['serial']);
});

test('one blurry logo photo does not invalidate clear hardware, material and zipper evidence', () => {
  const r = computeVerdict([f('logo', null, 'unclear'), f('serial', 95), f('material', 96), f('hardware', 94), f('zipper', 92)],
    [{ step: 'logo', quality: 'unclear' }, { step: 'hardware', quality: 'clear' }, { step: 'serial', quality: 'clear' }]);
  assert.equal(r.verdict, 'authentic');
  assert.ok(r.missing.includes('logo'));
});

test('blurry photos are never evidence of counterfeit: a "differs" read from only unreadable photos is ignored', () => {
  const r = computeVerdict([...all(97).filter((x) => x.step !== 'logo'), f('logo', 20, 'differs', 0.95)], [{ step: 'logo', quality: 'unclear' }]);
  assert.notEqual(r.verdict, 'counterfeit');
  assert.ok(r.missing.includes('logo'));
});

test('too little evidence (one or two parts) → inconclusive with the missing parts listed', () => {
  const r = computeVerdict([f('logo', 98), f('serial', 97)]);
  assert.equal(r.verdict, 'inconclusive');
  assert.equal(r.reason, 'insufficient');
  assert.deepEqual(r.missing, ['material', 'hardware', 'zipper']);
  assert.equal(computeVerdict([]).verdict, 'inconclusive');
});

test('all photos unreadable → inconclusive (blurry), not counterfeit', () => {
  const r = computeVerdict([f('logo', null, 'unclear'), f('hardware', null, 'unclear')], [{ step: 'logo', quality: 'unclear' }, { step: 'hardware', quality: 'unclear' }]);
  assert.equal(r.verdict, 'inconclusive');
  assert.equal(r.reason, 'blurry');
});

test('a mild difference with otherwise clean evidence is a conflict, not authentic', () => {
  const r = computeVerdict([...all(97).filter((x) => x.step !== 'material'), f('material', 70, 'differs', 0.5)]);
  assert.equal(r.verdict, 'inconclusive');
  assert.equal(r.reason, 'conflict');
});

test('below 90 overall → inconclusive (mixed), not authentic', () => {
  const r = computeVerdict(all(85));
  assert.equal(r.verdict, 'inconclusive');
  assert.equal(r.reason, 'mixed');
});

test('old reviews without scores never pass', () => {
  assert.equal(computeVerdict(['logo', 'serial', 'hardware'].map((s) => ({ step: s, status: 'matches' as const, confidence: 0.9 }))).verdict, 'inconclusive');
});

test('step score is the lowest point of that part; weights re-normalise over scored parts', () => {
  const st = stepScores([f('logo', 99), f('logo', 80), f('serial', 90)]);
  assert.equal(st.find((s) => s.step === 'logo')?.score, 80);
  assert.equal(weightedScore(st), Math.round((80 * 30 + 90 * 25) / 55));
});

import { customerPrecheck } from '../src/shared/aiReview.ts';
test('the AI "insufficient_evidence" suggestion no longer forces inconclusive when the evidence is clear (root cause of UNKNOWN)', () => {
  const fs = ['logo', 'serial', 'material', 'hardware', 'zipper'].map((step) => ({ step, feature_en: step, feature_km: step, status: 'matches', score: 96, confidence: 0.9, note_en: '', note_km: '' }));
  const p = customerPrecheck({ suggested_outcome: 'insufficient_evidence', findings_json: JSON.stringify(fs), summary_en: '', summary_km: '' });
  assert.equal(p?.verdict.verdict, 'authentic');
});
