import { expectMobileDrawerClosed, openFromRail } from './support/staffShell.ts';
import { test } from '@e2e-dev/web';
import { expect } from 'e2e';

test('a branch manager confirms shipment and sees the held quantity leave available stock', { session: 'store-manager' }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');

  await browser.setViewport({ width: 1440, height: 900 });
  await app.open('/store/');
  const navigation = screen.getByRole('navigation', 'القائمة الرئيسية');
  await expect(navigation.getByRole('link', 'إدارة المنتجات')).toBeVisible({ timeout: 15_000 });

  await openFromRail(screen, 'إدارة المنتجات');
  await main.getByRole('tablist', 'أقسام إدارة المنتجات').getByRole('tab', 'التحويلات', { exact: true }).tap();
  await expect(main.getByRole('heading', 'تحويلات البضاعة', { level: 2 })).toBeVisible();
  await expect(main).not.toContainText('الموقع الذي تديره');
  await expect(main).not.toContainText('ما بتشوف إلا رصيد موقعك');

  const showBalances = main.getByRole('button', 'عرض أرصدة المواقع');
  const workspace = screen.getByRole('dialog', 'أرصدة المواقع');
  await expect(workspace).toHaveCount(0);
  await showBalances.tap();
  await expect(workspace).toBeFocused();
  await expect(workspace.getByRole('columnheader')).toHaveCount(4);
  const trayBalance = workspace.getByRole('row').filter({ hasText: 'Stock Transfer Test Tray' });
  await expect(trayBalance).toContainText('3 قطع');
  const layout = await browser.evaluate(() => {
    const table = document.querySelector<HTMLTableElement>('[role="dialog"] table')!;
    return {
      columns: getComputedStyle(table).tableLayout,
      // A head stands over its figures: both have the same alignment in every column (#404).
      headsOverFigures: [...table.querySelectorAll('tbody tr')].every((line) => [...line.children].every((cell, index) =>
        getComputedStyle(cell).textAlign === getComputedStyle(table.querySelectorAll('thead th')[index]).textAlign)),
    };
  });
  expect(layout).toEqual({ columns: 'fixed', headsOverFigures: true });
  const searchBalances = workspace.getByLabel('بحث في أرصدة المواقع');
  await searchBalances.fill('downtown');
  await expect(trayBalance).toBeVisible();
  await searchBalances.fill('coast');
  await expect(workspace.getByRole('status')).toContainText('لا توجد أرصدة مطابقة للبحث');
  await workspace.press('Escape');
  await expect(showBalances).toBeFocused();
  await app.screenshot('stock-transfers-branch-desktop');

  await main.getByRole('button', 'نقل بضاعة').tap();
  const dialog = screen.getByRole('dialog', 'نقل بضاعة');
  await expect(dialog.getByRole('region', 'أرصدة المنتج المختار')).toHaveCount(0);
  await expect(dialog.getByRole('button', 'إنشاء تحويل')).toBeDisabled();
  await dialog.getByRole('button', 'اختر المنتج').tap();
  const picker = screen.getByRole('dialog', 'اختيار المنتج');
  const search = picker.getByLabel('ابحث عن المنتج بالاسم أو الرقم');
  await expect(search).toBeFocused();
  await expect(screen.getByRole('dialog')).toHaveCount(1);
  expect(await browser.evaluate(() => {
    const grid = document.querySelector('[role="listbox"]')!;
    const photo = grid.querySelector('[role="option"] > span')!;
    const rect = photo.getBoundingClientRect();
    return getComputedStyle(grid).display === 'grid' && rect.width > 100 && Math.abs(rect.width - rect.height) < 1;
  })).toBe(true);
  const names = await browser.evaluate(() => Array.from(document.querySelectorAll('[role="option"] strong'), (node) => node.textContent));
  expect(names.length).toBeGreaterThan(1);
  expect(names).toEqual([...names].sort(new Intl.Collator('ar', { numeric: true, sensitivity: 'base' }).compare));
  await search.fill('Stock Transfer Test Tray');
  // #162: the list shows the DA- product code, as the approved window does.
  const tray = picker.getByRole('option', /Stock Transfer Test Tray/);
  await expect(tray).toContainText(/DA-\d{3}/);
  await expect.poll(() => browser.evaluate(() =>
    [...document.querySelectorAll<HTMLImageElement>('[role="option"] img')].some((img) =>
      img.closest('[role="option"]')?.textContent?.includes('Stock Transfer Test Tray') && img.naturalWidth > 0 && img.clientWidth > 0)
  )).toBe(true);
  const backInFooter = await browser.evaluate(() => {
    const modal = document.querySelector('[role="dialog"]')!;
    const back = modal.lastElementChild!.querySelector('button');
    if (!back || back.textContent?.trim() !== 'رجوع') return false;
    const rect = back.getBoundingClientRect();
    const bounds = modal.getBoundingClientRect();
    return rect.left - bounds.left < bounds.right - rect.right
      && rect.top > modal.querySelector('input[type="search"]')!.getBoundingClientRect().bottom;
  });
  expect(backInFooter).toBe(true);
  await app.screenshot('stock-transfers-product-picker');
  await tray.tap();
  const selected = dialog.getByRole('button', /Stock Transfer Test Tray/);
  await expect(selected).toBeFocused();
  await expect(selected).toContainText(/DA-\d{3}/);
  await dialog.getByLabel('إلى موقع').selectOption({ label: 'المتجر الإلكتروني' });
  await dialog.getByLabel('الكمية').fill('2');
  await selected.tap();
  await picker.getByRole('button', 'رجوع').tap();
  await expect(selected).toBeFocused();
  await expect(dialog.getByLabel('الكمية')).toHaveValue('2');
  await expect(dialog.getByText(/المتاح من Damascene Art Downtown/)).toBeVisible();
  await dialog.getByRole('button', 'إنشاء تحويل').tap();

  const alerts = screen.getByRole('region', 'الإشعارات').getByRole('alert');
  await expect(alerts.filter({ hasText: 'أُنشئ التحويل' })).toBeVisible();
  await expect(main).not.toContainText('أُنشئ التحويل');
  const transfer = main.getByRole('article').filter({ hasText: 'Stock Transfer Test Tray' });
  await expect(transfer).toContainText('بانتظار تأكيد المرسل');
  await expect(transfer).toContainText('المتجر الإلكتروني');
  // The approved card (#130): creator in the summary, the three-stop route and the sender's action text.
  await expect(transfer).toContainText('أنشأه');
  await expect(transfer.getByLabel('مسار Stock Transfer Test Tray')).toContainText('هنا الآن');
  await expect(transfer).toContainText('إجراء المرسل الفعلي');
  await openFromRail(screen, 'الرئيسية');
  const task = main.getByTestId('dashboard-task-outgoing_transfers_awaiting_dispatch');
  await task.getByRole('button', /Stock Transfer Test Tray/).tap();
  await task.getByRole('button', 'فتح السجل', { exact: true }).tap();
  await expect(main.getByRole('heading', 'تحويلات البضاعة', { level: 2 })).toBeVisible();
  await expect(transfer).toBeVisible();
  await transfer.getByRole('button', 'تأكيد إرسال قطعتين').tap();
  await expect(alerts.filter({ hasText: 'بقيت محجوزة خارج المتاح' })).toBeVisible();
  await expect(transfer).toContainText('بالطريق');
  await expect(main.getByRole('region', 'إشعارات التحويلات')).toHaveCount(0);
  await showBalances.tap();
  await expect(searchBalances).toHaveValue('');
  await expect(trayBalance).toContainText('3 قطع');
  await expect(trayBalance).toContainText('قطعتان');
  await expect(trayBalance).toContainText('قطعة واحدة');
  await workspace.getByRole('button', 'إغلاق').tap();
  await expect(showBalances).toBeFocused();
  const historyButton = transfer.getByRole('button', /^سجل الحركة/);
  await historyButton.tap();
  const history = screen.getByRole('dialog', /سجل الحركة/);
  await expect(history).toBeFocused();
  await expect(history).toContainText('أكد الإرسال');
  await history.press('Escape');
  await expect(historyButton).toBeFocused();

  await app.open('/store/?page=products&tab=transfers');
  await expect(main.getByRole('heading', 'تحويلات البضاعة', { level: 2 })).toBeVisible();
  await expect(main.getByRole('article').filter({ hasText: 'Stock Transfer Test Tray' })).toBeVisible();

  await app.open('/store/?page=stock-transfers');
  await expect(main.getByRole('heading', 'تحويلات البضاعة', { level: 2 })).toBeVisible();
  await expect(main.getByRole('article').filter({ hasText: 'Stock Transfer Test Tray' })).toBeVisible();

  await browser.setViewport({ width: 390, height: 844 });
  await expectMobileDrawerClosed(screen);
  await expect(await browser.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await expect(transfer).toBeVisible();
  await app.screenshot('stock-transfers-branch-mobile');

  // #157: the tab follows the English preference, left to right, with 0–9 digits.
  await browser.evaluate(() => localStorage.setItem('damascene.auth.staff.language.v1', 'en'));
  await app.open('/store/?page=products&tab=transfers');
  await expect(main.getByRole('heading', 'Stock Transfers', { level: 2 })).toBeVisible({ timeout: 15_000 });
  const englishTransfer = main.getByRole('article').filter({ hasText: 'Stock Transfer Test Tray' });
  await expect(englishTransfer).toContainText('In Transit');
  await expect(englishTransfer).toContainText('Qty: 2 pieces');
  const route = englishTransfer.getByLabel('Route for Stock Transfer Test Tray');
  await expect(route).toBeVisible();
  await expect(route).toContainText('Online Store');
  await expect(route).toContainText('Damascene Art Downtown');
  await expect(await browser.evaluate(() => getComputedStyle(document.querySelector('section[aria-labelledby="transfers-heading"]')).direction)).toBe('ltr');
  await expect(await browser.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await app.screenshot('stock-transfers-branch-mobile-en');
});

test('online transfers omit the managed location row and pick from online stock', { session: 'online-manager' }, async ({ app, browser, screen }) => {
  await app.open('/store/');
  await browser.evaluate(() => localStorage.setItem('damascene.auth.staff.theme.v1', 'dark'));
  await app.open('/store/?page=products&tab=transfers');
  const main = screen.getByRole('main');
  await expect(main.getByRole('heading', 'تحويلات البضاعة', { level: 2 })).toBeVisible({ timeout: 15_000 });
  await expect(main).not.toContainText('الموقع الذي تديره');
  await expect(main).not.toContainText('ما بتشوف إلا رصيد موقعك');
  await main.getByRole('button', 'نقل بضاعة').tap();
  const dialog = screen.getByRole('dialog', 'نقل بضاعة');
  await expect(dialog.getByRole('region', 'أرصدة المنتج المختار')).toHaveCount(0);
  await expect(dialog.getByRole('button', 'إنشاء تحويل')).toBeDisabled();
  const product = dialog.getByRole('button', /المنتج/);
  await expect(product).toContainText('اختر المنتج');
  await expect.poll(() => browser.evaluate(() => {
    const field = document.querySelector('[role="dialog"] form button')!;
    return document.body.dataset.authTheme === 'dark'
      && getComputedStyle(field).color === getComputedStyle(field.closest('form')!).color;
  })).toBe(true);
  await product.tap();
  const picker = screen.getByRole('dialog', 'اختيار المنتج');
  const search = picker.getByLabel('ابحث عن المنتج بالاسم أو الرقم');
  await expect(search).toBeFocused();
  await expect(picker.getByRole('option').first()).toBeVisible();
  expect(await browser.evaluate(() => {
    const dialog = document.querySelector('[role="dialog"]')!;
    const primary = getComputedStyle(dialog).color;
    return ['input[type="search"]', '[role="option"]'].every((selector) =>
      getComputedStyle(dialog.querySelector(selector)!).color === primary);
  })).toBe(true);
  await search.press('Escape');
  await expect(product).toBeFocused();
  await product.tap();
  await search.fill('Stock Transfer Test Tray');
  await picker.getByRole('option', /Stock Transfer Test Tray/).tap();
  await expect(product).toContainText('Stock Transfer Test Tray');
  await expect(dialog.getByLabel('من موقع')).toBeDisabled();
  // A chosen product is not dropped without a question (#179).
  await product.press('Escape');
  await screen.getByRole('dialog', 'تغييرات غير محفوظة').getByRole('button', 'تجاهل التغييرات').tap();
  await expect(screen.getByRole('dialog')).toHaveCount(0);
  await main.getByRole('button', 'نقل بضاعة').tap();
  await expect(product).toContainText('اختر المنتج');
  await expect(dialog.getByRole('button', 'إنشاء تحويل')).toBeDisabled();
});

// #162 (B162-09, #86 at 24c50983): «نقل بضاعة» from a product's details opens the window with that product chosen.
test('a branch manager opens the transfer window for a product from its inventory details', { session: 'store-manager' }, async ({ app, browser, screen }) => {
  await browser.setViewport({ width: 1440, height: 900 });
  await app.open('/store/?page=products&tab=inventory');
  const main = screen.getByRole('main');
  await main.getByLabel('بحث في أرصدة المنتجات').fill('Stock Transfer Test Tray');
  await main.getByRole('button', /^Stock Transfer Test Tray/).tap();
  await screen.getByRole('dialog').getByRole('button', 'نقل بضاعة').tap();

  const dialog = screen.getByRole('dialog', 'نقل بضاعة');
  await expect(dialog.getByRole('region', 'أرصدة المنتج المختار')).toContainText('Stock Transfer Test Tray', { timeout: 15_000 });
  await expect(dialog.getByRole('button', /المنتج/)).toContainText('Stock Transfer Test Tray');
  // The chosen product and its code share the leading edge, opposite the change action.
  await browser.setViewport({ width: 390, height: 844 });
  expect(await browser.evaluate(() => {
    const field = document.querySelector('#transfer-create-form button')!;
    const change = [...field.children].find((item) => item.textContent?.trim() === 'تغيير المنتج');
    const name = field.querySelector('strong bdi')!.getBoundingClientRect();
    const code = field.querySelector('small bdi')!.getBoundingClientRect();
    return !!change && change.getBoundingClientRect().right <= name.left
      && code.top >= name.bottom && Math.abs(code.right - name.right) < 1
      && field.scrollWidth <= field.clientWidth;
  })).toBe(true);
  // The window stands over the transfers tab.
  await expect(browser.locator('main h2').filter({ hasText: 'تحويلات البضاعة' })).toBeVisible();
});

// #243: the branch that planned a transfer can cancel it while it still awaits shipment.
test('a branch manager cancels a transfer its branch created before sending it', { session: 'store-manager' }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');

  await browser.setViewport({ width: 1440, height: 900 });
  await app.open('/store/?page=products&tab=transfers');
  await browser.evaluate(() => localStorage.setItem('damascene.auth.staff.language.v1', 'ar'));
  await app.open('/store/?page=products&tab=transfers');
  await expect(main.getByRole('heading', 'تحويلات البضاعة', { level: 2 })).toBeVisible({ timeout: 15_000 });

  await main.getByRole('button', 'نقل بضاعة').tap();
  const dialog = screen.getByRole('dialog', 'نقل بضاعة');
  await dialog.getByRole('button', /المنتج/).tap();
  const picker = screen.getByRole('dialog', 'اختيار المنتج');
  await picker.getByLabel('ابحث عن المنتج بالاسم أو الرقم').fill('Stock Transfer Test Tray');
  await picker.getByRole('option', /Stock Transfer Test Tray/).tap();
  await dialog.getByLabel('إلى موقع').selectOption({ label: 'المتجر الإلكتروني' });
  await dialog.getByLabel('الكمية').fill('1');
  await dialog.getByRole('button', 'إنشاء تحويل').tap();
  await expect(screen.getByRole('dialog')).toHaveCount(0, { timeout: 10_000 });

  const reference = await browser.evaluate(async () => (await (await fetch('/api/store-manager/transfers', { credentials: 'include', headers: { Accept: 'application/json' } })).json())
    .data.transfers.reduce((latest, item) => (item.id > latest.id ? item : latest)).reference);
  const transfer = main.getByRole('article', `التحويل ${reference}`);
  await expect(transfer).toContainText('بانتظار تأكيد المرسل');
  await expect(transfer.getByRole('button', 'إلغاء التحويل')).toBeVisible();

  // #243 item 9: a refusal is a Toast in Arabic, never a line inside the page or the server's English.
  const cancelRoute = '**/api/store-manager/transfers/*/cancel';
  await browser.route(cancelRoute, async (route) => {
    await route.fulfill({ status: 403, json: { message: 'This transfer cannot be cancelled by this branch.' } });
  });
  await transfer.getByRole('button', 'إلغاء التحويل').tap();
  await screen.getByRole('dialog', 'إلغاء التحويل').getByRole('button', 'إلغاء التحويل').tap();
  const toasts = screen.getByRole('region', 'الإشعارات');
  await expect(toasts.getByRole('alert').filter({ hasText: 'فيلغيه هو وحده' })).toBeVisible({ timeout: 10_000 });
  await expect(toasts).not.toContainText('cannot be cancelled');
  await expect(main).not.toContainText('فيلغيه هو وحده');
  await browser.unroute(cancelRoute);

  await transfer.getByRole('button', 'إلغاء التحويل').tap();
  const confirm = screen.getByRole('dialog', 'إلغاء التحويل');
  await expect(confirm).toContainText(reference);
  await confirm.getByRole('button', 'إلغاء التحويل').tap();
  await expect(screen.getByRole('dialog')).toHaveCount(0, { timeout: 10_000 });

  await expect(transfer).toContainText('أُلغي التحويل', { timeout: 10_000 });
  await expect(toasts.getByRole('alert').filter({ hasText: `أُلغي التحويل ${reference}` })).toBeVisible();
  await expect(transfer.getByRole('button', /تأكيد إرسال/)).toHaveCount(0);
  await expect(transfer.getByRole('button', 'إلغاء التحويل')).toHaveCount(0);

  await app.open('/store/?page=products&tab=transfers');
  await expect(main.getByRole('article', `التحويل ${reference}`)).toContainText('أُلغي التحويل', { timeout: 15_000 });
});
