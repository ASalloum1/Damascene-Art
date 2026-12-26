import assert from 'node:assert/strict';
import test from 'node:test';

import {
  countRequests, filterRequests, fromApi, quoteMessage, requestKind, requestReference, TYPE_META,
} from './specialRequests/requestsModel.js';
import { fromLogApi } from './specialRequests/log/fromLogApi.js';
import { linkedRecordLabel } from './supportInbox/supportInboxText.js';

// A restoration request («طلب ترميم», #415) is a custom order in the API, marked by `restoration`
// (ADR 0061). Reading `type` alone would call it «طلب مخصص».
const base = { status: 'new', items: [], customer: { name: 'Rama Ali' } };
const restoration = fromApi({
  ...base,
  id: 12,
  type: 'custom',
  restoration: {
    note: 'سقطت زاوية الغطاء.',
    pictures: [{ kind: 'original', url: '/api/admin/special-requests/12/pictures/original' }],
    has_proposal: false,
  },
});
const custom = fromApi({ ...base, id: 13, type: 'custom', budget: 450, restoration: null });
const wholesale = fromApi({ ...base, id: 14, type: 'wholesale', restoration: null });

test('every request is named by its kind, in both languages', () => {
  assert.deepEqual([restoration, custom, wholesale].map(requestKind), ['restoration', 'custom', 'wholesale']);
  assert.equal(requestReference(restoration, false), 'طلب ترميم #12');
  assert.equal(requestReference(restoration, true), 'Restoration request #12');
  assert.equal(requestReference(custom, false), 'طلب مخصص #13');
  assert.equal(requestReference(custom, true), 'Custom order #13');
  assert.equal(requestReference(wholesale, false), 'طلب جملة #14');
  assert.equal(requestReference(wholesale, true), 'Wholesale request #14');
});

test('the small label of a restoration request says that it is a request', () => {
  // «Restoration» alone is the customer's own attempt (GLOSSARY.md), which staff never see.
  assert.deepEqual(TYPE_META.restoration.short, { ar: 'ترميم', en: 'Restoration request' });
});

test('the price message names a restoration as the server does', () => {
  // The same sentence as in RestorationRequestNamesTest.php.
  assert.equal(
    quoteMessage(restoration, 450),
    'السعر المقترح لطلب الترميم #12: $450. إن كان مناسباً، ردّ علينا بموافقتك لنبدأ التجهيز.',
  );
});

test('a restoration is counted and filtered with the custom orders, and found by its note', () => {
  const requests = [restoration, custom, wholesale];
  assert.deepEqual([countRequests(requests).custom, countRequests(requests).wholesale], [2, 1]);
  assert.deepEqual(filterRequests(requests, { type: 'custom', search: '' }), [restoration, custom]);
  assert.deepEqual(filterRequests(requests, { type: 'all', search: 'زاوية' }), [restoration]);
});

test('the log and the conversations name a restoration', () => {
  const row = { event: 'decided', at: '2026-12-26T10:00:00Z', business_date: '2026-12-26', amount: null };
  const log = fromLogApi({
    period: {}, periods: [], pending: {}, totals: {}, timezone: 'Asia/Damascus',
    rows: [restoration, custom, wholesale].map((request) => ({
      ...row, request: { ...request, status: 'rejected', decision: { kind: 'rejected', reason: null } },
    })),
  }, { english: false, onOpen: () => {} });
  assert.deepEqual(log.rows.map((event) => event.request.type_key), ['restoration', 'special_order', 'wholesale']);

  const linked = (orderType) => ({ type: 'special_order', reference: '#12', order_type: orderType });
  assert.equal(linkedRecordLabel(linked('restoration'), false), 'طلب ترميم #12');
  assert.equal(linkedRecordLabel(linked('restoration'), true), 'Restoration request #12');
  assert.equal(linkedRecordLabel(linked('custom'), false), 'طلب مخصص #12');
  assert.equal(linkedRecordLabel(linked('wholesale'), true), 'Wholesale request #12');
});
