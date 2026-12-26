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

/** The cells of the open «عرض بيانات المستخدم» window: label → value. */
function profileCells(browser): Promise<Record<string, string>> {
  return browser.evaluate(() => Object.fromEntries(
    [...document.querySelectorAll('[role="dialog"] [class*="viewUserItem"]')]
      .map((cell) => [...cell.children].map((part) => part.textContent?.trim())),
  ));
}

/** The status is a badge no wider than its word. The label spans the cell's content area, excluding its padding and border. */
async function expectCompactStatus(browser) {
  expect.soft(await browser.evaluate(() => {
    const cell = [...document.querySelectorAll('[role="dialog"] [class*="viewUserItem"]')]
      .find((item) => item.firstElementChild?.textContent === 'الحالة');
    return Boolean(cell) && cell.lastElementChild.getBoundingClientRect().width < cell.firstElementChild.getBoundingClientRect().width;
  })).toBe(true);
}

test('the admin sees a customer\'s refusals without defect in the user profile and the order window', { session: 'admin' }, async ({ app, browser, screen }) => {
  await browser.setViewport({ width: 1440, height: 900 });
  const main = screen.getByRole('main');

  // «عرض بيانات المستخدم» reads the users list row (GET /api/admin/users).
  await app.open('/users');
  await expect(main.getByRole('heading', 'إدارة المستخدمين', { level: 1 })).toBeVisible({ timeout: 15_000 });
  const search = main.getByRole('searchbox', 'بحث بالاسم أو البريد…');
  const row = main.getByRole('row').filter({ hasText: CUSTOMER });
  await search.fill(CUSTOMER);
  await row.getByRole('button').tap();
  const panel = browser.locator('#record-details dl');
  const refusalRow = browser.locator('#record-details dl > div').filter({ hasText: 'مرات الرفض بلا عيب' });
  await expect(refusalRow).toHaveText('مرات الرفض بلا عيب 1');
  await expect(panel.getByText('المتجر', { exact: true })).toHaveCount(0);
  await main.getByRole('button', /^خيارات /).tap();
  await screen.getByRole('menuitem', 'عرض').tap();
  const profile = screen.getByRole('dialog', 'عرض بيانات المستخدم');
  await expect(profile.getByText('مرات الرفض بلا عيب')).toBeVisible({ timeout: 10_000 });
  // Customers have no store: the count takes that cell.
  let cells = await profileCells(browser);
  expect([cells['الدور'], cells['مرات الرفض بلا عيب'], cells['المتجر']]).toEqual(['عميل', '1', undefined]);
  await expectCompactStatus(browser);
  await app.screenshot('admin-user-refusal-count');
  await profile.getByRole('button', 'إغلاق').first().tap();
  await expect(screen.getByRole('dialog')).toHaveCount(0);

  // A customer who never refused shows 0, unflagged.
  await search.fill(CLEAN_CUSTOMER);
  await main.getByRole('row').filter({ hasText: CLEAN_CUSTOMER }).getByRole('button').tap();
  await expect(refusalRow).toHaveText('مرات الرفض بلا عيب 0');
  await main.getByRole('button', /^خيارات /).tap();
  await screen.getByRole('menuitem', 'عرض').tap();
  await expect(screen.getByRole('dialog', 'عرض بيانات المستخدم').getByText('مرات الرفض بلا عيب')).toBeVisible({ timeout: 10_000 });
  cells = await profileCells(browser);
  expect([cells['مرات الرفض بلا عيب'], cells['المتجر']]).toEqual(['0', undefined]);
  await screen.getByRole('dialog', 'عرض بيانات المستخدم').getByRole('button', 'إغلاق').first().tap();
  await expect(screen.getByRole('dialog')).toHaveCount(0);

  await search.fill('admin@example.com');
  await main.getByRole('row').filter({ hasText: 'admin@example.com' }).getByRole('button').tap();
  await expect(panel).toContainText('المتجر');
  await expect(panel).not.toContainText('مرات الرفض بلا عيب');
  await main.getByRole('button', /^خيارات /).tap();
  await screen.getByRole('menuitem', 'عرض').tap();
  await expect(profile).toBeVisible();
  await expect(profile.getByText('مرات الرفض بلا عيب')).toHaveCount(0);
  cells = await profileCells(browser);
  expect(Object.keys(cells)).toContain('المتجر');
  expect(cells['الدور']).toBe('مدير المتاجر');
  await expectCompactStatus(browser);
  await profile.getByRole('button', 'إغلاق').first().tap();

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
  await app.open('/users');
  await search.fill(CUSTOMER);
  await row.getByRole('button').tap();
  await main.getByRole('button', /^خيارات /).tap();
  await screen.getByRole('menuitem', 'تعطيل الحساب').tap();
  await expect(row).toContainText('معطّل', { timeout: 10_000 });
  await expect(refusalRow).toHaveText('مرات الرفض بلا عيب 1');
  const users = await browser.evaluate(async () =>
    (await (await fetch('/api/admin/users', { headers: { Accept: 'application/json' } })).json()).data.users);
  const saved = users.find((user) => user.email === CUSTOMER);
  expect([saved.status, saved.no_defect_refusals]).toEqual(['disabled', 1]);
});
