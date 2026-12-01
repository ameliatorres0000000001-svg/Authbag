import test from 'node:test';
import assert from 'node:assert/strict';
import { effectiveStatus, parseLabels, snoozeUntil } from '../src/shared/inbox.ts';

const NOW = Date.parse('2026-12-01T10:00:00Z');
test('open and closed stay as they are; unknown is open', () => {
  assert.equal(effectiveStatus('open', null, NOW), 'open');
  assert.equal(effectiveStatus('closed', null, NOW), 'closed');
  assert.equal(effectiveStatus(undefined, null, NOW), 'open');
  assert.equal(effectiveStatus('weird', null, NOW), 'open');
});
test('a snooze hides the chat only until it runs out', () => {
  assert.equal(effectiveStatus('snoozed', '2026-12-01T12:00:00Z', NOW), 'snoozed');
  assert.equal(effectiveStatus('snoozed', '2026-12-01T09:59:00Z', NOW), 'open');
  assert.equal(effectiveStatus('snoozed', null, NOW), 'open');
  assert.equal(effectiveStatus('snoozed', 'not a date', NOW), 'open');
});
test('labels keep only the known ones, once each', () => {
  assert.deepEqual(parseLabels('["vip","lead","lead","x"]'), ['lead', 'vip']);
  assert.deepEqual(parseLabels('nope'), []);
  assert.deepEqual(parseLabels(null), []);
  assert.deepEqual(parseLabels('{"a":1}'), []);
});
test('snooze length is clamped to 1 hour .. 7 days', () => {
  assert.equal(Date.parse(snoozeUntil(0, NOW)) - NOW, 3_600_000);
  assert.equal(Date.parse(snoozeUntil(24, NOW)) - NOW, 24 * 3_600_000);
  assert.equal(Date.parse(snoozeUntil(9999, NOW)) - NOW, 168 * 3_600_000);
});
