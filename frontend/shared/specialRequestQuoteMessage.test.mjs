import assert from 'node:assert/strict';
import test from 'node:test';

import { formatMoney, quoteMessage } from './specialRequests/requestsModel.js';

// The staff quote editor sends this message with the proposed price.
test('the quote dialog fills in «لطلبك» without a tatweel', () => {
  assert.equal(
    quoteMessage({ id: 12, type: 'custom' }, 450),
    'السعر المقترح لطلبك المخصص #12: $450. إن كان مناسباً، ردّ علينا بموافقتك لنبدأ التجهيز.',
  );
  assert.equal(
    quoteMessage({ id: 7, type: 'wholesale' }, 1250.5),
    'السعر المقترح لطلب الجملة #7: $1,250.50. إن كان مناسباً، ردّ علينا بموافقتك لنبدأ التجهيز.',
  );
});

// Owner money rule (af73099f): whole amounts stay whole, any other amount shows two decimals.
test('special-request prices keep two decimals when they have cents', () => {
  assert.equal(formatMoney(85.5), '$85.50');
  assert.equal(formatMoney('65'), '$65');
  assert.equal(formatMoney(-10.5), '−$10.50');
  assert.equal(formatMoney(''), null);
});
