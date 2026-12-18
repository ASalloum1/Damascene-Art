import { test } from '@e2e-dev/web';
import { credentials, expect } from 'e2e';
import { browserApi, signInStaff, switchStaff } from './support/staffSignIn';

// #297/#300: the branch desk refuses to open an online order whose 3-day return window ended,
// and says until which day it could be returned. backend/database/seeders/E2EReturnWindowSeeder.php
// delivers return-window@example.com's Wall Hanging 5 days before the run, through the real
// checkout, fulfillment and delivery services.
const ENDED = /^انتهت مهلة الإرجاع لهذا الطلب \(3 أيام بعد التسليم\) يوم [0-9]{2}\/[0-9]{2}\/[0-9]{4}\.$/;

test('the branch desk refuses an order past its 3-day return window and names the last day', async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  await browser.setViewport({ width: 1440, height: 900 });

  // The order number comes from the online manager's own order list.
  await signInStaff({ app, browser, screen }, credentials.user('online'));
  const orders = await browserApi(browser, '/api/online-manager/orders');
  expect(orders.status).toBe(200);
  const expired = orders.payload.data.orders.find((order) => order.customer?.email === 'return-window@example.com');
  expect(expired?.status).toBe('completed');
  const orderNumber: string = expired.order_number;

  await switchStaff({ app, browser, screen }, credentials.user('manager'));
  // The branch's seeded delivered order, open for returns (as returns.e2e.ts opens it): its units
  // must not outlive the refused lookup that follows.
  const branchOrders = await browserApi(browser, '/api/store-manager/orders');
  expect(branchOrders.status).toBe(200);
  const open = { order_number: branchOrders.payload.data.orders.map((order) => order.order_number)
    .find((number: string) => /ORD-\d{8}-0001/.test(number)) as string };
  expect(open.order_number).toMatch(/ORD-\d{8}-0001/);
  await app.open('/store/returns');
  await expect(main.getByRole('navigation', 'أقسام الإرجاع')).toBeVisible({ timeout: 15_000 });
  const orderField = main.getByLabel('رقم الطلب من إيصال الزبون');
  await orderField.fill(open.order_number);
  await main.getByRole('button', 'فتح الطلب').tap();
  await expect(main.getByRole('heading', `قطع الطلب ${open.order_number}`)).toBeVisible({ timeout: 10_000 });
  await orderField.fill(orderNumber);
  await main.getByRole('button', 'فتح الطلب').tap();

  // The reason is a field error under the order number (17.3, Q52), and the order stays closed.
  await expect(orderField).toHaveAttribute('aria-invalid', 'true', { timeout: 10_000 });
  const fieldError = await browser.evaluate(() => {
    const describedBy = document.getElementById('number')?.getAttribute('aria-describedby') ?? '';
    return describedBy ? document.getElementById(describedBy)?.textContent ?? '' : '';
  });
  expect(fieldError).toMatch(ENDED);
  await expect(main.getByRole('heading', `قطع الطلب ${orderNumber}`)).toHaveCount(0);
  // The order opened before is closed too, so none of its pieces stays selectable.
  await expect(main.getByRole('heading', `قطع الطلب ${open.order_number}`)).toHaveCount(0);
  await expect(main.getByRole('checkbox')).toHaveCount(0);
});
