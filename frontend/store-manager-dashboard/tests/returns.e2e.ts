import { test } from '@e2e-dev/web';
import { credentials, expect } from 'e2e';
import { browserApi, signInStaff } from './support/staffSignIn';

// CustomerActivitySeeder creates this customer's delivered order as sequence 0001.
// Other E2E fixtures also create delivered carts, so anchor the flow to this order.
const ORDER_NUMBER = /ORD-\d{8}-0001/;
const DELIVERED = 'تم التسليم';

/** Signs the customer in through the storefront's «الدخول» button. */
async function signInCustomer(app, screen, account) {
  await app.open('/');
  await screen.getByRole('banner').getByRole('button', 'الدخول').tap();
  const main = screen.getByRole('main');
  await main.getByLabel('البريد الإلكتروني').fill(account.username);
  await main.getByLabel('كلمة المرور').fill(account.password);
  await main.getByRole('button', 'تسجيل الدخول').tap();
  await expect(screen.getByRole('navigation', 'التنقل الرئيسي')).toBeVisible({ timeout: 15_000 });
}

async function signOut(app, screen, main, customer = false) {
  if (customer) {
    await app.open('/');
    await screen.getByRole('banner').getByRole('button', 'حسابي').tap();
    await main.getByRole('button', 'تسجيل الخروج').tap();
  } else {
    await screen.getByRole('button', 'قائمة الحساب').tap();
    await screen.getByRole('menuitem', 'تسجيل الخروج').tap();
    await expect(screen.getByRole('heading', 'دخول المدراء')).toBeVisible({ timeout: 10_000 });
  }
}

async function expectRtlViewport(browser, width) {
  const viewport = await browser.evaluate(() => ({
    direction: document.documentElement.dir,
    width: window.innerWidth,
  }));
  expect(viewport.direction).toBe('rtl');
  expect(viewport.width).toBe(width);
  await expect.poll(() => browser.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
}

test('customer request, branch inspection and repair, and online follow-up stay connected', async ({ app, browser, screen }) => {
  const customer = credentials.user('customer');
  const branchManager = credentials.user('manager');
  const onlineManager = credentials.user('online');
  const main = screen.getByRole('main');

  await browser.setViewport({ width: 1440, height: 900 });
  await signInCustomer(app, screen, customer);
  await main.getByRole('button', /^طلباتي\s*[٠-٩]+$/).tap();
  const deliveredOrder = main.getByRole('listitem').filter({ hasText: ORDER_NUMBER });
  await expect(deliveredOrder).toHaveCount(1, { timeout: 10_000 });
  await expect(deliveredOrder).toContainText(DELIVERED);
  await expect(deliveredOrder.getByText(ORDER_NUMBER)).toHaveCount(1);
  const orderNumber = (await deliveredOrder.getByText(ORDER_NUMBER).textContent()).trim();
  await deliveredOrder.getByRole('button', /^عرض تفاصيل الطلب ORD-/).tap();
  await expect(main.getByRole('heading', /^تفاصيل الطلب ORD-/)).toBeVisible();

  await main.getByRole('checkbox', 'طلب إرجاع المنتج 1 من Mosaic Mirror').tap();
  await main.getByRole('checkbox', 'طلب إرجاع المنتج 2 من Mosaic Mirror').tap();
  await main.getByLabel('سبب طلب الإرجاع للمنتج 2').selectOption({ label: 'تلف عند الوصول' });
  await main.getByLabel('ملاحظة المنتج 2').fill('وصلت هذه القطعة وبها كسر صغير.');
  await main.getByRole('button', 'إرسال طلب الإرجاع').tap();
  await expect(main.getByRole('status')).toContainText('طلبك قيد المتابعة', { timeout: 10_000 });
  await expect(main.getByText(/^المرجع: RET-/)).toBeVisible();
  await expectRtlViewport(browser, 1440);

  await signOut(app, screen, main, true);
  await signInStaff({ app, browser, screen }, branchManager);
  const branchNavigation = screen.getByRole('navigation', 'القائمة الرئيسية');
  await branchNavigation.getByRole('button', 'بيع حضوري').tap();
  await main.getByRole('button', 'الإرجاعات والتالف').tap();
  await expect(main.getByRole('heading', 'الإرجاعات والتالف', { level: 1 })).toBeVisible();
  await main.getByLabel('رقم الطلب').fill(orderNumber);
  await main.getByRole('button', 'فتح الطلب').tap();
  await expect(main.getByText('طلب إرجاع مرتبط')).toBeVisible({ timeout: 10_000 });
  await main.getByRole('button', 'تحديد أو إلغاء تحديد الكل').tap();
  await expect(main.getByRole('checkbox', 'فحص القطعة 1: Mosaic Mirror')).toBeChecked();
  await expect(main.getByRole('complementary', 'ملخّص الاستلام')).toContainText('Mosaic Mirror');
  await main.getByRole('button', 'تحديد أو إلغاء تحديد الكل').tap();
  await expect(main.getByRole('checkbox', 'فحص القطعة 1: Mosaic Mirror')).not.toBeChecked();
  await main.getByRole('checkbox', 'فحص القطعة 1: Mosaic Mirror').tap();
  await main.getByRole('checkbox', 'فحص القطعة 2: Mosaic Mirror').tap();
  await expect(main.getByRole('button', 'حفظ مسودة الفحص')).toBeDisabled();
  await main.getByRole('radio', 'قبول الإرجاع: Mosaic Mirror، القطعة 1').tap();
  await main.getByRole('radio', 'سليمة: Mosaic Mirror، القطعة 1').tap();
  await main.getByRole('radio', 'وعد بإحضارها لاحقاً: Mosaic Mirror، القطعة 2').tap();
  await app.screenshot('return-inspection-desktop');
  await browser.setViewport({ width: 390, height: 844 });
  await expectRtlViewport(browser, 390);
  await expect.poll(() => browser.evaluate(() => {
    const bounds = document.querySelector('[aria-label="القائمة الجانبية"]')?.getBoundingClientRect();
    return !bounds || bounds.right <= 0 || bounds.left >= window.innerWidth;
  })).toBe(true);
  await expect(screen.getByRole('navigation', 'مراجعة الاختيارات')).toContainText('قطع مختارة');
  await app.screenshot('return-inspection-mobile');
  await browser.setViewport({ width: 1440, height: 900 });
  await main.getByRole('button', 'حفظ مسودة الفحص').tap();
  await expect(main.getByRole('status').filter({ hasText: 'حُفظت مسودة الفحص' })).toContainText('حُفظت مسودة الفحص', { timeout: 10_000 });
  await browser.evaluate(() => { document.querySelector('[aria-label="بنود فاتورة الإرجاع"]')?.scrollIntoView({ block: 'start' }); window.scrollBy(0, -150); });
  await app.screenshot('return-invoice-desktop');
  await main.getByRole('button', 'فتح الفاتورة').tap();
  await expect(main.getByText(/المستحق المحسوب:/)).toBeVisible();
  await expect(main.getByRole('table', 'بنود فاتورة الإرجاع')).toContainText('Mosaic Mirror');
  await browser.evaluate(() => { document.querySelector('[aria-label="بنود فاتورة الإرجاع"]')?.scrollIntoView({ block: 'start' }); window.scrollBy(0, -150); });
  await app.screenshot('return-reopened-invoice-desktop');
  await browser.setViewport({ width: 390, height: 844 });
  await expectRtlViewport(browser, 390);
  await expect.poll(() => browser.evaluate(() => {
    const bounds = document.querySelector('[aria-label="القائمة الجانبية"]')?.getBoundingClientRect();
    return !bounds || bounds.right <= 0 || bounds.left >= window.innerWidth;
  })).toBe(true);
  await browser.evaluate(() => { document.querySelector('[aria-label="بنود فاتورة الإرجاع"]')?.scrollIntoView({ block: 'start' }); window.scrollBy(0, -150); });
  await app.screenshot('return-reopened-invoice-mobile');
  await browser.setViewport({ width: 1440, height: 900 });
  await expect(main.getByText(/لا توجد ملاحظات/)).toBeVisible();
  await main.getByRole('button', 'تعديل الفحص').tap();
  await main.getByRole('radio', 'تالفة: Mosaic Mirror، القطعة 1').tap();
  await main.getByRole('button', 'حفظ التغييرات').tap();
  await expect(main.getByText(/المستحق المحسوب:/).first()).toBeVisible();
  await main.getByLabel('المبلغ المدفوع فعلياً').fill('0');
  await main.getByRole('button', 'تأكيد الاستلام والصرف').tap();
  await expect(main.getByText(/^تم تأكيد الإرجاع · المدفوع فعلياً/)).toBeVisible({ timeout: 10_000 });
  await expect(main.getByRole('heading', 'سجل التالف المشترك')).toBeVisible();
  const damagedInventory = main.getByRole('region', 'سجل التالف المشترك');
  const damagedRecord = damagedInventory.getByRole('article').filter({ hasText: 'Mosaic Mirror' });
  await expect(damagedRecord).toContainText('بانتظار الإصلاح والفحص', { timeout: 10_000 });
  await expect(damagedRecord).toContainText('Store Manager One');
  await damagedRecord.getByRole('button', 'استلام بعد الإصلاح').tap();
  await expect(damagedRecord).toContainText('عادت إلى المخزون السليم', { timeout: 10_000 });
  await expectRtlViewport(browser, 1440);

  await signOut(app, screen, main);
  await signInStaff({ app, browser, screen }, onlineManager);
  const onlineNavigation = screen.getByRole('navigation', 'القائمة الرئيسية');
  await onlineNavigation.getByRole('button', 'طلبات الزبائن').tap();
  await screen.getByRole('tab', 'المرتجعات').tap();
  await expect(main.getByRole('heading', 'متابعة الإرجاع والمستحقات', { level: 1 })).toBeVisible();
  await main.getByLabel('بحث عن طلب إرجاع').fill(orderNumber);
  await main.getByRole('button', 'بحث').tap();
  await expect(main.getByRole('heading', 'قطع موعودة لم تصل بعد')).toBeVisible();
  const promises = main.getByRole('region', 'قطع موعودة لم تصل بعد');
  const followup = promises.getByRole('article').filter({ hasText: 'Mosaic Mirror' }).filter({ hasText: 'القطعة 2' });
  await expect(followup).toContainText(orderNumber, { timeout: 10_000 });
  await expect(main.getByText('ما دفعته الفروع في النتائج')).toBeVisible();
  await followup.getByRole('button', 'إغلاق المتابعة، احتفظ بها الزبون').tap();
  await expect(main.getByRole('status').filter({ hasText: 'أُغلقت متابعة القطعة' })).toContainText('أُغلقت متابعة القطعة', { timeout: 10_000 });
  await expect(main.getByText('مغلق')).toBeVisible({ timeout: 10_000 });

  await browser.setViewport({ width: 390, height: 844 });
  await screen.getByRole('button', 'فتح القائمة').tap();
  await screen.getByRole('navigation', 'القائمة الرئيسية').getByRole('button', 'طلبات الزبائن').tap();
  await screen.getByRole('tab', 'المرتجعات').tap();
  await expectRtlViewport(browser, 390);
  await expect.poll(() => browser.evaluate(() => {
    const sidebar = document.querySelector('[aria-label="القائمة الجانبية"]');
    const bounds = sidebar?.getBoundingClientRect();
    return !bounds || bounds.right <= 0 || bounds.left >= window.innerWidth;
  })).toBe(true);
  await app.screenshot('return-followups-mobile');
});

// #243: the returns page shows no treasury figure before an order is opened, names order
// statuses and damage reasons in Arabic, explains a non-delivered order, and lets the branch
// delete a draft return visit before confirming it.
test('the returns page speaks Arabic about orders and damage and deletes a draft visit', { session: 'store-manager' }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  await app.open('/store/returns');
  await expect(main.getByRole('heading', 'الإرجاعات والتالف', { level: 1 })).toBeVisible({ timeout: 15_000 });
  const treasury = main.getByText(/^الخزينة الحالية · /);
  await expect.soft(treasury).toHaveCount(0);

  const orders = await browserApi(browser, '/api/store-manager/orders');
  expect(orders.status).toBe(200);
  const orderNumber: string = orders.payload.data.orders.map((order) => order.order_number)
    .find((number: string) => ORDER_NUMBER.test(number));
  expect(orderNumber).toMatch(ORDER_NUMBER);

  // The server answers a lookup of an order that was not delivered with this 422
  // (CustomerReturnService::lookupOrder); stub one so the page meets it.
  let notDelivered = true;
  await browser.route('**/api/store-manager/return-orders**', async (route) => {
    if (!notDelivered) return route.continue();
    await route.fulfill({ status: 422, json: { message: 'Validation failed.', errors: { order_status: ['Only delivered orders can be returned.'] } } });
  });
  await main.getByLabel('رقم الطلب').fill(orderNumber);
  await main.getByRole('button', 'فتح الطلب').tap();
  // Why this order number cannot be opened is a field error: under «رقم الطلب», tied to it (17.3, Q52).
  const orderField = main.getByLabel('رقم الطلب');
  await expect.soft(orderField).toHaveAttribute('aria-invalid', 'true');
  const fieldError = await browser.evaluate(() => {
    const input = document.getElementById('return-order-number');
    const describedBy = input?.getAttribute('aria-describedby') ?? '';
    return describedBy ? document.getElementById(describedBy)?.textContent ?? 'no element' : 'not described';
  });
  expect.soft(fieldError).toBe('يمكن إرجاع الطلبات المسلّمة فقط');

  notDelivered = false;
  await main.getByRole('button', 'فتح الطلب').tap();
  await expect(main.getByRole('heading', `قطع الطلب ${orderNumber}`)).toBeVisible({ timeout: 10_000 });
  await expect(treasury).toHaveCount(1);
  await expect.soft(main.getByText('· تم التسليم', { exact: true })).toBeVisible();
  await expect.soft(orderField).not.toHaveAttribute('aria-invalid', 'true');

  // A refused draft save is an operation error: the app's toast says why (17.3, Q52).
  const unitLabel = await browser.evaluate(() => [...document.querySelectorAll('input[type="checkbox"][aria-label^="فحص القطعة "]')]
    .find((input) => !(input as HTMLInputElement).disabled)?.getAttribute('aria-label') ?? '');
  const [, ordinal, productName] = unitLabel.match(/^فحص القطعة (\d+): (.+)$/) ?? [];
  expect(productName).toBeTruthy();
  const unitCheckbox = main.getByRole('checkbox', unitLabel);
  await unitCheckbox.tap();
  await main.getByRole('radio', `رفض الإرجاع: ${productName}، القطعة ${ordinal}`).tap();
  await browser.route('**/api/store-manager/return-visits', async (route) => {
    if (route.request.method !== 'POST') return route.continue();
    await route.fulfill({ status: 422, json: { message: 'Validation failed.', errors: { order_status: ['Only delivered orders can be returned.'] } } });
  });
  await main.getByRole('button', 'حفظ مسودة الفحص').tap();
  const toasts = screen.getByRole('region', 'الإشعارات').getByRole('alert');
  await expect.soft(toasts.filter({ hasText: 'يمكن إرجاع الطلبات المسلّمة فقط' })).toBeVisible();
  await expect.soft(main.getByRole('alert').filter({ hasText: 'يمكن إرجاع الطلبات المسلّمة فقط' })).toHaveCount(0);
  await browser.unroute('**/api/store-manager/return-visits');
  await unitCheckbox.tap();

  await main.getByLabel('المنتج').selectOption({ label: 'Stock Transfer Test Tray' });
  await main.getByLabel('سبب التلف').selectOption({ value: 'handling_damage' });
  await main.getByRole('button', 'تسجيل التالف وخصمه').tap();
  const damaged = main.getByRole('region', 'سجل التالف المشترك').getByRole('article').filter({ hasText: 'Stock Transfer Test Tray' });
  await expect(damaged.first()).toBeVisible({ timeout: 10_000 });
  await expect.soft(damaged.first()).toContainText('تلف أثناء المناولة');
  await expect.soft(damaged.first()).not.toContainText('handling_damage');

  // A draft made through the API, as the inspection form would save it.
  const lookup = await browserApi(browser, `/api/store-manager/return-orders?order_number=${encodeURIComponent(orderNumber)}`);
  expect(lookup.status).toBe(200);
  const line = lookup.payload.data.order.items[0];
  const created = await browserApi(browser, '/api/store-manager/return-visits', 'POST', {
    order_number: orderNumber,
    items: [{ product_cart_id: line.product_cart_id, unit_ordinal: line.units.length, decision: 'rejected', reason: 'other' }],
  });
  expect(created.status).toBe(201);
  const visitId = created.payload.data.visit.id;

  await app.open('/store/returns');
  const drafts = main.getByRole('region', 'مسودات بانتظار التأكيد');
  const draft = drafts.getByRole('article').filter({ hasText: orderNumber });
  await expect(draft).toHaveCount(1, { timeout: 10_000 });
  // A failed delete is an operation error: the app's toast, not the page alert (17.3, Q52).
  await browser.route(`**/api/store-manager/return-visits/${visitId}`, async (route) => {
    if (route.request.method !== 'DELETE') return route.continue();
    await route.fulfill({ status: 500, json: { message: 'Server Error' } });
  });
  await draft.getByRole('button', 'حذف المسودة').tap();
  await screen.getByRole('dialog', 'حذف مسودة الإرجاع').getByRole('button', 'حذف المسودة').tap();
  await expect.soft(toasts.filter({ hasText: 'تعذّر حذف المسودة. حاول مرة أخرى.' })).toBeVisible({ timeout: 10_000 });
  await expect.soft(main.getByRole('alert').filter({ hasText: 'تعذّر حذف المسودة' })).toHaveCount(0);
  await expect(draft).toHaveCount(1);
  await browser.unroute(`**/api/store-manager/return-visits/${visitId}`);

  await draft.getByRole('button', 'حذف المسودة').tap();
  const confirm = screen.getByRole('dialog', 'حذف مسودة الإرجاع');
  await expect(confirm).toContainText('لا يتغير المخزون أو الخزينة');
  await confirm.getByRole('button', 'حذف المسودة').tap();
  await expect(main.getByRole('status').filter({ hasText: 'حُذفت مسودة الإرجاع' })).toBeVisible({ timeout: 10_000 });
  await expect(draft).toHaveCount(0);
  const remaining = await browserApi(browser, '/api/store-manager/return-visits');
  expect(remaining.payload.data.drafts.map((visit) => visit.id)).not.toContain(visitId);
});
