import { test } from '@e2e-dev/web';
import { expect } from 'e2e';
import { notificationsAnswer } from '../../tests/support/notificationsAnswer.mjs';

test('admin standalone base normalizes legacy deep links, focuses warehouse allocation, preserves history, and guards 403', { session: 'admin' }, async ({ app, browser, screen }) => {
  await browser.setViewport({ width: 1440, height: 900 });

  // 1. Open Admin Home, verify bell open/close/reopen produces 1 refresh per open, 0 on close, and zero React render-phase errors.
  await app.open('/');
  await expect(screen.getByRole('navigation')).toBeVisible({ timeout: 15_000 });
  await browser.evaluate(() => {
    const win = window as typeof window & { __reactRenderErrors?: string[]; __notifFetchCount?: number };
    win.__reactRenderErrors = [];
    win.__notifFetchCount = 0;
    const origError = console.error.bind(console);
    console.error = (...args: unknown[]) => {
      const joined = args.map((a) => String(a)).join(' ');
      if (joined.includes('Cannot update a component') || joined.includes('while rendering a different component')) {
        win.__reactRenderErrors?.push(joined);
      }
      origError(...args);
    };
    const origFetch = window.fetch.bind(window);
    window.fetch = ((input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
      if (url.includes('/notifications') && (!init?.method || init.method.toUpperCase() === 'GET')) {
        win.__notifFetchCount = (win.__notifFetchCount ?? 0) + 1;
      }
      return origFetch(input, init);
    }) as typeof window.fetch;
  });
  await screen.getByRole('button', /^الإشعارات/).tap();
  const adminPopover = screen.getByRole('dialog', 'لوحة الإشعارات');
  await expect(adminPopover).toBeVisible({ timeout: 10_000 });
  const adminOpenStats = await browser.evaluate(() => {
    const win = window as typeof window & { __reactRenderErrors?: string[]; __notifFetchCount?: number };
    return { errors: win.__reactRenderErrors ?? [], fetches: win.__notifFetchCount ?? 0 };
  });
  expect(adminOpenStats).toEqual({ errors: [], fetches: 1 });
  await screen.getByRole('button', /^الإشعارات/).tap();
  await expect(adminPopover).toHaveCount(0);
  const adminCloseStats = await browser.evaluate(() => {
    const win = window as typeof window & { __reactRenderErrors?: string[]; __notifFetchCount?: number };
    return { errors: win.__reactRenderErrors ?? [], fetches: win.__notifFetchCount ?? 0 };
  });
  expect(adminCloseStats).toEqual({ errors: [], fetches: 1 });
  await screen.getByRole('button', /^الإشعارات/).tap();
  await expect(adminPopover).toBeVisible({ timeout: 10_000 });
  const adminReopenStats = await browser.evaluate(() => {
    const win = window as typeof window & { __reactRenderErrors?: string[]; __notifFetchCount?: number };
    return { errors: win.__reactRenderErrors ?? [], fetches: win.__notifFetchCount ?? 0 };
  });
  expect(adminReopenStats).toEqual({ errors: [], fetches: 2 });
  await screen.getByRole('button', /^الإشعارات/).tap();
  await expect(adminPopover).toHaveCount(0);

  const taskMeta = await browser.evaluate(async () => {
    const [tasksRes, ordersRes] = await Promise.all([
      fetch('/api/admin/order-fulfillment-tasks', { credentials: 'include' }),
      fetch('/api/admin/orders', { credentials: 'include' }),
    ]);
    const tasksJson = await tasksRes.json();
    const ordersJson = await ordersRes.json();
    const firstTask = tasksJson?.data?.tasks?.[0];
    const firstOrder = ordersJson?.data?.orders?.[0];
    const allocationId = Number(firstTask?.id);
    const orderId = Number(firstTask?.order_id ?? firstTask?.orderId ?? firstOrder?.id);
    if (!Number.isFinite(allocationId) || !Number.isFinite(orderId)) return null;
    return { allocationId, orderId };
  });
  expect(taskMeta).not.toBeNull();
  const allocationId = taskMeta!.allocationId;
  const orderId = taskMeta!.orderId;

  // 2. Navigate via legacy warehouse-fulfillment notification URL -> canonicalized with replaceState (no extra entry) and exact card focused.
  const historyBefore = await browser.evaluate(() => window.history.length);
  await app.open(`/?page=warehouse-fulfillment&allocation=${allocationId}&order=${orderId}`);
  await expect(browser).toHaveURL(new RegExp(`/orders\\?.*allocation=${allocationId}.*tab=fulfillment|/orders\\?.*tab=fulfillment.*allocation=${allocationId}`), { timeout: 15_000 });
  expect(await browser.url()).not.toContain('navNonce');
  const historyAfter = await browser.evaluate(() => window.history.length);
  expect(historyAfter).toBeLessThanOrEqual(historyBefore + 1);

  const main = screen.getByRole('main');
  await expect(main.getByRole('tab', /^طلبات التجهيز/)).toHaveAttribute('aria-selected', 'true', { timeout: 15_000 });
  await expect(main.getByRole('article').first()).toBeVisible({ timeout: 15_000 });
  const focusedId = await browser.evaluate(() => document.activeElement?.id || '');
  expect(focusedId).toBe(`dashboard-allocation-${allocationId}`);

  // 3. Reload keeps the exact allocation rendered and focused.
  await browser.reload();
  await expect(main.getByRole('tab', /^طلبات التجهيز/)).toHaveAttribute('aria-selected', 'true', { timeout: 15_000 });
  await expect(main.getByRole('article').first()).toBeVisible({ timeout: 15_000 });
  const reloadedHasCard = await browser.evaluate((id) => Boolean(document.getElementById(id)), `dashboard-allocation-${allocationId}`);
  expect(reloadedHasCard).toBe(true);

  // 4. Legacy non-warehouse admin order link (?page=orders&order=...) lands on all-orders tab and opens the exact order.
  await app.open(`/?page=orders&order=${orderId}&allocation=${allocationId}`);
  await expect(browser).toHaveURL(new RegExp(`/orders\\?.*order=${orderId}.*tab=all-orders|/orders\\?.*tab=all-orders.*order=${orderId}`), { timeout: 15_000 });
  await expect(main.getByRole('tab', /^كل الطلبات/)).toHaveAttribute('aria-selected', 'true');

  // 5. Role-forbidden branch URL (/pos) returns 403 without losing admin session.
  await app.open('/pos');
  await expect(main.getByRole('heading', 'لا تملك صلاحية الوصول لهذه الصفحة')).toBeVisible({ timeout: 10_000 });
  await expect(main.getByText('403')).toBeVisible();
  const meStatus = await browser.evaluate(async () => (await fetch('/api/staff/me', { credentials: 'include' })).status);
  expect(meStatus).toBe(200);
});

// #243: the header opens what a notification names, says when it cannot, reports failed reads
// and reaches every unread notification. The list is stubbed so it can hold links stored before
// the fix (`/admin/orders/{id}`), links the server writes now, and one that names no page.
type StubNotification = { id: number; type: string; title: string; link: string | null };

async function stubNotifications(browser, items: StubNotification[], { readStatus = 200, readAllStatus = 200 } = {}) {
  const notifications = items.map((item) => ({ description: '', type_label: '', timestamp: new Date().toISOString(), read: false, ...item }));
  await browser.route('**/api/admin/notifications?*', (route) => route.fulfill({ status: 200, json: notificationsAnswer(route.request.url, notifications) }));
  await browser.route('**/api/admin/notifications/*/read', (route) => route.fulfill(readStatus === 200
    ? { status: 200, json: { data: { notification: {} } } }
    : { status: readStatus, json: { message: 'Server Error' } }));
  await browser.route('**/api/admin/notifications/read-all', (route) => route.fulfill(readAllStatus === 200
    ? { status: 200, json: { data: [] } }
    : { status: readAllStatus, json: { message: 'Server Error' } }));
}

async function openNotification(screen, title: string) {
  const popover = screen.getByRole('dialog', 'لوحة الإشعارات');
  await screen.getByRole('button', /^الإشعارات/).tap();
  await expect(popover).toBeVisible({ timeout: 10_000 });
  await popover.getByRole('button').filter({ hasText: title }).tap();
  return popover;
}

async function adminRecords(browser) {
  return browser.evaluate(async () => {
    const read = async (path: string) => (await (await fetch(path, { credentials: 'include', headers: { Accept: 'application/json' } })).json()).data;
    const [orders, products, settlements] = await Promise.all([read('/api/admin/orders'), read('/api/admin/products'), read('/api/admin/branch-settlements')]);
    return {
      order: orders.orders[0] as { id: number; order_number: string },
      product: products.products[0] as { id: number; name: string },
      settlement: settlements.settlements[0] as { id: number } | undefined,
    };
  });
}

test('#243 stored and current order and low-stock notifications open their record', { session: 'admin' }, async ({ app, browser, screen }) => {
  await browser.setViewport({ width: 1440, height: 900 });
  await app.open('/');
  await expect(screen.getByRole('navigation')).toBeVisible({ timeout: 15_000 });
  const { order, product } = await adminRecords(browser);
  await stubNotifications(browser, [
    { id: 990001, type: 'order', title: 'طلب برابط محفوظ قديم', link: `/admin/orders/${order.id}` },
    { id: 990002, type: 'alert', title: 'مخزون برابط محفوظ قديم', link: `/admin/products/${product.id}` },
    { id: 990003, type: 'order', title: 'طلب برابط الخادم الحالي', link: `/admin/orders?tab=all-orders&order=${order.id}` },
  ]);

  await openNotification(screen, 'طلب برابط محفوظ قديم');
  await expect(browser).toHaveURL(new RegExp(`/orders\\?(?=.*tab=all-orders)(?=.*order=${order.id}(?:&|$))`), { timeout: 10_000 });
  const orderDialog = screen.getByRole('dialog', `الطلب ${order.order_number}`);
  await expect(orderDialog).toBeVisible({ timeout: 15_000 });
  await orderDialog.getByRole('button', 'إغلاق').first().tap();
  await expect(orderDialog).toHaveCount(0);

  await openNotification(screen, 'مخزون برابط محفوظ قديم');
  await expect(browser).toHaveURL(new RegExp(`/products\\?(?=.*tab=warehouse)(?=.*product=${product.id}(?:&|$))`), { timeout: 10_000 });
  const productDialog = screen.getByRole('dialog', product.name);
  await expect(productDialog).toBeVisible({ timeout: 15_000 });
  await productDialog.getByRole('button', 'إغلاق').first().tap();
  await expect(productDialog).toHaveCount(0);
  // Closing the record leaves the tab without reopening it on the next visit.
  await expect(browser).not.toHaveURL(/product=/);

  await openNotification(screen, 'طلب برابط الخادم الحالي');
  await expect(browser).toHaveURL(new RegExp(`/orders\\?(?=.*tab=all-orders)(?=.*order=${order.id}(?:&|$))`), { timeout: 10_000 });
  const currentOrderDialog = screen.getByRole('dialog', `الطلب ${order.order_number}`);
  await expect(currentOrderDialog).toBeVisible({ timeout: 15_000 });
  await currentOrderDialog.getByRole('button', 'إغلاق').first().tap();
  await expect(currentOrderDialog).toHaveCount(0);

  // Moving stock opens over the product: its record keeps its address and stands there again afterwards (#404).
  await openNotification(screen, 'مخزون برابط محفوظ قديم');
  const linkedAgain = screen.getByRole('dialog', product.name);
  await expect(linkedAgain).toBeVisible({ timeout: 15_000 });
  await linkedAgain.getByRole('button', 'نقل بضاعة').tap();
  const transfer = screen.getByRole('dialog', 'نقل بضاعة');
  await expect(transfer).toBeVisible({ timeout: 10_000 });
  await expect(browser).toHaveURL(new RegExp(`/products\\?(?=.*tab=warehouse)(?=.*product=${product.id}(?:&|$))`));
  await transfer.getByRole('button', 'إغلاق').first().tap();
  await expect(transfer).toHaveCount(0);
  await expect(linkedAgain).toBeVisible();
});

test('#243 a notification whose page does not exist says so and stays put', { session: 'admin' }, async ({ app, browser, screen }) => {
  await browser.setViewport({ width: 1440, height: 900 });
  await app.open('/daily-log');
  await expect(screen.getByRole('navigation')).toBeVisible({ timeout: 15_000 });
  await stubNotifications(browser, [{ id: 990011, type: 'alert', title: 'إشعار صفحته غير موجودة', link: '/admin/no-such-page' }]);

  await openNotification(screen, 'إشعار صفحته غير موجودة');
  await expect(screen.getByRole('alert')).toContainText('صفحة هذا الإشعار غير متاحة.');
  await expect(browser).toHaveURL(/\/daily-log$/);
});

test('#243 a settlement notification selects its settlement', { session: 'admin' }, async ({ app, browser, screen }) => {
  await browser.setViewport({ width: 1440, height: 900 });
  await app.open('/');
  await expect(screen.getByRole('navigation')).toBeVisible({ timeout: 15_000 });
  const { settlement } = await adminRecords(browser);
  expect(settlement, 'the E2E seed has a branch settlement').toBeTruthy();
  await stubNotifications(browser, [{ id: 990021, type: 'financial', title: 'نقص في دفعة تسوية', link: `/admin/?page=branch-settlements&settlement=${settlement!.id}` }]);

  await openNotification(screen, 'نقص في دفعة تسوية');
  await expect(browser).toHaveURL(new RegExp(`/reports\\?(?=.*tab=settlements)(?=.*settlement=${settlement!.id}(?:&|$))`), { timeout: 10_000 });
  // The linked record opens in its dialog, and focus moves into it.
  await expect.poll(() => browser.evaluate(() => document.activeElement?.closest('dialog[open]')?.id ?? ''), { timeout: 10_000 }).toBe(`dashboard-settlement-${settlement!.id}`);
});

test('#243 failed reads of one or all notifications say so', { session: 'admin' }, async ({ app, browser, screen }) => {
  await browser.setViewport({ width: 1440, height: 900 });
  await stubNotifications(browser, [
    { id: 990031, type: 'alert', title: 'إشعار أول للقراءة', link: '/admin/daily-log' },
    { id: 990032, type: 'alert', title: 'إشعار ثان للقراءة', link: '/admin/daily-log' },
  ], { readStatus: 500 });
  // «تحديد الكل كمقروء» answers 500 only once the panel has been closed.
  let releaseReadAll = () => {};
  const readAllHeld = new Promise<void>((resolve) => { releaseReadAll = resolve; });
  await browser.route('**/api/admin/notifications/read-all', async (route) => {
    await readAllHeld;
    await route.fulfill({ status: 500, json: { message: 'Server Error' } });
  });
  await app.open('/');
  const unreadBell = screen.getByRole('button', 'الإشعارات (2)');
  await expect(unreadBell).toBeVisible({ timeout: 15_000 });

  await unreadBell.tap();
  const popover = screen.getByRole('dialog', 'لوحة الإشعارات');
  await popover.getByRole('button', 'تحديد الكل كمقروء').tap();
  await browser.keyboard.press('Escape');
  await expect(popover).toHaveCount(0);
  releaseReadAll();
  await expect(screen.getByRole('alert')).toContainText('تعذّرت قراءة الكل، أعد المحاولة.');
  await expect(unreadBell).toBeVisible();
  await unreadBell.tap();

  await popover.getByRole('button').filter({ hasText: 'إشعار أول للقراءة' }).tap();
  await expect(browser).toHaveURL(/\/daily-log$/, { timeout: 10_000 });
  await expect(screen.getByRole('tab', /^البيع والمرتجعات/)).toHaveAttribute('aria-selected', 'true');
  // The popover has closed on the way to the page: the app's toast says the read failed.
  await expect(screen.getByRole('alert').filter({ hasText: 'تعذّر تعليم الإشعار كمقروء، أعد المحاولة.' })).toBeVisible();
  await expect(unreadBell).toBeVisible();
});

test('#243 every unread notification is reachable from the bell, not only the newest few', { session: 'admin' }, async ({ app, browser, screen }) => {
  await browser.setViewport({ width: 1440, height: 900 });
  await stubNotifications(browser, Array.from({ length: 15 }, (_, index) => ({
    id: 990101 + index,
    type: 'alert',
    title: `إشعار متتابع ${index + 1}#`,
    link: '/admin/coupons',
  })));
  await app.open('/');
  await expect(screen.getByRole('button', 'الإشعارات (15)')).toBeVisible({ timeout: 15_000 });

  await screen.getByRole('button', /^الإشعارات/).tap();
  const popover = screen.getByRole('dialog', 'لوحة الإشعارات');
  await expect(popover.getByRole('button').filter({ hasText: 'إشعار متتابع' })).toHaveCount(8);
  await popover.getByRole('link', 'جميع الإشعارات').tap();
  const waiting = screen.getByRole('main').getByRole('list').first();
  await expect(waiting.getByRole('listitem').filter({ hasText: 'إشعار متتابع' })).toHaveCount(15);
  await waiting.getByRole('button').filter({ hasText: 'إشعار متتابع 15#' }).tap();
  await expect(browser).toHaveURL(/\/coupons$/, { timeout: 10_000 });
});
