import test from 'node:test';
import assert from 'node:assert/strict';
import { coverageOf } from '../src/shared/modelCoverage.ts';

const base = { refPhotos: 0, keyParts: [] as string[], points: 0, guideApproved: false, skills: 0, asi: false };

test('nothing taught → none, every gap listed', () => {
  const r = coverageOf(base);
  assert.equal(r.level, 'none');
  assert.deepEqual(r.gaps, ['heat_stamp', 'date_code', 'hardware', 'photos', 'points', 'guide', 'skills', 'asi']);
});

test('a few photos but a key part missing → low', () => {
  assert.equal(coverageOf({ ...base, refPhotos: 4, keyParts: ['heat_stamp'] }).level, 'low');
});

test('two key parts and 3 photos → medium', () => {
  assert.equal(coverageOf({ ...base, refPhotos: 3, keyParts: ['heat_stamp', 'hardware'] }).level, 'medium');
});

test('high needs all three key parts, 6 photos, 5 points and some written knowledge', () => {
  const full = { ...base, refPhotos: 6, keyParts: ['heat_stamp', 'date_code', 'hardware'], points: 5, skills: 1 };
  assert.equal(coverageOf(full).level, 'high');
  assert.equal(coverageOf({ ...full, skills: 0 }).level, 'medium');
  assert.equal(coverageOf({ ...full, skills: 0, asi: true }).level, 'high');
  assert.equal(coverageOf({ ...full, points: 4 }).level, 'medium');
});
