import { openFromRail } from './support/navigation.ts';
import { test } from '@e2e-dev/web';
import { credentials, expect } from 'e2e';
import { growingNoteProblems } from '../../tests/support/growingNote.mjs';

function deferred() {
  let resolve!: () => void;
  const promise = new Promise<void>((done) => { resolve = done; });
  return { promise, resolve };
}

test('an admin hands off only the warehouse allocation for an online order', { session: 'admin' }, async ({ app, screen, browser }) => {
  const main = screen.getByRole('main');

  await browser.setViewport({ width: 1440, height: 900 });
  await app.open('/');
  await expect(main.getByRole('heading', /الرئيسية/, { level: 1 })).toBeVisible({ timeout: 10_000 });

  // On the home one press hands over, and the row takes it back until the online store has counted the piece (ADR 0064).
  const row = main.getByTestId('dashboard-task-warehouse_allocations_awaiting_handoff').filter({ hasText: 'DA-E2E-70-001' });
  await row.getByRole('button', /^تأكيد التسليم/).tap();
  await expect(row).toContainText('سُلّم للأونلاين', { timeout: 10_000 });
  await row.getByRole('button', /^تراجع/).tap();
  await expect(row.getByRole('button', /^تأكيد التسليم/)).toBeFocused({ timeout: 10_000 });
  await expect(row).not.toContainText('سُلّم للأونلاين');

  await openFromRail(screen, 'طلبات العملاء');
  await expect(main.getByRole('tab', /^طلبات التجهيز/)).toHaveAttribute('aria-selected', 'true');
  const task = main.getByRole('article').filter({ hasText: 'DA-E2E-70-001' });
  await expect(task).toContainText('Fulfillment Test Bowl');
  await expect(task).toContainText('المستودع المركزي');
  await expect(task).toContainText('الأونلاين');
  await expect(task).toContainText('$95');
  await expect(main.getByText('customer1@example.com')).toHaveCount(0);
  await expect(main.getByText('Damascene Art Downtown')).toHaveCount(0);

  await task.getByRole('button', /^رسائل التجهيز/).tap();
  await task.getByLabel('نص الرسالة').fill('الحصة جاهزة للنقل');
  await task.getByRole('button', 'إرسال').tap();
  await expect(task.getByText('الحصة جاهزة للنقل')).toBeVisible();
  await task.getByRole('button', 'تبليغ نقص').tap();
  expect.soft(await growingNoteProblems(browser, task.getByLabel('ملاحظة النقص (اختيارية)'))).toEqual([]);
  // One piece is there or is not: no number is asked.
  await expect(task.getByRole('spinbutton')).toHaveCount(0);
  await task.getByRole('button', 'إغلاق').tap();
  await task.getByRole('button', 'تأكيد التسليم للنقل').tap();
  await task.getByRole('button', 'تراجع عن التسليم').tap();
  await expect(task.getByRole('button', 'تأكيد التسليم للنقل')).toBeFocused({ timeout: 10_000 });
  await task.getByRole('button', 'تأكيد التسليم للنقل').tap();
  await expect(task.getByText('بانتظار تأكيد استلام الأونلاين')).toBeVisible({ timeout: 10_000 });
  await expect.poll(() => browser.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(1440);

  // Open Messages -> Fulfillment tasks -> Open task card must navigate directly to and focus this exact allocation card!
  await openFromRail(screen, /الرسائل/);
  await screen.getByRole('tab', 'رسائل مهام التجهيز').tap();
  await screen.getByRole('button', /DA-E2E-70-001/).first().tap();
  // Hold the list so we see the loading state before the linked sheet takes focus.
  const releaseList = deferred();
  await browser.route('**/api/admin/order-fulfillment-tasks', async (route) => {
    await releaseList.promise;
    await route.continue();
  });
  try {
    await screen.getByRole('button', 'فتح بطاقة المهمة').tap();
    await expect(main.getByText('جارٍ تحميل السجل…')).toBeVisible({ timeout: 10_000 });
  } finally {
    releaseList.resolve();
  }
  await expect.poll(() => browser.evaluate(() => {
    const focused = document.querySelector<HTMLElement>('article[data-focused="true"]');
    return Boolean(focused && focused.id.startsWith('dashboard-allocation-') && focused.textContent?.includes('DA-E2E-70-001'));
  }), { message: 'the task card opened from Messages was not marked as focused' }).toBe(true);
  await task.getByRole('button', /^رسائل التجهيز/).tap();
  await expect(task.getByText('الحصة جاهزة للنقل')).toBeVisible();
  await expect(task).toContainText('بالطريق إلى الأونلاين');
});

// #243 and #272 D: Arabic badges in the queue, never raw status keys.
test('warehouse fulfillment shows translated status labels instead of raw status keys', { session: 'admin', tags: ['issue-243'] }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  const task = (id: number, orderNumber: string, status: string, statusLabel: string) => ({
    id, order_number: orderNumber, order_status: status === 'received' ? 'shipped' : 'cancelled', order_cancelled: status !== 'received',
    product_name: 'Fulfillment Label Bowl', quantity: 1, source_name: 'المستودع المركزي', destination: { name: 'المتجر الإلكتروني' },
    status, status_label: statusLabel, shortage_note: null, messages: [],
  });
  await browser.route('**/api/admin/order-fulfillment-tasks', async (route) => {
    if (route.request.method !== 'GET') {
      await route.continue();
      return;
    }
    await route.fulfill({ status: 200, json: { message: 'Tasks', data: { tasks: [
      task(990001, 'DA-E2E-243-RCV', 'received', 'مستلم لدى الأونلاين'),
      task(990002, 'DA-E2E-243-CRV', 'cancelled_received', 'أُلغي وأعيد إلى رصيد الأونلاين'),
      task(990003, 'DA-E2E-243-CSH', 'cancelled_shortage', 'أُلغي بعد الإبلاغ عن النقص'),
    ] } } });
  });

  await app.open('/orders');
  await expect(main.getByRole('tab', /^طلبات التجهيز/)).toHaveAttribute('aria-selected', 'true', { timeout: 15_000 });
  const queue = main.getByRole('navigation', 'قائمة الطلبات');
  const card = (orderNumber: string) => queue.getByRole('button').filter({ hasText: orderNumber });
  await expect(card('DA-E2E-243-RCV')).toContainText('مستلم لدى الأونلاين');
  await expect(card('DA-E2E-243-CRV')).toContainText('أُعيد إلى رصيد الأونلاين');
  await expect(card('DA-E2E-243-CSH')).toContainText('ملغي، النقص قيد التحقق');
  await expect(queue).not.toContainText(/received|cancelled_/);
});

// #243 (16.19): a change made in another session reaches the open page over Reverb, without a reload.
// The seeded warehouse task is still reserved when this test runs alone and on its way after the
// hand-off test above, so the other session moves it one step further either way.
test('a warehouse task changed in another session updates the open page without a reload', { session: 'admin', tags: ['issue-243'] }, async ({ app, browser, screen }) => {
  if (!app.baseUrl) throw new Error('Admin app base URL is unavailable.');
  const main = screen.getByRole('main');
  await browser.setViewport({ width: 1440, height: 900 });
  await app.open('/orders');
  await expect(main.getByRole('tab', /^طلبات التجهيز/)).toHaveAttribute('aria-selected', 'true', { timeout: 15_000 });
  const task = main.getByRole('article').filter({ hasText: 'DA-E2E-70-001' });
  await expect(task).toContainText('Fulfillment Test Bowl', { timeout: 10_000 });
  await browser.evaluate(() => { (window as unknown as { __noReload?: boolean }).__noReload = true; });
  expect(await waitForChannel(browser, 'private-fulfillment-status.')).toBe(true);

  const tasks = await browser.evaluate(async () => (await (await fetch('/api/admin/order-fulfillment-tasks', { headers: { Accept: 'application/json' } })).json()).data.tasks);
  const warehouseTask = tasks.find((item: { order_number: string }) => item.order_number === 'DA-E2E-70-001');
  let expected: string;
  if (warehouseTask.status === 'reserved') {
    const admin = await signInStaffApi(app.baseUrl, credentials.user('admin').username, process.env.E2E_USER_ADMIN_PASSWORD || 'password123');
    expect((await admin(`/api/admin/order-fulfillment-tasks/${warehouseTask.id}/handoff`, { method: 'POST' })).status).toBe(200);
    expected = 'بالطريق إلى الأونلاين';
  } else {
    expect(warehouseTask.status).toBe('in_transit');
    // The seed's online manager, whose password is the seed's public one.
    const online = await signInStaffApi(app.baseUrl, 'online.manager@example.com', 'password123');
    const orders = (await (await online('/api/online-manager/orders')).json()).data.orders;
    const order = orders.find((item: { order_number: string }) => item.order_number === 'DA-E2E-70-001');
    expect((await online(`/api/online-manager/orders/${order.id}/allocations/${warehouseTask.id}/receive`, { method: 'POST' })).status).toBe(200);
    expected = 'مستلم لدى الأونلاين';
  }

  await expect(main.getByRole('navigation', 'قائمة الطلبات').getByRole('button')
    .filter({ hasText: 'DA-E2E-70-001' })).toContainText(expected, { timeout: 10_000 });
  expect(await browser.evaluate(() => (window as unknown as { __noReload?: boolean }).__noReload === true)).toBe(true);
});

// #297: the first accepted unit leaves a multi-unit order delivered. The open Admin
// window must show it even when the cart timestamp and status have not changed.
test('a partial branch return updates the open admin order without a reload', { session: 'admin' }, async ({ app, browser, screen }) => {
  if (!app.baseUrl) throw new Error('Admin app base URL is unavailable.');
  await app.open('/orders?tab=all-orders');
  const order = await browser.evaluate(async () => {
    const orders = (await (await fetch('/api/admin/orders', { headers: { Accept: 'application/json' } })).json()).data.orders;
    return orders.find(row => row.status === 'completed' && row.items.some(item => item.product_name === 'Mosaic Mirror' && item.quantity === 3));
  });
  await app.open(`/orders?tab=all-orders&order=${order.id}`);
  const dialog = screen.getByRole('dialog', `الطلب ${order.order_number}`);
  await expect(dialog.getByText('تم التسليم', { exact: true })).toBeVisible({ timeout: 15_000 });
  await expect(dialog.getByText('مرتجع 1')).toHaveCount(0);
  expect(await waitForChannel(browser, 'private-fulfillment-status.')).toBe(true);

  const branch = await signInStaffApi(app.baseUrl, credentials.user('manager').username, process.env.E2E_USER_MANAGER_PASSWORD || 'password123');
  const lookup = await branch('/api/store-manager/return-orders?order_number=' + encodeURIComponent(order.order_number));
  expect(lookup.status).toBe(200);
  const line = (await lookup.json()).data.order.items[0];
  const draft = await branch('/api/store-manager/return-visits', {
    method: 'POST',
    body: JSON.stringify({
      order_number: order.order_number,
      items: [{ product_cart_id: line.product_cart_id, unit_ordinal: 2, decision: 'accepted_damaged', reason: 'arrival_damage', refund_amount: 0 }],
    }),
  });
  expect(draft.status).toBe(201);
  const visit = (await draft.json()).data.visit;
  const confirmed = await branch(`/api/store-manager/return-visits/${visit.id}/confirm`, {
    method: 'POST', body: JSON.stringify({ actual_paid: 0, preview_fingerprint: visit.preview_fingerprint }),
  });
  expect(confirmed.status).toBe(200);
  await expect(dialog.getByText('مرتجع 1')).toBeVisible({ timeout: 10_000 });
  await expect(dialog.getByText('تم التسليم', { exact: true })).toBeVisible();
});

/** Waits until this page has joined a private channel whose name starts with `prefix`. */
async function waitForChannel(browser, prefix: string) {
  return browser.evaluate(async (channelPrefix: string) => {
    type PusherChannel = { name: string; subscribed: boolean };
    const start = Date.now();
    while (Date.now() - start < 10_000) {
      const pusher = (window as unknown as { Pusher?: { instances?: Array<{ allChannels(): PusherChannel[] }> } }).Pusher;
      if ((pusher?.instances ?? []).some((client) => client.allChannels()
        .some((channel) => channel.name.startsWith(channelPrefix) && channel.subscribed))) return true;
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    return false;
  }, prefix);
}

// A signed-in staff API client in the test process: carries the staff session cookie and its scoped CSRF token.
async function signInStaffApi(baseUrl: string, email: string, password: string) {
  const origin = new URL(baseUrl).origin;
  const cookies = new Map<string, string>();
  const send = async (apiPath: string, init: RequestInit = {}) => {
    const headers = new Headers(init.headers);
    headers.set('Accept', 'application/json');
    headers.set('Origin', origin);
    headers.set('Cookie', [...cookies].map(([name, value]) => `${name}=${value}`).join('; '));
    if (init.body) headers.set('Content-Type', 'application/json');
    const csrf = cookies.get('XSRF-STAFF');
    if (csrf && (init.method ?? 'GET').toUpperCase() !== 'GET') headers.set('X-XSRF-TOKEN', decodeURIComponent(csrf));
    const response = await fetch(new URL(apiPath, origin), { ...init, headers, redirect: 'manual' });
    for (const value of response.headers.getSetCookie()) {
      const [pair] = value.split(';');
      const separator = pair.indexOf('=');
      if (separator > 0) cookies.set(pair.slice(0, separator), pair.slice(separator + 1));
    }
    return response;
  };

  const bootstrap = await send('/sanctum/staff/csrf-cookie');
  if (!bootstrap.ok) throw new Error(`Staff CSRF bootstrap failed (${bootstrap.status}).`);
  const login = await send('/api/staff/login', { method: 'POST', body: JSON.stringify({ email, password }) });
  if (!login.ok) throw new Error(`Staff login failed (${login.status}).`);
  return send;
}
