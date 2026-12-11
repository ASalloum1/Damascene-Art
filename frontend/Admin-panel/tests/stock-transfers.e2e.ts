import { test } from '@e2e-dev/web';
import { expect } from 'e2e';

test('an admin sends warehouse stock and sees it held outside available stock', { session: 'admin' }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');

  await browser.setViewport({ width: 1440, height: 900 });
  await app.open('/');
  await expect(main.getByRole('heading', /الرئيسية/, { level: 1 })).toBeVisible({ timeout: 15_000 });

  const navigation = screen.getByRole('navigation');
  await navigation.getByRole('button', 'إدارة المنتجات').tap();
  await screen.getByRole('tab', 'التحويلات').tap();
  await expect(main.getByRole('heading', 'تحويلات البضاعة', { level: 2 })).toBeVisible();

  await main.getByRole('button', 'نقل بضاعة').tap();
  const dialog = screen.getByRole('dialog', 'نقل بضاعة');
  // The approved window (#130): product search with photos, from/to, quantity and every location's balance.
  // #162: the list shows and searches the DA- product code, as the approved window does.
  await dialog.getByLabel('ابحث عن الصنف بالاسم أو الرقم').fill('DA-001');
  await expect(dialog.getByRole('option', /Mosaic Mirror/)).toContainText('DA-001');
  await dialog.getByRole('option', /Mosaic Mirror/).tap();
  await expect(dialog).toContainText('DA-001');
  await dialog.getByLabel('من موقع').selectOption({ label: 'المستودع المركزي' });
  await dialog.getByLabel('إلى موقع').selectOption({ label: 'Damascene Art Downtown' });
  await dialog.getByLabel('الكمية').fill('1');
  await expect(dialog.getByText(/المتاح من المستودع المركزي: 7 قطعة/)).toBeVisible();
  await expect(dialog.getByRole('region', 'أرصدة الصنف المختار')).toContainText('Damascene Art Downtown');
  await dialog.getByRole('button', 'إنشاء تحويل').tap();
  await expect(screen.getByRole('dialog')).toHaveCount(0);

  // Another journey in this database may send between the same two places, so take the newest transfer.
  const reference = await browser.evaluate(async () => (await (await fetch('/api/admin/transfers', { credentials: 'include', headers: { Accept: 'application/json' } })).json())
    .data.transfers.reduce((latest, item) => (item.id > latest.id ? item : latest)).reference);
  const transfer = main.getByRole('article', `التحويل ${reference}`);
  await expect(transfer).toContainText('من المستودع المركزي');
  await expect(transfer.getByLabel('مسار Mosaic Mirror')).toContainText('Damascene Art Downtown');
  await expect(transfer).toContainText('بانتظار تأكيد المرسل');
  await transfer.getByRole('button', 'تأكيد إرسال 1 قطعة').tap();
  await expect(transfer).toContainText('بالطريق');

  await main.getByText('عرض أرصدة المواقع').click();
  const warehouseRow = main.getByRole('row').filter({ hasText: 'المستودع المركزي' }).filter({ hasText: 'Mosaic Mirror' });
  await expect(warehouseRow).toContainText('7 قطعة');
  await expect(warehouseRow).toContainText('1 قطعة');
  await expect(warehouseRow).toContainText('6 قطعة');

  await browser.setViewport({ width: 390, height: 844 });
  await expect(await browser.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await app.screenshot('stock-transfers-admin-mobile');

  // #157: the tab follows the English preference, left to right, with 0–9 digits.
  await browser.evaluate(() => localStorage.setItem('damascene.auth.staff.language.v1', 'en'));
  await app.open('/products?tab=transfers');
  await expect(main.getByRole('heading', 'Stock Transfers', { level: 2 })).toBeVisible({ timeout: 15_000 });
  const englishTransfer = main.getByRole('article', `Transfer ${reference}`);
  await expect(englishTransfer).toContainText('In Transit');
  await expect(englishTransfer).toContainText('Qty: 1 pcs');
  await expect(englishTransfer).toContainText('From المستودع المركزي');
  await expect(await browser.evaluate(() => getComputedStyle(document.querySelector('section[aria-labelledby="stock-transfers-heading"]')).direction)).toBe('ltr');
  await expect(await browser.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});
