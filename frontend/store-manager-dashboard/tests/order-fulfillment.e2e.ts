import { choosePreference, expectMobileDrawerClosed, openFromRail } from './support/staffShell.ts';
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
  await main.getByRole('button', 'عرض أرصدة المواقع').tap();
  const balances = screen.getByRole('dialog', 'أرصدة المواقع');
  await expect(balances.getByRole('columnheader')).toHaveCount(4);
  await expect(balances).toContainText('المتجر الإلكتروني');
  await balances.press('Escape');
  await expect(onlineNavigation.getByRole('link', 'طلبات الزبائن')).toBeVisible();
  await openFromRail(screen, 'طلبات الزبائن');
  const tabs = main.getByRole('navigation', 'طلبات الزبائن');
  await expect(tabs.getByRole('button', /الطلبات\s*\d+/)).toHaveAttribute('aria-pressed', 'true');
  await expect(main.getByRole('heading', 'طلبات الزبائن', { level: 1 })).toHaveCount(0);
  const ledger = main.getByRole('table');
  const row = ledger.getByRole('row').filter({ hasText: 'DA-E2E-70-001' });
  await expect(row.getByRole('button', 'فتح DA-E2E-70-001')).toBeVisible();
  await expect(row.getByRole('button', 'معالجة')).toHaveCount(0);
  await expect(row.getByText('$190')).toBeVisible();
  const [detail] = await Promise.all([
    browser.waitForResponse(/\/api\/online-manager\/orders\/\d+$/),
    row.getByText('Fulfillment Test Bowl').tap(),
  ]);
  expect(detail.status).toBe(200);
  const orderDetail = main.getByRole('article', 'تفاصيل الطلب DA-E2E-70-001');
  await expect(orderDetail.getByText('customer1@example.com')).toBeVisible();
  await expect(orderDetail.getByText('جديد')).toBeVisible();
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
    await branchPage.getByRole('navigation', { name: 'القائمة الرئيسية' }).getByRole('link', { name: 'طلبات التجهيز' }).click();
    await branchPage.getByRole('banner').hover();
    const branchMain = branchPage.getByRole('main');
    // The approved D desk drops its h1: the shell header names the page (4cb96681).
    await branchPage.waitForURL(/\/store\/fulfillment-tasks/, { timeout: 15_000 });
    await branchMain.getByRole('navigation', { name: 'قائمة الطلبات' }).waitFor({ timeout: 15_000 });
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
    await sourceTask.getByRole('button', { name: 'تأكيد التسليم للنقل' }).click();
    await sourceTask.getByText('بالطريق إلى الأونلاين').waitFor({ timeout: 10_000 });
    const branchAllocation = main.getByRole('region', 'Fulfillment Test Bowl من Damascene Art Downtown');
    await expect(branchAllocation.getByRole('status')).toHaveText('بالطريق إلى الأونلاين', { timeout: 10_000 });
    expect(await browser.evaluate(() => (window as unknown as { __noReload?: boolean }).__noReload === true)).toBe(true);

    // The online store receives it; the branch's open task card shows it received without a reload.
    await branchAllocation.getByRole('button', 'تأكيد الاستلام بعد العدّ').tap();
    await expect(branchAllocation.getByRole('status')).toHaveText('مستلم لدى الأونلاين', { timeout: 10_000 });
    // The D desk shows the state twice: the piece's status pill and its journey.
    await sourceTask.getByText('مستلم لدى الأونلاين').first().waitFor({ timeout: 10_000 });
    expect(await branchPage.evaluate(() => (window as unknown as { __noReload?: boolean }).__noReload === true)).toBe(true);
  } finally {
    await peerBrowser.close();
  }

  await expect(orderDetail.getByRole('region', 'بيانات الزبون والتوصيل').getByText('Rama Ali')).toBeVisible();
  await expect(orderDetail.getByText('$38.50')).toHaveCount(0);
  await expect(orderDetail.getByText('الإجمالي', { exact: false })).toContainText('$190');
  const tally = orderDetail.getByRole('status').filter({ hasText: 'المستلم بعد العدّ' });
  await expect(tally).toContainText('1 / 2');
  await expect(orderDetail.getByText('قيد التجهيز')).toBeVisible();
  await expect(orderDetail.getByText('الدفع عند الاستلام')).toBeVisible();
  await expect(orderDetail.getByText('بانتظار اكتمال التجميع')).toBeVisible();
  const ship = orderDetail.getByRole('button', 'تأكيد تسليم الطرد لشركة الشحن');
  await expect(ship).toBeDisabled();
  await expectRtlViewport(browser, 1440);
  await app.screenshot('online-order-fulfillment-desktop');

  // The customer sees the first receipt before the warehouse share arrives.
  const staffOrderUrl = await browser.url();
  const customer = credentials.user('customer');
  await app.open('/login');
  await main.getByLabel('البريد الإلكتروني').fill(customer.username);
  await main.getByLabel('كلمة المرور').fill(customer.password);
  await main.getByRole('button', 'تسجيل الدخول').tap();
  await expect(screen.getByRole('banner').getByRole('button', 'Rama قائمة الحساب')).toBeVisible();
  await app.open('/orders');
  const card = main.getByRole('listitem').filter({ hasText: 'DA-E2E-70-001' });
  const stages = main.getByRole('list', 'مراحل الطلب: قيد التجهيز');
  await expect(card.getByRole('list', 'مراحل الطلب: قيد التجهيز').getByRole('listitem').nth(1)).toHaveAttribute('aria-current', 'step');
  await card.getByRole('button', 'عرض الطلب DA-E2E-70-001').tap();
  await expect(main.getByRole('heading', 'الطلب DA-E2E-70-001')).toBeVisible();
  await expect(stages.getByRole('listitem').nth(1)).toHaveAttribute('aria-current', 'step');
  await screen.getByRole('banner').getByRole('button', 'Rama قائمة الحساب').tap();
  await screen.getByRole('banner').getByRole('radio', 'English').tap();
  await expect(main.getByRole('list', 'Order stages: Being prepared').getByRole('listitem').nth(1)).toHaveAttribute('aria-current', 'step');
  await expect(main.getByText('Cash on delivery')).toBeVisible();
  const customerOrderUrl = await browser.url();
  await expect(main.getByText(/Pay the (?:courier|shipping cost)/)).toHaveCount(0);

  await app.open(staffOrderUrl);
  await expect(orderDetail.getByText('قيد التجهيز')).toBeVisible();

  const warehouseAllocation = main.getByRole('region', 'Fulfillment Test Bowl من المستودع المركزي');
  await warehouseAllocation.getByRole('button', 'تأكيد الاستلام بعد العدّ').tap();
  await expect(warehouseAllocation.getByRole('status')).toHaveText('مستلم لدى الأونلاين', { timeout: 10_000 });
  await expect(tally).toContainText('2 / 2');
  await expect(orderDetail.getByText('الطلب جاهز للشحن')).toBeVisible();
  for (const english of [false, true]) {
    if (english) await choosePreference(screen, 'اللغة', 'English');
    const field = main.getByLabel(english ? 'Agreed shipping price in USD' : 'سعر الشحن المتفق عليه بالدولار');
    for (const dark of [false, true]) {
      await choosePreference(screen, english ? 'Appearance' : 'المظهر', english ? (dark ? 'Dark' : 'Light') : (dark ? 'داكن' : 'فاتح'));
      for (const width of [390, 1440]) {
        await browser.setViewport({ width, height: width === 390 ? 844 : 900 });
        await expect(field).toBeVisible();
        const appearance = await browser.evaluate(() => {
          const input = document.querySelector<HTMLInputElement>('input[name="agreed_shipping_price"]')!;
          const style = getComputedStyle(input);
          return {
            theme: input.closest('[data-appearance]')?.getAttribute('data-appearance'),
            border: style.borderTop,
            background: style.backgroundColor,
            height: style.height,
            font: style.fontSize,
            label: getComputedStyle(input.labels![0]).fontSize,
          };
        });
        expect.soft(appearance.theme).toBe(dark ? 'dark' : 'light');
        expect.soft(appearance.border).toMatch(/^1px solid /);
        expect.soft(appearance.background).not.toBe('rgba(0, 0, 0, 0)');
        expect.soft([appearance.height, appearance.font, appearance.label]).toEqual(['40px', '14px', '12px']);
        if ((!english && !dark && width === 1440) || (english && dark && width === 390)) {
          await field.scrollIntoView();
          await app.screenshot(english ? 'shipping-price-english-dark-mobile' : 'shipping-price-arabic-light-desktop');
        }
      }
    }
  }
  await choosePreference(screen, 'Language', 'العربية');
  await choosePreference(screen, 'المظهر', 'النظام');
  const price = orderDetail.getByLabel('سعر الشحن المتفق عليه بالدولار');
  await expect(price).toHaveAttribute('dir', 'ltr');
  await expect(ship).toBeDisabled();
  for (const invalid of ['0', '-1', '1.234', '1e2']) {
    await price.fill(invalid);
    await expect(ship).toBeDisabled();
  }
  await browser.keyboard.press('Tab');
  const error = orderDetail.getByRole('status').filter({ hasText: 'سعر الشحن' });
  await expect(error).toBeVisible();
  await expect(price).toHaveAttribute('aria-describedby', await error.getAttribute('id'));
  await expect(price).toHaveAttribute('aria-invalid', 'true');
  await expect(screen.getByRole('region', 'الإشعارات').getByRole('alert').filter({ hasText: 'سعر الشحن' })).toHaveCount(0);
  await price.fill('\u0661\u0662\u066B\u0665');
  await expect(error).toHaveCount(0);
  await expect(price).not.toHaveAttribute('aria-describedby');
  await expect(price).toHaveValue('12.5');
  await expect(ship).toBeEnabled();

  await browser.setViewport({ width: 390, height: 844 });
  await expectRtlViewport(browser, 390);
  await expectMobileDrawerClosed(screen);
  await price.scrollIntoView();
  await app.screenshot('online-order-fulfillment-mobile');
  await ship.tap();
  await expect(orderDetail.getByText('تم الشحن')).toBeVisible({ timeout: 10_000 });
  await expect(ship).toHaveCount(0);
  await main.getByRole('button', 'العودة إلى الجدول').tap();
  await row.getByRole('button', 'فتح DA-E2E-70-001').tap();
  await expect(orderDetail.getByText('تم الشحن')).toBeVisible();
  await expect(orderDetail.getByText('الإجمالي', { exact: false })).toContainText('$190');
  await expectRtlViewport(browser, 390);

  await app.open(customerOrderUrl);
  const delivery = main.getByRole('region', 'Delivery and payment');
  await expect(delivery.getByText('Pay the shipping cost separately to the courier on delivery')).toBeVisible();
  await expect(delivery.getByText('$12.50')).toHaveAttribute('dir', 'ltr');
  await expect(main.getByRole('region', 'Summary')).toContainText('$190.00');
  await expect(main.getByRole('region', 'Summary').getByText('$12.50')).toHaveCount(0);
  const dismissRating = screen.getByRole('complementary', 'Store rating for this order').getByRole('button', 'Not now').last();
  if (await dismissRating.isVisible()) await dismissRating.tap();
  await delivery.scrollIntoView();
  await app.screenshot('customer-courier-price-english');
  await browser.setViewport({ width: 1440, height: 900 });
  const header = screen.getByRole('banner');
  await header.getByRole('button', /Rama/).tap();
  await header.getByRole('radio', 'العربية').tap();
  await browser.keyboard.press('Escape');
  await browser.setViewport({ width: 390, height: 844 });
  const arabic = main.getByRole('region', 'التوصيل والدفع');
  await expect(arabic.getByText('تكلفة الشحن، تُدفع للمندوب عند الاستلام بشكل منفصل')).toBeVisible();
  await expect(arabic.getByText('$12.50')).toHaveAttribute('dir', 'ltr');
  await expect(main.getByRole('region', 'الملخص')).toContainText('$190.00');
  await expectRtlViewport(browser, 390);
  await arabic.scrollIntoView();
  await app.screenshot('customer-courier-price');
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
