import { openFromRail } from './support/navigation.ts';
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

  await app.open('/');
  await expect(main.getByRole('heading', /الرئيسية/, { level: 1 })).toBeVisible({ timeout: 10_000 });

  // Orders list: GET /api/admin/orders.
  await openFromRail(screen, 'طلبات الزبائن');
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
  await openFromRail(screen, 'التقييمات والمراجعات');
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

  // The generation waits until the test lets it through to the scene-generation stand-in.
  const generationStarted = deferred();
  const releaseGeneration = deferred();
  const generationHandled = deferred();
  await browser.route('**/api/staff/scene/marketing', async (route) => {
    generationStarted.resolve();
    await releaseGeneration.promise;
    await route.continue();
    generationHandled.resolve();
  });

  await openFromRail(screen, 'توليد المشهد التسويقي');
  await expect(main.getByRole('heading', 'توليد المشهد التسويقي', { level: 1 })).toBeVisible();
  // The catalog window works from the keyboard: focus stays inside it, Esc closes it and returns
  // focus to its button, and Enter picks a product.
  const activeElement = () => browser.evaluate(() => ({
    inDialog: Boolean(document.activeElement?.closest('[role="dialog"]')),
    role: document.activeElement?.getAttribute('role') ?? null,
    label: document.activeElement?.getAttribute('aria-label') ?? null,
    text: document.activeElement?.textContent?.trim() ?? '',
  }));
  await main.getByRole('button', 'اختيار من الكتالوج').tap();
  const catalog = screen.getByRole('dialog', 'اختيار صورة من الكتالوج');
  await expect(catalog).toBeVisible();
  await expect.poll(async () => (await activeElement()).inDialog).toBe(true);
  const catalogSearch = catalog.getByLabel('البحث في الكتالوج');
  await catalogSearch.fill('Wooden Box');
  await expect(catalog.getByRole('option')).toHaveCount(1);
  await catalog.getByRole('button', 'إغلاق').focus();
  await browser.keyboard.press('Shift+Tab');
  expect(await activeElement()).toMatchObject({ inDialog: true, role: 'option' });
  await browser.keyboard.press('Tab');
  expect(await activeElement()).toMatchObject({ inDialog: true, label: 'إغلاق' });
  await browser.keyboard.press('Escape');
  await expect(catalog).toHaveCount(0);
  expect((await activeElement()).text).toBe('اختيار من الكتالوج');
  await browser.keyboard.press('Enter');
  await expect(catalog).toBeVisible();
  await catalogSearch.fill('Wooden Box');
  await catalogSearch.press('Tab');
  expect(await activeElement()).toMatchObject({ inDialog: true, role: 'option' });
  await browser.keyboard.press('Enter');
  await expect(catalog).toHaveCount(0);
  const strip = main.getByRole('group', 'صور المنتج المختار');
  await expect(strip.getByRole('button', /^#1/)).toHaveAttribute('aria-pressed', 'true', { timeout: 10_000 });
  expect((await activeElement()).text).toBe('تغيير من الكتالوج');
  const theme = main.getByRole('radio', new RegExp(THEME.name_ar));
  await theme.tap();
  await expect(theme).toHaveAttribute('aria-checked', 'true');

  // While the scene is generated, the source, the catalog, `×` and the photos are locked.
  await main.getByRole('button', 'توليد المشهد').tap();
  await waitForDeferred(generationStarted, 'Admin scene generation request');
  await expect(main.getByText('جارٍ إنشاء المشهد التسويقي…')).toBeVisible();
  await expect(main.getByRole('button', 'تغيير من الكتالوج')).toBeDisabled();
  await expect(main.getByRole('button', 'إزالة الصورة')).toBeDisabled();
  await expect(strip.getByRole('button', /^#1/)).toBeDisabled();
  await expect(strip.getByRole('button', 'رفع صورة جديدة للتوليد فقط')).toBeDisabled();
  releaseGeneration.resolve();
  await waitForDeferred(generationHandled, 'Admin scene response release');
  await expect(main.getByRole('img', 'المشهد التسويقي المُولَّد')).toBeVisible({ timeout: 15_000 });

  // Choosing another product clears the unsaved scene of the first one.
  await main.getByRole('button', 'تغيير من الكتالوج').tap();
  await catalogSearch.fill('Copper Tray');
  await catalog.getByRole('option', /Copper Tray DA-\d+/).tap();
  await catalog.getByRole('listbox', 'Copper Tray').getByRole('option').nth(0).tap();
  await expect(catalog).toHaveCount(0);
  await expect(main.getByRole('img', 'المشهد التسويقي المُولَّد')).toHaveCount(0);
  await browser.unroute('**/api/staff/scene/marketing');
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
