import { test } from '@e2e-dev/web';
import { expect } from 'e2e';
import { discardTyped } from '../../tests/support/unsavedText.mjs';
import { browserApi } from './support/staffSignIn';
import { pressEnter, product, scan, sell } from './support/till';

// #404: an opened receipt is a step that Back undoes, a receipt has one draft, and what cannot be done says why.

test('Back closes an opened receipt, and asks once when a decision would be lost', { session: 'store-manager' }, async ({ app, browser, screen }) => {
  await browser.setViewport({ width: 1440, height: 900 });
  await app.open('/store/returns');
  const main = screen.getByRole('main');
  await expect(main.getByRole('tablist', 'أقسام الإرجاع')).toBeVisible({ timeout: 15_000 });
  const mirror = await product(browser, 'Mosaic Mirror');
  const invoice = await sell(browser, [{ id: mirror.id, quantity: 2 }], '150.00');
  await app.open('/store/returns');
  const recent = main.getByRole('region', 'مبيعات آخر 3 أيام');
  const heading = main.getByRole('heading', 'منتجات الفاتورة ' + invoice);
  await recent.getByRole('button', 'إرجاع من ' + invoice).tap();
  await expect(heading).toBeFocused();
  await expect(browser).toHaveURL(new RegExp('receipt=' + invoice));
  await browser.back();
  await expect(recent).toBeVisible();
  await expect(heading).toHaveCount(0);
  await expect(browser).not.toHaveURL(/receipt=/);
  await browser.forward();
  await expect(heading).toBeVisible();

  await main.getByRole('button', 'قبول: سليمة إلى المخزون Mosaic Mirror، القطعة 1').tap();
  await browser.back();
  await expect(browser.locator('#return-title')).toHaveText('منتجات الفاتورة ' + invoice);
  await discardTyped(screen);
  await expect(recent.getByRole('button', 'إرجاع من ' + invoice)).toBeVisible();
  await expect(screen.getByRole('dialog')).toHaveCount(0);
  await expect(main.getByLabel('رقم الطلب أو فاتورة بيع الفرع')).toHaveValue('');
});

test('Back from the money window leaves the scanner awake, and a late answer stays on its page', { session: 'store-manager' }, async ({ app, browser, screen }) => {
  await browser.setViewport({ width: 1440, height: 900 });
  await app.open('/store/returns');
  const main = screen.getByRole('main');
  await expect(main.getByRole('tablist', 'أقسام الإرجاع')).toBeVisible({ timeout: 15_000 });
  const tray = await product(browser, 'Stock Transfer Test Tray');
  const invoice = await sell(browser, [{ id: tray.id, quantity: 1 }], '30.00');
  await app.open('/store/returns');
  const recent = main.getByRole('region', 'مبيعات آخر 3 أيام');
  const heading = main.getByRole('heading', 'منتجات الفاتورة ' + invoice);
  const refund = screen.getByRole('dialog', 'ردّ المبلغ');
  await recent.getByRole('button', 'إرجاع من ' + invoice).tap();
  await main.getByRole('button', 'قبول: تالفة إلى التالف Stock Transfer Test Tray').tap();
  await main.getByRole('button', 'تأكيد القرار').tap();
  await expect(refund).toBeVisible();
  await browser.back();
  await expect(refund).toHaveCount(0);
  await expect(recent).toBeVisible();
  await scan(browser, invoice);
  await expect(heading).toBeVisible();

  // Back while the saved draft is sent once more: nothing breaks, and nothing opens by itself.
  let answer = () => {};
  const held = () => new Promise<void>((resolve) => { answer = resolve; });
  let waiting = held();
  const draft = /\/pos\/returns(\/\d+)?$/;
  let sent = 0;
  await browser.route(draft, async (route) => {
    if (route.request.method === 'GET') return route.continue();
    sent += 1;
    await waiting;
    return route.continue();
  });
  await main.getByRole('button', 'تأكيد القرار').tap();
  await expect.poll(() => sent).toBe(1);
  await browser.back();
  await expect(recent).toBeVisible();
  answer();
  await expect(recent.getByRole('button', 'إرجاع من ' + invoice)).toBeEnabled();
  await expect(heading).toHaveCount(0);
  await expect(refund).toHaveCount(0);
  await browser.unroute(draft);

  // The receipt is asked for, and the manager goes to the till before it comes.
  waiting = held();
  let asked = 0;
  const lookup = /\/pos\/return-sales\?/;
  await browser.route(lookup, async (route) => { asked += 1; await waiting; await route.continue(); });
  await recent.getByRole('button', 'إرجاع من ' + invoice).tap();
  await expect.poll(() => asked).toBe(1);
  await screen.getByRole('navigation', 'القائمة الرئيسية').getByRole('link', 'بيع حضوري').tap();
  await expect(browser).toHaveURL(/\/store\/pos/);
  const came = browser.waitForResponse(lookup);
  answer();
  await came;
  await expect(main.getByRole('button', 'إضافة Mosaic Mirror')).toBeEnabled({ timeout: 15_000 });
  await expect(browser).toHaveURL(/\/store\/pos/);
  await browser.unroute(lookup);
});

test('a receipt opened by its number goes on with its draft, and a finished one says so', { session: 'store-manager' }, async ({ app, browser, screen }) => {
  await browser.setViewport({ width: 1440, height: 900 });
  await app.open('/store/returns');
  const main = screen.getByRole('main');
  const field = main.getByLabel('رقم الطلب أو فاتورة بيع الفرع');
  const refund = screen.getByRole('dialog', 'ردّ المبلغ');
  const commit = main.getByRole('button', 'تأكيد القرار');
  await expect(field).toBeVisible({ timeout: 15_000 });
  const tray = await product(browser, 'Stock Transfer Test Tray');
  const invoice = await sell(browser, [{ id: tray.id, quantity: 1 }], '30.00');
  await app.open('/store/returns');
  await field.fill(invoice);
  await field.press('Enter');
  await main.getByRole('button', 'قبول: تالفة إلى التالف Stock Transfer Test Tray').tap();
  await commit.tap();
  await expect(refund).toContainText('$30');
  await refund.press('Escape');

  // The next visit starts from the number, not from the drafts.
  await app.open('/store/returns');
  await field.fill(invoice);
  await field.press('Enter');
  await expect(main.getByRole('button', 'قبول: تالفة إلى التالف Stock Transfer Test Tray')).toHaveAttribute('aria-pressed', 'true');
  await expect(main.getByText('محفوظ في المسودات. أكّد الآن أو أكمله لاحقاً.')).toBeVisible();
  await commit.tap();
  await expect(refund.getByRole('button', 'ردّ $30 للعميل')).toBeFocused();
  await pressEnter(browser);
  await expect(refund).toHaveCount(0);
  const drafts = (await browserApi(browser, '/api/store-manager/pos/returns')).payload.data;
  expect(drafts.filter((draft) => draft.sale_number === invoice)).toHaveLength(0);

  // Everything came back: no $0, no button, and where the money is written.
  await main.getByRole('button', 'عرض ' + invoice).tap();
  await expect(main.getByText('أُرجعت كل القطع.')).toBeVisible();
  await expect(main.getByText('المبلغ المُعاد ووقته في السجل اليومي.')).toBeVisible();
  await expect(commit).toHaveCount(0);
  await expect(main.getByRole('checkbox', 'تحديد الكل')).toHaveCount(0);
});

test('the draft of an online order opens on its pieces and keeps the rejection', { session: 'store-manager' }, async ({ app, browser, screen }) => {
  await browser.setViewport({ width: 1440, height: 900 });
  await app.open('/store/returns');
  const main = screen.getByRole('main');
  const field = main.getByLabel('رقم الطلب أو فاتورة بيع الفرع');
  const refund = screen.getByRole('dialog', 'ردّ المبلغ');
  await expect(field).toBeVisible({ timeout: 15_000 });
  const orders = (await browserApi(browser, '/api/store-manager/orders')).payload.data.orders;
  const number = orders.find((order) => /ORD-\d{8}-0001/.test(order.order_number)).order_number;
  await field.fill(number);
  await field.press('Enter');
  await expect(main.getByText(/^آخر يوم للإرجاع \d{2}\/\d{2}\/\d{4}$/)).toBeVisible();
  await main.getByRole('button', 'قبول: سليمة إلى المخزون Mosaic Mirror، القطعة 1').tap();
  const reject = main.getByRole('button', 'رفض الإرجاع Mosaic Mirror، القطعة 2');
  await reject.tap();
  await main.getByRole('button', 'سليمة Mosaic Mirror، القطعة 2').tap();
  await main.getByRole('button', 'تأكيد القرار').tap();
  await expect(refund.getByLabel('سبب الإرجاع')).toBeFocused();
  await refund.press('Escape');

  await app.open('/store/returns');
  await field.fill(number);
  await field.press('Enter');
  await expect(reject).toHaveAttribute('aria-pressed', 'true');
  await expect(refund).toHaveCount(0);
  await expect(main.getByText('القطع المختارة: 2، الجاهز: 2', { exact: true })).toBeVisible();
  await expect(main.getByRole('button', 'تأكيد القرار')).toBeEnabled();
  await main.getByRole('tablist', 'أقسام الإرجاع').getByRole('tab', /^المسودات/).tap();
  await main.getByRole('button', 'حذف المسودة ' + number).tap();
  await screen.getByRole('dialog', 'حذف مسودة الإرجاع').getByRole('button', 'حذف المسودة').tap();
  await expect(main.getByRole('button', 'حذف المسودة ' + number)).toHaveCount(0);
});

test('the number of a refused parcel leads to its inspection, and the keyboard keeps its place', { session: 'store-manager' }, async ({ app, browser, screen }) => {
  await browser.setViewport({ width: 1440, height: 900 });
  await app.open('/store/returns');
  const main = screen.getByRole('main');
  const field = main.getByLabel('رقم الطلب أو فاتورة بيع الفرع');
  await expect(field).toBeVisible({ timeout: 15_000 });
  const { parcels } = (await browserApi(browser, '/api/store-manager/refused-parcels')).payload.data;
  const { order_number: number } = parcels.find((parcel) => !parcel.received_at && parcel.can_receive);
  await field.fill(number);
  await field.press('Enter');
  await expect(main.getByRole('alert')).toContainText('رفض العميل هذا الطلب عند التسليم');
  await main.getByRole('button', 'افتح الطرد').press('Enter');
  await expect(main.getByRole('heading', 'فحص الطرد ' + number)).toBeFocused();
  await main.getByRole('button', 'رجوع').press('Enter');
  await main.getByRole('tab', /^طرود المندوب/).tap();
  const open = main.getByRole('button', 'استلام وفحص ' + number);
  await open.press('Enter');
  await expect(main.getByRole('heading', 'فحص الطرد ' + number)).toBeFocused();
  await browser.back();
  await expect(open).toBeFocused();

  // A piece that was already marked is work, so Back asks before it is lost.
  await open.press('Enter');
  const inspection = main.getByRole('region', 'فحص الطرد ' + number);
  await inspection.getByRole('radio', 'سليمة').first().check();
  await browser.back();
  await discardTyped(screen);
  await expect(open).toBeVisible();
  await expect(inspection).toHaveCount(0);
});

test('Back asks the online manager too before an inspection is lost', { session: 'online-manager' }, async ({ app, browser, screen }) => {
  await browser.setViewport({ width: 1440, height: 900 });
  await app.open('/store/orders?tab=returns&section=parcels');
  const main = screen.getByRole('main');
  const open = main.getByRole('button', /^استلام وفحص/).first();
  await open.tap({ timeout: 15_000 });
  const inspection = main.getByRole('region', /^فحص الطرد/);
  await inspection.getByRole('radio', 'سليمة').first().check();
  await browser.back();
  await discardTyped(screen);
  await expect(inspection).toHaveCount(0);
  await expect(open).toBeVisible();
});

test('a damaged piece of another location comes into this stock only after a question', { session: 'store-manager' }, async ({ app, browser, screen }) => {
  await browser.setViewport({ width: 1440, height: 900 });
  await app.open('/store/returns?section=damage');
  const main = screen.getByRole('main');
  const register = main.getByRole('region', /^سجل التالف المشترك/);
  const plate = register.getByRole('listitem').filter({ hasText: 'Inspected Parcel Plate' });
  await expect(register.getByRole('heading', /^بانتظار الإصلاح في مواقع أخرى/)).toBeVisible({ timeout: 15_000 });
  const status = async () => (await browserApi(browser, '/api/store-manager/damaged-inventory')).payload.data.items
    .find((item) => (item.product_name ?? item.name) === 'Inspected Parcel Plate').status;
  await plate.getByRole('button', 'استلام بعد الإصلاح').tap();
  const question = screen.getByRole('dialog', 'القطعة مسجلة في موقع آخر');
  await expect(question).toContainText('Inspected Parcel Plate');
  await expect(question).toContainText('المتجر الإلكتروني');
  await question.getByRole('button', 'تراجع').tap();
  await expect(question).toHaveCount(0);
  expect(await status()).toBe('damaged');
  await plate.getByRole('button', 'استلام بعد الإصلاح').tap();
  await question.getByRole('button', 'القطعة عندي، استلمها').tap();
  await expect(plate).toContainText('استلمها بعد الإصلاح');
  await expect(main.getByRole('heading', /^سجل التالف المشترك/)).toBeFocused();
  expect(await status()).not.toBe('damaged');
});
