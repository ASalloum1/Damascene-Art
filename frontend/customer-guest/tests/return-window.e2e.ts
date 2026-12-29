import { test } from '@e2e-dev/web';
import { expect } from 'e2e';
import type { Screen } from 'e2e';
import { askReturn, focusedText, orderTitle, pastOrder, receipt, returnForm, signInToOrders } from './support/orders.ts';

// #297/#300: a delivered order can be requested for return until the end of the 3rd Damascus
// day after its delivery. backend/database/seeders/E2EReturnWindowSeeder.php gives
// return-window@example.com a Wall Hanging delivered 5 days ago (window ended) and a Ramadan
// Candle Set delivered today (window open), both through the real checkout and delivery services.
// Days are on the site calendar, written in full with Western digits (ADR 0037). A month has one word or two.
const ENDED = /^انتهت مهلة الإرجاع \(3 أيام\) يوم [0-9]{1,2} \S+( \S+)? [0-9]{4}\.$/;
const DELIVERED = /سلّمناك الطلب\. [0-9]{1,2} \S+( \S+)? [0-9]{4}/;
const UNTIL = /^تستطيع أن تطلب الإرجاع حتى [0-9]{1,2} \S+( \S+)? [0-9]{4}\.$/;

async function openOrder(screen: Screen, product: string) {
  const row = pastOrder(screen, product);
  await expect(row).toContainText('تم التسليم في', { timeout: 10_000 });
  await row.getByRole('link').tap();
  await expect(orderTitle(screen, 'وصلك طلبك')).toBeVisible({ timeout: 10_000 });
  await expect(receipt(screen)).toContainText(product);
}

test('after the 3-day window a delivered order names the day its return period ended instead of offering a return', async ({ app, screen }) => {
  const main = screen.getByRole('main');
  await signInToOrders(app, screen, 'returnWindow');

  await openOrder(screen, 'Wall Hanging');
  // The day of delivery stays under the stages; the request gives way to one line.
  await expect.soft(main.getByRole('list', 'مراحل الطلب').getByRole('listitem')).toHaveCount(4);
  await expect.soft(main.getByText(DELIVERED)).toBeVisible();
  await expect.soft(main.getByText(ENDED)).toBeVisible();
  await expect.soft(main.getByText(UNTIL)).toHaveCount(0);
  await expect.soft(askReturn(screen)).toHaveCount(0);

  await main.getByRole('link', 'كل طلباتي').tap();
  await openOrder(screen, 'Ramadan Candle Set');
  await expect.soft(main.getByText(UNTIL)).toBeVisible();
  await expect.soft(askReturn(screen)).toBeVisible();
  await expect.soft(main.getByText(ENDED)).toHaveCount(0);
});

test('a return the server refuses because the window just ended closes the form and names the last day', async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  // The window closes between loading the page and sending the request (a stand-in for that race).
  const message = 'The 3-day return period for this order ended on 2026-12-19.';
  await browser.route('**/api/customers/orders/*/return-requests', (route) => route.fulfill({
    status: 422,
    json: { message, errors: { return_window: [message] }, return_window: { ends_at: '2026-12-19T20:59:59Z', ends_on: '2026-12-19' } },
  }));
  await signInToOrders(app, screen, 'returnWindow');
  await openOrder(screen, 'Ramadan Candle Set');
  await askReturn(screen).tap();
  const returns = returnForm(screen);
  await returns.getByRole('checkbox').check();
  await returns.getByRole('combobox', 'السبب').selectOption({ value: 'customer_preference' });
  await returns.getByRole('button', 'أرسل طلب الإرجاع').tap();

  // The page itself says it, where the way to ask was, and the keyboard is there: the form has gone from under it.
  await expect(main.getByText('انتهت مهلة الإرجاع (3 أيام) يوم 19 كانون الأول 2026.')).toBeVisible({ timeout: 10_000 });
  await expect.soft(returns).toHaveCount(0);
  await expect.soft(askReturn(screen)).toHaveCount(0);
  await expect.soft(main.getByRole('alert')).toHaveCount(0);
  await expect.soft(screen.getByText(/return period/)).toHaveCount(0);
  expect(await focusedText(browser)).toContain('انتهت مهلة الإرجاع');
});

// #297 owner decision 2 (2026-12-18): a partly returned order stays «تم التسليم» and shows its
// returned units inside it; the return request no longer offers them. The order's payload is the
// real one with a second unit that a branch already accepted (`returned_ordinals`, which PHPUnit's
// OrderReturnedStatusSystemTest checks on the real API).
test('a unit a branch accepted back shows inside the order and is not offered for return again', async ({ app, browser, screen }) => {
  await signInToOrders(app, screen, 'returnWindow');
  await browser.route(/\/api\/customers\/orders\/\d+$/, async (route) => {
    const response = await route.fetch();
    const body = await response.json<{ data: { order: { product_carts: Array<{ count: number; returned_ordinals: number[] }> } } }>();
    const line = body.data.order.product_carts[0];
    line.count = 2;
    line.returned_ordinals = [1];
    await route.fulfill({ status: response.status, json: body });
  });
  await openOrder(screen, 'Ramadan Candle Set');

  await expect.soft(receipt(screen)).toContainText('أُرجع منها 1');
  await askReturn(screen).tap();
  const units = returnForm(screen).getByRole('checkbox');
  await expect(units).toHaveCount(1);
  await expect(units).toHaveAccessibleName('طلب إرجاع الوحدة 2 من Ramadan Candle Set');
});
