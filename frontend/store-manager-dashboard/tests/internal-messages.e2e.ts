import { choosePreference, openFromRail } from './support/staffShell.ts';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { test } from '@e2e-dev/web';
import { credentials, expect } from 'e2e';
import { openStaffApiPage } from './staff-api-page';

const currentDir = path.dirname(fileURLToPath(import.meta.url));
const fixtureImagePath = path.join(currentDir, 'fixtures', 'product-request.png');

test('two managers exchange text and image in real time via Reverb, persist after refresh, and block a third admin', async ({ app, browser, screen }) => {
  const manager = credentials.user('manager');
  const online = credentials.user('online');
  const admin = credentials.user('admin');
  // Public demo seed password from backend/database/seeders/UserRoleSeeder.php for secondary Playwright contexts.
  const demoSeedPassword = process.env.E2E_USER_ONLINE_PASSWORD || 'password123';
  const adminSeedPassword = process.env.E2E_USER_ADMIN_PASSWORD || 'password123';

  // 1. Sign in as Store Manager (Browser Session 1).
  await app.open('/staff/login');
  await expect(screen.getByRole('heading', 'دخول المدراء')).toBeVisible({ timeout: 15_000 });
  await screen.getByLabel('البريد الإلكتروني').fill(manager.username);
  await screen.getByLabel('كلمة المرور').fill(manager.password);
  await screen.getByRole('button', 'تسجيل الدخول').tap();
  await expect(browser).toHaveURL('/store/', { timeout: 15_000 });

  const baseOrigin = await browser.evaluate(() => window.location.origin);

  // Open Messages as Store Manager (only Internal conversations tab — no Customer support tab).
  await openFromRail(screen, 'الرسائل');
  await expect(screen.getByRole('tab', 'المحادثات الداخلية')).toBeVisible({ timeout: 15_000 });
  await expect(screen.getByRole('tab', 'دعم العملاء')).not.toBeVisible();
  await expect(screen.getByText('متصل لحظياً')).toBeVisible({ timeout: 15_000 });

  // Start a private conversation with Online Manager.
  await screen.getByRole('button', 'محادثة جديدة').tap();
  // The manager picker is a modal dialog (#166): it filters the managers, Escape closes it,
  // and focus returns to the + that opened it.
  const managerPicker = screen.getByRole('dialog', 'اختر مديراً نشطاً');
  await expect(managerPicker).toBeVisible({ timeout: 10_000 });
  await managerPicker.getByLabel('تصفية المدراء').fill('no-such-manager-zzz');
  await expect(managerPicker.getByText('لا يوجد مدراء مطابقون للبحث')).toBeVisible();
  await expect(managerPicker.getByText('لا يوجد مدراء نشطون متاحون.')).toHaveCount(0);
  await browser.keyboard.press('Escape');
  await expect(managerPicker).toBeHidden();
  expect(await browser.evaluate(() => document.activeElement?.getAttribute('aria-label'))).toBe('محادثة جديدة');
  await screen.getByRole('button', 'محادثة جديدة').tap();
  await expect(managerPicker).toBeVisible({ timeout: 10_000 });
  await expect(managerPicker.getByLabel('تصفية المدراء')).toHaveValue('');
  const startResponsePromise = browser.waitForResponse(/\/api\/staff\/internal-conversations(?:\?|$)/);
  await screen.getByRole('button', /مدير متجر إلكتروني/).tap();
  const startResponse = await startResponsePromise;
  expect([200, 201]).toContain(startResponse.status);
  const startJson = await startResponse.json();
  const conversationId = Number(startJson.data.conversation.id);
  expect(conversationId).toBeGreaterThan(0);

  // 2. Launch Browser Session 2 for Online Manager simultaneously.
  const peerBrowser = await chromium.launch({ headless: true });
  try {
    const onlineContext = await peerBrowser.newContext();
    const onlinePage = await onlineContext.newPage();

    await onlinePage.goto(`${baseOrigin}/staff/login`);
    await onlinePage.getByLabel('البريد الإلكتروني').fill(online.username);
    await onlinePage.getByLabel('كلمة المرور').fill(demoSeedPassword);
    await onlinePage.getByRole('button', { name: 'تسجيل الدخول' }).click();
    await onlinePage.waitForURL('**/store/**', { timeout: 15_000 });

    // Navigate Online Manager to Messages and confirm both tabs exist + Reverb connects.
    await onlinePage.getByRole('navigation', { name: 'القائمة الرئيسية' }).getByRole('link', { name: 'الرسائل' }).click();
    await onlinePage.getByRole('button', { name: /قائمة الحساب/ }).hover();
    await onlinePage.getByRole('tab', { name: /المحادثات الداخلية/ }).waitFor({ state: 'visible', timeout: 15_000 });
    await onlinePage.getByRole('tab', { name: /دعم العملاء/ }).waitFor({ state: 'visible', timeout: 10_000 });
    await onlinePage.getByText('متصل لحظياً').waitFor({ state: 'visible', timeout: 15_000 });

    // Open the conversation in Session 2 so it subscribes to the private Reverb channel.
    await onlinePage.locator('.im-conv-item').first().click();
    await onlinePage.getByText('سجل خاص ثابت').waitFor({ state: 'visible', timeout: 10_000 });

    // 3. Session 1 (Store Manager) sends text + image.
    const firstText = 'Batch 42 ready for online handover';
    await browser.evaluate(() => {
      const input = document.querySelector<HTMLInputElement>('input[type="file"]');
      if (!input) throw new Error('File input missing');
    });
    const sendPromise = browser.waitForResponse(`**/api/staff/internal-conversations/${conversationId}/messages`);
    await screen.getByLabel('ملف الصورة المرفقة').setInputFiles(fixtureImagePath);
    await screen.getByLabel('نص الرسالة').fill(firstText);
    await screen.getByRole('button', 'إرسال').tap();
    const sendResponse = await sendPromise;
    expect(sendResponse.status).toBe(201);
    const sendJson = await sendResponse.json();
    const attachmentUrl: string = sendJson.data.message.attachments[0].url;
    expect(attachmentUrl).toContain(`/api/staff/internal-conversations/${conversationId}/attachments/`);
    expect(attachmentUrl).not.toContain('/storage/');

    // 4. Session 2 (Online Manager) receives the text AND private image in REAL TIME without reloading!
    await onlinePage.locator('.im-msg-text', { hasText: firstText }).waitFor({ state: 'visible', timeout: 15_000 });
    const receivedImg = onlinePage.locator('.im-msg-image').first();
    await receivedImg.waitFor({ state: 'visible', timeout: 10_000 });
    await onlinePage.waitForFunction(
      () => {
        const img = document.querySelector<HTMLImageElement>('.im-msg-image');
        return Boolean(img && img.complete && img.naturalWidth > 0);
      },
      undefined,
      { timeout: 10_000 },
    );
    const loadedWidth = await receivedImg.evaluate((img: HTMLImageElement) => img.naturalWidth);
    expect(loadedWidth).toBeGreaterThan(0);

    // 4b. Verify keyboard-accessible image preview on Online Manager (Enter opens, close button receives focus, Escape closes & returns focus).
    const imgTrigger = onlinePage.locator('.im-msg-image-btn').first();
    await imgTrigger.focus();
    await onlinePage.keyboard.press('Enter');
    const onlineLb = onlinePage.getByRole('dialog', { name: 'معاينة الصورة', exact: true });
    await onlineLb.waitFor({ state: 'visible', timeout: 5_000 });
    await onlinePage.waitForFunction(
      () => document.activeElement?.getAttribute('aria-label') === 'إغلاق معاينة الصورة',
      undefined,
      { timeout: 3_000 },
    );
    await onlinePage.keyboard.press('Escape');
    await onlineLb.waitFor({ state: 'hidden', timeout: 5_000 });
    await onlinePage.waitForFunction(
      () => Boolean(document.activeElement?.classList.contains('im-msg-image-btn')),
      undefined,
      { timeout: 3_000 },
    );

    // 5. Session 2 replies live -> Session 1 receives WITHOUT reloading!
    const replyText = 'Received, dispatching courier at 14:30';
    await onlinePage.getByLabel('نص الرسالة').fill(replyText);
    await onlinePage.getByRole('button', { name: 'إرسال' }).click();
    await expect(screen.getByText(replyText).first()).toBeVisible({ timeout: 15_000 });

    // 6. Session 1 refreshes the page and opens the conversation again -> both messages and image persist.
    await browser.reload();
    await expect(screen.getByRole('navigation', 'القائمة الرئيسية')).toBeVisible({ timeout: 15_000 });
    await openFromRail(screen, 'الرسائل');
    await expect(screen.getByRole('tab', 'المحادثات الداخلية')).toBeVisible({ timeout: 15_000 });
    await screen.getByRole('button', /Online Manager/).tap();
    await expect(screen.getByText('سجل خاص ثابت')).toBeVisible({ timeout: 10_000 });
    await expect(screen.getByText(firstText).first()).toBeVisible({ timeout: 10_000 });
    await expect(screen.getByText(replyText).first()).toBeVisible({ timeout: 10_000 });

    // 7. Third-account privacy: Admin C (non-participant) receives 403 on history, attachment, and Reverb channel auth.
    const adminContext = await peerBrowser.newContext();
    const adminPage = await adminContext.newPage();
    await adminPage.goto(`${baseOrigin}/staff/login`);
    await adminPage.getByLabel('البريد الإلكتروني').fill(admin.username);
    await adminPage.getByLabel('كلمة المرور').fill(adminSeedPassword);
    await adminPage.getByRole('button', { name: 'تسجيل الدخول' }).click();
    await adminPage.waitForURL('**/admin/**', { timeout: 15_000 });

    const adminChecks = await adminPage.evaluate(async ({ convId, attUrl }) => {
      const xsrfEntry = document.cookie.split('; ').find((p) => p.startsWith('XSRF-STAFF='));
      const xsrf = xsrfEntry ? decodeURIComponent(xsrfEntry.slice('XSRF-STAFF='.length)) : '';
      const [historyRes, attachRes, authRes] = await Promise.all([
        fetch(`/api/staff/internal-conversations/${convId}`, { credentials: 'include', headers: { Accept: 'application/json' } }),
        fetch(attUrl, { credentials: 'include', headers: { Accept: 'application/json' } }),
        fetch('/api/staff/broadcasting/auth', {
          method: 'POST',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json', Accept: 'application/json', 'X-XSRF-TOKEN': xsrf },
          body: JSON.stringify({ socket_id: '1234.5678', channel_name: `private-internal-conversations.${convId}` }),
        }),
      ]);
      return { history: historyRes.status, attachment: attachRes.status, channelAuth: authRes.status };
    }, { convId: conversationId, attUrl: attachmentUrl });

    expect(adminChecks).toEqual({ history: 403, attachment: 403, channelAuth: 403 });

    await adminContext.close();
    await onlineContext.close();
  } finally {
    await peerBrowser.close();
  }

  // 8. Verify AR/EN, Light/Dark, Western 0-9 digits, non-transparent subtabs, and Mobile 390x844 layout via header Account Menu.
  const duplicatePrefCount = await browser.evaluate(() => document.querySelectorAll('.im-shell .auth-preferences').length);
  expect(duplicatePrefCount).toBe(0);
  await choosePreference(screen, 'اللغة', 'English');
  await choosePreference(screen, 'Appearance', 'Dark');
  await expect(screen.getByRole('tab', 'Internal conversations')).toBeVisible({ timeout: 5_000 });

  const uiChecks = await browser.evaluate(() => {
    const shell = document.querySelector<HTMLElement>('.im-shell');
    const subtabs = document.querySelector<HTMLElement>('.im-subtabs');
    const subtabsBg = subtabs ? getComputedStyle(subtabs).backgroundColor : '';
    const metaTexts = Array.from(document.querySelectorAll('.im-msg-meta, .im-conv-time')).map((el) => el.textContent || '');
    const hasArabicIndicDigits = metaTexts.some((t) => /[\u0660-\u0669]/.test(t));
    return {
      dir: shell?.getAttribute('dir'),
      theme: shell?.getAttribute('data-im-theme'),
      hasArabicIndicDigits,
      subtabsOpaque: subtabsBg !== '' && subtabsBg !== 'rgba(0, 0, 0, 0)' && subtabsBg !== 'transparent',
    };
  });
  expect(uiChecks).toEqual({ dir: 'ltr', theme: 'dark', hasArabicIndicDigits: false, subtabsOpaque: true });

  await browser.setViewport({ width: 390, height: 844 });
  await expect(screen.getByRole('button', 'Back to conversations')).toBeVisible({ timeout: 5_000 });
  const overflow = await browser.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 2);
  expect(overflow).toBe(true);
});

// #243: a failed request shows the panel's Arabic copy, never the server's English text.
test('the internal and fulfillment panels explain a failed load in Arabic, never in the server text', { session: 'store-manager' }, async ({ app, browser, screen }) => {
  const failures = { internal: true, fulfillment: true };
  const serverText = { internal: 'Unable to retrieve internal conversations right now.', fulfillment: 'Unable to retrieve fulfillment messages right now.' };
  const listRoute = /\/api\/staff\/(internal-conversations|fulfillment-messages)(\?|$)/;
  await browser.route(listRoute, async (route) => {
    const { pathname } = new URL(route.request.url);
    const kind = pathname.endsWith('/fulfillment-messages') ? 'fulfillment' : 'internal';
    if (route.request.method === 'GET' && failures[kind]) {
      await route.fulfill({ status: 503, json: { message: serverText[kind] } });
      return;
    }
    await route.continue();
  });

  await app.open('/store/messages');
  const banner = screen.getByRole('alert').filter({ hasText: 'إعادة المحاولة' });
  await expect(banner).toContainText('تعذّر تحميل المحادثات', { timeout: 15_000 });
  await expect(screen.getByText('لا توجد محادثات داخلية بعد')).toHaveCount(0);
  await expect(screen.getByText(serverText.internal)).toHaveCount(0);
  failures.internal = false;
  await banner.getByRole('button', 'إعادة المحاولة').tap();
  await expect(banner).toHaveCount(0);

  await screen.getByRole('button', 'رسائل مهام التجهيز').tap();
  await expect(banner).toContainText('تعذّر تحميل رسائل التجهيز', { timeout: 10_000 });
  await expect(screen.getByText('لا توجد رسائل مهام تجهيز')).toHaveCount(0);
  await expect(screen.getByText(serverText.fulfillment)).toHaveCount(0);
  failures.fulfillment = false;
  await banner.getByRole('button', 'إعادة المحاولة').tap();
  await expect(banner).toHaveCount(0);
  await browser.unroute(listRoute);
});

test('revoked and logged-out authenticated WebSockets receive zero future private deliveries', async ({ app, browser, screen }) => {
  const manager = credentials.user('manager');
  const online = credentials.user('online');
  const admin = credentials.user('admin');
  const demoSeedPassword = process.env.E2E_USER_ONLINE_PASSWORD || 'password123';
  const adminSeedPassword = process.env.E2E_USER_ADMIN_PASSWORD || 'password123';

  // Sign in as Branch Manager in Session A (main browser).
  await app.open('/staff/login');
  await expect(screen.getByRole('heading', 'دخول المدراء')).toBeVisible({ timeout: 15_000 });
  await screen.getByLabel('البريد الإلكتروني').fill(manager.username);
  await screen.getByLabel('كلمة المرور').fill(manager.password);
  await screen.getByRole('button', 'تسجيل الدخول').tap();
  await expect(browser).toHaveURL('/store/', { timeout: 15_000 });
  const baseOrigin = await browser.evaluate(() => window.location.origin);

  await openFromRail(screen, 'الرسائل');
  await expect(screen.getByText('متصل لحظياً')).toBeVisible({ timeout: 15_000 });
  await screen.getByRole('button', 'محادثة جديدة').tap();
  await expect(screen.getByText('اختر مديراً نشطاً')).toBeVisible({ timeout: 10_000 });
  // The list (GET) and the start (POST) share this URL, and the page reloads the list whenever its live
  // connection catches up, so take the POST's answer only, passed on to the page unchanged.
  const startRoute = /\/api\/staff\/internal-conversations$/;
  let started: (body: any) => void = () => {};
  const startJsonPromise = new Promise<any>((resolve) => { started = resolve; });
  await browser.route(startRoute, async (route) => {
    if (route.request.method !== 'POST') {
      await route.continue();
      return;
    }
    const upstream = await route.fetch();
    const body = await upstream.text();
    await route.fulfill({ status: upstream.status, headers: upstream.headers, body });
    started(JSON.parse(body));
  });
  await screen.getByRole('dialog', 'اختر مديراً نشطاً').getByRole('button', /مدير متجر إلكتروني/).first().tap();
  const startJson = await startJsonPromise;
  await browser.unroute(startRoute);
  const conversationId = Number(startJson.data.conversation.id);
  expect(conversationId).toBeGreaterThan(0);

  const peerBrowser = await chromium.launch({ headless: true });
  try {
    // Open Session B for the SAME Branch Manager and subscribe to the same live conversation.
    const sessionBCtx = await peerBrowser.newContext();
    const sessionBPage = await sessionBCtx.newPage();
    const sessionBFrames: string[] = [];
    sessionBPage.on('websocket', (ws) => {
      ws.on('framereceived', (frame) => {
        if (typeof frame.payload === 'string') sessionBFrames.push(frame.payload);
      });
    });

    await sessionBPage.goto(`${baseOrigin}/staff/login`);
    await sessionBPage.getByLabel('البريد الإلكتروني').fill(manager.username);
    await sessionBPage.getByLabel('كلمة المرور').fill(demoSeedPassword);
    await sessionBPage.getByRole('button', { name: 'تسجيل الدخول' }).click();
    await sessionBPage.waitForURL('**/store/**', { timeout: 15_000 });
    await sessionBPage.getByRole('navigation', { name: 'القائمة الرئيسية' }).getByRole('link', { name: 'الرسائل' }).click();
    await sessionBPage.getByRole('button', { name: /قائمة الحساب/ }).hover();
    await sessionBPage.getByText('متصل لحظياً').waitFor({ state: 'visible', timeout: 15_000 });
    await sessionBPage.locator('.im-conv-item').first().click();
    await sessionBPage.getByText('سجل خاص ثابت').waitFor({ state: 'visible', timeout: 10_000 });

    // Open Online Manager context to send messages.
    const onlineCtx = await peerBrowser.newContext();
    const onlinePage = await onlineCtx.newPage();
    await openStaffApiPage(onlinePage, baseOrigin);
    const onlineLoginStatus = await onlinePage.evaluate(async ({ email, password }) => {
      const getCookie = (name: string) => {
        const prefix = `${name}=`;
        const hit = document.cookie.split('; ').find((c) => c.startsWith(prefix));
        return hit ? decodeURIComponent(hit.slice(prefix.length)) : '';
      };
      await fetch('/sanctum/staff/csrf-cookie', { credentials: 'include' });
      const res = await fetch('/api/staff/login', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json', 'Accept': 'application/json', 'X-XSRF-TOKEN': getCookie('XSRF-STAFF') },
        body: JSON.stringify({ email, password }),
      });
      return res.status;
    }, { email: online.username, password: demoSeedPassword });
    expect(onlineLoginStatus).toBe(200);

    // 1. Log out Session A server-side WITHOUT disconnecting Session A's Echo WebSocket!
    const logoutStatus = await browser.evaluate(async () => {
      const prefix = 'XSRF-STAFF=';
      const hit = document.cookie.split('; ').find((c) => c.startsWith(prefix));
      const xsrf = hit ? decodeURIComponent(hit.slice(prefix.length)) : '';
      const res = await fetch('/api/staff/logout', {
        method: 'POST',
        credentials: 'include',
        headers: { Accept: 'application/json', 'X-XSRF-TOKEN': xsrf },
      });
      return res.status;
    });
    expect(logoutStatus).toBe(204);

    // Online Manager sends a unique probe message.
    const probeAfterLogout = 'Probe-After-Session-A-Logout-2026';
    const send1Status = await onlinePage.evaluate(async ({ convId, body }) => {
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
    }, { convId: conversationId, body: probeAfterLogout });
    expect(send1Status).toBe(201);

    // Session B (still authenticated) receives it LIVE over WebSocket!
    await sessionBPage.locator('.im-msg-text', { hasText: probeAfterLogout }).waitFor({ state: 'visible', timeout: 15_000 });
    // Session A (logged out, socket still open) MUST NOT receive it!
    const sessionASawProbe = await browser.evaluate((needle) => document.body.innerText.includes(needle), probeAfterLogout);
    expect(sessionASawProbe).toBe(false);

    // 2. Full revocation: Admin resets Branch Manager's password while Session B's WebSocket stays open!
    const adminCtx = await peerBrowser.newContext();
    const adminPage = await adminCtx.newPage();
    await openStaffApiPage(adminPage, baseOrigin);
    const revokeResult = await adminPage.evaluate(async ({ email, password, targetEmail }) => {
      const getCookie = (name: string) => {
        const prefix = `${name}=`;
        const hit = document.cookie.split('; ').find((c) => c.startsWith(prefix));
        return hit ? decodeURIComponent(hit.slice(prefix.length)) : '';
      };
      await fetch('/sanctum/staff/csrf-cookie', { credentials: 'include' });
      const loginRes = await fetch('/api/staff/login', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json', 'Accept': 'application/json', 'X-XSRF-TOKEN': getCookie('XSRF-STAFF') },
        body: JSON.stringify({ email, password }),
      });
      if (!loginRes.ok) return { step: 'login', status: loginRes.status };

      const usersRes = await fetch('/api/admin/users', { credentials: 'include', headers: { Accept: 'application/json' } });
      const usersJson = await usersRes.json();
      const target = (usersJson.data?.users ?? []).find((u: { email: string }) => u.email === targetEmail);
      if (!target?.id) return { step: 'find', status: 404 };

      const resetRes = await fetch(`/api/admin/users/${target.id}/reset-password`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json', 'Accept': 'application/json', 'X-XSRF-TOKEN': getCookie('XSRF-STAFF') },
        body: JSON.stringify({ password: 'newPassword123', password_confirmation: 'newPassword123' }),
      });
      return { step: 'reset', status: resetRes.status };
    }, { email: admin.username, password: adminSeedPassword, targetEmail: manager.username });
    expect(revokeResult.status).toBe(200);

    // Online Manager sends a second probe after full revocation.
    const probeAfterRevoke = 'Probe-After-Full-Revoke-2026';
    const send2Status = await onlinePage.evaluate(async ({ convId, body }) => {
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
    }, { convId: conversationId, body: probeAfterRevoke });
    expect(send2Status).toBe(201);

    // Confirm broadcast delivery completed on Online Manager's own session, then verify Session B received ZERO frames with probeAfterRevoke!
    const historyConfirmed = await onlinePage.evaluate(async ({ convId, body }) => {
      const res = await fetch(`/api/staff/internal-conversations/${convId}`, {
        credentials: 'include',
        headers: { Accept: 'application/json' },
      });
      const json = await res.json();
      return (json.data?.messages ?? []).some((m: { body: string }) => m.body === body);
    }, { convId: conversationId, body: probeAfterRevoke });
    expect(historyConfirmed).toBe(true);

    const sessionBSawRevokedProbe = await sessionBPage.evaluate((needle) => document.body.innerText.includes(needle), probeAfterRevoke);
    expect(sessionBSawRevokedProbe).toBe(false);
    expect(sessionBFrames.some((payload) => payload.includes(probeAfterRevoke))).toBe(false);

    await adminCtx.close();
    await onlineCtx.close();
    await sessionBCtx.close();
  } finally {
    await peerBrowser.close();
  }
});

// #243 (17.3, Q52): a failed send is an operation error: the app's toast says why in Arabic, the
// page holds no error banner, and the typed message stays in the composer.
test('a failed internal message send shows the app toast and keeps the draft', { session: 'store-manager' }, async ({ app, browser, screen }) => {
  const sendRoute = /\/api\/staff\/internal-conversations\/\d+\/messages$/;
  await browser.route(sendRoute, async (route) => {
    if (route.request.method === 'POST') {
      await route.fulfill({ status: 503, json: { message: 'Messaging is unavailable right now.' } });
      return;
    }
    await route.continue();
  });

  await app.open('/store/messages');
  await expect(screen.getByRole('button', 'محادثة جديدة')).toBeVisible({ timeout: 15_000 });
  await screen.getByRole('button', 'محادثة جديدة').tap();
  await expect(screen.getByText('اختر مديراً نشطاً')).toBeVisible({ timeout: 10_000 });
  await screen.getByRole('dialog', 'اختر مديراً نشطاً').getByRole('button', /مدير متجر إلكتروني/).first().tap();
  await expect(screen.getByText('سجل خاص ثابت')).toBeVisible({ timeout: 10_000 });
  await screen.getByLabel('نص الرسالة').fill('A note that could not be sent');
  await screen.getByRole('button', 'إرسال').tap();

  const toast = screen.getByRole('region', 'الإشعارات').getByRole('alert').filter({ hasText: /تعذّر إرسال الرسالة|الخادم/ });
  await expect.soft(toast).toBeVisible({ timeout: 10_000 });
  await expect.soft(screen.getByRole('main').getByRole('alert').filter({ hasText: /تعذّر إرسال الرسالة|الخادم/ })).toHaveCount(0);
  await expect(screen.getByText('Messaging is unavailable right now.')).toHaveCount(0);
  await expect(screen.getByLabel('نص الرسالة')).toHaveValue('A note that could not be sent');
  await browser.unroute(sendRoute);
});
