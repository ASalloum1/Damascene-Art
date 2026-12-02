import { chromium } from 'playwright-core';
import { test } from '@e2e-dev/web';
import { credentials, expect } from 'e2e';

test('online manager claims shared support thread reflected to admin, while branch manager is denied support and sees only internal and fulfillment tabs', async ({ app, browser, screen }) => {
  const online = credentials.user('online');
  const manager = credentials.user('manager');
  const admin = credentials.user('admin');
  const demoSeedPassword = process.env.E2E_USER_ONLINE_PASSWORD || 'password123';
  const adminSeedPassword = process.env.E2E_USER_ADMIN_PASSWORD || 'password123';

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
    const created = await customerPage.evaluate(async () => {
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
          subject: 'Shared Inbox Claim Test 2026',
          message: 'Need confirmation on mother-of-pearl inlay care.',
        }),
      });
      const data = await contactRes.json();
      return { status: contactRes.status, id: Number(data?.data?.conversation?.id ?? 0) };
    });
    expect(created.status).toBe(201);
    conversationId = created.id;
    expect(conversationId).toBeGreaterThan(0);
    await customerCtx.close();

    // 3. Online Manager opens Messages -> Customer support tab -> sees thread -> claims & replies!
    await screen.getByRole('navigation', 'القائمة الرئيسية').getByRole('button', /الرسائل/).tap();
    await expect(screen.getByRole('tab', /المحادثات الداخلية/)).toBeVisible({ timeout: 15_000 });
    await expect(screen.getByRole('tab', /دعم الزبائن/)).toBeVisible();
    await screen.getByRole('tab', /دعم الزبائن/).tap();

    await screen.getByRole('button', /Shared Inbox Claim Test 2026/).tap();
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
    await adminPage.goto(`${baseOrigin}/staff/login`);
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

    await branchPage.getByRole('navigation', { name: 'القائمة الرئيسية' }).getByRole('button', { name: 'الرسائل' }).click();
    await branchPage.getByRole('tab', { name: /المحادثات الداخلية/ }).waitFor({ state: 'visible', timeout: 15_000 });
    expect(await branchPage.getByRole('tab', { name: /دعم الزبائن/ }).count()).toBe(0);
    await branchPage.getByRole('button', { name: 'رسائل مهام التجهيز' }).click();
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
  } finally {
    await peerBrowser.close();
  }

  // 6. Verify Online Manager EN + Dark + 390x844 mobile viewport.
  await screen.getByLabel('اللغة').selectOption({ value: 'en' });
  await screen.getByLabel('Appearance').selectOption({ value: 'dark' });
  await expect(screen.getByRole('tab', /Customer support/)).toBeVisible({ timeout: 5_000 });
  await browser.setViewport({ width: 390, height: 844 });
  await expect(screen.getByRole('button', 'Back to support list')).toBeVisible({ timeout: 5_000 });
});
