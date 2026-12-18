import { test } from '@e2e-dev/web';
import { expect } from 'e2e';

type Order = { id: number; order_number: string; status: string; items: Array<{ product_name: string }> };

// #297 (owner decision 2026-12-18): the Admin records «تم التسليم» from the order window, on a
// shipped order only, like the online manager; refusing stays the online manager's.
// E2EShippedOrdersSeeder ships the «Delivery Test Lamp» order through checkout and «شحن».
test('the admin records delivery of a shipped order from its order window', { session: 'admin' }, async ({ app, browser, screen }) => {
  await browser.setViewport({ width: 1440, height: 900 });
  await app.open('/orders?tab=all-orders');
  const main = screen.getByRole('main');
  await expect(main.getByRole('heading', /^كل الطلبات/, { level: 1 })).toBeVisible({ timeout: 15_000 });
  const orders: Order[] = await browser.evaluate(async () =>
    (await (await fetch('/api/admin/orders', { headers: { Accept: 'application/json' } })).json()).data.orders);
  const lamp = orders.find((order) => order.items.some((item) => item.product_name === 'Delivery Test Lamp'))!;
  expect(lamp.status).toBe('shipped');

  await app.open(`/orders?tab=all-orders&order=${lamp.id}`);
  const dialog = screen.getByRole('dialog', `الطلب ${lamp.order_number}`);
  await expect(dialog.getByRole('heading', 'نتيجة التوصيل')).toBeVisible({ timeout: 15_000 });
  await expect(dialog.getByRole('button', 'رفض عند الاستلام')).toHaveCount(0);
  await dialog.getByRole('button', 'تم التسليم').tap();
  await expect(dialog.getByText('تأكيد استلام الزبون كامل الطلب اليوم؟', { exact: false })).toBeVisible();
  const [response] = await Promise.all([
    browser.waitForResponse(new RegExp(`/api/admin/orders/${lamp.id}/status$`)),
    dialog.getByRole('button', 'تأكيد التسليم').tap(),
  ]);
  expect(response.status).toBe(200);

  // The window refetches its order: the dated result replaces the buttons and the status changes.
  await expect(dialog.getByRole('status').filter({ hasText: 'تم التسليم ·' })).toBeVisible({ timeout: 10_000 });
  await expect(dialog.getByRole('button', 'تم التسليم')).toHaveCount(0);
  await expect(dialog.getByRole('heading', 'نتيجة التوصيل')).toHaveCount(0);
  // The header status pill (the only exact «تم التسليم» once the button is gone).
  await expect(dialog.getByText('تم التسليم', { exact: true })).toBeVisible();
  await app.screenshot('admin-order-delivered');

  const saved = await browser.evaluate(async (id) =>
    (await (await fetch(`/api/admin/orders/${id}`, { headers: { Accept: 'application/json' } })).json()).data.order, lamp.id);
  expect(saved.status).toBe('completed');
  expect(saved.delivered_by?.name).toBeTruthy();
  expect(saved.delivered_at).toBeTruthy();
});
