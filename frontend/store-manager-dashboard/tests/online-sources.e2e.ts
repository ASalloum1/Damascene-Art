import { test } from '@e2e-dev/web';
import { credentials, expect } from 'e2e';

async function expectRtlViewport(browser, width) {
  const viewport = await browser.evaluate(() => ({
    direction: document.documentElement.dir,
    width: window.innerWidth,
    documentWidth: document.documentElement.scrollWidth,
  }));

  expect(viewport.direction).toBe('rtl');
  expect(viewport.width).toBe(width);
  expect(viewport.documentWidth).toBeLessThanOrEqual(width);
}

test('an online manager controls global and per-product sales sources', async ({ app, browser, screen }) => {
  const manager = credentials.user('online');
  const main = screen.getByRole('main');

  await browser.setViewport({ width: 1440, height: 900 });
  await app.open('/');
  await screen.getByRole('banner').getByRole('button', 'الدخول').tap();
  await main.getByLabel('البريد الإلكتروني').fill(manager.username);
  await main.getByLabel('كلمة المرور').fill(manager.password);
  await main.getByRole('button', 'تسجيل الدخول').tap();

  const navigation = screen.getByRole('navigation', 'القائمة الرئيسية');
  await expect(navigation.getByRole('button', 'مصادر البيع للأونلاين')).toBeVisible({ timeout: 15_000 });
  await expect(navigation.getByRole('button', 'طلبات الأونلاين')).toBeVisible();
  await expect(navigation.getByRole('button', 'إدارة الطلبات')).toHaveCount(0);
  await navigation.getByRole('button', 'مصادر البيع للأونلاين').tap();
  await expect(main.getByRole('heading', 'مصادر البيع للأونلاين', { level: 1 })).toBeVisible();
  await expectRtlViewport(browser, 1440);

  const warehouseMoveDown = main.getByRole('button', 'خفض المستودع المركزي في ترتيب المصادر');
  await expect(warehouseMoveDown).toBeEnabled();
  await warehouseMoveDown.tap();
  await warehouseMoveDown.tap();
  await expect(warehouseMoveDown).toBeDisabled();

  const productRow = main.getByRole('row').filter({ hasText: 'Mosaic Mirror' });
  await expect(productRow).toContainText('٨');
  const branchToggle = main.getByLabel('إتاحة Damascene Art Downtown للأونلاين');
  const productToggle = productRow.getByLabel('إظهار Mosaic Mirror من Damascene Art Downtown');

  await branchToggle.uncheck();
  await expect(productRow).toContainText('٥');
  await expect(productToggle).toBeChecked();

  await branchToggle.check();
  await expect(productRow).toContainText('٨');
  await productToggle.uncheck();
  await expect(productRow).toContainText('٥');

  await navigation.getByRole('button', 'الملف الشخصي').tap();
  await expect(main.getByRole('heading', 'الملف الشخصي', { level: 2 })).toBeVisible();
  await expect(main.getByText('مدير أونلاين')).toBeVisible();

  await browser.setViewport({ width: 390, height: 844 });
  await expect(main.getByText('مدير أونلاين')).toBeVisible();
  await expectRtlViewport(browser, 390);

  await screen.getByRole('button', 'فتح القائمة').tap();
  await screen.getByRole('navigation', 'القائمة الرئيسية')
    .getByRole('button', 'مصادر البيع للأونلاين').tap();
  await expect(main.getByRole('heading', 'مصادر البيع للأونلاين', { level: 1 })).toBeVisible();
  await expect(warehouseMoveDown).toBeDisabled();
  await expect(productRow).toContainText('٥');
  await expectRtlViewport(browser, 390);
});
