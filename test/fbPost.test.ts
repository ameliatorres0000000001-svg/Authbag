import test from 'node:test';
import assert from 'node:assert/strict';
import { checkCaption, nextSlot, scheduleCheck } from '../src/shared/fbPost.ts';

const now = new Date('2026-12-12T15:00:00Z'); // 22:00 in Cambodia

test('schedule must be 10 minutes to 30 days ahead', () => {
  assert.equal(scheduleCheck(new Date(now.getTime() + 5 * 60_000), now), 'too_soon');
  assert.equal(scheduleCheck(new Date(now.getTime() + 11 * 60_000), now), 'ok');
  assert.equal(scheduleCheck(new Date(now.getTime() + 31 * 86_400_000), now), 'too_far');
  assert.equal(scheduleCheck(new Date('nope'), now), 'invalid');
});

test('nextSlot uses Cambodia time and rolls to tomorrow when it has passed', () => {
  // 19:30 Cambodia = 12:30 UTC; at 22:00 Cambodia it is already past, so tomorrow
  assert.equal(nextSlot(now, 19, 30).toISOString(), '2026-12-13T12:30:00.000Z');
  // 12:00 Cambodia = 05:00 UTC; tomorrow
  assert.equal(nextSlot(now, 12, 0).toISOString(), '2026-12-13T05:00:00.000Z');
  // earlier the same day, the slot is today
  assert.equal(nextSlot(new Date('2026-12-12T03:00:00Z'), 19, 30).toISOString(), '2026-12-12T12:30:00.000Z');
});

test('captions that call a bag genuine or guarantee it are blocked', () => {
  assert.deepEqual(checkCaption('កាបូបស្អាត ពណ៌ត្នោត 🤎').blocked, []);
  assert.ok(checkCaption('100% authentic bag').blocked.includes('authentic'));
  assert.ok(checkCaption('កាបូបពិតប្រាកដ ធានា').blocked.includes('ធានា'));
});

test('a price in the caption only warns', () => {
  assert.equal(checkCaption('តម្លៃ 50$').priceWarning, true);
  assert.equal(checkCaption('តម្លៃ ១០០ ដុល្លារ').priceWarning, true);
  assert.equal(checkCaption('ទាក់ទងមកដើម្បីដឹងបន្ថែម').priceWarning, false);
  assert.deepEqual(checkCaption('តម្លៃ 50$').blocked, []);
});
