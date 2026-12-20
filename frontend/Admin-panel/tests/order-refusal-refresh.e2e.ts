import { test } from '@e2e-dev/web';
import { expect } from 'e2e';

test('an open order follows the customer refusal count on list refresh without reloading details', { session: 'admin' }, async ({ app, browser, screen }) => {
  await app.open('/orders?tab=all-orders');
  const order = await browser.evaluate(async () => {
    const orders = (await (await fetch('/api/admin/orders', { headers: { Accept: 'application/json' } })).json()).data.orders;
    return orders.find(row => row.items.some(item => item.product_name === 'Refusal Count Jug'));
  });
  await app.open(`/orders?tab=all-orders&order=${order.id}`);
  const dialog = screen.getByRole('dialog', `الطلب ${order.order_number}`);
  await expect(dialog).toContainText(/مرات الرفض بلا عيب\s*1\b/, { timeout: 15_000 });

  // Simulate another refusal by the same customer. This order itself has not changed.
  let detailReads = 0;
  await browser.route(`**/api/admin/orders/${order.id}`, route => {
    detailReads++;
    return route.continue();
  });
  await browser.route('**/api/admin/orders', async route => {
    const response = await route.fetch();
    const body = await response.json<{ data: { orders: typeof order[] } }>();
    body.data.orders.find(row => row.id === order.id).customer_no_defect_refusals = 2;
    await route.fulfill({ status: response.status, json: body });
  });
  await expect.poll(() => browser.evaluate(() => {
    const channel = window.Pusher?.instances.flatMap(client => client.allChannels())
      .find(item => item.name.startsWith('private-fulfillment-status.') && item.subscribed);
    if (!channel) return false;
    channel.emit('fulfillment.status.changed', {});
    return true;
  })).toBe(true);
  await expect(dialog).toContainText(/مرات الرفض بلا عيب\s*2\b/);
  expect(detailReads).toBe(0);
});
