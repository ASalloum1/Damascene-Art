import { openFromRail } from './support/staffShell.ts';
import { chromium } from 'playwright-core';
import { test } from '@e2e-dev/web';
import { credentials, expect } from 'e2e';
import { notificationsAnswer } from '../../tests/support/notificationsAnswer.mjs';

test('live header notification deep-links online manager to exact conversation with reload, history, re-selection, and 403 guard', async ({ app, browser, screen }) => {
  const manager = credentials.user('manager');
  const online = credentials.user('online');
  const managerSeedPassword = process.env.E2E_USER_MANAGER_PASSWORD || 'password123';

  await browser.setViewport({ width: 1440, height: 900 });

  // 1. Sign in as Online Manager and stay on /store/ with notifications popover CLOSED.
  await app.open('/staff/login');
  await expect(screen.getByRole('heading', 'دخول المدراء')).toBeVisible({ timeout: 15_000 });
  await screen.getByLabel('البريد الإلكتروني').fill(online.username);
  await screen.getByLabel('كلمة المرور').fill(online.password);
  await screen.getByRole('button', 'تسجيل الدخول').tap();
  await expect(browser).toHaveURL('/store/', { timeout: 15_000 });

  const baseOrigin = await browser.evaluate(() => window.location.origin);
  const bellButton = screen.getByRole('button', /^الإشعارات/);
  await expect(bellButton).toBeVisible({ timeout: 10_000 });

  // 2. Branch Manager signs in on a separate browser context and sends an internal message.
  const uniqueMessage = 'Deep-link verification message 2026';
  const peerBrowser = await chromium.launch({ headless: true });
  let conversationId = 0;
  try {
    const branchContext = await peerBrowser.newContext();
    const branchPage = await branchContext.newPage();

    await branchPage.goto(`${baseOrigin}/staff/login`);
    await branchPage.getByLabel('البريد الإلكتروني').fill(manager.username);
    await branchPage.getByLabel('كلمة المرور').fill(managerSeedPassword);
    await branchPage.getByRole('button', { name: 'تسجيل الدخول' }).click();
    await branchPage.waitForURL('**/store/**', { timeout: 15_000 });

    await branchPage.getByRole('navigation', { name: 'القائمة الرئيسية' }).getByRole('link', { name: 'الرسائل' }).click();
    await branchPage.getByRole('button', { name: /قائمة الحساب/ }).hover();
    await branchPage.getByRole('button', { name: 'محادثة جديدة' }).click();
    const startResponsePromise = branchPage.waitForResponse(
      (res) => res.request().method() === 'POST' && /\/api\/staff\/internal-conversations(?:\?|$)/.test(res.url()),
    );
    await branchPage.getByRole('button', { name: /مدير متجر إلكتروني/ }).click();
    const startResponse = await startResponsePromise;
    expect([200, 201]).toContain(startResponse.status());
    const startJson = await startResponse.json();
    conversationId = Number(startJson.data.conversation.id);
    expect(conversationId).toBeGreaterThan(0);

    const sendPromise = branchPage.waitForResponse(`**/api/staff/internal-conversations/${conversationId}/messages`);
    await branchPage.getByLabel('نص الرسالة').fill(uniqueMessage);
    await branchPage.getByRole('button', { name: 'إرسال' }).click();
    const sendResponse = await sendPromise;
    expect(sendResponse.status()).toBe(201);
    await branchContext.close();
  } finally {
    await peerBrowser.close();
  }

  // 3. Live Reverb notification updates both bell badge and sidebar messages badge while popover is closed.
  await expect(screen.getByRole('button', /^الإشعارات \([1-9]\d*/)).toBeVisible({ timeout: 15_000 });
  const messages = screen.getByRole('navigation', 'القائمة الرئيسية').getByRole('link', 'الرسائل');
  await expect(messages.getByText(/^[1-9]\d*$/, { visible: true }).first()).toBeVisible({ timeout: 10_000 });

  // 4. Open popover, verify close does not re-fetch, reopen cleanly, click notification -> canonical URL & exact conversation selected (zero React render-phase console errors).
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
  const popover = screen.getByRole('dialog', 'لوحة الإشعارات');
  await expect(popover).toBeVisible({ timeout: 10_000 });
  const afterFirstOpen = await browser.evaluate(() => {
    const win = window as typeof window & { __reactRenderErrors?: string[]; __notifFetchCount?: number };
    return { errors: win.__reactRenderErrors ?? [], fetches: win.__notifFetchCount ?? 0 };
  });
  expect(afterFirstOpen.errors).toEqual([]);
  expect(afterFirstOpen.fetches).toBe(1);

  // Closing the bell popover must NOT trigger another notifications refresh.
  await screen.getByRole('button', /^الإشعارات/).tap();
  await expect(popover).toHaveCount(0);
  const afterClose = await browser.evaluate(() => {
    const win = window as typeof window & { __reactRenderErrors?: string[]; __notifFetchCount?: number };
    return { errors: win.__reactRenderErrors ?? [], fetches: win.__notifFetchCount ?? 0 };
  });
  expect(afterClose.errors).toEqual([]);
  expect(afterClose.fetches).toBe(1);

  // Reopening triggers one fresh fetch with zero render-phase errors.
  await screen.getByRole('button', /^الإشعارات/).tap();
  await expect(popover).toBeVisible({ timeout: 10_000 });
  const afterReopen = await browser.evaluate(() => {
    const win = window as typeof window & { __reactRenderErrors?: string[]; __notifFetchCount?: number };
    return { errors: win.__reactRenderErrors ?? [], fetches: win.__notifFetchCount ?? 0 };
  });
  expect(afterReopen.errors).toEqual([]);
  expect(afterReopen.fetches).toBe(2);
  await popover.getByText(uniqueMessage).first().tap();

  await expect(browser).toHaveURL(new RegExp(`/store/messages\\?.*conversation=${conversationId}`), { timeout: 15_000 });
  expect(await browser.url()).not.toContain('navNonce');
  await expect(screen.getByText(uniqueMessage).first()).toBeVisible({ timeout: 15_000 });

  // 5. Reload preserves exact conversation selection.
  await browser.reload();
  await expect(browser).toHaveURL(new RegExp(`/store/messages\\?.*conversation=${conversationId}`), { timeout: 15_000 });
  await expect(screen.getByText(uniqueMessage).first()).toBeVisible({ timeout: 15_000 });

  // 6. Navigate to Daily Log, then Back -> returns to exact conversation, Forward -> Daily Log.
  await openFromRail(screen, 'السجل اليومي');
  await expect(browser).toHaveURL(/\/store\/daily-log$/);
  await browser.evaluate(() => window.history.back());
  await expect(browser).toHaveURL(new RegExp(`/store/messages\\?.*conversation=${conversationId}`), { timeout: 10_000 });
  await expect(screen.getByText(uniqueMessage).first()).toBeVisible({ timeout: 15_000 });
  await browser.evaluate(() => window.history.forward());
  await expect(browser).toHaveURL(/\/store\/daily-log$/);

  // 7. Clicking the same notification again re-opens/focuses the exact conversation without navNonce in URL.
  await screen.getByRole('button', /^الإشعارات/).tap();
  await expect(popover).toBeVisible({ timeout: 10_000 });
  await popover.getByText(uniqueMessage).first().tap();
  await expect(browser).toHaveURL(new RegExp(`/store/messages\\?.*conversation=${conversationId}`), { timeout: 10_000 });
  expect(await browser.url()).not.toContain('navNonce');
  await expect(screen.getByText(uniqueMessage).first()).toBeVisible({ timeout: 15_000 });

  // 8. Role-forbidden URL (/store/pos) denies with 403 while keeping staff session alive.
  const main = screen.getByRole('main');
  await app.open('/store/pos');
  await expect(main.getByRole('heading', 'لا تملك صلاحية الوصول لهذه الصفحة')).toBeVisible({ timeout: 10_000 });
  await expect(main.getByText('403')).toBeVisible();
  const meStatus = await browser.evaluate(async () => (await fetch('/api/staff/me', { credentials: 'include' })).status);
  expect(meStatus).toBe(200);
});

// #243: the header opens what a notification names, says when it cannot, reports failed reads
// and lists every notification. The list and the read calls are stubbed; the records are real.
type Portal = 'store-manager' | 'online-manager';
type StubNotification = { id: number; type: string; title: string; link: string };

async function stubNotifications(browser, portal: Portal, items: StubNotification[], { readStatus = 200, readAllStatus = 200 } = {}) {
  const notifications = items.map((item) => ({ description: '', type_label: '', timestamp: new Date().toISOString(), read: false, ...item }));
  await browser.route(`**/api/${portal}/notifications?*`, (route) => route.fulfill({ status: 200, json: notificationsAnswer(route.request.url, notifications) }));
  await browser.route(`**/api/${portal}/notifications/*/read`, (route) => route.fulfill(readStatus === 200
    ? { status: 200, json: { data: { notification: {} } } }
    : { status: readStatus, json: { message: 'Server Error' } }));
  await browser.route(`**/api/${portal}/notifications/read-all`, (route) => route.fulfill(readAllStatus === 200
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

async function branchRecords(browser) {
  return browser.evaluate(async () => {
    const read = async (path: string) => (await (await fetch(path, { credentials: 'include', headers: { Accept: 'application/json' } })).json()).data;
    const [tasks, products] = await Promise.all([read('/api/store-manager/order-fulfillment-tasks'), read('/api/store-manager/products')]);
    return {
      task: tasks.tasks[0] as { id: number } | undefined,
      // This journey ends by opening a transfer, so link a product the branch can send.
      product: products.products.find((item) => item.stock > 0) as { id: number; name: string },
    };
  });
}

test('#243 stored and current branch order and low-stock notifications open their record', { session: 'store-manager' }, async ({ app, browser, screen }) => {
  await browser.setViewport({ width: 1440, height: 900 });
  await app.open('/store/');
  await expect(screen.getByRole('navigation', 'القائمة الرئيسية')).toBeVisible({ timeout: 15_000 });
  const main = screen.getByRole('main');
  const { task, product } = await branchRecords(browser);
  expect(task, 'the E2E seed has a fulfillment task for the branch').toBeTruthy();
  await stubNotifications(browser, 'store-manager', [
    { id: 990201, type: 'order', title: 'طلب فرع برابط محفوظ قديم', link: '/store/orders/1' },
    { id: 990202, type: 'alert', title: 'مخزون فرع برابط محفوظ قديم', link: `/store/products/${product.id}` },
    { id: 990203, type: 'order', title: 'مهمة تجهيز برابط محفوظ قديم', link: '/store/order-fulfillment-tasks' },
    { id: 990204, type: 'order', title: 'مهمة تجهيز برابط الخادم الحالي', link: `/store/fulfillment-tasks?allocation=${task!.id}` },
  ]);

  // A branch manager has no orders page: an order opens its fulfillment tasks.
  await openNotification(screen, 'طلب فرع برابط محفوظ قديم');
  await expect(browser).toHaveURL(/\/store\/fulfillment-tasks\?order=1$/, { timeout: 10_000 });
  await expect(main.getByRole('navigation', 'قائمة الطلبات')).toBeVisible({ timeout: 15_000 });

  await openNotification(screen, 'مخزون فرع برابط محفوظ قديم');
  await expect(browser).toHaveURL(new RegExp(`/store/products\\?(?=.*tab=inventory)(?=.*product=${product.id}(?:&|$))`), { timeout: 10_000 });
  const productDialog = screen.getByRole('dialog', product.name);
  await expect(productDialog).toBeVisible({ timeout: 15_000 });
  await productDialog.getByRole('button', 'إغلاق').first().tap();
  await expect(productDialog).toHaveCount(0);
  await expect(browser).not.toHaveURL(/product=/);

  await openNotification(screen, 'مهمة تجهيز برابط محفوظ قديم');
  await expect(browser).toHaveURL(/\/store\/fulfillment-tasks$/, { timeout: 10_000 });
  await expect(main.getByRole('navigation', 'قائمة الطلبات')).toBeVisible({ timeout: 15_000 });

  await openNotification(screen, 'مهمة تجهيز برابط الخادم الحالي');
  await expect(browser).toHaveURL(new RegExp(`/store/fulfillment-tasks\\?allocation=${task!.id}$`), { timeout: 10_000 });
  await expect.poll(() => browser.evaluate(() => document.activeElement?.id ?? ''), { timeout: 10_000 }).toBe(`dashboard-allocation-${task!.id}`);

  // The refill window stands in the product's place and comes back to it (#404). Every way out of the details drops
  // the product, so it does not reopen: its close button after that window ...
  await openNotification(screen, 'مخزون فرع برابط محفوظ قديم');
  let linkedAgain = screen.getByRole('dialog', product.name);
  await expect(linkedAgain).toBeVisible({ timeout: 15_000 });
  await linkedAgain.getByRole('button', 'طلب تعبئة').tap();
  const restock = screen.getByRole('dialog', /^طلب تعبئة متعدد المنتجات/);
  await expect(restock).toBeVisible();
  await expect(linkedAgain).toHaveCount(0);
  await restock.getByRole('button', 'إغلاق').first().tap();
  await expect(restock).toHaveCount(0);
  await expect(linkedAgain).toBeVisible();
  await linkedAgain.getByRole('button', 'إغلاق').first().tap();
  await expect(linkedAgain).toHaveCount(0);
  await expect(browser).not.toHaveURL(/product=/);

  // ... and an action that moves to another tab.
  await openNotification(screen, 'مخزون فرع برابط محفوظ قديم');
  linkedAgain = screen.getByRole('dialog', product.name);
  await expect(linkedAgain).toBeVisible({ timeout: 15_000 });
  await linkedAgain.getByRole('button', 'نقل بضاعة').tap();
  await expect(browser).toHaveURL(/\/store\/products\?tab=transfers$/, { timeout: 10_000 });
});

test('#243 a branch notification whose page does not exist says so and stays put', { session: 'store-manager' }, async ({ app, browser, screen }) => {
  await browser.setViewport({ width: 1440, height: 900 });
  // Stub before the page loads: a real first load still in flight would land after the bell's
  // stubbed refresh and replace the stubbed list.
  await stubNotifications(browser, 'store-manager', [{ id: 990211, type: 'alert', title: 'إشعار فرع صفحته غير موجودة', link: '/store/no-such-page' }]);
  await app.open('/store/daily-log');
  await expect(screen.getByRole('navigation', 'القائمة الرئيسية')).toBeVisible({ timeout: 15_000 });

  const popover = await openNotification(screen, 'إشعار فرع صفحته غير موجودة');
  await expect(popover).toBeVisible();
  await expect(screen.getByRole('alert').filter({ hasText: 'صفحة هذا الإشعار غير متاحة.' })).toBeVisible();
  await expect(browser).toHaveURL(/\/store\/daily-log$/);
});

test('online notification opens the selected daily section and day', { session: 'online-manager' }, async ({ app, browser, screen }) => {
  await stubNotifications(browser, 'online-manager', [{
    id: 990219, type: 'alert', title: 'مراجعة التوريد', link: '/store/daily-log?date=2024-06-11&section=intake',
  }]);
  await app.open('/store/');
  await openNotification(screen, 'مراجعة التوريد');
  await expect(screen.getByRole('tab', /^توريد المخزون/)).toHaveAttribute('aria-selected', 'true');
  await expect(screen.getByLabel('التاريخ')).toHaveValue('11/06/2024');
});

test('#243 a settlement notification selects its settlement for the online manager', { session: 'online-manager' }, async ({ app, browser, screen }) => {
  await browser.setViewport({ width: 1440, height: 900 });
  const main = screen.getByRole('main');
  // The store seed has no settlement yet: the online manager sends one, as the settlements test does.
  await app.open('/store/?page=settlements');
  const newPayment = main.getByRole('region', 'دفعة جديدة');
  await newPayment.getByLabel('مبلغ الدفعة إلى Damascene Art Downtown').fill('200');
  const [sent] = await Promise.all([
    browser.waitForResponse(/\/api\/online-manager\/settlements(?:\?|$)/),
    newPayment.getByRole('button', 'إرسال الدفعة').tap(),
  ]);
  expect(sent.status).toBeLessThan(300);
  const settlementId = await browser.evaluate(async () => {
    const response = await fetch('/api/online-manager/settlements', { credentials: 'include', headers: { Accept: 'application/json' } });
    return (await response.json()).data.settlements[0].id as number;
  });

  // Stub before the page loads: its first notifications read would otherwise race the bell's
  // read, and a slower real answer replaces the stubbed list.
  await stubNotifications(browser, 'online-manager', [{ id: 990221, type: 'financial', title: 'تسوية فرع مؤكدة', link: `/store/?page=settlements&settlement=${settlementId}` }]);
  await app.open('/store/');
  await expect(screen.getByRole('navigation', 'القائمة الرئيسية')).toBeVisible({ timeout: 15_000 });
  await openNotification(screen, 'تسوية فرع مؤكدة');
  await expect(browser).toHaveURL(new RegExp(`/store/reports\\?(?=.*tab=settlements)(?=.*settlement=${settlementId}(?:&|$))`), { timeout: 10_000 });
  // The linked record opens in its dialog, and focus moves into it.
  await expect.poll(() => browser.evaluate(() => document.activeElement?.closest('dialog[open]')?.id ?? ''), { timeout: 10_000 }).toBe(`dashboard-settlement-${settlementId}`);
});

test('#243 failed reads of one or all branch notifications say so', { session: 'store-manager' }, async ({ app, browser, screen }) => {
  await browser.setViewport({ width: 1440, height: 900 });
  await stubNotifications(browser, 'store-manager', [
    { id: 990231, type: 'alert', title: 'إشعار فرع أول للقراءة', link: '/store/daily-log' },
    { id: 990232, type: 'alert', title: 'إشعار فرع ثان للقراءة', link: '/store/daily-log' },
  ], { readStatus: 500 });
  // «تحديد الكل كمقروء» answers 500 only once the panel has been closed.
  let releaseReadAll = () => {};
  const readAllHeld = new Promise<void>((resolve) => { releaseReadAll = resolve; });
  await browser.route('**/api/store-manager/notifications/read-all', async (route) => {
    await readAllHeld;
    await route.fulfill({ status: 500, json: { message: 'Server Error' } });
  });
  await app.open('/store/');
  const unreadBell = screen.getByRole('button', 'الإشعارات (2)');
  await expect(unreadBell).toBeVisible({ timeout: 15_000 });

  await unreadBell.tap();
  const popover = screen.getByRole('dialog', 'لوحة الإشعارات');
  await popover.getByRole('button', 'تحديد الكل كمقروء').tap();
  await browser.keyboard.press('Escape');
  await expect(popover).toHaveCount(0);
  releaseReadAll();
  // The toast must still report a failure after the panel closes.
  await expect(screen.getByRole('alert').filter({ hasText: 'تعذّرت قراءة الكل، أعد المحاولة.' })).toBeVisible();
  await expect(popover).toHaveCount(0);
  await unreadBell.tap();
  await expect(unreadBell).toBeVisible();

  await popover.getByRole('button').filter({ hasText: 'إشعار فرع أول للقراءة' }).tap();
  await expect(browser).toHaveURL(/\/store\/daily-log$/, { timeout: 10_000 });
  await expect(screen.getByRole('tab', /^البيع والمرتجعات/)).toHaveAttribute('aria-selected', 'true');
  // The popover has closed on the way to the page: the app's toast says the read failed.
  await expect(screen.getByRole('alert').filter({ hasText: 'تعذّر تعليم الإشعار كمقروء، أعد المحاولة.' })).toBeVisible();
  await expect(unreadBell).toBeVisible();
});

test('#243 every unread branch notification is reachable from the bell, not only the newest few', { session: 'store-manager' }, async ({ app, browser, screen }) => {
  await browser.setViewport({ width: 1440, height: 900 });
  await stubNotifications(browser, 'store-manager', Array.from({ length: 15 }, (_, index) => ({
    id: 990301 + index,
    type: 'alert',
    title: `إشعار فرع متتابع ${index + 1}#`,
    link: '/store/daily-log',
  })));
  await app.open('/store/');
  await expect(screen.getByRole('button', 'الإشعارات (15)')).toBeVisible({ timeout: 15_000 });

  await screen.getByRole('button', /^الإشعارات/).tap();
  const popover = screen.getByRole('dialog', 'لوحة الإشعارات');
  await expect(popover.getByRole('button').filter({ hasText: 'إشعار فرع متتابع' })).toHaveCount(8);
  await popover.getByRole('link', 'جميع الإشعارات').tap();
  const waiting = screen.getByRole('main').getByRole('list').first();
  await expect(waiting.getByRole('listitem').filter({ hasText: 'إشعار فرع متتابع' })).toHaveCount(15);
  await waiting.getByRole('button').filter({ hasText: 'إشعار فرع متتابع 15#' }).tap();
  await expect(browser).toHaveURL(/\/store\/daily-log$/, { timeout: 10_000 });
});
