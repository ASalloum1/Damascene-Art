import { expectMobileDrawerClosed, openFromRail } from './support/staffShell.ts';
import { test } from '@e2e-dev/web';
import { unsavedForms } from '../../tests/support/unsavedText.mjs';
import { growingNoteProblems } from '../../tests/support/growingNote.mjs';
import { credentials, expect } from 'e2e';
import { browserApi, signInStaff } from './support/staffSignIn';

// CustomerActivitySeeder creates this customer's delivered order as sequence 0001.
// Other E2E fixtures also create delivered carts, so anchor the flow to this order.
const ORDER_NUMBER = /ORD-\d{8}-0001/;
const DELIVERED = 'تم التسليم';

/** Signs the customer in through the storefront's account menu. */
async function signInCustomer(app, screen, account) {
  await app.open('/');
  // The storefront header opens the account menu (#253); its «تسجيل الدخول» item opens the form.
  await screen.getByRole('banner').getByRole('button', 'الدخول قائمة الحساب').tap();
  await screen.getByRole('banner').getByRole('link', 'تسجيل الدخول').tap();
  const main = screen.getByRole('main');
  await main.getByLabel('البريد الإلكتروني').fill(account.username);
  await main.getByLabel('كلمة المرور').fill(account.password);
  await main.getByRole('button', 'تسجيل الدخول').tap();
  await expect(screen.getByRole('navigation', 'التنقل الرئيسي')).toBeVisible({ timeout: 15_000 });
}

async function signOut(app, screen, main, customer = false) {
  if (customer) {
    await app.open('/');
    await screen.getByRole('banner').getByRole('button', /^(?!الدخول ).+ قائمة الحساب$/).tap();
    await screen.getByRole('banner').getByRole('link', 'حسابي').tap();
    await main.getByRole('button', 'تسجيل الخروج').tap();
  } else {
    await screen.getByRole('button', 'قائمة الحساب').tap();
    await screen.getByRole('button', 'تسجيل الخروج').tap();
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
  await main.getByRole('button', /^طلباتي\s*[0-9]+$/).tap();
  const deliveredOrder = main.getByRole('listitem').filter({ hasText: ORDER_NUMBER });
  await expect(deliveredOrder).toHaveCount(1, { timeout: 10_000 });
  await expect(deliveredOrder).toContainText(DELIVERED);
  await expect(deliveredOrder.getByText(ORDER_NUMBER)).toHaveCount(1);
  const orderNumber = (await deliveredOrder.getByText(ORDER_NUMBER).textContent()).trim();
  await deliveredOrder.getByRole('button', /^عرض الطلب ORD-/).tap();
  await expect(main.getByRole('heading', /^الطلب ORD-/)).toBeVisible({ timeout: 10_000 });

  // The approved account port (#253) asks for the return in a dialog, one reason per unit.
  await main.getByRole('button', 'طلب إرجاع اختياري').tap();
  const returnDialog = screen.getByRole('dialog', 'طلب إرجاع اختياري');
  await returnDialog.getByRole('checkbox', 'طلب إرجاع الوحدة 1 من Mosaic Mirror').check();
  await returnDialog.getByRole('combobox', 'سبب طلب الإرجاع للوحدة 1').selectOption({ label: 'رغبة العميل' });
  await returnDialog.getByRole('checkbox', 'طلب إرجاع الوحدة 2 من Mosaic Mirror').check();
  await returnDialog.getByRole('combobox', 'سبب طلب الإرجاع للوحدة 2').selectOption({ label: 'تلف عند الوصول' });
  await returnDialog.getByLabel('ملاحظة الوحدة 2').fill('وصلت هذه القطعة وبها كسر صغير.');
  await returnDialog.getByRole('button', 'إرسال طلب الإرجاع').tap();
  await expect(main.getByRole('status')).toContainText('طلبك قيد المتابعة', { timeout: 10_000 });
  await expect(main.getByText(/^المرجع: RET-/)).toBeVisible();
  await expectRtlViewport(browser, 1440);

  await signOut(app, screen, main, true);
  await signInStaff({ app, browser, screen }, branchManager);
  await openFromRail(screen, 'بيع حضوري');
  await main.getByRole('button', 'الإرجاعات والتالف').tap();
  // The shell header names the returns desk; the desk itself has no h1 (approved port, 4f95fc67).
  await expect(screen.getByRole('heading', 'الإرجاعات والتالف', { level: 1 })).toBeVisible();
  await expect(main.getByRole('navigation', 'أقسام الإرجاع')).toBeVisible();
  // The approved desk (4f95fc67, #272 round 6): pieces are toggles, «تأكيد القرار» saves the
  // draft and opens the refund window, and the receipt summary aside is gone.
  await main.getByLabel('رقم الطلب أو فاتورة بيع الفرع').fill(orderNumber);
  await main.getByRole('button', 'بحث').tap();
  await expect(main.getByText(/^طلب إرجاع مرتبط RET-/)).toBeVisible({ timeout: 10_000 });
  const piece1 = main.getByRole('checkbox', 'Mosaic Mirror، القطعة 1');
  const piece2 = main.getByRole('checkbox', 'Mosaic Mirror، القطعة 2');
  const confirmDecision = main.getByRole('button', 'تأكيد القرار');
  await main.getByRole('button', 'تحديد الكل').tap();
  await expect(piece1).toBeChecked();
  await expect(piece2).toBeChecked();
  await expect(main.getByText(/^بقي استكمال \d+ من \d+ قطع مختارة\.$/)).toBeVisible();
  await main.getByRole('button', 'إلغاء تحديد الكل').tap();
  await expect(piece1).not.toBeChecked();
  await piece1.tap();
  await piece2.tap();
  await expect(confirmDecision).toBeDisabled();
  await main.getByRole('button', 'سليمة Mosaic Mirror، القطعة 1').tap();
  await main.getByRole('button', 'قبول الإرجاع Mosaic Mirror، القطعة 1').tap();
  await main.getByRole('button', 'إحضار لاحقاً Mosaic Mirror، القطعة 2').tap();
  const pieceRefund = main.getByRole('textbox', 'مبلغ الردّ Mosaic Mirror، القطعة 1');
  await expect(pieceRefund).toHaveValue('85.50');
  await expect(main.getByRole('textbox', /^مبلغ الردّ/)).toHaveCount(1);
  await pieceRefund.fill('85.51');
  await expect(pieceRefund).toHaveAttribute('aria-invalid', 'true');
  await expect(confirmDecision).toBeDisabled();
  await pieceRefund.fill('12.35');
  await expect(main.getByText('كل القطع جاهزة. راجع القرارات ثم أكّد.')).toBeVisible();
  await app.screenshot('return-inspection-desktop');
  await browser.setViewport({ width: 390, height: 844 });
  await expectRtlViewport(browser, 390);
  await expectMobileDrawerClosed(screen);
  await expect(main.getByText(/^القطع المختارة: 2، الجاهز: 2$/)).toBeVisible();
  await expect(screen.getByRole('navigation', 'مراجعة الاختيارات')).toContainText('قطعتان مختارتان، الجاهز: 2');
  await app.screenshot('return-inspection-mobile');
  await browser.setViewport({ width: 1440, height: 900 });
  await confirmDecision.tap();
  // The refund window is open over the page, which is hidden from the reader until it closes.
  await expect(browser.locator('main [role="status"]').filter({ hasText: 'حُفظت مسودة الفحص' })).toBeVisible({ timeout: 10_000 });
  const refund = screen.getByRole('dialog', 'ردّ المبلغ');
  const invoiceLines = refund.getByRole('list', 'بنود فاتورة الإرجاع');
  await expect(invoiceLines).toContainText('Mosaic Mirror');
  await expect(invoiceLines).toContainText('$12.35');
  await expect(refund.getByRole('region', 'ملخّص الصرف')).toContainText('$12.35');
  await expect(refund).toContainText('قطعة واحدة موعودة خارج الفاتورة.');
  await app.screenshot('return-invoice-desktop');

  // Review the restored decisions before opening the same invoice again.
  await refund.press('Escape');
  await expect(refund).toHaveCount(0);
  await main.getByRole('navigation', 'أقسام الإرجاع').getByRole('button', /^المسودات/).tap();
  const savedDraft = main.getByRole('region', 'مسودات بانتظار التأكيد').getByRole('article').filter({ hasText: orderNumber });
  await savedDraft.getByRole('button', 'فتح الفاتورة').tap();
  await expect(main.getByRole('button', 'قبول الإرجاع Mosaic Mirror، القطعة 1')).toHaveAttribute('aria-pressed', 'true');
  await expect(main.getByRole('button', 'إحضار لاحقاً Mosaic Mirror، القطعة 2')).toHaveAttribute('aria-pressed', 'true');
  await expect(pieceRefund).toHaveValue('12.35');
  await confirmDecision.tap();
  await expect(invoiceLines).toContainText('Mosaic Mirror', { timeout: 10_000 });
  await expect(refund.getByText('قيمة القطع المقبولة')).toBeVisible();
  await browser.evaluate(() => { document.querySelector('[aria-label="بنود فاتورة الإرجاع"]')?.scrollIntoView({ block: 'start' }); });
  await app.screenshot('return-reopened-invoice-desktop');
  await browser.setViewport({ width: 390, height: 844 });
  await expectRtlViewport(browser, 390);
  await browser.evaluate(() => { document.querySelector('[aria-label="بنود فاتورة الإرجاع"]')?.scrollIntoView({ block: 'start' }); });
  await app.screenshot('return-reopened-invoice-mobile');
  await browser.setViewport({ width: 1440, height: 900 });
  await expect(refund.getByLabel(/^(ملاحظة المدير|تفاصيل السبب)/)).toHaveValue('');

  // Back to the pieces: the sellable piece becomes damaged, then the payout.
  await refund.getByRole('button', 'العودة لتعديل القطع').tap();
  await expect(refund).toHaveCount(0);
  await main.getByRole('button', 'تالفة Mosaic Mirror، القطعة 1').tap();
  await main.getByRole('button', 'قبول الإرجاع Mosaic Mirror، القطعة 1').tap();
  await pieceRefund.fill('0');
  await confirmDecision.tap();
  await expect(refund.getByText('قيمة القطع المقبولة')).toBeVisible({ timeout: 10_000 });
  await expect(invoiceLines).toContainText('تالفة');
  await expect(invoiceLines).toContainText('$0');
  await refund.getByLabel(/^(ملاحظة المدير|تفاصيل السبب)/).fill('استلام دون صرف');
  // #179: a typed note asks before it is lost; the payout saves it, so nothing asks after it.
  expect(await unsavedForms(browser)).toBeGreaterThan(0);
  await refund.getByRole('button', 'ردّ المبلغ').tap();
  await expect(refund.getByRole('status').filter({ hasText: 'تم تسجيل الاستلام بلا صرف.' })).toBeVisible({ timeout: 10_000 });
  expect(await unsavedForms(browser)).toBe(0);
  await expect(browser.locator('main [role="status"]').filter({ hasText: 'تم تأكيد الإرجاع. المبلغ المدفوع فعلياً:' })).toBeVisible();
  await expect(refund.getByRole('region', 'ملخّص الصرف')).toContainText('$0');
  await refund.press('Escape');
  await expect(refund).toHaveCount(0);
  await expect(main.getByLabel('رقم الطلب أو فاتورة بيع الفرع')).toHaveValue('');
  await expect(main.getByRole('heading', 'منتجات الطلب ' + orderNumber)).toHaveCount(0);
  await main.getByRole('navigation', 'أقسام الإرجاع').getByRole('button', /^التالف/).tap();
  await expect(main.getByRole('heading', /^سجل التالف المشترك/)).toBeVisible();
  const damagedInventory = main.getByRole('region', /^سجل التالف المشترك/);
  const damagedRecord = damagedInventory.getByRole('article').filter({ hasText: 'Mosaic Mirror' });
  await expect(damagedRecord).toContainText('بانتظار الإصلاح والفحص', { timeout: 10_000 });
  await expect(damagedRecord).toContainText('Store Manager One');
  await damagedRecord.getByRole('button', 'استلام بعد الإصلاح').tap();
  await expect(damagedRecord).toContainText('عادت إلى المخزون السليم', { timeout: 10_000 });
  await expectRtlViewport(browser, 1440);

  await signOut(app, screen, main);
  await signInStaff({ app, browser, screen }, onlineManager);
  await openFromRail(screen, 'طلبات العملاء');
  await main.getByRole('tab', 'المرتجعات').tap();
  await expect(main.getByRole('tab', 'المرتجعات', { exact: true })).toHaveAttribute('aria-selected', 'true');
  await main.getByRole('button', /قطع موعودة/).tap();
  await main.getByRole('searchbox', 'بحث').fill(orderNumber);
  await main.getByRole('button', 'بحث').tap();
  await expect(main.getByRole('heading', /قطع موعودة/)).toBeVisible();
  const followup = main.getByRole('article').filter({ hasText: 'Mosaic Mirror' }).filter({ hasText: 'القطعة 2' });
  await expect(followup).toContainText(orderNumber, { timeout: 10_000 });
  await followup.getByRole('button', 'احتفظ بها العميل (إغلاق)').tap();
  await followup.getByRole('button', 'تأكيد الإغلاق').tap();
  await expect(screen.getByRole('alert').filter({ hasText: 'أُغلقت متابعة القطعة' })).toBeVisible({ timeout: 10_000 });
  await expect(main.getByText('لا توجد قطع موعودة مفتوحة.')).toBeVisible();
  await main.getByRole('button', /طلبات الإرجاع/).tap();
  const request = main.getByRole('article').filter({ hasText: orderNumber });
  await expect(request.getByText('مغلق')).toBeVisible({ timeout: 10_000 });
  await expect(request.getByText('احتفظ بها العميل')).toBeVisible();
  await expect(request.getByText('إجمالي ما دُفع للعميل في الفروع')).toBeVisible();

  await browser.setViewport({ width: 390, height: 844 });
  await screen.getByRole('button', 'فتح القائمة').tap();
  await openFromRail(screen, 'طلبات العملاء');
  await main.getByRole('tab', 'المرتجعات').tap();
  await main.getByRole('button', /طلبات الإرجاع/).tap();
  await expectRtlViewport(browser, 390);
  await expectMobileDrawerClosed(screen);
  await app.screenshot('return-followups-mobile');
});

// #243: the returns page shows no treasury figure before an order is opened, names order
// statuses and damage reasons in Arabic, explains a non-delivered order, and lets the branch
// delete a draft return visit before confirming it.
test('the returns page speaks Arabic about orders and damage and deletes a draft visit', { session: 'store-manager' }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  await app.open('/store/returns');
  // The shell header names the returns desk; the desk itself has no h1 (approved port, 4f95fc67).
  await expect(screen.getByRole('heading', 'الإرجاعات والتالف', { level: 1 })).toBeVisible({ timeout: 15_000 });
  await expect(main.getByRole('navigation', 'أقسام الإرجاع')).toBeVisible();
  // The approved desk shows the branch cash balance only in the refund window.
  const treasury = screen.getByText('رصيد الخزينة الحالي');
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
  const orderField = main.getByLabel('رقم الطلب أو فاتورة بيع الفرع');
  await orderField.fill(orderNumber);
  await main.getByRole('button', 'بحث').tap();
  // Why this order number cannot be opened is a field error: under the order field, tied to it (17.3, Q52).
  await expect.soft(orderField).toHaveAttribute('aria-invalid', 'true');
  const fieldError = await browser.evaluate(() => {
    const input = document.getElementById('number');
    const describedBy = input?.getAttribute('aria-describedby') ?? '';
    return describedBy ? document.getElementById(describedBy)?.textContent ?? 'no element' : 'not described';
  });
  expect.soft(fieldError).toBe('يمكن إرجاع الطلبات المسلّمة فقط');

  notDelivered = false;
  await main.getByRole('button', 'بحث').tap();
  await expect(main.getByRole('heading', `منتجات الطلب ${orderNumber}`)).toBeVisible({ timeout: 10_000 });
  await expect(treasury).toHaveCount(0);
  await expect.soft(main.getByText('طلب مسلّم للعميل.', { exact: true })).toBeVisible();
  await expect.soft(orderField).not.toHaveAttribute('aria-invalid', 'true');

  // A refused draft save is an operation error: the app's toast says why (17.3, Q52).
  const unitLabel = await browser.evaluate(() => {
    const input = [...document.querySelectorAll('.piece input[type="checkbox"]')]
      .find((box) => !(box as HTMLInputElement).disabled);
    return input ? document.querySelector(`label[for="${input.id}"]`)?.textContent ?? '' : '';
  });
  expect(unitLabel).toBeTruthy();
  const unitCheckbox = main.getByRole('checkbox', unitLabel);
  await unitCheckbox.tap();
  await main.getByRole('button', `سليمة ${unitLabel}`).tap();
  await main.getByRole('button', `رفض الإرجاع ${unitLabel}`).tap();
  await browser.route('**/api/store-manager/return-visits', async (route) => {
    if (route.request.method !== 'POST') return route.continue();
    await route.fulfill({ status: 422, json: { message: 'Validation failed.', errors: { order_status: ['Only delivered orders can be returned.'] } } });
  });
  await main.getByRole('button', 'تأكيد القرار').tap();
  const toasts = screen.getByRole('region', 'الإشعارات').getByRole('alert');
  await expect.soft(toasts.filter({ hasText: 'يمكن إرجاع الطلبات المسلّمة فقط' })).toBeVisible();
  await expect.soft(main.getByRole('alert').filter({ hasText: 'يمكن إرجاع الطلبات المسلّمة فقط' })).toHaveCount(0);
  await browser.unroute('**/api/store-manager/return-visits');
  await unitCheckbox.tap();

  // In-store damage is recorded from «التالف» through the product picker.
  const sections = main.getByRole('navigation', 'أقسام الإرجاع');
  await sections.getByRole('button', /^التالف/).tap();
  await main.getByRole('button', 'إتلاف منتج').tap();
  const damageDialog = screen.getByRole('dialog', 'تسجيل تلف داخل الفرع');
  await damageDialog.getByRole('button', 'اختر المنتج').tap();
  const picker = screen.getByRole('dialog', 'اختيار المنتج');
  await picker.getByLabel('ابحث عن المنتج بالاسم أو الرقم').fill('Stock Transfer Test Tray');
  await picker.getByRole('option', /Stock Transfer Test Tray/).tap();
  await damageDialog.getByLabel('سبب التلف').selectOption({ value: 'handling_damage' });
  expect.soft(await growingNoteProblems(browser, damageDialog.getByLabel('ملاحظة اختيارية'))).toEqual([]);
  await damageDialog.getByRole('button', 'تسجيل التالف وخصمه').tap();
  await expect(damageDialog).toHaveCount(0, { timeout: 10_000 });
  const damaged = main.getByRole('region', /^سجل التالف المشترك/).getByRole('article').filter({ hasText: 'Stock Transfer Test Tray' });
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
  await sections.getByRole('button', /^المسودات/).tap();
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

// in-store-return prototype at phone width: only the «مراجعة الاختيارات» bar is fixed. The decision
// panel sits in the flow after the pieces, so it never covers a piece's controls.
test('at phone width only the review bar is fixed and the decision panel covers no piece', { session: 'store-manager' }, async ({ app, browser, screen }) => {
  await browser.setViewport({ width: 390, height: 844 });
  const main = screen.getByRole('main');
  await app.open('/store/returns');
  const orders = await browserApi(browser, '/api/store-manager/orders');
  const orderNumber: string = orders.payload.data.orders.map((order) => order.order_number)
    .find((number: string) => ORDER_NUMBER.test(number));
  await main.getByLabel('رقم الطلب أو فاتورة بيع الفرع').fill(orderNumber);
  await main.getByRole('button', 'بحث').tap();
  await expect(main.getByRole('heading', `منتجات الطلب ${orderNumber}`)).toBeVisible({ timeout: 10_000 });
  const units: string[] = await browser.evaluate(() => [...document.querySelectorAll('.piece input[type="checkbox"]')]
    .filter((box) => !(box as HTMLInputElement).disabled)
    .map((box) => document.querySelector(`label[for="${box.id}"]`)?.textContent ?? ''));
  expect(units.length).toBeGreaterThan(1);
  for (const unit of units.slice(0, 2)) {
    await main.getByRole('checkbox', unit).tap();
    await main.getByRole('button', `سليمة ${unit}`).tap();
    await main.getByRole('button', `قبول الإرجاع ${unit}`).tap();
  }
  const review = screen.getByRole('navigation', 'مراجعة الاختيارات');
  await expect(review).toContainText('قطعتان مختارتان، الجاهز: 2');

  const layout = await browser.evaluate(() => {
    document.querySelector('.piece')!.scrollIntoView({ block: 'start' });
    const visible = (node: Element) => node.getClientRects().length > 0;
    const pinned = [...document.querySelectorAll('.receipt63 *')]
      .filter((node) => visible(node) && ['fixed', 'sticky'].includes(getComputedStyle(node).position))
      .map((node) => node.className);
    const panel = document.querySelector('.decision-bar')!.getBoundingClientRect();
    const covered = [...document.querySelectorAll('.piece button, .piece input')].filter((control) => {
      const box = control.getBoundingClientRect();
      return box.height > 0 && box.bottom > panel.top && box.top < panel.bottom && box.right > panel.left && box.left < panel.right;
    }).length;
    return { pinned, covered };
  });
  expect(layout).toEqual({ pinned: ['mobile-review'], covered: 0 });

  // The bar's button still brings «تأكيد القرار» into view and focuses it.
  await review.getByRole('button', 'مراجعة الاختيارات').tap();
  await expect(main.getByRole('button', 'تأكيد القرار')).toBeFocused();
});
