import { test } from 'node:test';
import assert from 'node:assert/strict';
import { gtBody, parseGt } from '../src/shared/googleTranslate.ts';

test('gtBody: plain text, source only when given', () => {
  assert.deepEqual(gtBody('hi', 'km'), { q: 'hi', target: 'km', format: 'text' });
  assert.deepEqual(gtBody('hi', 'km', 'en'), { q: 'hi', target: 'km', format: 'text', source: 'en' });
  assert.equal(gtBody('hi', 'km', 'zz').source, undefined);
});
test('parseGt reads text and detected language; junk gives null', () => {
  assert.deepEqual(parseGt({ data: { translations: [{ translatedText: ' សួស្ដី ', detectedSourceLanguage: 'en' }] } }), { text: 'សួស្ដី', detected: 'en' });
  assert.equal(parseGt({ data: { translations: [{ translatedText: '' }] } }), null);
  assert.equal(parseGt(null), null);
});
