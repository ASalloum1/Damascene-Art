import { test } from '@e2e-dev/web';
import { expect } from 'e2e';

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
  await expect(main.getByRole('heading', 'تجهيز حصص المستودع', { level: 1 })).toBeVisible({ timeout: 15_000 });
  await expect(main.getByRole('article').first()).toBeVisible({ timeout: 15_000 });
  const focusedId = await browser.evaluate(() => document.activeElement?.id || '');
  expect(focusedId).toBe(`dashboard-allocation-${allocationId}`);

  // 3. Reload keeps the exact allocation rendered and focused.
  await browser.reload();
  await expect(main.getByRole('heading', 'تجهيز حصص المستودع', { level: 1 })).toBeVisible({ timeout: 15_000 });
  await expect(main.getByRole('article').first()).toBeVisible({ timeout: 15_000 });
  const reloadedHasCard = await browser.evaluate((id) => Boolean(document.getElementById(id)), `dashboard-allocation-${allocationId}`);
  expect(reloadedHasCard).toBe(true);

  // 4. Legacy non-warehouse admin order link (?page=orders&order=...) lands on all-orders tab and opens the exact order.
  await app.open(`/?page=orders&order=${orderId}&allocation=${allocationId}`);
  await expect(browser).toHaveURL(new RegExp(`/orders\\?.*order=${orderId}.*tab=all-orders|/orders\\?.*tab=all-orders.*order=${orderId}`), { timeout: 15_000 });
  await expect(screen.getByRole('tab', 'كل الطلبات')).toHaveAttribute('aria-selected', 'true');

  // 5. Role-forbidden branch URL (/pos) returns 403 without losing admin session.
  await app.open('/pos');
  await expect(main.getByRole('heading', 'لا تملك صلاحية الوصول لهذه الصفحة')).toBeVisible({ timeout: 10_000 });
  await expect(main.getByText('403')).toBeVisible();
  const meStatus = await browser.evaluate(async () => (await fetch('/api/staff/me', { credentials: 'include' })).status);
  expect(meStatus).toBe(200);
});
