import { test } from '@e2e-dev/web';
import { credentials, expect } from 'e2e';
import type { Screen } from 'e2e';
import { toast } from './support/toast';

// #297/#300: a delivered order can be requested for return until the end of the 3rd Damascus
// day after its delivery. backend/database/seeders/E2EReturnWindowSeeder.php gives
// return-window@example.com a Wall Hanging delivered 5 days ago (window ended) and a Ramadan
// Candle Set delivered today (window open), both through the real checkout and delivery services.
const RETURNS = 'طلب إرجاع اختياري';
const PAST = /^طلبات سابقة/;
const VIEW = /^عرض الطلب ORD-/;
// The last day is on the site calendar, written in full with Western digits (ADR 0037).
const ENDED = /^انتهت مهلة الإرجاع \(3 أيام\) يوم [0-9]{1,2} \S+ [0-9]{4}\.$/;

async function signIn(screen: Screen) {
  const account = credentials.user('returnWindow');
  const header = screen.getByRole('banner');
  await header.getByRole('button', 'الدخول قائمة الحساب').tap();
  await header.getByRole('button', 'تسجيل الدخول').tap();
  const main = screen.getByRole('main');
  await main.getByLabel('البريد الإلكتروني').fill(account.username);
  await main.getByLabel('كلمة المرور').fill(account.password);
  await main.getByRole('button', 'تسجيل الدخول').tap();
  await expect(header.getByRole('button', /^(?!الدخول ).+ قائمة الحساب$/)).toBeVisible({ timeout: 10_000 });
}

async function openOrder(screen: Screen, product: string) {
  const main = screen.getByRole('main');
  const row = main.getByRole('region', PAST).getByRole('listitem').filter({ hasText: product });
  await expect(row).toContainText('تم التسليم', { timeout: 10_000 });
  await row.getByRole('button', VIEW).tap();
  await expect(main.getByRole('heading', /^الطلب ORD-/)).toBeVisible({ timeout: 10_000 });
}

test('after the 3-day window a delivered order names the day its return period ended instead of offering a return', async ({ app, screen }) => {
  const main = screen.getByRole('main');
  await app.open('/');
  await signIn(screen);
  await app.open('/orders');

  await openOrder(screen, 'Wall Hanging');
  // The delivered date stays on the tracking step; the request action gives way to one line.
  const steps = main.getByRole('list', 'مراحل الطلب: تم التسليم').getByRole('listitem');
  await expect(steps.nth(3)).toContainText(/[0-9]/);
  await expect(main.getByText(ENDED)).toBeVisible();
  await expect(main.getByRole('button', RETURNS)).toHaveCount(0);

  await main.getByRole('button', 'العودة إلى الطلبات').tap();
  await openOrder(screen, 'Ramadan Candle Set');
  await expect(main.getByRole('button', RETURNS)).toBeVisible();
  await expect(main.getByText(ENDED)).toHaveCount(0);
});

test('a return the server refuses because the window just ended is a toast naming the last day', async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  await app.open('/');
  await signIn(screen);
  // The window closes between loading the page and sending the request (a stand-in for that race).
  const message = 'The 3-day return period for this order ended on 2026-12-19.';
  await browser.route('**/api/customers/orders/*/return-requests', (route) => route.fulfill({
    status: 422,
    json: { message, errors: { return_window: [message] }, return_window: { ends_at: '2026-12-19T20:59:59Z', ends_on: '2026-12-19' } },
  }));
  await app.open('/orders');
  await openOrder(screen, 'Ramadan Candle Set');
  await main.getByRole('button', RETURNS).tap();
  const returns = screen.getByRole('dialog', RETURNS);
  await returns.getByRole('checkbox').first().check();
  await returns.getByRole('combobox', 'سبب طلب الإرجاع للوحدة 1').selectOption({ value: 'customer_preference' });
  await returns.getByRole('button', 'إرسال طلب الإرجاع').tap();

  const ended = 'انتهت مهلة الإرجاع (3 أيام) يوم 19 ديسمبر 2026.';
  await expect(toast(screen, ended)).toBeVisible({ timeout: 10_000 });
  await expect(returns).toHaveCount(0);
  await expect(main.getByText(ended)).toBeVisible();
  await expect(main.getByRole('button', RETURNS)).toHaveCount(0);
  await expect(screen.getByText(message)).toHaveCount(0);
});

// #297 owner decision 2 (2026-12-18): a partly returned order stays «تم التسليم» and shows its
// returned units inside it; the return request no longer offers them. The order's payload is the
// real one with a second unit that a branch already accepted (`returned_ordinals`, which PHPUnit's
// OrderReturnedStatusSystemTest checks on the real API).
test('a unit a branch accepted back shows inside the order and is not offered for return again', async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  await app.open('/');
  await signIn(screen);
  await browser.route(/\/api\/customers\/orders\/\d+$/, async (route) => {
    const response = await route.fetch();
    const body = await response.json<{ data: { order: { product_carts: Array<{ count: number; returned_ordinals: number[] }> } } }>();
    const line = body.data.order.product_carts[0];
    line.count = 2;
    line.returned_ordinals = [1];
    await route.fulfill({ status: response.status, json: body });
  });
  await app.open('/orders');
  await openOrder(screen, 'Ramadan Candle Set');

  await expect(main.getByText('مرتجع: 1', { exact: true })).toBeVisible();
  await main.getByRole('button', RETURNS).tap();
  const returns = screen.getByRole('dialog', RETURNS);
  await expect(returns.getByRole('checkbox')).toHaveCount(1);
  await expect(returns.getByRole('combobox', 'سبب طلب الإرجاع للوحدة 2')).toBeVisible();
  await expect(returns.getByRole('combobox', 'سبب طلب الإرجاع للوحدة 1')).toHaveCount(0);
});
