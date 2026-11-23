import { test } from '@e2e-dev/web';
import { credentials, expect } from 'e2e';

async function expectRtlViewport(browser, width) {
  const viewport = await browser.evaluate(() => ({
    direction: document.documentElement.dir,
    width: window.innerWidth,
  }));
  expect(viewport.direction).toBe('rtl');
  expect(viewport.width).toBe(width);
  await expect.poll(() => browser.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
}

async function signIn(app, screen, account) {
  await app.open('/');
  await screen.getByRole('banner').getByRole('button', 'الدخول').tap();
  const main = screen.getByRole('main');
  await main.getByLabel('البريد الإلكتروني').fill(account.username);
  await main.getByLabel('كلمة المرور').fill(account.password);
  await main.getByRole('button', 'تسجيل الدخول').tap();
  await expect(screen.getByRole('navigation', 'القائمة الرئيسية')).toBeVisible({ timeout: 15_000 });
}

test('branch and online managers move split stock through one customer order', async ({ app, browser, screen }) => {
  const branchManager = credentials.user('manager');
  const onlineManager = credentials.user('online');
  const main = screen.getByRole('main');

  await browser.setViewport({ width: 1440, height: 900 });
  await signIn(app, screen, branchManager);
  const branchNavigation = screen.getByRole('navigation', 'القائمة الرئيسية');
  await branchNavigation.getByRole('button', 'تجهيز طلبات الأونلاين').tap();
  await expect(main.getByRole('heading', 'تجهيز طلبات الأونلاين', { level: 1 })).toBeVisible();

  const sourceTask = main.getByRole('article').filter({ hasText: 'DA-E2E-70-001' });
  await expect(sourceTask).toContainText('Fulfillment Test Bowl');
  await expect(sourceTask).toContainText('Damascene Art Downtown');
  await expect(main.getByText('customer1@example.com')).toHaveCount(0);
  await expect(main.getByText('المستودع المركزي')).toHaveCount(0);
  await expectRtlViewport(browser, 1440);
  await sourceTask.getByRole('button', 'تسجيل التسليم إلى الأونلاين').tap();
  await expect(sourceTask.getByText('بالطريق إلى الأونلاين')).toBeVisible({ timeout: 10_000 });

  await browser.evaluate(() => {
    localStorage.removeItem('token');
    localStorage.removeItem('user');
  });
  await signIn(app, screen, onlineManager);
  const onlineNavigation = screen.getByRole('navigation', 'القائمة الرئيسية');
  await expect(onlineNavigation.getByRole('button', 'طلبات الأونلاين')).toBeVisible();
  await onlineNavigation.getByRole('button', 'طلبات الأونلاين').tap();
  await expect(main.getByRole('heading', 'طلبات الأونلاين', { level: 1 })).toBeVisible();
  const orderDetail = main.getByRole('article', 'تفاصيل الطلب DA-E2E-70-001');
  await expect(orderDetail.getByText('customer1@example.com')).toBeVisible();
  await expect(orderDetail.getByRole('region', 'بيانات العميل والتوصيل').getByText('Rama Ali')).toBeVisible();
  await expect(orderDetail.getByText('٣٨.٥ $')).toBeVisible();
  await expect(orderDetail.getByRole('region', 'حالة التجميع')).toContainText('بانتظار استكمال: Fulfillment Test Bowl');
  await expectRtlViewport(browser, 1440);
  await browser.evaluate(() => document.querySelector('section[aria-label="حالة التجميع"]')?.scrollIntoView({ block: 'center' }));
  await app.screenshot('online-order-fulfillment-desktop');

  const branchAllocation = main.getByRole('region', 'Fulfillment Test Bowl من Damascene Art Downtown');
  const warehouseAllocation = main.getByRole('region', 'Fulfillment Test Bowl من المستودع المركزي');
  await expect(branchAllocation.getByText('بالطريق إلى الأونلاين')).toBeVisible();
  await branchAllocation.getByRole('button', 'تأكيد استلام الكمية').tap();
  await expect(branchAllocation.getByText('مستلم لدى الأونلاين')).toBeVisible({ timeout: 10_000 });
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
