import { choosePreference, expectMobileDrawerClosed } from './support/staffShell.ts';
import { test } from '@e2e-dev/web';
import { expect } from 'e2e';
import { couponAction, couponRow } from '../../tests/support/couponsPage.mjs';

test('branch grouping has one navigation bar and opens My Requests directly', { session: 'store-manager' }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  await app.open('/store/products');
  const tabs = main.getByRole('tablist', 'أقسام إدارة المنتجات');
  await expect(tabs.getByRole('tab')).toHaveCount(4);
  await expect(main.getByRole('navigation', 'إدارة المنتجات')).toHaveCount(0);
  await tabs.getByRole('tab', 'طلباتي', { exact: true }).tap();
  await expect(browser).toHaveURL(/tab=requests/);
  await expect(main.getByRole('heading', 'طلباتي المرسلة')).toBeVisible();
  await expect(main.getByRole('heading', 'بطاقات المنتجات')).toHaveCount(0);
  await app.screenshot('spec127-products-one-tab-bar');

  await app.open('/store/reports?tab=treasury');
  await expect(main.getByRole('tab')).toHaveCount(3);
  await expect(main.getByRole('tab', 'الخزينة', { exact: true })).toHaveAttribute('aria-selected', 'true');
  await expect(main.getByRole('tab', 'كشف الخزينة')).toHaveCount(0);
  await app.screenshot('spec127-reports-one-tab-bar');
});

test('daily log separates transfers from intake and sale deductions and totals both directions', { session: 'store-manager' }, async ({ app, browser, screen }) => {
  await browser.route('**/api/store-manager/daily-log**', async (route) => {
    await route.fulfill({ status: 200, json: { data: { date: '2026-12-03', timezone: 'Asia/Damascus', entries: [
      { id: 'pos_sale:1', type: 'pos_sale', amount: '50.00', reference: 'POS-1', occurred_at: '2026-12-03T09:00:00+03:00' },
      { id: 'pos_return:1', type: 'pos_return', amount: '12.50', reference: 'POS-RET-1', occurred_at: '2026-12-03T11:00:00+03:00' },
    ], totals: { sales: { in: '50.00', out: '12.50', kinds: [{ type: 'pos_return', amount: '12.50' }, { type: 'pos_sale', amount: '50.00' }] }, expenses: { out: '0.00', kinds: [] } }, movements: [
      { id: 'sent-1', type: 'transfer_out', direction: 'out', quantity_delta: -2, product_name: 'Box', counterparty: { name: 'Coast' }, reference: 'TR-2', occurred_at: '2026-12-03T11:00:00+03:00' },
      { id: 'intake-1', type: 'stock_intake', direction: 'in', quantity_delta: 3, product_name: 'Tray', reference: 'IN-1', occurred_at: '2026-12-03T10:00:00+03:00' },
      { id: 'sale-1', type: 'pos_sale', direction: 'out', quantity_delta: -2, product_name: 'Mosaic Mirror', reference: 'SALE-1', occurred_at: '2026-12-03T09:00:00+03:00' },
      { id: 'receipt-1', type: 'transfer_in', direction: 'in', quantity_delta: 4, product_name: 'Mosaic Mirror', reference: 'TR-1', occurred_at: '2026-12-03T10:00:00+03:00' },
    ] } } });
  });
  await app.open('/store/daily-log');
  const main = screen.getByRole('main');
  await expect(main.getByText('المبيعات $50')).toBeVisible();
  await expect(main.getByText('المرتجعات −$12.50')).toBeVisible();
  await expect(main.getByRole('row')).toHaveCount(3);
  await main.getByRole('tab', /^توريد المخزون/).tap();
  await expect(main.getByRole('row')).toHaveCount(2);
  await expect(main.getByRole('table')).toContainText('IN-1');
  await main.getByRole('tab', /^النقل بين المتاجر/).tap();
  await expect(main.getByText('الوارد 4 قطع')).toBeVisible();
  await expect(main.getByText('الصادر قطعتان')).toBeVisible();
  const rows = main.getByRole('row');
  await expect(rows).toHaveCount(3);
  await expect(rows.nth(1)).toContainText('TR-2');
  await expect(rows.nth(1).getByRole('cell').nth(3)).toHaveText('2');
  await expect(rows.nth(2)).toContainText('TR-1');
  await expect(rows.nth(2).getByRole('cell').nth(3)).toHaveText('4');
  await expect(rows.nth(2).getByRole('cell').first()).toHaveText('10:00 ص');
  await main.getByRole('searchbox').fill('coast');
  await expect(rows).toHaveCount(2);
  await expect(rows.nth(1)).toContainText('تحويل صادر');
  await main.getByRole('searchbox').fill('');
  await app.screenshot('spec127-daily-log-desktop');
  await browser.setViewport({ width: 390, height: 844 });
  await expectMobileDrawerClosed(screen);
  await expect.poll(() => browser.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await app.screenshot('spec127-daily-log-mobile');
});

test('online coupons use one table and the add-edit popup pattern', { session: 'online-manager' }, async ({ app, browser, screen }) => {
  await app.open('/store/coupons');
  const main = screen.getByRole('main');
  await expect(main.getByRole('heading', 'الكوبونات', { exact: true })).toBeVisible();
  await expect(main.getByLabel('اسم الكوبون')).toHaveCount(0);
  await main.getByRole('button', 'إضافة كوبون جديد').tap();
  const dialog = screen.getByRole('dialog');
  const expectBackdrop = (theme: 'light' | 'dark') => expect.poll(() => browser.evaluate(() => {
    const backdrop = document.querySelector('[role="dialog"]')?.parentElement;
    return backdrop ? getComputedStyle(backdrop).backgroundColor : '';
  })).toBe(theme === 'dark' ? 'rgba(0, 0, 0, 0.62)' : 'rgba(28, 17, 17, 0.58)');
  await expectBackdrop('light');
  const code = `DESIGN${Date.now()}`;
  await dialog.getByLabel('اسم الكوبون').fill('Design pattern coupon');
  await dialog.getByLabel('رمز الكوبون').fill(code);
  await app.screenshot('spec127-coupon-popup-desktop');
  await dialog.getByRole('button', 'إضافة الكوبون').tap();
  await expect(dialog).toHaveCount(0);
  const row = couponRow(main, code);
  await expect(row).toContainText('10%');
  await row.getByRole('button', `تعديل ${code}`).tap();
  await dialog.getByLabel('قيمة الخصم').fill('15');
  await dialog.getByRole('button', 'حفظ التعديلات').tap();
  await expect(row).toContainText('15%');
  await row.getByRole('switch', `الكوبون ${code} نشط`).tap();
  await expect(row.getByRole('switch', `الكوبون ${code} نشط`)).toHaveAttribute('aria-checked', 'false');
  await browser.setViewport({ width: 390, height: 844 });
  await row.getByRole('button', `تعديل ${code}`).tap();
  await expect.poll(() => browser.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await expectBackdrop('light');
  await app.screenshot('spec127-coupon-popup-mobile');
  await dialog.getByRole('button', 'إلغاء', { exact: true }).tap();
  await browser.setViewport({ width: 1280, height: 720 });
  await choosePreference(screen, 'اللغة', 'English');
  await choosePreference(screen, 'Appearance', 'Dark');
  await row.getByRole('button', `Edit ${code}`).tap();
  await expect(dialog.getByRole('heading', 'Edit coupon')).toBeVisible();
  await expect(dialog).toHaveAttribute('dir', 'ltr');
  await expect.poll(() => browser.evaluate(() => document.documentElement.dir)).toBe('ltr');
  await expectBackdrop('dark');
  await app.screenshot('spec127-coupon-popup-english-dark');
  await dialog.getByRole('button', 'Cancel', { exact: true }).tap();
  await couponAction(screen, row, 'Delete');
  await expect(dialog).toContainText(`Coupon ${code} is deleted for good`);
  await dialog.getByRole('button', 'Delete', { exact: true }).tap();
  await expect(row).toHaveCount(0);
  await browser.route('**/api/online-manager/coupons', async (route) => {
    await route.fulfill({ status: 200, json: { data: { coupons: [] } } });
  });
  await app.open('/store/coupons');
  await expect(main.getByRole('heading', 'No coupons available.')).toBeVisible();
  await expect(main.getByText('Add a coupon to get started.')).toBeVisible();
  await app.open('/store/reports');
  await main.getByRole('region', 'Period summary').getByRole('button', /^Refunds, by refund date: −\$/).tap();
  await expect(browser).toHaveURL(/open=refunds/);
  await screen.getByRole('dialog', 'Refunds').getByRole('button', 'Close').tap();
  await choosePreference(screen, 'Language', 'العربية');
  await choosePreference(screen, 'المظهر', 'النظام');
});

for (const role of ['store-manager', 'online-manager']) {
  test(`${role} English mobile home keeps the closed sidebar offscreen`, { session: role }, async ({ app, browser, screen }) => {
    await app.open('/store/');
    const home = screen.getByTestId('daily-workbench');
    await expect(home).toBeVisible();
    await choosePreference(screen, 'اللغة', 'English');
    await choosePreference(screen, 'Appearance', 'Dark');
    await browser.setViewport({ width: 390, height: 844 });
    const drawer = screen.getByRole('dialog', 'Main navigation');
    await expectMobileDrawerClosed(screen);
    const menu = screen.getByRole('button', 'Open menu', { exact: true });
    await menu.tap();
    await expect(drawer).toBeVisible();
    await drawer.getByRole('link', 'Home').tap();
    await expectMobileDrawerClosed(screen);
    await expect.poll(() => browser.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await app.screenshot(`${role}-settled-en-dark-mobile`);
    await home.getByTestId('open-treasury-popup').tap();
    await expect(screen.getByTestId('till-panel')).toBeVisible();
    await app.screenshot(`${role}-treasury-en-dark-mobile`);
    await browser.setViewport({ width: 1280, height: 720 });
  });
}
