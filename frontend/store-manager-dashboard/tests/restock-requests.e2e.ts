import { test } from '@e2e-dev/web';
import { credentials, expect } from 'e2e';

test('a branch manager submits a multi-item restock with an optional manager estimate', async ({ app, browser, screen }) => {
  const manager = credentials.user('manager');
  const main = screen.getByRole('main');
  await browser.setViewport({ width: 1440, height: 900 });
  await app.open('/staff/login');
  await main.getByLabel('البريد الإلكتروني').fill(manager.username);
  await main.getByLabel('كلمة المرور').fill(manager.password);
  await main.getByRole('button', 'تسجيل الدخول').tap();

  const navigation = screen.getByRole('navigation', 'القائمة الرئيسية');
  await navigation.getByRole('button', 'إدارة المنتجات').tap();
  await main.getByRole('tab', 'المخزون', { exact: true }).tap();
  await expect(main.getByRole('heading', 'إدارة المخزون', { level: 1 })).toBeVisible({ timeout: 10_000 });
  await main.getByLabel('البحث في المخزون').fill('Mosaic Mirror');
  const mirror = main.getByRole('article').filter({ hasText: 'Mosaic Mirror' });
  await mirror.getByRole('checkbox', 'طلب تعبئة Mosaic Mirror').tap();
  await main.getByLabel('البحث في المخزون').fill('Copper Tray');
  const tray = main.getByRole('article').filter({ hasText: 'Copper Tray' });
  await tray.getByRole('checkbox', 'طلب تعبئة Copper Tray').tap();
  await main.getByRole('button', 'مراجعة الأصناف المحددة (2)').tap();

  const dialog = screen.getByRole('dialog', 'طلب تعبئة متعدد الأصناف');
  await expect(dialog.getByLabel('الكمية المطلوبة لـ Mosaic Mirror')).toBeVisible();
  await expect.poll(() => browser.evaluate(() => {
    const products = Array.from(document.querySelectorAll('[role="dialog"] article'));
    return products.length === 2 && products.every((product) => {
      const image = product.querySelector('img');
      return product.querySelector('[role="img"]') !== null || Boolean(image?.complete && image.naturalWidth > 0);
    });
  })).toBe(true);
  await dialog.getByLabel('الكمية المطلوبة لـ Mosaic Mirror').fill('3');
  await dialog.getByLabel('الكمية المطلوبة لـ Copper Tray').fill('0');
  await dialog.getByRole('button', 'إرسال طلب التعبئة').tap();
  await expect(dialog.getByRole('alert')).toContainText('أكبر من صفر');
  await dialog.getByLabel('الكمية المطلوبة لـ Copper Tray').fill('');
  await expect(dialog.getByRole('alert')).toHaveCount(0);
  await browser.setViewport({ width: 390, height: 844 });
  await app.screenshot('restock-request-mobile');
  await browser.setViewport({ width: 1440, height: 900 });
  await dialog.getByRole('button', 'إرسال طلب التعبئة').tap();

  await main.getByRole('tab', 'طلباتي', { exact: true }).tap();
  const request = main.getByRole('article').filter({ hasText: 'Mosaic Mirror' }).filter({ hasText: 'Copper Tray' });
  await expect(request).toContainText('طلب تعبئة');
  await expect(request).toContainText('3');
  await expect(request).toContainText('تقدير المدير');
  await expect(request).toContainText('الرصيد الحالي:');
  await expect(request.getByRole('button')).toHaveCount(0);
  await browser.setViewport({ width: 390, height: 844 });
  const historyViewport = await browser.evaluate(() => ({ width: document.documentElement.clientWidth, scrollWidth: document.documentElement.scrollWidth }));
  expect(historyViewport.scrollWidth).toBeLessThanOrEqual(historyViewport.width);
  await app.screenshot('restock-request-history-mobile');
});

test('an Online Manager submits a restock request in English dark mode and cannot review it', async ({ app, browser, screen }) => {
  const online = credentials.user('online');
  const main = screen.getByRole('main');
  await app.open('/staff/login');
  await screen.getByLabel('اللغة').selectOption({ value: 'en' });
  await screen.getByLabel('Appearance').selectOption({ value: 'dark' });
  await main.getByLabel('Email address').fill(online.username);
  await main.getByLabel('Password').fill(online.password);
  await main.getByRole('button', 'Sign in').tap();

  const navigation = screen.getByRole('navigation', 'Main navigation');
  await navigation.getByRole('button', 'Products').tap();
  await main.getByRole('tab', 'Inventory', { exact: true }).tap();
  await expect(main.getByRole('heading', 'Inventory', { level: 1 })).toBeVisible({ timeout: 10_000 });
  await main.getByLabel('Search inventory').fill('Mosaic Mirror');
  const mirror = main.getByRole('article').filter({ hasText: 'Mosaic Mirror' });
  await mirror.getByRole('checkbox', 'Request restock for Mosaic Mirror').tap();
  await main.getByRole('button', 'Review selected items (1)').tap();
  const dialog = screen.getByRole('dialog', 'Multi-item restock request');
  await expect(dialog).toContainText('Leave quantity blank for the manager to estimate');
  await dialog.getByRole('button', 'Submit restock request').tap();

  await main.getByRole('tab', 'My Requests', { exact: true }).tap();
  const request = main.getByRole('article').filter({ hasText: 'Mosaic Mirror' }).filter({ hasText: 'Manager estimate' });
  const requestNumber = await request.getByRole('heading').first().textContent();
  await expect(request).toContainText('Restock');
  await expect(request).toContainText('Manager estimate');
  await expect(request.getByRole('button')).toHaveCount(0);
  await main.getByRole('tab', 'Review Requests', { exact: true }).tap();
  await expect(main.getByRole('heading', 'Review Requests', { level: 1 })).toBeVisible({ timeout: 10_000 });
  await expect(main.getByRole('article').filter({ hasText: requestNumber })).toHaveCount(0);
  await expect.poll(() => browser.evaluate(() => document.body.dataset.authTheme)).toBe('dark');
});
