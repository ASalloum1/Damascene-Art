import { test } from '@e2e-dev/web';
import { expect } from 'e2e';
import { sceneTheme } from '../../tests/support/sceneTheme.mjs';

// The theme the scene steps choose, by the names the scene service gives it.
const THEME = sceneTheme('old_damascus_wall');

function deferred() {
  let resolve!: () => void;
  const promise = new Promise<void>((done) => { resolve = done; });
  return { promise, resolve };
}

function waitForDeferred(signal: ReturnType<typeof deferred>, label: string) {
  const timeout = AbortSignal.timeout(15_000);
  return Promise.race([
    signal.promise,
    new Promise<never>((_, reject) => timeout.addEventListener(
      'abort',
      () => reject(new Error(`Timed out waiting for ${label}`)),
      { once: true },
    )),
  ]);
}

// Seeded by backend/database/seeders: Omar Khaled's order starts "pending"
// (shown as جديد) and holds two Damascus Lanterns; the catalog's sample
// reviews start "pending" (shown as بانتظار القرار).
const SEED = {
  orderCustomer: 'Omar Khaled',
  reviewText: 'Beautiful craftsmanship and premium finish.',
  orderProduct: 'Damascus Lantern',
};

test('an admin changes an order status, reviews content, and keeps scene results with their product', { session: 'admin' }, async ({ app, screen, browser }) => {
  const main = screen.getByRole('main');
  const nav = screen.getByRole('navigation');

  await app.open('/');
  await expect(main.getByRole('heading', /الرئيسية/, { level: 1 })).toBeVisible({ timeout: 10_000 });

  // Orders list: GET /api/admin/orders.
  await nav.getByRole('button', 'طلبات الزبائن').tap();
  await screen.getByRole('tab', 'كل الطلبات').tap();
  await expect(main.getByRole('heading', 'إدارة الطلبات', { level: 1 })).toBeVisible();
  const orderRow = main.getByRole('row').filter({ hasText: SEED.orderCustomer });
  await expect(orderRow).toBeVisible({ timeout: 10_000 });
  await expect(orderRow).toContainText('ORD-');
  await expect(orderRow.getByText('جديد', { exact: true })).toBeVisible();

  const newTab = main.getByRole('tab', 'جديد', { exact: false });
  const shippedTab = main.getByRole('tab', 'تم الشحن', { exact: false });
  await newTab.tap();
  await expect(newTab).toHaveAttribute('aria-selected', 'true');
  await expect(shippedTab).toHaveAttribute('aria-selected', 'false');
  await expect(orderRow).toBeVisible();

  await shippedTab.tap();
  await expect(shippedTab).toHaveAttribute('aria-selected', 'true');
  await expect(orderRow).toHaveCount(0);

  const allTab = main.getByRole('tab', 'الكل', { exact: false });
  await allTab.tap();
  await expect(allTab).toHaveAttribute('aria-selected', 'true');
  await expect(orderRow).toBeVisible();

  // Details: GET /api/admin/orders/{order}; status: POST orders/{order}/status.
  await orderRow.getByRole('button', 'خيارات').tap();
  await screen.getByRole('menuitem', 'عرض التفاصيل').tap();
  const orderDialog = screen.getByRole('dialog');
  await expect(orderDialog.getByText(SEED.orderProduct)).toBeVisible({ timeout: 10_000 });
  await orderDialog.getByLabel('حالة الطلب').selectOption('تم الشحن');
  await orderDialog.getByRole('button', 'حفظ الحالة').tap();
  await expect(screen.getByRole('dialog')).toHaveCount(0, { timeout: 10_000 });
  await expect(orderRow.getByText('تم الشحن', { exact: true })).toBeVisible({ timeout: 10_000 });

  // Put the seeded status back for the tests that read it.
  await orderRow.getByRole('button', 'خيارات').tap();
  await screen.getByRole('menuitem', 'عرض التفاصيل').tap();
  await screen.getByRole('dialog').getByLabel('حالة الطلب').selectOption('جديد');
  await screen.getByRole('dialog').getByRole('button', 'حفظ الحالة').tap();
  await expect(screen.getByRole('dialog')).toHaveCount(0, { timeout: 10_000 });
  await expect(orderRow.getByText('جديد', { exact: true })).toBeVisible({ timeout: 10_000 });

  // Reviews list: GET /api/admin/reviews.
  // The sidebar button's name ends with a badge count that is still mock
  // (AdminLayout.jsx), so match the button by its text instead.
  await nav.getByRole('button').filter({ hasText: 'التقييمات والمراجعات' }).tap();
  await expect(main.getByRole('heading', 'إدارة التقييمات', { level: 1 })).toBeVisible();
  const reviewRow = main.getByRole('region', 'قائمة المراجعة').getByRole('button').filter({ hasText: SEED.reviewText });
  await expect(reviewRow).toBeVisible({ timeout: 10_000 });
  await reviewRow.tap();
  const reviewPanel = main.getByRole('article');
  await expect(reviewPanel).toContainText(SEED.reviewText);
  await expect(reviewPanel.getByText('بانتظار القرار', { exact: true })).toBeVisible();

  // Publish, then hide for a reason: POST /api/admin/reviews/{source}/{review}/status.
  await reviewPanel.getByRole('button', 'نشر').tap();
  await expect(reviewPanel.getByText('منشور', { exact: true })).toBeVisible({ timeout: 10_000 });
  await reviewPanel.getByRole('button', 'إخفاء').tap();
  await reviewPanel.getByRole('radio', 'تقييم مزيف').tap();
  await reviewPanel.getByRole('button', 'إخفاء التقييم').tap();
  await expect(reviewPanel.getByText('مخفي: تقييم مزيف', { exact: true })).toBeVisible({ timeout: 10_000 });

  const generationStarted = deferred();
  const releaseGeneration = deferred();
  const generationHandled = deferred();
  await browser.route('**/api/staff/scene/marketing', async (route) => {
    generationStarted.resolve();
    await releaseGeneration.promise;
    await route.fulfill({
      status: 200,
      json: { id: 'e2e-stale-scene', image_url: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/zX8AAAAASUVORK5CYII=' },
    });
    generationHandled.resolve();
  });

  await nav.getByRole('button', 'توليد المشهد التسويقي').tap();
  await expect(main.getByRole('heading', 'مولّد المشهد التسويقي', { level: 1 })).toBeVisible();
  const chooseProduct = async (name: string) => {
    await main.getByLabel('ابحث عن منتج').fill(name);
    await main.getByRole('option', new RegExp(name)).tap();
  };
  // A chosen product replaces the search with its card; "Change product" clears it and brings the search back.
  const changeProduct = () => main.getByRole('button', 'تغيير المنتج').tap();
  await chooseProduct('Mosaic Mirror');
  const productSearch = main.getByLabel('ابحث عن منتج');
  await expect(productSearch).toHaveCount(0);
  await expect(main.getByText('Mosaic Mirror', { exact: true })).toBeVisible();
  expect(await browser.evaluate(() => document.activeElement?.textContent?.trim())).toBe('تغيير المنتج');
  await changeProduct();
  await expect(productSearch).toBeVisible();
  expect(await browser.evaluate(() => document.activeElement?.getAttribute('aria-label') === 'ابحث عن منتج')).toBe(true);
  await productSearch.fill('Wooden Box');
  const woodenBoxOption = main.getByRole('option', /Wooden Box/);
  await expect(woodenBoxOption).toBeVisible();
  await woodenBoxOption.tap();
  await expect(main.getByText('Wooden Box', { exact: true })).toBeVisible();
  await changeProduct();
  await productSearch.fill('Mosaic Mirror');
  await expect(main.getByRole('option', /Mosaic Mirror/)).toBeVisible();
  await main.getByRole('option', /Mosaic Mirror/).tap();
  await changeProduct();
  await productSearch.fill('Wooden Box');
  const keyboardOption = main.getByRole('option', /Wooden Box/);
  await expect(keyboardOption).toBeVisible();
  await productSearch.press('Tab');
  expect(await browser.evaluate(() => document.activeElement?.getAttribute('role'))).toBe('option');
  await browser.keyboard.press('Enter');
  await expect(main.getByText('Wooden Box', { exact: true })).toBeVisible();
  await changeProduct();
  await productSearch.fill('Wooden Box');
  await expect(keyboardOption).toBeVisible();
  await main.getByRole('button', `اختيار النمط: ${THEME.name_ar}`).focus();
  await expect(main.getByRole('listbox')).toHaveCount(0);
  await chooseProduct('Mosaic Mirror');
  // Choosing a product resets the source to its primary photo, so the upload comes after the last choice.
  await main.getByRole('button', 'منطقة رفع الصورة').setInputFiles('tests/fixtures/product-request.png');
  const theme = main.getByRole('button', `اختيار النمط: ${THEME.name_ar}`);
  await expect(theme).toBeVisible();
  await theme.tap();
  await expect(theme).toHaveAttribute('aria-pressed', 'true');

  const generate = main.getByRole('button', 'توليد المشهد');
  await generate.tap();
  await waitForDeferred(generationStarted, 'Admin scene generation request');
  await changeProduct();
  await chooseProduct('Wooden Box');
  releaseGeneration.resolve();
  await waitForDeferred(generationHandled, 'Admin scene response release');
  await theme.tap();
  await expect(theme).toHaveAttribute('aria-pressed', 'true');
  await expect(main.getByRole('img', 'المشهد التسويقي المُولَّد')).toHaveCount(0);
});

// #243: an order opened from a link starts the status list at its real status, not at the first option.
test('an order opened from a direct link shows its real status in the status list', { session: 'admin', tags: ['issue-243'] }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  await app.open('/orders?tab=all-orders');
  await expect(main.getByRole('heading', 'إدارة الطلبات', { level: 1 })).toBeVisible({ timeout: 15_000 });
  const order = await browser.evaluate(async () => {
    const orders = (await (await fetch('/api/admin/orders', { headers: { Accept: 'application/json' } })).json()).data.orders;
    return orders.find((item: any) => item.status !== 'new') ?? orders[0];
  });
  // The seeded orders are all new, the first option, so the details answer says shipped unless one is not.
  const status = order.status === 'new' ? 'shipped' : order.status;
  await browser.route(`**/api/admin/orders/${order.id}`, async (route) => {
    if (route.request.method !== 'GET') {
      await route.continue();
      return;
    }
    const upstream = await route.fetch();
    const payload = await upstream.json();
    payload.data.order = { ...payload.data.order, status };
    await route.fulfill({ status: upstream.status, json: payload });
  });

  await app.open(`/orders?tab=all-orders&order=${order.id}`);
  const dialog = screen.getByRole('dialog', `تفاصيل الطلب: ${order.order_number}`);
  await expect(dialog).toBeVisible({ timeout: 15_000 });
  await expect(dialog.getByLabel('حالة الطلب')).toHaveValue(status);
});

// #243: the orders table has no selection boxes (there is no bulk action), and its sort icons sort.
test('the orders table sorts by amount and date and shows no selection boxes', { session: 'admin', tags: ['issue-243'] }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  // The seeded orders are all placed today, so the list answer places them on shuffled days instead.
  const dayOffsets = [3, 0, 5, 1, 4, 2];
  await browser.route(/\/api\/admin\/orders(\?|$)/, async (route) => {
    if (route.request.method !== 'GET') {
      await route.continue();
      return;
    }
    const upstream = await route.fetch();
    const payload = await upstream.json();
    payload.data.orders = payload.data.orders.map((order: any, index: number) => {
      const placed = new Date(Date.UTC(2026, 10, 10 + dayOffsets[index % dayOffsets.length], 12)).toISOString();
      return { ...order, date: placed, created_at: placed };
    });
    await route.fulfill({ status: upstream.status, json: payload });
  });
  await app.open('/orders?tab=all-orders');
  await expect(main.getByRole('heading', 'إدارة الطلبات', { level: 1 })).toBeVisible({ timeout: 15_000 });
  await expect(main.getByRole('row').filter({ hasText: 'ORD-' }).first()).toBeVisible({ timeout: 10_000 });
  await expect.soft(main.getByRole('checkbox'), 'no selection boxes without a bulk action').toHaveCount(0);

  const amounts = (await browser.evaluate(async () => (await (await fetch('/api/admin/orders', { headers: { Accept: 'application/json' } })).json())
    .data.orders.map((order: any) => Number(order.amount)))) as number[];
  // Every number shown in one column of the visible page, Eastern Arabic digits read as Western ones.
  const column = (label: string) => browser.evaluate((name: string) => {
    const table = [...document.querySelectorAll('main table')].find((candidate) => [...candidate.querySelectorAll('th')].some((th) => th.textContent?.trim() === name));
    if (!table) return [];
    const index = [...table.querySelectorAll('thead th')].findIndex((th) => th.textContent?.trim() === name);
    return [...table.querySelectorAll('tbody tr')].map((row) => row.children[index]?.textContent ?? '')
      .map((text) => text.replace(/[٠-٩]/g, (digit) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(digit))));
  }, label);
  const money = (texts: string[]) => texts.map((text) => Number(text.replace(/[^0-9.]/g, '')));
  const day = (texts: string[]) => texts.map((text) => text.split('/').reverse().join(''));

  const amountHeader = main.getByRole('columnheader', 'المبلغ');
  await amountHeader.tap();
  await expect(amountHeader).toHaveAttribute('aria-sort', 'ascending');
  const ascending = money(await column('المبلغ'));
  expect(ascending[0]).toBe(Math.min(...amounts));
  expect(ascending).toEqual([...ascending].sort((a, b) => a - b));
  await amountHeader.tap();
  await expect(amountHeader).toHaveAttribute('aria-sort', 'descending');
  const descending = money(await column('المبلغ'));
  expect(descending[0]).toBe(Math.max(...amounts));
  expect(descending).toEqual([...descending].sort((a, b) => b - a));

  const dateHeader = main.getByRole('columnheader', 'تاريخ الطلب');
  await dateHeader.tap();
  await expect(dateHeader).toHaveAttribute('aria-sort', 'ascending');
  const days = day(await column('تاريخ الطلب'));
  expect(new Set(days).size, 'the page spans more than one order day').toBeGreaterThan(1);
  expect(days).toEqual([...days].sort());
  await dateHeader.tap();
  await expect(dateHeader).toHaveAttribute('aria-sort', 'descending');
  const latestFirst = day(await column('تاريخ الطلب'));
  expect(latestFirst).toEqual([...latestFirst].sort().reverse());
});
