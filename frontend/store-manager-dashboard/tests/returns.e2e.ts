import { test } from '@e2e-dev/web';
import { credentials, expect } from 'e2e';
import { signInStaff } from './support/staffSignIn';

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

  await main.getByRole('checkbox', 'طلب إرجاع القطعة 1 من Mosaic Mirror').tap();
  await main.getByRole('checkbox', 'طلب إرجاع القطعة 2 من Mosaic Mirror').tap();
  await main.getByLabel('سبب طلب الإرجاع للقطعة 2').selectOption({ label: 'تلف عند الوصول' });
  await main.getByLabel('ملاحظة القطعة 2').fill('وصلت هذه القطعة وبها كسر صغير.');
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
  const followup = promises.getByRole('article').filter({ hasText: 'Mosaic Mirror' }).filter({ hasText: 'القطعة ٢' });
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
