import { test } from '@e2e-dev/web';
import { expect } from 'e2e';

// #162 B162-03 uses the hub's shared batch dialog.
test('a stores manager opens the selected warehouse product in the dark batch dialog', { session: 'admin' }, async ({ app, browser, screen }) => {
  await browser.setViewport({ width: 1440, height: 900 });
  await app.open('/');
  await browser.evaluate(() => {
    localStorage.setItem('damascene.auth.staff.language.v1', 'ar');
    localStorage.setItem('damascene.auth.staff.theme.v1', 'dark');
    return true;
  });
  await app.open('/products?tab=warehouse');
  const main = screen.getByRole('main');
  await main.getByLabel('بحث في أرصدة المنتجات').fill('DA-001');
  await main.getByRole('button', /^Mosaic Mirror DA-/).tap();
  await screen.getByRole('dialog').getByRole('button', 'إضافة كمية').tap();

  const batch = screen.getByRole('dialog', 'إضافة كمية لمنتج موجود');
  await expect(batch.getByRole('heading', 'Mosaic Mirror')).toBeVisible();
  await expect(batch.getByRole('button', 'إضافة واعتماد مباشرة')).toBeVisible();
});

// B162-09 (#86 at 24c50983): «نقل بضاعة» from a product's details opens the window with that product chosen.
test('a stores manager opens the transfer window for a product from its warehouse details', { session: 'admin' }, async ({ app, browser, screen }) => {
  await browser.setViewport({ width: 1440, height: 900 });
  await app.open('/products?tab=warehouse');
  const main = screen.getByRole('main');
  await main.getByLabel('بحث في أرصدة المنتجات').fill('Fulfillment Test Bowl');
  await main.getByRole('button', /^Fulfillment Test Bowl DA-/).tap();
  await screen.getByRole('dialog').getByRole('button', 'نقل بضاعة').tap();

  const dialog = screen.getByRole('dialog', 'نقل بضاعة');
  await expect(dialog.getByRole('region', 'أرصدة المنتج المختار')).toContainText('Fulfillment Test Bowl', { timeout: 15_000 });
  await expect(dialog.getByRole('button', /المنتج/)).toContainText('Fulfillment Test Bowl');
});
