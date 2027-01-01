import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cleanCode, parseCodeRead } from '../src/shared/codeRead.ts';

test('cleanCode keeps letters and digits, upper-case', () => {
  assert.equal(cleanCode('sd 4 1-2.3'), 'SD4123');
  assert.equal(cleanCode('AB'), null);
  assert.equal(cleanCode('X'.repeat(30)), null);
  assert.equal(cleanCode(null), null);
});
test('parseCodeRead: no code means zero confidence', () => {
  assert.deepEqual(parseCodeRead({ code: null, confidence: 0.9, note: 'x' }), { code: null, confidence: 0, note: 'x' });
  assert.equal(parseCodeRead({ code: 'SD4123', confidence: 2 }).confidence, 1);
  assert.equal(parseCodeRead(null).code, null);
});
