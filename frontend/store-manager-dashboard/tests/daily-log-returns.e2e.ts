import { openFromRail } from './support/staffShell.ts';
import { browserApi, switchStaff } from './support/staffSignIn';
import { test } from '@e2e-dev/web';
import { credentials, expect } from 'e2e';
import { timeText } from '../../shared/staffDateTime.mjs';

// CustomerActivitySeeder creates this customer's delivered Mosaic Mirror order as sequence 0001.
const ORDER_NUMBER = /ORD-\d{8}-0001/;

test('the receiving branch logs each confirmed visit once, including a zero payout', async ({ app, browser, screen }) => {
  const customer = credentials.user('customer');
  const branchManager = credentials.user('manager');
  const main = screen.getByRole('main');

  // The branch looks the order up by the number the customer sees on it.
  await app.open('/');
  // The storefront header opens the account menu (#253); its «تسجيل الدخول» item opens the form.
  await screen.getByRole('banner').getByRole('button', 'الدخول قائمة الحساب').tap();
  await screen.getByRole('banner').getByRole('link', 'تسجيل الدخول').tap();
  await main.getByLabel('البريد الإلكتروني').fill(customer.username);
  await main.getByLabel('كلمة المرور').fill(customer.password);
  await main.getByRole('button', 'تسجيل الدخول').tap();
  await expect(screen.getByRole('navigation', 'التنقل الرئيسي')).toBeVisible({ timeout: 15_000 });
  await main.getByRole('button', /^طلباتي\s*[0-9]+$/).tap();
  const deliveredOrder = main.getByRole('listitem').filter({ hasText: ORDER_NUMBER });
  await expect(deliveredOrder).toHaveCount(1, { timeout: 10_000 });
  const orderNumber = (await deliveredOrder.getByText(ORDER_NUMBER).textContent()).trim();
  await app.open('/');
  await screen.getByRole('banner').getByRole('button', /^(?!الدخول ).+ قائمة الحساب$/).tap();
  await screen.getByRole('banner').getByRole('link', 'حسابي').tap();
  await main.getByRole('button', 'تسجيل الخروج').tap();

  await app.open('/staff/login');
  await main.getByLabel('البريد الإلكتروني').fill(branchManager.username);
  await main.getByLabel('كلمة المرور').fill(branchManager.password);
  await main.getByRole('button', 'تسجيل الدخول').tap();
  await expect(screen.getByRole('navigation', 'القائمة الرئيسية')).toBeVisible({ timeout: 15_000 });

  await openFromRail(screen, 'بيع حضوري');
  await main.getByRole('button', 'الإرجاعات والتالف').tap();
  // The shell header names the returns desk; the desk itself has no h1 (approved port, 4f95fc67).
  await expect(screen.getByRole('heading', 'الإرجاعات والتالف', { level: 1 })).toBeVisible();
  await expect(main.getByRole('navigation', 'أقسام الإرجاع')).toBeVisible();
  // The approved desk (4f95fc67): pick the piece, toggle its condition and decision,
  // confirm the decision, then pay out in the refund window.
  await main.getByLabel('رقم الطلب أو فاتورة بيع الفرع').fill(orderNumber);
  await main.getByRole('button', 'بحث').tap();
  const firstUnit = main.getByRole('checkbox', 'Mosaic Mirror، القطعة 1');
  await expect(firstUnit).toBeVisible({ timeout: 10_000 });
  await firstUnit.tap();
  await main.getByRole('button', 'سليمة Mosaic Mirror، القطعة 1').tap();
  await main.getByRole('button', 'قبول الإرجاع Mosaic Mirror، القطعة 1').tap();
  await main.getByRole('textbox', 'مبلغ الردّ Mosaic Mirror، القطعة 1').fill('10');
  await main.getByRole('checkbox', 'Mosaic Mirror، القطعة 2').tap();
  await main.getByRole('button', 'تالفة Mosaic Mirror، القطعة 2').tap();
  await main.getByRole('button', 'قبول الإرجاع Mosaic Mirror، القطعة 2').tap();
  await main.getByRole('textbox', 'مبلغ الردّ Mosaic Mirror، القطعة 2').fill('2.50');
  await main.getByRole('checkbox', 'Mosaic Mirror، القطعة 3').tap();
  await main.getByRole('button', 'سليمة Mosaic Mirror، القطعة 3').tap();
  await main.getByRole('button', 'رفض الإرجاع Mosaic Mirror، القطعة 3').tap();
  await main.getByRole('button', 'تأكيد القرار').tap();
  // The refund window is open over the page, which is hidden from the reader until it closes.
  await expect(browser.locator('main [role="status"]').filter({ hasText: 'حُفظت مسودة الفحص' })).toBeVisible({ timeout: 10_000 });
  const refund = screen.getByRole('dialog', 'ردّ المبلغ');
  await expect(refund.getByRole('listitem')).toHaveCount(2);
  await expect(refund.getByRole('region', 'ملخّص الصرف')).toContainText('$12.50');
  const logPath = '/api/store-manager/daily-log';
  const before = (await browserApi(browser, logPath)).payload.data;
  expect(before.entries.filter(row => row.order_number === orderNumber)).toHaveLength(0);
  const confirmation = '**/api/store-manager/return-visits/*/confirm';
  const paidResponse = browser.waitForResponse(confirmation);
  await refund.getByRole('button', 'ردّ المبلغ').tap();
  const paid = (await (await paidResponse).json()).data.visit;
  expect(paid.actual_paid).toBe(12.5);
  await expect(refund.getByRole('status').filter({ hasText: 'تم تسليم المبلغ' })).toBeVisible();
  await refund.press('Escape');
  await expect(main.getByLabel('رقم الطلب أو فاتورة بيع الفرع')).toHaveValue('');

  // The rejected piece remains eligible for a later receipt without a payout.
  await main.getByLabel('رقم الطلب أو فاتورة بيع الفرع').fill(orderNumber);
  await main.getByRole('button', 'بحث').tap();
  await main.getByRole('checkbox', 'Mosaic Mirror، القطعة 3').tap();
  await main.getByRole('button', 'تالفة Mosaic Mirror، القطعة 3').tap();
  await main.getByRole('button', 'قبول الإرجاع Mosaic Mirror، القطعة 3').tap();
  await main.getByRole('textbox', 'مبلغ الردّ Mosaic Mirror، القطعة 3').fill('0');
  await main.getByRole('button', 'تأكيد القرار').tap();
  await expect(refund.getByRole('listitem')).toContainText('$0');
  const zeroResponse = browser.waitForResponse(confirmation);
  await refund.getByRole('button', 'ردّ المبلغ').tap();
  const zero = (await (await zeroResponse).json()).data.visit;
  expect(zero.actual_paid).toBe(0);
  await expect(refund.getByRole('status').filter({ hasText: 'تم تسجيل الاستلام بلا صرف.' })).toBeVisible({ timeout: 10_000 });
  await expect(browser.locator('main [role="status"]').filter({ hasText: 'تم تأكيد الإرجاع. المبلغ المدفوع فعلياً:' })).toBeVisible();
  await expect(refund.getByRole('region', 'ملخّص الصرف')).toContainText('$0');
  await refund.press('Escape');
  await expect(refund).toHaveCount(0);
  await expect(main.getByRole('heading', 'منتجات الطلب ' + orderNumber)).toHaveCount(0);

  await openFromRail(screen, 'السجل اليومي');
  await expect(browser).toHaveURL(/\/store\/daily-log$/);
  const log = (await browserApi(browser, logPath)).payload.data;
  const restocks = log.movements.filter(row => row.type === 'return_restock');
  expect(restocks).toHaveLength(1);
  expect(restocks[0].product_name).toBe('Mosaic Mirror');
  expect(restocks[0].quantity_delta).toBe(1);
  expect(restocks[0].reference).toMatch(/^RET-\d+$/);
  const search = main.getByRole('searchbox');
  await search.fill(orderNumber);
  const table = main.getByRole('table', 'البيع والمرتجعات');
  await expect(table.getByRole('row')).toHaveCount(3);
  const paidRef = 'RET-' + paid.id;
  const zeroRef = 'RET-' + zero.id;
  const row = table.getByRole('row').filter({ hasText: paidRef });
  const time = timeText(paid.confirmed_at, false);
  await expect(row.getByRole('cell').first()).toHaveText(time);
  await expect(row).toContainText('مرتجع أونلاين');
  await expect(row).toContainText('Mosaic Mirror قطعتان');
  await expect(row).toContainText('$12.50');
  await expect(main.getByText('المرتجعات $12.50')).toBeVisible();
  await expect(main.getByText('المبيعات $0')).toBeVisible();
  await row.getByRole('button', paidRef).tap();
  const details = screen.getByRole('dialog', 'تفاصيل الحركة');
  await expect(details).toContainText('Mosaic Mirror 2');
  await expect(details).toContainText('الطلب ' + orderNumber);
  await expect(details).toContainText('المنفّذ Store Manager One');
  await expect(details).toContainText('المبلغ $12.50');
  await details.press('Escape');
  await expect(search).toHaveValue(orderNumber);
  await search.fill(zeroRef);
  await expect(table.getByRole('row')).toHaveCount(2);
  await expect(table).toContainText('Mosaic Mirror قطعة واحدة');
  await expect(table).toContainText('$0');
  await expect(main.getByText('المرتجعات $0')).toBeVisible();
  await table.getByRole('button', zeroRef).tap();
  await expect(details).toContainText('المبلغ $0');
  await details.press('Escape');
  await main.getByRole('button', 'ملخّص القسم').tap();
  const summary = screen.getByRole('dialog', 'البيع والمرتجعات');
  await expect(summary).toContainText('المرتجعات $12.50');
  await expect(summary).toContainText('مرتجع أونلاين $12.50');
  await summary.press('Escape');
  await expect(search).toHaveValue(zeroRef);
  await main.getByRole('button', 'توريد المخزون').tap();
  await expect(main.getByRole('status')).toContainText('لا توجد سجلات');

  await switchStaff({ app, browser, screen }, credentials.user('online'));
  await app.open('/store/daily-log?store_id=' + log.store.id);
  await expect(main.getByText('المتجر الإلكتروني')).toBeVisible();
  await search.fill(paidRef);
  await expect(main.getByRole('status')).toContainText('لا توجد حركات مطابقة');
  await switchStaff({ app, browser, screen }, credentials.user('admin'));
  await app.open('/admin/daily-log');
  await search.fill(paidRef);
  await expect(row).toContainText('Damascene Art Downtown');
  await expect(row).toContainText('$12.50');
  await main.getByRole('combobox', 'الموقع').selectOption({ value: String(log.store.id) });
  await expect(search).toHaveValue('');
  await search.fill(orderNumber);
  await expect(table.getByRole('row')).toHaveCount(3);
  await expect(main.getByText('المرتجعات $12.50')).toBeVisible();
});

test('a refused parcel shows each inspection result without a sale or refund', { session: 'online-manager' }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  await app.open('/store/daily-log');
  const path = '/api/online-manager/refused-parcels';
  const list = (await browserApi(browser, path)).payload.data.parcels;
  const vase = list.find(parcel => parcel.units[0].product_name === 'Online Parcel Vase');
  const search = main.getByRole('searchbox');
  await search.fill(vase.order_number);
  await expect(main.getByRole('status')).toContainText('لا توجد حركات مطابقة');
  const receipt = await browserApi(browser, path + '/' + vase.id + '/receive', 'POST', {
    courier_paid: '0',
    units: vase.units.map(({ product_cart_id, unit_ordinal }, index) => ({
      product_cart_id, unit_ordinal, condition: ['intact', 'damaged', 'missing'][index],
      note: index === 2 ? 'Missing from parcel' : null,
    })),
  });
  expect(receipt.status).toBe(200);
  await app.open('/store/daily-log');
  await search.fill(vase.order_number);
  const table = main.getByRole('table', 'البيع والمرتجعات');
  await expect(table.getByRole('row')).toHaveCount(2);
  await expect(table).toContainText('Online Parcel Vase');
  await expect(table).toContainText('طرد مرفوض');
  await expect(table.getByRole('cell').nth(1)).not.toContainText('لم ندفع شيئاً للمندوب');
  await expect(table.getByRole('cell').nth(3)).toHaveText('لم ندفع شيئاً للمندوب');
  await expect(main.getByText('المبيعات $0')).toBeVisible();
  await expect(main.getByText('المرتجعات $0')).toBeVisible();
  await table.getByRole('button', vase.order_number).tap();
  const details = screen.getByRole('dialog', 'تفاصيل الحركة');
  for (const result of ['سليمة', 'تالفة', 'ناقصة']) {
    await expect(details).toContainText('Online Parcel Vase · ' + result + ' 1');
  }
  await expect(details).not.toContainText('المبلغ');
  await expect(details).toContainText('Online Manager');
  await details.press('Escape');
  await main.getByRole('button', 'ملخّص القسم').tap();
  const summary = screen.getByRole('dialog', 'البيع والمرتجعات');
  await expect(summary).not.toContainText('طرد مرفوض');

  // Isolate a parcel-only section using this real receipt, regardless of other sales seeded today.
  const log = (await browserApi(browser, '/api/online-manager/daily-log')).payload;
  log.data.entries = log.data.entries.filter(entry => entry.type === 'refused_parcel');
  await browser.route('**/api/online-manager/daily-log**', route => route.fulfill({ json: log }));
  await app.open('/store/daily-log');
  await expect(table).toContainText(vase.order_number);
  await expect(main.getByRole('button', 'ملخّص القسم')).toBeDisabled();
});
