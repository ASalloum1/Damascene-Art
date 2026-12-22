import { test } from '@e2e-dev/web';
import { expect } from 'e2e';
import { browserApi } from '../tests/support/staffSignIn.ts';

test('a courier payment is clearly distinguished from a refund in the branch daily log', {
  session: 'store-manager', tags: ['live-model'],
}, async ({ app, agent, browser, screen }) => {
  await browser.setViewport({ width: 1440, height: 900 });
  await app.open('/store/returns');
  const api = '/api/store-manager';
  const orders = (await browserApi(browser, api + '/orders')).payload.data.orders;
  const order = orders.find(row => /ORD-\d{8}-0001/.test(row.order_number));
  const lookup = await browserApi(browser, api + '/return-orders?order_number=' + order.order_number);
  const draft = await browserApi(browser, api + '/return-visits', 'POST', {
    order_number: order.order_number,
    items: [{
      product_cart_id: lookup.payload.data.order.items[0].product_cart_id,
      unit_ordinal: 1, decision: 'accepted_sellable', reason: 'customer_preference', refund_amount: '10.00',
    }],
  });
  expect(draft.status).toBe(201);
  const visit = draft.payload.data.visit;
  const refund = await browserApi(browser, api + '/return-visits/' + visit.id + '/confirm', 'POST', {
    actual_paid: 10, preview_fingerprint: visit.preview_fingerprint,
  });
  expect(refund.status).toBe(200);

  const parcels = (await browserApi(browser, api + '/refused-parcels')).payload.data.parcels;
  const bowl = parcels.find(parcel => parcel.units[0].product_name === 'Branch Parcel Bowl');
  const receipt = await browserApi(browser, api + '/refused-parcels/' + bowl.id + '/receive', 'POST', {
    courier_paid: '12.50',
    units: bowl.units.map(({ product_cart_id, unit_ordinal }, index) => ({
      product_cart_id, unit_ordinal, condition: index === 0 ? 'intact' : 'damaged',
    })),
  });
  expect(receipt.status).toBe(200);

  await app.open('/store/daily-log');
  const table = screen.getByRole('table', 'البيع والمرتجعات');
  await expect(table.getByRole('button', bowl.order_number)).toBeVisible();
  await expect(table.getByRole('button', 'RET-' + visit.id)).toBeVisible();
  await agent.assert(
    'In البيع والمرتجعات, the طرد مرفوض row for Branch Parcel Bowl shows دفعنا للمندوب: $12.50 only in the amount column, in muted, regular-weight text. The separate مرتجع أونلاين row for Mosaic Mirror shows $10 in the amount column. The courier payment is visually distinct from the refund.',
    { vision: 'only', timeout: 120_000 },
  );
});
