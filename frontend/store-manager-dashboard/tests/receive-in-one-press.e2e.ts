import { test } from '@e2e-dev/web';
import { credentials, expect } from 'e2e';
import { placeOrder, portalApi } from '../../tests/support/portalApi.mjs';

// ADR 0064: the online store confirms the pieces of an order with one press that names their number. «وصل أقل» beside it
// is covered by handover-corrections.e2e.ts.

const PRODUCT = 'Wooden Box'; // only one branch has it

test('one press on the home receives all the pieces of an order, on a phone too', { session: 'online-manager' }, async ({ app, browser, screen }) => {
  const origin = new URL(app.baseUrl!).origin;
  const number = await placeOrder(origin, { email: 'customer1@example.com', password: 'password123' }, PRODUCT, 2);
  const branch = await portalApi(origin, 'staff', credentials.user('manager').username, 'password123');
  const { id } = (await branch('/api/store-manager/order-fulfillment-tasks')).tasks.find((task) => task.order_number === number);
  await branch(`/api/store-manager/order-fulfillment-tasks/${id}/handoff`, 'POST');
  await browser.setViewport({ width: 390, height: 844 });
  await app.open('/store/');
  const row = screen.getByRole('main').getByTestId('dashboard-task-incoming_allocations_awaiting_receipt').filter({ hasText: number });
  const all = row.getByRole('button', /^تأكيد استلام قطعتين،/);
  await expect(all).toBeEnabled({ timeout: 15_000 });

  // Both buttons stand under the words, side by side, and nothing is cut.
  const places = await browser.evaluate((order) => {
    const line = [...document.querySelectorAll('[data-testid=dashboard-task-incoming_allocations_awaiting_receipt]')].find((item) => item.textContent!.includes(order))!;
    const buttons = [...line.querySelectorAll('button:not([data-testid^=open-task-detail-])')];
    const words = line.querySelector('p')!.getBoundingClientRect();
    return buttons.map((button) => ({ words: button.textContent, top: Math.round(button.getBoundingClientRect().top), under: button.getBoundingClientRect().top >= words.bottom, cut: button.scrollWidth > button.clientWidth }));
  }, number);
  expect(places.map(({ words, under, cut }) => ({ words, under, cut }))).toEqual([{ words: 'وصل أقل', under: true, cut: false }, { words: 'تأكيد استلام قطعتين', under: true, cut: false }]);
  expect(places[0].top).toBe(places[1].top);
  expect(await browser.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);

  await all.tap();
  await expect(row).toContainText('سُجّل الاستلام', { timeout: 10_000 });
  await expect(row.getByRole('button', /^وصل أقل/)).toHaveCount(0);
  const online = await portalApi(origin, 'staff', credentials.user('online').username, 'password123');
  const listed = (await online('/api/online-manager/orders')).orders.find((item) => item.order_number === number);
  const { order } = await online(`/api/online-manager/orders/${listed.id}`);
  expect(order.items[0].allocations.map(({ status, quantity }) => `${status} ${quantity}`)).toEqual(['received 2']);
});
