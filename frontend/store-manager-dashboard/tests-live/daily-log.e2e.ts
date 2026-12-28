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
  // A muted note beside a heavier red amount is too fine for the model, so it is measured.
  const [note, amount] = await browser.evaluate(() => ['دفعنا للمندوب: $12.50', '−$10'].map((words) => {
    const { color, fontWeight } = getComputedStyle([...document.querySelectorAll('tbody td *')].findLast((element) => element.textContent?.replace(/[\u2066-\u2069]/g, '').trim() === words)!);
    return { color, weight: Number(fontWeight) };
  }));
  expect(note.weight).toBeLessThan(amount.weight);
  expect(note.color).not.toBe(amount.color);
  await agent.assert(
    'In the Arabic table, the طرد مرفوض row for Branch Parcel Bowl says دفعنا للمندوب: $12.50 in the amount column. The separate مرتجع أونلاين row for Mosaic Mirror shows −$10 there. So the money paid to the courier reads as a note in words, and the refund as an amount.',
    { vision: 'only', timeout: 120_000 },
  );
});
