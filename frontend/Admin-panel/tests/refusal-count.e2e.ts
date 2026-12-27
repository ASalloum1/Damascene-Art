import { test } from '@e2e-dev/web';
import { expect } from 'e2e';

type Order = { id: number; order_number: string; items: Array<{ product_name: string }> };

// #303: E2ERefusalCountSeeder's customer refused one parcel without a defect («Refusal Count Bowl»)
// and one with a defect («Refusal Count Jug»), through the real refuse service. Only the first counts.
const CUSTOMER = 'refusal-count@example.com';
// customer2 (Omar Khaled) refused nothing in this stack.
const CLEAN_CUSTOMER = 'customer2@example.com';

/** The «مرات الرفض بلا عيب» pills inside an open dialog: [text, data-flagged]. */
function pills(browser, dialogName: string) {
  return browser.evaluate((name) => {
    const dialog = [...document.querySelectorAll('[role="dialog"], dialog[open]')]
      .find((item) => item.getAttribute('aria-label') === name || item.querySelector('h2, h3')?.textContent?.trim() === name);
    return [...(dialog?.querySelectorAll('.refusal-count') ?? [])]
      .map((pill) => [pill.textContent?.trim(), pill.getAttribute('data-flagged')]);
  }, dialogName);
}

/** The facts of the open account (#404): label → value. */
function facts(browser): Promise<Record<string, string>> {
  return browser.evaluate(() => Object.fromEntries(
    [...document.querySelectorAll('[data-testid="account-panel"] dl > div')]
      .map((row) => [...row.children].map((part) => part.textContent?.trim())),
  ));
}

test('the admin sees a customer\'s refusals without defect in the user profile and the order window', { session: 'admin' }, async ({ app, browser, screen }) => {
  await browser.setViewport({ width: 1440, height: 900 });
  const main = screen.getByRole('main');

  // The list of the customers and an opened account read the users list (GET /api/admin/users).
  await app.open('/users?role=customers');
  await expect(main.getByRole('heading', 'إدارة المستخدمين', { level: 1 })).toBeVisible({ timeout: 15_000 });
  const search = main.getByRole('searchbox', 'بحث بالاسم أو البريد أو الهاتف…');
  const row = main.getByRole('row').filter({ hasText: CUSTOMER });
  const panel = screen.getByTestId('account-panel');
  await search.fill(CUSTOMER);
  await expect(row.getByRole('cell', '1', { exact: true })).toBeVisible();
  await row.getByRole('button').first().tap();
  await expect(panel).toBeVisible();
  expect((await facts(browser))['مرات الرفض بلا عيب']).toBe('1');
  await app.screenshot('admin-user-refusal-count');
  await panel.getByRole('button', 'إغلاق').tap();

  // A phone shows the count in the row, with its words, and nothing for a customer who refused nothing (#404).
  await browser.setViewport({ width: 390, height: 844 });
  await expect(row.getByText('مرات الرفض بلا عيب: ')).toBeVisible();
  await search.fill(CLEAN_CUSTOMER);
  await expect(main.getByRole('row').filter({ hasText: CLEAN_CUSTOMER })).toBeVisible();
  await expect(main.getByText('مرات الرفض بلا عيب: ')).toHaveCount(0);
  await browser.setViewport({ width: 1440, height: 900 });

  // A customer who never refused shows 0.
  await search.fill(CLEAN_CUSTOMER);
  await main.getByRole('row').filter({ hasText: CLEAN_CUSTOMER }).getByRole('button').first().tap();
  await expect(panel).toBeVisible();
  expect((await facts(browser))['مرات الرفض بلا عيب']).toBe('0');
  await panel.getByRole('button', 'إغلاق').tap();

  // The team has no such count, in its list or in an account.
  await main.getByRole('tab', /^فريق العمل/).tap();
  await expect(main.getByRole('columnheader', 'مرات الرفض بلا عيب')).toHaveCount(0);
  await search.fill('admin@example.com');
  await main.getByRole('row').filter({ hasText: 'admin@example.com' }).getByRole('button').first().tap();
  await expect(panel).toContainText('مدير المتاجر');
  expect(Object.keys(await facts(browser))).not.toContain('مرات الرفض بلا عيب');

  // The order window (GET /api/admin/orders/{id}) shows the same count beside «العميل».
  const orders: Order[] = await browser.evaluate(async () =>
    (await (await fetch('/api/admin/orders', { headers: { Accept: 'application/json' } })).json()).data.orders);
  const jug = orders.find((order) => order.items.some((item) => item.product_name === 'Refusal Count Jug'))!;
  await app.open(`/orders?tab=all-orders&order=${jug.id}`);
  const orderWindow = screen.getByRole('dialog', `الطلب ${jug.order_number}`);
  await expect(orderWindow.getByText('مرات الرفض بلا عيب')).toBeVisible({ timeout: 15_000 });
  expect(await pills(browser, `الطلب ${jug.order_number}`)).toEqual([['مرات الرفض بلا عيب1', 'true']]);
  await app.screenshot('admin-order-refusal-count');

  // A repeat refuser is disabled with the existing «تعطيل الحساب» action (#194); the count stays.
  await app.open(`/users?role=customers&q=${CUSTOMER}`);
  await row.getByRole('button').first().tap();
  await panel.getByRole('button', 'تعطيل الحساب').tap();
  await screen.getByRole('dialog', /^تعطيل حساب /).getByRole('button', 'تعطيل الحساب').tap();
  await expect(panel).toContainText('معطّل', { timeout: 10_000 });
  expect((await facts(browser))['مرات الرفض بلا عيب']).toBe('1');
  const users = await browser.evaluate(async () =>
    (await (await fetch('/api/admin/users', { headers: { Accept: 'application/json' } })).json()).data.users);
  const saved = users.find((user) => user.email === CUSTOMER);
  expect([saved.status, saved.no_defect_refusals]).toEqual(['disabled', 1]);
});
