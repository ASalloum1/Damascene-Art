import { test } from '@e2e-dev/web';
import { expect } from 'e2e';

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

test('an online manager controls global and per-product sales sources', { session: 'online-manager' }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');

  await browser.setViewport({ width: 1440, height: 900 });
  await app.open('/store/');

  const navigation = screen.getByRole('navigation', 'القائمة الرئيسية');
  await expect(navigation.getByRole('button', 'إدارة المنتجات')).toBeVisible({ timeout: 15_000 });
  await expect(navigation.getByRole('button', 'طلبات الزبائن')).toBeVisible();
  await expect(navigation.getByRole('button', 'بيع حضوري')).toHaveCount(0);
  await navigation.getByRole('button', 'إدارة المنتجات').tap();
  // The approved products tab (#86) holds the sales sources: store switches, their order and per-product switches.
  const storeSection = main.getByRole('region', 'ظهور منتجات المتاجر أونلاين');
  await expect(storeSection.getByRole('heading', 'ظهور منتجات المتاجر أونلاين', { level: 2 })).toBeVisible({ timeout: 10_000 });
  await expectRtlViewport(browser, 1440);

  const warehouseMoveDown = storeSection.getByRole('button', 'خفض منحة المستودع في ترتيب المصادر');
  await expect(warehouseMoveDown).toBeEnabled();
  await warehouseMoveDown.tap();
  await warehouseMoveDown.tap();
  await expect(warehouseMoveDown).toBeDisabled();

  // The approved catalog pages ten rows at a time (#86); search narrows it to the product under test.
  const search = main.getByLabel('بحث عن منتج أو رمز QR...');
  await search.fill('Fulfillment Test Bowl');
  await expect(main.getByRole('row').filter({ hasText: 'Fulfillment Test Bowl' })).toContainText('منحة المستودع 0');
  await search.fill('Mosaic Mirror');
  const productRow = main.getByRole('row').filter({ hasText: 'Mosaic Mirror' });
  await expect(productRow).toContainText('8 قطعة');
  // The warehouse chip is the offered grant, never the warehouse's stock (ADR 0006).
  await expect(productRow).toContainText('منحة المستودع 2');
  const branchToggle = storeSection.getByRole('switch', 'ظهور كل منتجات Damascene Art Downtown أونلاين');
  const productSource = () => screen.getByRole('dialog', 'Mosaic Mirror').getByRole('switch', 'ظهور Mosaic Mirror من Damascene Art Downtown أونلاين');
  const openDetails = () => productRow.getByRole('button', /^Mosaic Mirror/).tap();
  const closeDetails = () => screen.getByRole('dialog', 'Mosaic Mirror').getByRole('button', 'إغلاق').tap();

  await branchToggle.tap();
  await expect(branchToggle).toHaveAttribute('aria-checked', 'false');
  await expect(productRow).toContainText('5 قطعة');
  // Hiding the store keeps the product's own choice: its switch is disabled, not cleared.
  await openDetails();
  await expect(productSource()).toBeDisabled();
  await closeDetails();

  await branchToggle.tap();
  await expect(productRow).toContainText('8 قطعة');
  await openDetails();
  await expect(productSource()).toHaveAttribute('aria-checked', 'true');
  await productSource().tap();
  await expect(productSource()).toHaveAttribute('aria-checked', 'false');
  await closeDetails();
  await expect(productRow).toContainText('5 قطعة');

  // The product-wide online switch (#86 «إخفاء/إظهار المنتج»).
  const productOnline = productRow.getByRole('switch', 'ظهور Mosaic Mirror أونلاين');
  await productOnline.tap();
  await expect(productOnline).toHaveAttribute('aria-checked', 'false');
  await productOnline.tap();
  await expect(productOnline).toHaveAttribute('aria-checked', 'true');

  // The Online Manager edits the card directly (#59 comment 7133833478), with no review request.
  await productRow.getByRole('button', 'خيارات').tap();
  await productRow.getByRole('menuitem', 'تعديل البطاقة').tap();
  const edit = screen.getByRole('dialog', 'تعديل بطاقة الصنف');
  await edit.getByLabel('المادة والمواصفات').fill('مرآة فسيفساء بإطار خشبي');
  await edit.getByRole('button', 'حفظ التغييرات').tap();
  await expect(edit).toHaveCount(0, { timeout: 10_000 });
  await openDetails();
  await expect(screen.getByRole('dialog', 'Mosaic Mirror')).toContainText('مرآة فسيفساء بإطار خشبي');
  await closeDetails();

  await screen.getByRole('button', 'قائمة الحساب').tap();
  await screen.getByRole('menuitem', 'الملف الشخصي').tap();
  await expect(main.getByRole('heading', 'Online Manager', { level: 2 })).toBeVisible();
  await expect(main.getByText('مدير الأونلاين', { exact: true })).toBeVisible();

  await browser.setViewport({ width: 390, height: 844 });
  await expect(main.getByText('مدير الأونلاين', { exact: true })).toBeVisible();
  await expectRtlViewport(browser, 390);

  await screen.getByRole('button', 'فتح القائمة').tap();
  await screen.getByRole('navigation', 'القائمة الرئيسية')
    .getByRole('button', 'إدارة المنتجات').tap();
  await expect(storeSection).toBeVisible();
  await expect(warehouseMoveDown).toBeDisabled();
  await search.fill('Mosaic Mirror');
  await expect(productRow).toContainText('5 قطعة');
  await expectRtlViewport(browser, 390);
});
