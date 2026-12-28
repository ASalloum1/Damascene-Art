import assert from 'node:assert/strict';
import test from 'node:test';

import { isRead, mergeRows, NO_READS, readAll, readOne, unreadLeft } from './notificationReads.mjs';

const row = (id, tick, more = {}) => ({ id, tick, read: false, timestamp: `2026-12-27T08:00:${String(id).padStart(2, '0')}Z`, ...more });

test('a press counts over an answer that was asked for before it, and not over a later one', () => {
  const early = { unread: 5, tick: NO_READS.tick };
  const reads = readOne(readOne(NO_READS, 1), 2);
  assert.equal(isRead(reads, row(1, early.tick)), true);
  assert.equal(isRead(reads, row(3, early.tick)), false);
  assert.equal(unreadLeft(reads, early), 3);

  // The server wrote the first one anew since: unread again, in an answer that knows both presses.
  const late = { unread: 4, tick: reads.tick };
  assert.equal(isRead(reads, row(1, late.tick)), false);
  assert.equal(unreadLeft(reads, late), 4);
});

test('reading all leaves nothing of an earlier answer and spares what arrives later', () => {
  const reads = readAll(readOne(NO_READS, 1));
  assert.equal(isRead(reads, row(9, 0)), true);
  assert.equal(unreadLeft(reads, { unread: 30, tick: 1 }), 0);
  assert.equal(isRead(reads, row(10, reads.tick)), false);
  assert.equal(unreadLeft(reads, { unread: 1, tick: reads.tick }), 1);
});

test('what the bell brings joins the page once, and the later answer wins', () => {
  const page = [row(2, 0), row(1, 0)];
  const bell = [row(3, 1), row(2, 1, { read: true })];
  assert.deepEqual(mergeRows(page, bell).map(({ id, read }) => [id, read]), [[3, false], [2, true], [1, false]]);
});
