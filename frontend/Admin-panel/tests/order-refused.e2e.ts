import { test } from '@e2e-dev/web';
import { expect } from 'e2e';

type Order = { id: number; order_number: string; status: string; email: string | null };

// #194/#301: the Admin sees an order refused at delivery in «كل الطلبات» with its status.
// backend/database/seeders/E2ERefusedOrderSeeder.php refuses one Wall Hanging order of
// refused-order@example.com through checkout, «شحن» and «رفض عند الاستلام».
test('the admin sees a refused order in all orders, filters by its status and opens its outcome', { session: 'admin' }, async ({ app, browser, screen }) => {
  await browser.setViewport({ width: 1440, height: 900 });
  await app.open('/orders?tab=all-orders');
  const main = screen.getByRole('main');
  await expect(main.getByRole('tab', 'كل الطلبات', { exact: true })).toHaveAttribute('aria-selected', 'true', { timeout: 15_000 });
  const orders: Order[] = await browser.evaluate(async () =>
    (await (await fetch('/api/admin/orders', { headers: { Accept: 'application/json' } })).json()).data.orders);
  const order = orders.find((item) => item.email === 'refused-order@example.com')!;
  expect(order.status).toBe('refused');

  const row = main.getByRole('button').filter({ hasText: order.order_number });
  await expect(row).toBeVisible({ timeout: 10_000 });
  await expect(row).toContainText('مرفوض عند الاستلام');

  // The status filter lists the refused status and keeps only that order among today's orders.
  await main.getByRole('button', 'فلاتر').tap();
  const filters = main.getByRole('dialog', 'فلاتر الطلبات');
  await filters.getByLabel('الحالة').selectOption({ label: 'مرفوض عند الاستلام' });
  await expect(browser).toHaveURL(/[?&]status=refused(?:&|$)/);
  await browser.keyboard.press('Escape');
  await expect(filters).toHaveCount(0);
  await expect(main.getByRole('button').filter({ hasText: /ORD-/ })).toHaveCount(1);
  await expect(row).toBeVisible();

  // The order window: the status, the refusal result, and no delivery action for the Admin.
  await row.tap();
  const dialog = screen.getByRole('dialog', `الطلب ${order.order_number}`);
  await expect(dialog).toBeVisible({ timeout: 10_000 });
  const outcome = dialog.getByRole('status').filter({ hasText: 'مرفوض عند الاستلام ·' });
  await expect(outcome).toBeVisible({ timeout: 10_000 });
  await expect(outcome).toContainText('بلا عيب');
  await expect(dialog.getByRole('region', 'بيانات العميل والتوصيل')).toContainText('Qassaa Street، Damascus، سوريا');
  await expect(outcome).toContainText('Damascene Art Downtown');
  await expect(outcome.getByText('العميل غيّر رأيه عند الباب')).toHaveAttribute('dir', 'auto');
  await expect(dialog.getByRole('button', 'تم التسليم')).toHaveCount(0);
  await expect(dialog.getByRole('button', 'رفض عند الاستلام')).toHaveCount(0);
  await app.screenshot('admin-order-refused');
});

// #374: staff order details write the saved country code as its name. The refused order above stores `SY`
// (E2ERefusedOrderSeeder); a locator pins the text, and the live judgment checks the address reads as a
// full country name rather than a code. CI has no model, so it runs with --exclude-tag live-model (ADR 0027).
test('staff order details show the delivery country by name, not its code', { session: 'admin', tags: ['live-model'] }, async ({ app, browser, screen, agent }) => {
  await browser.setViewport({ width: 1440, height: 900 });
  await app.open('/orders?tab=all-orders');
  const main = screen.getByRole('main');
  await expect(main.getByRole('tab', 'كل الطلبات', { exact: true })).toHaveAttribute('aria-selected', 'true', { timeout: 15_000 });
  const orders: Order[] = await browser.evaluate(async () =>
    (await (await fetch('/api/admin/orders', { headers: { Accept: 'application/json' } })).json()).data.orders);
  const order = orders.find((item) => item.email === 'refused-order@example.com')!;

  const row = main.getByRole('button').filter({ hasText: order.order_number });
  await expect(row).toBeVisible({ timeout: 10_000 });
  await row.tap();
  const dialog = screen.getByRole('dialog', `الطلب ${order.order_number}`);
  await expect(dialog).toBeVisible({ timeout: 10_000 });
  const customer = dialog.getByRole('region', 'بيانات العميل والتوصيل');
  await expect(customer).toContainText('Qassaa Street، Damascus، سوريا');
  await expect(customer).not.toContainText(/\bSY\b/);
  await agent.assert(
    'In the order window, the customer and delivery section shows the delivery address ending with the country written out as the Arabic name «سوريا». No two-letter country code such as "SY" appears anywhere in that address.',
    { vision: true, timeout: 120_000 },
  );
});
