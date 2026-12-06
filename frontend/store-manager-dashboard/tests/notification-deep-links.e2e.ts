import { chromium } from 'playwright-core';
import { test } from '@e2e-dev/web';
import { credentials, expect } from 'e2e';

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

    await branchPage.getByRole('navigation', { name: 'القائمة الرئيسية' }).getByRole('button', { name: 'الرسائل' }).click();
    await branchPage.getByRole('button', { name: 'محادثة جديدة' }).click();
    const startResponsePromise = branchPage.waitForResponse(
      (res) => res.request().method() === 'POST' && /\/api\/staff\/internal-conversations(?:\?|$)/.test(res.url()),
    );
    await branchPage.getByRole('button', { name: /مدير الأونلاين/ }).click();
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
  await expect(screen.getByRole('navigation', 'القائمة الرئيسية').getByRole('button', /^الرسائل \([1-9]\d*\)$/)).toBeVisible({ timeout: 10_000 });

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
  await screen.getByRole('navigation', 'القائمة الرئيسية').getByRole('button', 'السجل اليومي').tap();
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
