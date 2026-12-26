import { test } from '@e2e-dev/web';
import { expect } from 'e2e';
import { browserApi } from './support/staffSignIn';

test('closing a receipt during the final lookup cannot lose the returned order reason', { session: 'store-manager' }, async ({ app, browser, screen }) => {
  await app.open('/store/returns');
  const orders = await browserApi(browser, '/api/store-manager/orders');
  const order = orders.payload.data.orders.find(row => /ORD-\d{8}-0001/.test(row.order_number));
  const lookup = await browserApi(browser, '/api/store-manager/return-orders?order_number=' + order.order_number);
  const draft = await browserApi(browser, '/api/store-manager/return-visits', 'POST', {
    order_number: order.order_number,
    items: lookup.payload.data.order.items.flatMap(line => line.units.map(unit => ({
      product_cart_id: line.product_cart_id, unit_ordinal: unit.unit_ordinal,
      decision: 'accepted_sellable', reason: 'customer_preference', refund_amount: 0,
    }))),
  });
  expect(draft.status).toBe(201);
  await app.open(`/store/returns?invoice=${draft.payload.data.visit.id}`);
  await screen.getByRole('button', 'تأكيد القرار').tap();
  const receipt = screen.getByRole('dialog', 'ردّ المبلغ');
  await expect(receipt).toBeVisible();

  // Hold the real response until the manager has tried to close the window.
  const release = Promise.withResolvers<void>();
  let status = 0;
  await browser.route('**/api/store-manager/return-orders**', async route => {
    const response = await route.fetch();
    status = response.status;
    await release.promise;
    await route.fulfill({ status, json: await response.json() });
  });
  try {
    await receipt.getByRole('button', 'ردّ $0 للعميل').tap();
    await expect.poll(() => status).toBe(422);
    await receipt.press('Escape');
    await expect(receipt).toBeVisible();
  } finally {
    release.resolve();
  }
  await expect(receipt.getByText('تم تسجيل الاستلام بلا صرف.')).toBeVisible();
  await receipt.press('Escape');
  await expect(receipt).toHaveCount(0);
  await expect(screen.getByText('يمكن إرجاع الطلبات المسلّمة فقط', { exact: true })).toBeVisible();
});
