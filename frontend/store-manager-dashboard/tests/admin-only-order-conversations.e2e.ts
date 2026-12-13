import { chromium } from 'playwright-core';
import { randomUUID } from 'node:crypto';
import { test } from '@e2e-dev/web';
import { credentials, expect } from 'e2e';

// #262: a customer's conversation about their custom order is the admin's alone. The online
// manager's support inbox leaves it out, even opened by its id, and keeps the customer's other
// conversation (#60). The server tests cover every endpoint, the channels and the notifications.
test('the online manager does not see a conversation about a custom order in the support inbox', async ({ app, browser, screen }) => {
  const online = credentials.user('online');
  const tag = randomUUID();
  const orderSubject = `Custom order talk ${tag}`;
  const otherSubject = `Delivery talk ${tag}`;

  await app.open('/staff/login');
  await expect(screen.getByRole('heading', 'دخول المدراء')).toBeVisible({ timeout: 15_000 });
  await screen.getByLabel('البريد الإلكتروني').fill(online.username);
  await screen.getByLabel('كلمة المرور').fill(online.password);
  await screen.getByRole('button', 'تسجيل الدخول').tap();
  await expect(browser).toHaveURL('/store/', { timeout: 15_000 });
  const baseOrigin = await browser.evaluate(() => window.location.origin);

  // The customer writes twice from the support page: once about their custom order, once not.
  const peerBrowser = await chromium.launch({ headless: true });
  let created = { status: 0, orderTalk: 0, otherTalk: 0, specialOrder: 0 };
  try {
    const customerPage = await (await peerBrowser.newContext()).newPage();
    await customerPage.goto(`${baseOrigin}/login`);
    created = await customerPage.evaluate(async ({ orderSubject, otherSubject }) => {
      const getCookie = (name: string) => {
        const hit = document.cookie.split('; ').find((c) => c.startsWith(`${name}=`));
        return hit ? decodeURIComponent(hit.slice(name.length + 1)) : '';
      };
      const send = (path: string, body?: unknown) => fetch(path, {
        method: body === undefined ? 'GET' : 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json', 'X-XSRF-TOKEN': getCookie('XSRF-CUSTOMER') },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      await fetch('/sanctum/customers/csrf-cookie', { credentials: 'include' });
      const login = await send('/api/customers/login', { email: 'customer1@example.com', password: 'password123' });
      if (!login.ok) return { status: login.status, orderTalk: 0, otherTalk: 0, specialOrder: 0 };

      const linkables = await (await send('/api/customers/support-conversations/linkables')).json();
      const specialOrder = Number(linkables?.data?.special_orders?.[0]?.id ?? 0);
      if (!specialOrder) return { status: 404, orderTalk: 0, otherTalk: 0, specialOrder: 0 };

      const orderRes = await send('/api/customers/support-conversations', {
        subject: orderSubject, body: 'Can the frame be walnut?', linked_type: 'special_order', linked_id: specialOrder,
      });
      const otherRes = await send('/api/customers/support-conversations', { subject: otherSubject, body: 'When does my parcel arrive?' });
      const status = orderRes.status === 201 && otherRes.status === 201 ? 201 : Math.max(orderRes.status, otherRes.status);
      return {
        status,
        orderTalk: Number((await orderRes.json())?.data?.conversation?.id ?? 0),
        otherTalk: Number((await otherRes.json())?.data?.conversation?.id ?? 0),
        specialOrder,
      };
    }, { orderSubject, otherSubject });
  } finally {
    await peerBrowser.close();
  }
  expect(created.status).toBe(201);
  expect(created.orderTalk).toBeGreaterThan(0);

  await screen.getByRole('navigation', 'القائمة الرئيسية').getByRole('button', /الرسائل/).tap();
  await screen.getByRole('tab', /دعم الزبائن/).tap();
  await expect(browser).toHaveURL(/\/store\/messages\?.*tab=support/, { timeout: 5_000 });
  await expect(screen.getByRole('button', new RegExp(otherSubject))).toBeVisible({ timeout: 15_000 });
  await expect(screen.getByRole('button', new RegExp(orderSubject))).toHaveCount(0);

  // Opened by its id, it stays out of reach: no thread, and the server answers 404.
  const threadResponse = browser.waitForResponse(new RegExp(`/api/staff/support-conversations/${created.orderTalk}$`));
  await app.open(`/store/messages?tab=support&conversationId=${created.orderTalk}`);
  expect((await threadResponse).status).toBe(404);
  await expect(screen.getByRole('button', new RegExp(otherSubject))).toBeVisible({ timeout: 15_000 });
  await expect(screen.getByText('Can the frame be walnut?')).toHaveCount(0);
  await expect(screen.getByText(`طلب مخصص #${created.specialOrder}`)).toHaveCount(0);
});
