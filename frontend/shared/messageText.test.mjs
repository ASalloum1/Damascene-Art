import assert from 'node:assert/strict';
import test from 'node:test';
import { lastWords, rowTimeText, talkByDay } from './messages/messageText.mjs';

const NOW = new Date('2026-12-27T10:00:00Z'); // 13:00 in Damascus

test('a row says the hour of today and the date of an older day, in the store\'s time zone', () => {
  assert.equal(rowTimeText('2026-12-27T01:16:00Z', false, NOW), '04:16 ص');
  assert.equal(rowTimeText('2026-12-26T22:30:00Z', true, NOW), '01:30 AM');
  assert.equal(rowTimeText('2026-12-26T10:00:00Z', false, NOW), '26/12/2026');
  assert.equal(rowTimeText(null, false, NOW), '');
});

test('a talk is split into days, and one person\'s messages within five minutes stand together', () => {
  const say = (id, sender_user_id, created_at) => ({ id, sender_user_id, created_at });
  const days = talkByDay([
    say(1, 7, '2025-12-20T09:00:00Z'),
    say(2, 7, '2026-12-26T09:00:00Z'),
    say(3, 7, '2026-12-27T08:00:00Z'),
    say(4, 7, '2026-12-27T08:03:00Z'),
    say(5, 1, '2026-12-27T08:04:00Z'),
    say(6, 7, '2026-12-27T08:05:00Z'),
    say(7, 7, '2026-12-27T08:30:00Z'),
  ], true, NOW);
  assert.deepEqual(days.map((day) => day.title), ['Sat 20 Dec 2025', 'Yesterday', 'Today']);
  assert.deepEqual(days.at(-1).turns.map((turn) => turn.messages.map(({ id }) => id)), [[3, 4], [5], [6], [7]]);
  assert.equal(talkByDay([say(1, 7, '2026-12-27T08:00:00Z')], false, NOW)[0].title, 'اليوم');
});

test('the last words of a photo say that it is one', () => {
  assert.equal(lastWords({ body: 'مرحباً' }, false), 'مرحباً');
  assert.equal(lastWords({ body: null, attachments: [{}] }, false), 'صورة');
  assert.equal(lastWords(null, true), 'No messages yet');
});
