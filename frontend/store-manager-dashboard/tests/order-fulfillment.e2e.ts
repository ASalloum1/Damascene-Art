import { chromium } from 'playwright-core';
import { test } from '@e2e-dev/web';
import { credentials, expect } from 'e2e';
import { signInStaff } from './support/staffSignIn';

async function expectRtlViewport(browser, width) {
  const viewport = await browser.evaluate(() => ({
    direction: document.documentElement.dir,
    width: window.innerWidth,
  }));
  expect(viewport.direction).toBe('rtl');
  expect(viewport.width).toBe(width);
  await expect.poll(() => browser.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
}

function finalNumber(text) {
  const normalized = text.replace(/[٠-٩]/g, (digit) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(digit)));
  const matches = normalized.match(/\d+/g) ?? [];
  return Number(matches[matches.length - 1] ?? 0);
}

// #243 (16.19): each manager keeps their page open while the other acts, and sees the change
// arrive over Reverb without reloading. The branch manager works in a second browser.
test('branch and online managers move split stock through one customer order', async ({ app, browser, screen }) => {
  const branchManager = credentials.user('manager');
  const onlineManager = credentials.user('online');
  const main = screen.getByRole('main');

  await browser.setViewport({ width: 1440, height: 900 });
  await signInStaff({ app, browser, screen }, onlineManager);
  const onlineNavigation = screen.getByRole('navigation', 'القائمة الرئيسية');
  await app.open('/store/?page=online-transfers');
  await expect(main.getByRole('heading', 'تحويلات البضاعة', { level: 2 })).toBeVisible();
  await expect(main.getByRole('region', 'الأرصدة حسب الصلاحية')).toBeVisible();
  await expect(onlineNavigation.getByRole('button', 'طلبات الزبائن')).toBeVisible();
  await onlineNavigation.getByRole('button', 'طلبات الزبائن').tap();
  await expect(main.getByRole('heading', 'طلبات الأونلاين', { level: 1 })).toBeVisible();
  const orderDetail = main.getByRole('article', 'تفاصيل الطلب DA-E2E-70-001');
  await expect(orderDetail.getByText('customer1@example.com')).toBeVisible();
  await browser.evaluate(() => { (window as unknown as { __noReload?: boolean }).__noReload = true; });
  expect(await waitForChannel(browser, 'private-fulfillment-status.')).toBe(true);

  const origin = await browser.evaluate(() => window.location.origin);
  const peerBrowser = await chromium.launch({ headless: true });
  try {
    const branchPage = await (await peerBrowser.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
    await branchPage.goto(`${origin}/staff/login`);
    await branchPage.getByLabel('البريد الإلكتروني').fill(branchManager.username);
    await branchPage.getByLabel('كلمة المرور').fill(process.env.E2E_USER_MANAGER_PASSWORD || 'password123');
    await branchPage.getByRole('button', { name: 'تسجيل الدخول' }).click();
    await branchPage.waitForURL(/\/store\/$/, { timeout: 15_000 });
    await branchPage.getByRole('navigation', { name: 'القائمة الرئيسية' }).getByRole('button', { name: 'طلبات التجهيز' }).click();
    const branchMain = branchPage.getByRole('main');
    await branchMain.getByRole('heading', { name: 'تجهيز طلبات الأونلاين', level: 1 }).waitFor({ timeout: 15_000 });
    const sourceTask = branchMain.getByRole('article').filter({ hasText: 'DA-E2E-70-001' });
    await sourceTask.getByText('Fulfillment Test Bowl').waitFor();
    expect(await sourceTask.textContent()).toContain('Damascene Art Downtown');
    expect(await branchMain.getByText('customer1@example.com').count()).toBe(0);
    expect(await branchMain.getByText('المستودع المركزي').count()).toBe(0);
    expect(await branchPage.evaluate(() => document.documentElement.dir)).toBe('rtl');
    expect(await branchPage.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await branchPage.evaluate(() => { (window as unknown as { __noReload?: boolean }).__noReload = true; });
    expect(await branchPage.evaluate(waitForChannelInPage, 'private-fulfillment-status.')).toBe(true);

    // The branch hands off; the online order page shows it on the way without a reload.
    await sourceTask.getByRole('button', { name: 'تسجيل التسليم إلى الأونلاين' }).click();
    await sourceTask.getByText('بالطريق إلى الأونلاين').waitFor({ timeout: 10_000 });
    const branchAllocation = main.getByRole('region', 'Fulfillment Test Bowl من Damascene Art Downtown');
    await expect(branchAllocation.getByText('بالطريق إلى الأونلاين')).toBeVisible({ timeout: 10_000 });
    expect(await browser.evaluate(() => (window as unknown as { __noReload?: boolean }).__noReload === true)).toBe(true);

    // The online store receives it; the branch's open task card shows it received without a reload.
    await branchAllocation.getByRole('button', 'تأكيد استلام الكمية').tap();
    await expect(branchAllocation.getByText('مستلم لدى الأونلاين')).toBeVisible({ timeout: 10_000 });
    await sourceTask.getByText('مستلم لدى الأونلاين').waitFor({ timeout: 10_000 });
    expect(await branchPage.evaluate(() => (window as unknown as { __noReload?: boolean }).__noReload === true)).toBe(true);
  } finally {
    await peerBrowser.close();
  }

  await expect(orderDetail.getByRole('region', 'بيانات العميل والتوصيل').getByText('Rama Ali')).toBeVisible();
  await expect(orderDetail.getByText('٣٨.٥ $')).toBeVisible();
  await expect(orderDetail.getByRole('region', 'حالة التجميع')).toContainText('بانتظار استكمال: Fulfillment Test Bowl');
  const assemblyBannerStyle = await browser.evaluate(() => {
    const banner = document.querySelector('section[aria-label="حالة التجميع"]');
    if (!banner) return null;
    const heading = banner.querySelector('h3');
    const body = banner.querySelector('p');
    const icon = banner.querySelector('svg');
    return {
      background: getComputedStyle(banner).backgroundColor,
      headingColor: heading ? getComputedStyle(heading).color : '',
      bodyColor: body ? getComputedStyle(body).color : '',
      iconColor: icon ? getComputedStyle(icon).color : '',
    };
  });
  expect(assemblyBannerStyle).toEqual({
    background: 'rgb(26, 31, 58)',
    headingColor: 'rgb(255, 248, 240)',
    bodyColor: 'rgb(237, 227, 212)',
    iconColor: 'rgb(232, 213, 163)',
  });
  await expectRtlViewport(browser, 1440);
  await browser.evaluate(() => document.querySelector('section[aria-label="حالة التجميع"]')?.scrollIntoView({ block: 'center' }));
  await app.screenshot('online-order-fulfillment-desktop');

  const warehouseAllocation = main.getByRole('region', 'Fulfillment Test Bowl من المستودع المركزي');
  await warehouseAllocation.getByRole('button', 'تأكيد استلام الكمية').tap();
  await expect(warehouseAllocation.getByText('مستلم لدى الأونلاين')).toBeVisible({ timeout: 10_000 });
  await expect(orderDetail.getByRole('region', 'حالة التجميع')).toContainText('اكتمل الاستلام');
  await expect(main.getByRole('button', 'شحن الطلب في طرد واحد')).toBeEnabled();

  await browser.setViewport({ width: 390, height: 844 });
  await expectRtlViewport(browser, 390);
  await expect.poll(() => browser.evaluate(() => document.querySelector('aside[aria-label="القائمة الجانبية"]')?.getBoundingClientRect().right)).toBeLessThanOrEqual(0);
  await browser.evaluate(() => document.querySelector('section[aria-label="حالة التجميع"]')?.scrollIntoView({ block: 'center' }));
  await app.screenshot('online-order-fulfillment-mobile');
  await main.getByRole('button', 'شحن الطلب في طرد واحد').tap();
  await expect(main.getByText('تم شحن الطلب في طرد واحد', { exact: false })).toBeVisible({ timeout: 10_000 });
  await expect(main.getByText('٣٨.٥ $')).toBeVisible();
  await expectRtlViewport(browser, 390);
});

/** Waits in the page until it has joined a private channel whose name starts with `prefix`. */
async function waitForChannelInPage(channelPrefix: string) {
  type PusherChannel = { name: string; subscribed: boolean };
  const start = Date.now();
  while (Date.now() - start < 10_000) {
    const pusher = (window as unknown as { Pusher?: { instances?: Array<{ allChannels(): PusherChannel[] }> } }).Pusher;
    if ((pusher?.instances ?? []).some((client) => client.allChannels()
      .some((channel) => channel.name.startsWith(channelPrefix) && channel.subscribed))) return true;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  return false;
}

async function waitForChannel(browser, prefix: string) {
  return browser.evaluate(waitForChannelInPage, prefix);
}

// #243: the live reload focuses a linked record once per link, so a link to an order that is not
// the first in the list must still focus its allocation once that order is selected.
test('a link to an allocation on a later order focuses that allocation', { session: 'online-manager' }, async ({ app, browser, screen }) => {
  await browser.setViewport({ width: 1440, height: 900 });
  await app.open('/store/');
  await expect(screen.getByRole('navigation', 'القائمة الرئيسية')).toBeVisible({ timeout: 15_000 });
  const { orders } = await browser.evaluate(async () => (await (await fetch('/api/online-manager/orders', { headers: { Accept: 'application/json' } })).json()).data);
  const order = orders.find((item: { order_number: string }) => item.order_number === 'DA-E2E-70-001');
  const allocationId = order.items[0].allocations[0].id;
  // A copy of the order, with its own ids, listed first.
  type Allocation = { id: number };
  type Item = { allocations: Allocation[] };
  const decoy = {
    ...order,
    id: order.id + 100_000,
    order_number: 'DA-E2E-70-900',
    items: order.items.map((item: Item) => ({ ...item, allocations: item.allocations.map((allocation) => ({ ...allocation, id: allocation.id + 100_000 })) })),
  };
  await browser.route('**/api/online-manager/orders', async (route) => {
    if (route.request.method !== 'GET') {
      await route.continue();
      return;
    }
    await route.fulfill({ status: 200, json: { message: 'Orders', data: { orders: [decoy, order] } } });
  });

  await app.open(`/store/orders?tab=orders&order=${order.id}&allocation=${allocationId}`);
  await expect(screen.getByRole('main').getByRole('article', 'تفاصيل الطلب DA-E2E-70-001')).toBeVisible({ timeout: 15_000 });
  await expect.poll(() => browser.evaluate(() => document.activeElement?.id ?? ''), { timeout: 10_000 }).toBe(`dashboard-allocation-${allocationId}`);
});
