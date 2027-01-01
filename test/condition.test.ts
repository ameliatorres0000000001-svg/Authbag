import { test } from 'node:test';
import assert from 'node:assert/strict';
import { computeCondition, parseAreas, type AreaRead, type Wear } from '../src/shared/condition.ts';

const r = (area: AreaRead['area'], wear: Wear | null): AreaRead => ({ area, wear, note: '' });
const all = (w: Wear): AreaRead[] => (['corners', 'edges', 'handles', 'hardware', 'surface', 'lining', 'base'] as const).map((a) => r(a, w));

test('all unworn is A, all light is B, all moderate is C, all heavy is D', () => {
  assert.equal(computeCondition(all(0)).grade, 'A');
  assert.equal(computeCondition(all(1)).grade, 'B');
  assert.equal(computeCondition(all(2)).grade, 'C');
  assert.equal(computeCondition(all(3)).grade, 'D');
});
test('one heavy area caps the grade at C', () => {
  const x = all(0).map((a) => (a.area === 'corners' ? r('corners', 3) : a));
  const c = computeCondition(x);
  assert.equal(c.grade, 'C'); assert.deepEqual(c.heavy, ['corners']);
});
test('not visible is neither good nor bad; too little seen gives no grade', () => {
  const few = computeCondition([r('lining', 0), r('base', 0), r('corners', null)]);
  assert.equal(few.grade, null); assert.equal(few.reason, 'few_photos'); assert.ok(few.missing.includes('corners'));
  const some = computeCondition([r('corners', 0), r('handles', 0), r('surface', 0), r('edges', null)]);
  assert.equal(some.grade, 'A'); assert.ok(some.missing.includes('edges'));
});
test('parseAreas drops unknown areas, duplicates and bad wear values', () => {
  const p = parseAreas({ areas: [{ area: 'corners', wear: 2, note: ' a  b ' }, { area: 'corners', wear: 0 }, { area: 'wheels', wear: 1 }, { area: 'edges', wear: 9 }, { area: 'base', wear: null }] });
  assert.deepEqual(p.map((x) => [x.area, x.wear]), [['corners', 2], ['edges', null], ['base', null]]);
  assert.equal(p[0].note, 'a b');
});
