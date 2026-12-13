import assert from 'node:assert/strict';
import test from 'node:test';

import { quoteMessage } from './specialRequests/requestsModel.js';

// docs/api.md (POST /admin/special-requests/{id}/quote): the same sentence the server writes.
test('the quote dialog fills in «لطلبك» without a tatweel', () => {
  assert.equal(
    quoteMessage({ id: 12, type: 'custom' }, 450),
    'السعر المقترح لطلبك المخصص #12: 450 $. إن كان مناسباً، ردّ علينا بموافقتك لنبدأ التجهيز.',
  );
  assert.equal(
    quoteMessage({ id: 7, type: 'wholesale' }, 1250.5),
    'السعر المقترح لطلب الجملة #7: 1,250.5 $. إن كان مناسباً، ردّ علينا بموافقتك لنبدأ التجهيز.',
  );
});
