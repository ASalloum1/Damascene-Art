import assert from 'node:assert/strict';
import test from 'node:test';

import { matchesRequest, productName } from './specialRequests/requestsModel.js';

// #264 (ADR 0038): the board names a line's product in the interface language. The server
// sends `english_name`: the staff's English name or the translation, else null.
const tray = { product: { name: 'صينية نحاس', english_name: 'Copper Tray' }, product_name: 'صينية نحاس' };

test('a line shows the English name in English and the saved name in Arabic', () => {
  assert.equal(productName(tray, true), 'Copper Tray');
  assert.equal(productName(tray, false), 'صينية نحاس');
});

test('without an English name, or once the product is gone, the saved name shows', () => {
  assert.equal(productName({ product: { name: 'فانوس نحاس', english_name: null } }, true), 'فانوس نحاس');
  assert.equal(productName({ product: null, product_name: 'فانوس نحاس' }, true), 'فانوس نحاس');
  assert.equal(productName({ product: null, product_name: null }, true), 'Other');
});

test('the board search finds a request by either name of its product', () => {
  const request = { id: 7, type: 'custom', customer: { name: 'Rama' }, items: [tray] };
  assert.equal(matchesRequest(request, 'copper tray'), true);
  assert.equal(matchesRequest(request, 'صينية نحاس'), true);
  assert.equal(matchesRequest(request, 'فانوس'), false);
});
