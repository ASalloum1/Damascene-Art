// The reviews page of both staff apps (#96, #404): what stands first in the list, and what the search finds.
import assert from 'node:assert/strict';
import test from 'node:test';
import { emailSubject, matchesReviewSearch, queueCounts, sortByUrgency } from './reviewModeration/reviewModerationModel.js';

const NOW = Date.parse('2026-12-27T12:00:00Z');
const at = (hours) => new Date(NOW + hours * 3_600_000).toISOString();
const review = (id, more) => ({ id, source: 'product', customer: 'ليان الحسيني', product: 'صندوق موزاييك', text: '', status: 'pending', decision_due_at: at(24), submitted_at: at(-48), ...more });

const late = review(1, { decision_due_at: at(-40), overdue: true });
const soon = review(2, { decision_due_at: at(5) });
const later = review(3, { decision_due_at: at(60) });
const decidedToday = review(4, { status: 'published', moderation: { at: at(-2) }, submitted_at: at(-900) });
const hidden = review(5, { status: 'rejected', moderation: { at: at(-30), reason: 'spam' } });
const byItself = review(6, { status: 'published', auto_published: true, auto_publish_at: at(-10) });

test('what waits longest for a decision comes first, and behind it the last decision', () => {
  const order = sortByUrgency([hidden, later, byItself, decidedToday, soon, late], NOW).map(({ id }) => id);
  assert.deepEqual(order, [1, 2, 3, 4, 6, 5]);
});

test('the counts say what each filter shows', () => {
  assert.deepEqual(queueCounts([hidden, later, byItself, decidedToday, soon, late], NOW), { decide: 3, overdue: 1, published: 2, hidden: 1, all: 6 });
});

test('the search looks at the customer, the product and the words, and takes a missing one', () => {
  const written = review(7, { customer: null, product: null, text: 'Very nice Support' });
  assert.equal(matchesReviewSearch(written, ' support '), true);
  assert.equal(matchesReviewSearch(written, 'ليان'), false);
  assert.equal(matchesReviewSearch(late, 'موزاييك'), true);
  assert.equal(matchesReviewSearch(late, '  '), true);
});

test('the subject of the private email names what was reviewed', () => {
  assert.equal(emailSubject(late, false), 'رد من Damascene Art على تقييمك: صندوق موزاييك');
  assert.equal(emailSubject(review(8, { source: 'customer', product: null }), false), 'رد من Damascene Art على تقييمك لتجربة المتجر');
  assert.equal(emailSubject(review(9, { product: null }), true), "Damascene Art's reply to your review: Deleted product");
});
