import { choosePreference, openFromRail } from './support/staffShell.ts';
import { chromium } from 'playwright-core';
import { randomUUID } from 'node:crypto';
import { test } from '@e2e-dev/web';
import { credentials, expect } from 'e2e';
import { openStaffApiPage } from './staff-api-page';

test('online manager claims shared support thread reflected to admin, while branch manager is denied support and sees only internal and fulfillment tabs', async ({ app, browser, screen }) => {
  const online = credentials.user('online');
  const manager = credentials.user('manager');
  const admin = credentials.user('admin');
  const demoSeedPassword = process.env.E2E_USER_ONLINE_PASSWORD || 'password123';
  const adminSeedPassword = process.env.E2E_USER_ADMIN_PASSWORD || 'password123';
  const subject = `Shared Inbox Claim Test ${randomUUID()}`;

  // 1. Sign in as Online Manager in main browser session.
  await app.open('/staff/login');
  await expect(screen.getByRole('heading', 'دخول المدراء')).toBeVisible({ timeout: 15_000 });
  await screen.getByLabel('البريد الإلكتروني').fill(online.username);
  await screen.getByLabel('كلمة المرور').fill(online.password);
  await screen.getByRole('button', 'تسجيل الدخول').tap();
  await expect(browser).toHaveURL('/store/', { timeout: 15_000 });

  const baseOrigin = await browser.evaluate(() => window.location.origin);

  // 2. Customer creates a support thread via Contact Us on the same gateway origin.
  const peerBrowser = await chromium.launch({ headless: true });
  let conversationId = 0;
  try {
    const customerCtx = await peerBrowser.newContext();
    const customerPage = await customerCtx.newPage();
    await customerPage.goto(`${baseOrigin}/login`);
    const created = await customerPage.evaluate(async (subject) => {
      const getCookie = (name: string) => {
        const prefix = `${name}=`;
        const hit = document.cookie.split('; ').find((c) => c.startsWith(prefix));
        return hit ? decodeURIComponent(hit.slice(prefix.length)) : '';
      };
      await fetch('/sanctum/customers/csrf-cookie', { credentials: 'include' });
      const loginRes = await fetch('/api/customers/login', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json', 'Accept': 'application/json', 'X-XSRF-TOKEN': getCookie('XSRF-CUSTOMER') },
        body: JSON.stringify({ email: 'customer1@example.com', password: 'password123' }),
      });
      if (!loginRes.ok) return { status: loginRes.status, id: 0 };

      const contactRes = await fetch('/api/customers/contact-us', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json', 'Accept': 'application/json', 'X-XSRF-TOKEN': getCookie('XSRF-CUSTOMER') },
        body: JSON.stringify({
          subject,
          message: 'Need confirmation on mother-of-pearl inlay care.',
        }),
      });
      const data = await contactRes.json();
      return { status: contactRes.status, id: Number(data?.data?.conversation?.id ?? 0) };
    }, subject);
    expect(created.status).toBe(201);
    conversationId = created.id;
    expect(conversationId).toBeGreaterThan(0);
    await customerCtx.close();

    // 3. Online Manager opens Messages -> verifies tab URL/replaceState persistence across reload -> opens Customer support tab -> claims & replies!
    await openFromRail(screen, /الرسائل/);
    await expect(screen.getByRole('tab', /المحادثات الداخلية/)).toBeVisible({ timeout: 15_000 });
    await expect(screen.getByRole('tab', /دعم العملاء/)).toBeVisible();
    const onlineHistoryBeforeTab = await browser.evaluate(() => window.history.length);
    await screen.getByRole('tab', /دعم العملاء/).tap();
    await expect(browser).toHaveURL(/\/store\/messages\?.*tab=support/, { timeout: 5_000 });
    expect(await browser.evaluate(() => window.history.length)).toBe(onlineHistoryBeforeTab);
    await browser.reload();
    await expect(screen.getByRole('tab', /دعم العملاء/)).toHaveAttribute('aria-selected', 'true', { timeout: 15_000 });

    await screen.getByRole('button', new RegExp(subject)).tap();
    await expect(screen.getByRole('button', 'استلام المحادثة')).toBeVisible({ timeout: 10_000 });

    const claimPromise = browser.waitForResponse(new RegExp(`/api/staff/support-conversations/${conversationId}/claim$`));
    await screen.getByRole('button', 'استلام المحادثة').tap();
    expect((await claimPromise).status).toBe(200);
    await expect(screen.getByText(/مستلمة بواسطة/).first()).toBeVisible({ timeout: 10_000 });

    const replyText = 'Wipe gently with a dry microfiber cloth.';
    const replyPromise = browser.waitForResponse(new RegExp(`/api/staff/support-conversations/${conversationId}/messages$`));
    await screen.getByLabel('نص رد الدعم').fill(replyText);
    await screen.getByRole('button', 'إرسال').tap();
    expect((await replyPromise).status).toBe(201);
    await expect(screen.getByText(replyText).first()).toBeVisible({ timeout: 10_000 });

    // 4. Verify Admin sees the Online Manager's claim & reply, gets 409 on non-takeover claim, and can intervene.
    const adminCtx = await peerBrowser.newContext();
    const adminPage = await adminCtx.newPage();
    await openStaffApiPage(adminPage, baseOrigin);
    const adminCheck = await adminPage.evaluate(async ({ email, password, convId }) => {
      const getCookie = (name: string) => {
        const prefix = `${name}=`;
        const hit = document.cookie.split('; ').find((c) => c.startsWith(prefix));
        return hit ? decodeURIComponent(hit.slice(prefix.length)) : '';
      };
      await fetch('/sanctum/staff/csrf-cookie', { credentials: 'include' });
      await fetch('/api/staff/login', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json', 'Accept': 'application/json', 'X-XSRF-TOKEN': getCookie('XSRF-STAFF') },
        body: JSON.stringify({ email, password }),
      });
      const listRes = await fetch('/api/staff/support-conversations', { credentials: 'include', headers: { Accept: 'application/json' } });
      const listJson = await listRes.json();
      const target = (listJson.data?.conversations ?? []).find((c: { id: number }) => c.id === convId);
      const conflictClaim = await fetch(`/api/staff/support-conversations/${convId}/claim`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json', 'Accept': 'application/json', 'X-XSRF-TOKEN': getCookie('XSRF-STAFF') },
        body: JSON.stringify({}),
      });
      return {
        claimedRole: target?.claimed_by?.role ?? null,
        lastBody: target?.last_message?.body ?? null,
        conflictStatus: conflictClaim.status,
      };
    }, { email: admin.username, password: adminSeedPassword, convId: conversationId });

    expect(adminCheck.claimedRole).toBe('online-manager');
    expect(adminCheck.lastBody).toBe(replyText);
    expect(adminCheck.conflictStatus).toBe(409);
    await adminCtx.close();

    // 5. Verify Branch Manager has NO Customer support tab, sees Fulfillment tasks sub-section, and gets 403 on support & legacy messages.
    const branchCtx = await peerBrowser.newContext();
    const branchPage = await branchCtx.newPage();
    await branchPage.goto(`${baseOrigin}/staff/login`);
    await branchPage.getByLabel('البريد الإلكتروني').fill(manager.username);
    await branchPage.getByLabel('كلمة المرور').fill(demoSeedPassword);
    await branchPage.getByRole('button', { name: 'تسجيل الدخول' }).click();
    await branchPage.waitForURL('**/store/**', { timeout: 15_000 });

    await branchPage.getByRole('navigation', { name: 'القائمة الرئيسية' }).getByRole('link', { name: 'الرسائل' }).click();
    await branchPage.getByRole('button', { name: /قائمة الحساب/ }).hover();
    await branchPage.getByRole('tab', { name: /المحادثات الداخلية/ }).waitFor({ state: 'visible', timeout: 15_000 });
    // Verify Branch Manager ?tab=support URL is clamped to allowed internal tab without exposing Support.
    await branchPage.goto(`${baseOrigin}/store/messages?tab=support`);
    await branchPage.getByRole('tab', { name: /المحادثات الداخلية/ }).waitFor({ state: 'visible', timeout: 15_000 });
    expect(branchPage.url()).toMatch(/\/store\/messages\?.*tab=internal/);
    expect(await branchPage.getByRole('tab', { name: /دعم العملاء/ }).count()).toBe(0);
    await branchPage.getByRole('tab', { name: 'رسائل مهام التجهيز' }).click();
    await branchPage.getByLabel('بحث في مهام التجهيز').waitFor({ state: 'visible', timeout: 10_000 });

    const branchDenials = await branchPage.evaluate(async (convId) => {
      const s1 = (await fetch('/api/staff/support-conversations', { credentials: 'include', headers: { Accept: 'application/json' } })).status;
      const s2 = (await fetch(`/api/staff/support-conversations/${convId}`, { credentials: 'include', headers: { Accept: 'application/json' } })).status;
      const s3 = (await fetch('/api/store-manager/messages', { credentials: 'include', headers: { Accept: 'application/json' } })).status;
      return { s1, s2, s3 };
    }, conversationId);
    expect(branchDenials.s1).toBe(403);
    expect(branchDenials.s2).toBe(403);
    expect(branchDenials.s3).toBe(403);
    await branchCtx.close();

    // 5b. Verify P2-1 (hidden direct conversation stays unread), P2-2 (inactive support tab badge updates live),
    // and P2-3 (reconnect catch-up) on Online Manager's active workspace!
    await screen.getByRole('tab', /المحادثات الداخلية/).tap();
    await expect(screen.getByText('متصل لحظياً')).toBeVisible({ timeout: 15_000 });
    await screen.getByRole('button', 'محادثة جديدة').tap();
    await expect(screen.getByText('اختر مديراً نشطاً')).toBeVisible({ timeout: 10_000 });
    const directStartPromise = browser.waitForResponse(/\/api\/staff\/internal-conversations(?:\?|$)/);
    await screen.getByRole('dialog', 'اختر مديراً نشطاً').getByRole('button', /مدير متجر \(/).first().tap();
    const directStartJson = await (await directStartPromise).json();
    const directConvId = Number(directStartJson.data.conversation.id);
    expect(directConvId).toBeGreaterThan(0);

    // Switch Online Manager to Support tab while directConvId remains selected in hidden state.
    await screen.getByRole('tab', /دعم العملاء/).tap();
    await expect(screen.getByLabel('بحث في دعم العملاء')).toBeVisible({ timeout: 10_000 });

    // Branch manager sends a direct message while Online Manager is viewing the Support tab.
    const branchApiCtx = await peerBrowser.newContext();
    const branchApiPage = await branchApiCtx.newPage();
    await openStaffApiPage(branchApiPage, baseOrigin);
    const hiddenDirectText = 'Hidden-Direct-Unread-2026';
    const sendHiddenStatus = await branchApiPage.evaluate(async ({ email, password, convId, body }) => {
      const getCookie = (name: string) => {
        const prefix = `${name}=`;
        const hit = document.cookie.split('; ').find((c) => c.startsWith(prefix));
        return hit ? decodeURIComponent(hit.slice(prefix.length)) : '';
      };
      await fetch('/sanctum/staff/csrf-cookie', { credentials: 'include' });
      await fetch('/api/staff/login', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json', 'Accept': 'application/json', 'X-XSRF-TOKEN': getCookie('XSRF-STAFF') },
        body: JSON.stringify({ email, password }),
      });
      const res = await fetch(`/api/staff/internal-conversations/${convId}/messages`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json', 'Accept': 'application/json', 'X-XSRF-TOKEN': getCookie('XSRF-STAFF') },
        body: JSON.stringify({ body }),
      });
      return res.status;
    }, { email: manager.username, password: demoSeedPassword, convId: directConvId, body: hiddenDirectText });
    expect(sendHiddenStatus).toBe(201);

    // Internal tab badge MUST show 1 unread (NOT auto-marked read while hidden on Support tab)!
    await expect(screen.getByRole('tab', /المحادثات الداخلية/).getByText('1')).toBeVisible({ timeout: 15_000 });

    // The internal tab lists the message, and opening its conversation marks it read.
    await screen.getByRole('tab', /المحادثات الداخلية/).tap();
    await screen.getByRole('main').getByRole('button').filter({ hasText: hiddenDirectText }).tap();
    await expect(screen.getByText(hiddenDirectText).first()).toBeVisible({ timeout: 10_000 });
    await expect(screen.getByRole('tab', /المحادثات الداخلية/).getByText('1')).not.toBeVisible({ timeout: 10_000 });

    // P2-2: While Online Manager stays on Internal tab, Customer replies to the support thread ->
    // Support tab unread badge MUST update live to 1 without switching tabs!
    const customerReplyCtx = await peerBrowser.newContext();
    const customerReplyPage = await customerReplyCtx.newPage();
    await customerReplyPage.goto(`${baseOrigin}/login`);
    const customerReplyStatus = await customerReplyPage.evaluate(async (convId) => {
      const getCookie = (name: string) => {
        const prefix = `${name}=`;
        const hit = document.cookie.split('; ').find((c) => c.startsWith(prefix));
        return hit ? decodeURIComponent(hit.slice(prefix.length)) : '';
      };
      await fetch('/sanctum/customers/csrf-cookie', { credentials: 'include' });
      await fetch('/api/customers/login', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json', 'Accept': 'application/json', 'X-XSRF-TOKEN': getCookie('XSRF-CUSTOMER') },
        body: JSON.stringify({ email: 'customer1@example.com', password: 'password123' }),
      });
      const res = await fetch(`/api/customers/support-conversations/${convId}/messages`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json', 'Accept': 'application/json', 'X-XSRF-TOKEN': getCookie('XSRF-CUSTOMER') },
        body: JSON.stringify({ body: 'Live customer follow-up while staff is on Internal tab.' }),
      });
      return res.status;
    }, conversationId);
    expect(customerReplyStatus).toBe(201);
    await customerReplyCtx.close();

    await expect(screen.getByRole('tab', /دعم العملاء/).getByText('1')).toBeVisible({ timeout: 15_000 });

    // P2-3: Reconnect catch-up: disconnect Online Manager's Echo WebSocket, have Branch Manager send a message,
    // then reconnect Echo WebSocket -> missed message appears automatically via REST catch-up!
    await browser.evaluate(() => {
      const instances = (window as unknown as { Pusher?: { instances?: Array<{ disconnect: () => void }> } }).Pusher?.instances ?? [];
      for (const inst of instances) inst.disconnect();
    });
    await expect(screen.getByText('الاتصال المباشر منقطع. حدّث الصفحة لترى الجديد.')).toBeVisible({ timeout: 15_000 });

    const offlineMissedText = 'Offline-Missed-Message-2026';
    const sendOfflineStatus = await branchApiPage.evaluate(async ({ convId, body }) => {
      const prefix = 'XSRF-STAFF=';
      const hit = document.cookie.split('; ').find((c) => c.startsWith(prefix));
      const xsrf = hit ? decodeURIComponent(hit.slice(prefix.length)) : '';
      const res = await fetch(`/api/staff/internal-conversations/${convId}/messages`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json', 'Accept': 'application/json', 'X-XSRF-TOKEN': xsrf },
        body: JSON.stringify({ body }),
      });
      return res.status;
    }, { convId: directConvId, body: offlineMissedText });
    expect(sendOfflineStatus).toBe(201);

    await browser.evaluate(() => {
      const instances = (window as unknown as { Pusher?: { instances?: Array<{ connect: () => void }> } }).Pusher?.instances ?? [];
      for (const inst of instances) inst.connect();
    });
    await expect(screen.getByText('متصل لحظياً')).toBeVisible({ timeout: 15_000 });
    await expect(screen.getByText(offlineMissedText).first()).toBeVisible({ timeout: 15_000 });

    await branchApiCtx.close();
    await screen.getByRole('tab', /دعم العملاء/).tap();
    await screen.getByRole('button', new RegExp(subject)).tap();
  } finally {
    await peerBrowser.close();
  }

  // 6. Verify Online Manager EN + Dark + 390x844 mobile viewport via header Account Menu and non-overlapping support header.
  await choosePreference(screen, 'اللغة', 'English');
  await choosePreference(screen, 'Appearance', 'Dark');
  await expect(screen.getByRole('tab', /Customer support/)).toBeVisible({ timeout: 5_000 });
  await browser.setViewport({ width: 390, height: 844 });
  await expect(screen.getByRole('button', 'Back to support list')).toBeVisible({ timeout: 5_000 });

  // The thread title and «Close» do not overlap, the name and the email take a line each with
  // no «·» left hanging, and the page does not scroll sideways (#230, approved layout B).
  const header = await browser.evaluate(() => {
    const head = document.querySelector('.im-support-header');
    const title = head?.querySelector('h2')?.parentElement?.getBoundingClientRect();
    const close = [...(head?.querySelectorAll('button') ?? [])]
      .find((button) => button.textContent?.trim() === 'Close')?.getBoundingClientRect();
    const dot = head?.querySelector('p > [aria-hidden="true"]');
    if (!title || !close || !dot) return null;
    const overlap = Math.min(title.right, close.right) - Math.max(title.left, close.left) > 1
      && Math.min(title.bottom, close.bottom) - Math.max(title.top, close.top) > 1;
    return {
      overlap,
      dotShown: getComputedStyle(dot).display !== 'none',
      sideScroll: document.documentElement.scrollWidth > window.innerWidth,
    };
  });
  expect(header).toEqual({ overlap: false, dotShown: false, sideScroll: false });

  // 7. The admin takes the conversation over. The online manager then finds it under
  // «With a colleague», and the locked banner replaces the reply box, «Claim» and «Close».
  const takeoverBrowser = await chromium.launch({ headless: true });
  try {
    const takeoverPage = await (await takeoverBrowser.newContext()).newPage();
    await openStaffApiPage(takeoverPage, baseOrigin);
    const takeoverStatus = await takeoverPage.evaluate(async ({ email, password, convId }) => {
      const getCookie = (name: string) => {
        const prefix = `${name}=`;
        const hit = document.cookie.split('; ').find((c) => c.startsWith(prefix));
        return hit ? decodeURIComponent(hit.slice(prefix.length)) : '';
      };
      const post = (path: string, body: object) => fetch(path, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json', 'Accept': 'application/json', 'X-XSRF-TOKEN': getCookie('XSRF-STAFF') },
        body: JSON.stringify(body),
      });
      await fetch('/sanctum/staff/csrf-cookie', { credentials: 'include' });
      await post('/api/staff/login', { email, password });
      return (await post(`/api/staff/support-conversations/${convId}/claim`, { takeover: true })).status;
    }, { email: admin.username, password: adminSeedPassword, convId: conversationId });
    expect(takeoverStatus).toBe(200);
  } finally {
    await takeoverBrowser.close();
  }
  // The address keeps the open conversation.
  await browser.reload();
  await expect(screen.getByText(/^This conversation is claimed by .+\. Replies are locked to prevent conflicts\.$/)).toBeVisible({ timeout: 10_000 });
  await expect(screen.getByLabel('Support reply text')).toHaveCount(0);
  await expect(screen.getByRole('button', 'Claim conversation')).toHaveCount(0);
  // Anchored: the «Closed» group's toggle also contains "Close".
  await expect(screen.getByRole('button', /^Close$/)).toHaveCount(0);
});

// #243: a failed support request shows Arabic copy, never the server's English text.
test('the support inbox explains a failed load in Arabic, never in the server text', { session: 'online-manager' }, async ({ app, browser, screen }) => {
  let failing = true;
  const serverText = 'Unable to retrieve support conversations right now.';
  const inboxRoute = /\/api\/staff\/support-conversations(\?|$)/;
  await browser.route(inboxRoute, async (route) => {
    if (route.request.method === 'GET' && failing) {
      await route.fulfill({ status: 503, json: { message: serverText } });
      return;
    }
    await route.continue();
  });

  await app.open('/store/messages?tab=support');
  const banner = screen.getByRole('alert').filter({ hasText: 'إعادة المحاولة' });
  await expect(banner).toContainText('تعذّر تحميل محادثات الدعم', { timeout: 15_000 });
  await expect(screen.getByText('لا توجد محادثات دعم')).toHaveCount(0);
  await expect(screen.getByText(serverText)).toHaveCount(0);
  failing = false;
  await banner.getByRole('button', 'إعادة المحاولة').tap();
  await expect(banner).toHaveCount(0);
  await browser.unroute(inboxRoute);
});

// #243: an Admin note on a fulfillment task reaches the branch's open thread over its private channel.
test('an Admin note on a fulfillment task reaches the open branch thread without a reload', { session: 'store-manager' }, async ({ app, browser, screen }) => {
  if (!app.baseUrl) throw new Error('Store app base URL is unavailable.');
  await app.open('/store/messages');
  await expect(screen.getByText('متصل لحظياً')).toBeVisible({ timeout: 15_000 });
  await screen.getByRole('tab', 'رسائل مهام التجهيز').tap();
  await screen.getByRole('button', /DA-E2E-70-001/).tap();
  await expect(screen.getByLabel('نص رسالة التجهيز')).toBeVisible({ timeout: 10_000 });
  const allocationId = await browser.evaluate(async () => {
    const response = await fetch('/api/staff/fulfillment-messages', { headers: { Accept: 'application/json' } });
    const threads = (await response.json()).data.threads as Array<{ allocation_id: number; order_number: string }>;
    return threads.find((item) => item.order_number === 'DA-E2E-70-001')?.allocation_id ?? 0;
  });
  expect(allocationId).toBeGreaterThan(0);
  // Give the panel time to join its private channel; the result is checked after the note.
  const subscribed = await browser.evaluate(async () => {
    type PusherChannel = { name: string; subscribed: boolean };
    const pusher = (window as unknown as { Pusher?: { instances?: Array<{ allChannels(): PusherChannel[] }> } }).Pusher;
    const start = Date.now();
    while (Date.now() - start < 5_000) {
      if ((pusher?.instances ?? []).some((client) => client.allChannels()
        .some((channel) => channel.name.startsWith('private-fulfillment-messages.') && channel.subscribed))) return true;
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    return false;
  });

  const admin = await signInStaffApi(app.baseUrl, credentials.user('admin').username, process.env.E2E_USER_ADMIN_PASSWORD || 'password123');
  const note = `Admin checked the bowl ${Date.now()}`;
  const sent = await admin(`/api/staff/fulfillment-messages/${allocationId}/messages`, {
    method: 'POST',
    body: JSON.stringify({ body: note }),
  });
  expect(sent.status).toBe(201);

  // The open thread shows it, and the task list shows it as the task's latest message.
  await expect(screen.getByText(note)).toHaveCount(2, { timeout: 10_000 });
  await expect(screen.getByText(note).last()).toBeVisible();
  expect(subscribed).toBe(true);
});

// A signed-in staff API client: carries the staff session cookie and its scoped CSRF token.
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
