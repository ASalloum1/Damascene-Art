import assert from 'node:assert/strict';
import test from 'node:test';

import { supportGroups, waitForAnswer, waitsForMe } from './supportInbox/supportInboxText.js';

const ME = 7;
const said = (id, role, claimedBy = null, more = {}) => ({
  id, status: 'open', claimed_by: claimedBy && { id: claimedBy }, last_message: { sender_role: role }, last_message_at: `2026-12-${10 + id}T08:00:00Z`, ...more,
});
const inbox = [
  said(1, 'customer'),
  said(2, 'support_team'),
  said(3, 'customer', String(ME)),
  said(4, 'support_team', ME),
  said(5, 'customer', 9),
  said(6, 'customer', ME, { status: 'closed' }),
];

// The page says «8 محادثات بانتظار الردّ» while «تنتظر الاستلام» has 4: the marked rows of the groups are those 8 (#404).
test('the rows marked as waiting are the ones that the page counts, in the groups that are ours to answer', () => {
  const counted = waitForAnswer(inbox, ME).map(({ id }) => id);
  assert.deepEqual(counted, [1, 3]);

  const marked = supportGroups(inbox, ME).map(({ key, items }) => [key, items.filter((conv) => waitsForMe(conv, ME)).map(({ id }) => id)]);
  assert.deepEqual(marked, [['unclaimed', [1]], ['mine', [3]], ['others', []], ['closed', []]]);
});
