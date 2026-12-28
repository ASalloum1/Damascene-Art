import { openFromRail } from './support/navigation.ts';
import { test } from '@e2e-dev/web';
import { expect } from 'e2e';
import { sceneTheme } from '../../tests/support/sceneTheme.mjs';
import { hide, openReview, publish, reviewRow } from '../../tests/support/reviewsPage.mjs';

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

test('an admin filters and inspects orders, reviews content, and keeps scene results with their product', { session: 'admin' }, async ({ app, screen, browser }) => {
  const main = screen.getByRole('main');

  await app.open('/');
  await expect(main.getByRole('heading', /الرئيسية/, { level: 1 })).toBeVisible({ timeout: 10_000 });

  // Orders list: GET /api/admin/orders.
  await openFromRail(screen, 'طلبات العملاء');
  await main.getByRole('tab', /^كل الطلبات/).tap();
  await expect(main.getByRole('tab', /^كل الطلبات/)).toHaveAttribute('aria-selected', 'true');
  await expect(main.getByLabel('الفترة الزمنية')).toHaveValue('today');
  const orderRow = main.getByRole('button').filter({ hasText: SEED.orderCustomer }).filter({ hasText: SEED.orderProduct });
  await expect(orderRow).toBeVisible({ timeout: 10_000 });
  await expect(orderRow).toContainText('ORD-');
  await expect(orderRow).toContainText('جديد');

  await main.getByRole('button', 'فلاتر').tap();
  const filters = main.getByRole('dialog', 'فلاتر الطلبات');
  await expect(filters.getByLabel('المتجر')).toBeVisible();
  await expect(filters.getByLabel('طريقة الدفع')).toBeVisible();
  await filters.getByLabel('طريقة الدفع').selectOption({ label: 'الدفع عند الاستلام' });
  await browser.keyboard.press('Escape');
  await expect(main.getByRole('button', 'الدفع: الدفع عند الاستلام')).toBeVisible();
  await main.getByRole('button', 'فلاتر').tap();
  await filters.getByLabel('الحالة').selectOption({ value: 'new' });
  await expect(orderRow).toBeVisible();
  await filters.getByLabel('الحالة').selectOption({ value: 'processing' });
  await expect(orderRow).toHaveCount(0);
  await filters.getByRole('button', 'مسح الفلاتر').tap();
  await browser.keyboard.press('Escape');
  await expect(filters).toHaveCount(0);

  // The order is read beside its list. The customer's profile opens over it and closes back to it (#404).
  await orderRow.tap();
  const orderDialog = screen.getByRole('dialog', /^الطلب ORD-/);
  await expect(orderDialog.getByText(SEED.orderProduct).first()).toBeVisible({ timeout: 10_000 });
  await expect(orderDialog.getByLabel('حالة الطلب')).toHaveCount(0);
  await expect(orderDialog.getByText('الدفع عند الاستلام')).toBeVisible();
  await orderDialog.getByRole('button', SEED.orderCustomer).tap();
  const customer = screen.getByRole('dialog', 'بيانات العميل');
  await expect(customer).toContainText(SEED.orderCustomer);
  await customer.getByRole('button', 'إغلاق').tap();
  await expect(customer).toHaveCount(0);
  await expect(orderDialog.getByText(SEED.orderProduct).first()).toBeVisible();
  await orderDialog.getByRole('button', 'إغلاق').tap();
  await expect(screen.getByRole('dialog')).toHaveCount(0);
  await expect(orderRow).toBeVisible();

  // Reviews list: GET /api/admin/reviews.
  await openFromRail(screen, 'التقييمات والمراجعات');
  await expect(main.getByRole('heading', 'التقييمات والمراجعات', { level: 1 })).toBeVisible();
  const reviews = main.getByRole('region', 'قائمة المراجعة');
  await expect(reviewRow(reviews, SEED.reviewText)).toBeVisible({ timeout: 10_000 });
  const reviewPanel = await openReview(screen, reviews, SEED.reviewText);
  await expect(reviewPanel).toContainText(SEED.reviewText);
  await expect(reviewPanel.getByText(/^القرار خلال/)).toBeVisible();

  // Publish, then hide for a reason: POST /api/admin/reviews/{source}/{review}/status.
  await publish(reviewPanel);
  await expect(reviewPanel.getByText('منشور', { exact: true })).toBeVisible({ timeout: 10_000 });
  await hide(screen, reviewPanel, 'تقييم مزيف');
  await expect(reviewPanel.getByText('مخفي: تقييم مزيف', { exact: true })).toBeVisible({ timeout: 10_000 });
  await reviewPanel.getByRole('button', 'إغلاق').tap();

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

  // The scene is paid for: choosing another product keeps it, with the name of the product it was made for.
  await main.getByRole('button', 'تغيير من الكتالوج').tap();
  await catalogSearch.fill('Copper Tray');
  await catalog.getByRole('option', /Copper Tray DA-\d+/).tap();
  await catalog.getByRole('listbox', 'Copper Tray').getByRole('option').nth(0).tap();
  await expect(catalog).toHaveCount(0);
  await expect(main.getByRole('region', 'مصدر الصورة')).toContainText('Copper Tray');
  await expect(main.getByRole('img', 'المشهد التسويقي المُولَّد')).toBeVisible();
  await expect(main.getByRole('region', 'المعاينة')).toContainText('Wooden Box');
  await browser.unroute('**/api/staff/scene/marketing');
});

test('all order filters stay on screen as the date controls wrap', { session: 'admin' }, async ({ app, browser, screen }) => {
  await app.open('/orders?tab=all-orders');
  const main = screen.getByRole('main');
  const filters = main.getByRole('dialog', 'فلاتر الطلبات');
  for (const width of [390, 820, 1024, 1440]) {
    await browser.setViewport({ width, height: 844 });
    for (const value of ['today', 'day', 'range']) {
      await main.getByLabel('الفترة الزمنية').selectOption({ value });
      await main.getByRole('button', 'فلاتر').tap();
      await expect(filters).toBeVisible();
      const box = await filters.boundingBox();
      if (!box) throw new Error(`Missing filter bounds at ${width}px (${value})`);
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(width);
      await browser.keyboard.press('Escape');
    }
  }
});

// #249: a line split between sources names each source with its own count, as the online view does.
test('the order details name each source of a split line with its own count', { session: 'admin' }, async ({ app, browser, screen }) => {
  await app.open('/orders?tab=all-orders');
  const main = screen.getByRole('main');
  await expect(main.getByRole('tab', /^كل الطلبات/)).toHaveAttribute('aria-selected', 'true', { timeout: 15_000 });
  const id = await browser.evaluate(async () => {
    const orders = (await (await fetch('/api/admin/orders', { headers: { Accept: 'application/json' } })).json()).data.orders;
    return orders.find((item: { order_number: string }) => item.order_number === 'DA-E2E-70-001').id;
  });
  await app.open(`/orders?tab=all-orders&order=${id}`);
  const dialog = screen.getByRole('dialog', 'الطلب DA-E2E-70-001');
  await expect(dialog.getByText('2 × $95', { exact: true })).toBeVisible({ timeout: 15_000 });
  await expect(dialog.getByText('المستودع المركزي · 1', { exact: true })).toBeVisible();
  await expect(dialog.getByText('Damascene Art Downtown · 1', { exact: true })).toBeVisible();
  await expect(dialog.getByText('2 × $95 · Damascene Art Downtown', { exact: true })).toHaveCount(0);
});

// #243 and #249: detail status comes from the detail response. Closing refreshes the register.
test('a linked order shows its current status and refreshes the list on close', { session: 'admin', tags: ['issue-243'] }, async ({ app, browser, screen }) => {
  await app.open('/orders?tab=all-orders');
  const main = screen.getByRole('main');
  await expect(main.getByRole('tab', /^كل الطلبات/)).toHaveAttribute('aria-selected', 'true', { timeout: 15_000 });
  const order = await browser.evaluate(async () => {
    const orders = (await (await fetch('/api/admin/orders', { headers: { Accept: 'application/json' } })).json()).data.orders;
    return orders.find((item: { status: string }) => item.status === 'new');
  });
  let shipped = false;
  await browser.route(/\/api\/admin\/orders(\?|$)/, async (route) => {
    const upstream = await route.fetch();
    const payload = await upstream.json();
    if (shipped) payload.data.orders.find((item: { id: number }) => item.id === order.id).status = 'shipped';
    await route.fulfill({ status: upstream.status, json: payload });
  });
  await browser.route(`**/api/admin/orders/${order.id}`, async (route) => {
    const upstream = await route.fetch();
    const payload = await upstream.json();
    payload.data.order.status = 'shipped';
    await route.fulfill({ status: upstream.status, json: payload });
  });
  await app.open(`/orders?tab=all-orders&order=${order.id}`);
  const dialog = screen.getByRole('dialog', `الطلب ${order.order_number}`);
  await expect(dialog).toContainText('تم الشحن', { timeout: 15_000 });
  shipped = true;
  await dialog.getByRole('button', 'إغلاق').tap();
  await expect(main.getByRole('button').filter({ hasText: order.order_number })).toContainText('تم الشحن');
  await expect(browser).not.toHaveURL(/order=/);
});

// #243: the orders register has no selection boxes (there is no bulk action), and its sort icons sort.
test('the orders register sorts by amount and date and shows no selection boxes', { session: 'admin', tags: ['issue-243'] }, async ({ app, browser, screen }) => {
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
  await expect(main.getByRole('tab', /^كل الطلبات/)).toHaveAttribute('aria-selected', 'true', { timeout: 15_000 });
  await expect(main.getByLabel('الفترة الزمنية')).toHaveValue('today');
  await main.getByLabel('الفترة الزمنية').selectOption({ value: 'all' });
  await expect(main.getByRole('button').filter({ hasText: 'ORD-' }).first()).toBeVisible({ timeout: 10_000 });
  await expect.soft(main.getByRole('checkbox'), 'no selection boxes without a bulk action').toHaveCount(0);

  const amounts = await browser.evaluate(async () => (await (await fetch('/api/admin/orders', { headers: { Accept: 'application/json' } })).json())
    .data.orders.map((order: { subtotal: number; discount: number; wrapping_fee: number }) =>
      Math.round((order.subtotal - order.discount + order.wrapping_fee) * 100) / 100));
  const values = () => browser.evaluate(() => Array.from(document.querySelectorAll('main .od-record'), (row) => ({
    amount: Number(row.querySelector(':scope > strong')?.textContent?.replace(/[^0-9.]/g, '')),
    day: row.querySelector('small')?.textContent?.split('/').reverse().join(''),
  })));

  const amountButton = main.getByRole('button', 'المبلغ');
  await amountButton.tap();
  await expect(amountButton).toHaveAttribute('aria-pressed', 'true');
  expect((await values()).map((row) => row.amount)).toEqual([...amounts].sort((a, b) => a - b));
  await amountButton.tap();
  expect((await values()).map((row) => row.amount)).toEqual([...amounts].sort((a, b) => b - a));

  const dateButton = main.getByRole('button', 'التاريخ');
  await dateButton.tap();
  await expect(dateButton).toHaveAttribute('aria-pressed', 'true');
  const days = (await values()).map((row) => row.day);
  expect(new Set(days).size, 'the page spans more than one order day').toBeGreaterThan(1);
  expect(days).toEqual([...days].sort());
  await dateButton.tap();
  expect((await values()).map((row) => row.day)).toEqual([...days].sort().reverse());
});
