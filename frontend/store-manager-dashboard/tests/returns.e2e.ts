import { test } from '@e2e-dev/web';
import { credentials, expect } from 'e2e';

// CustomerActivitySeeder creates this customer's delivered order as sequence 0001.
// Other E2E fixtures also create delivered carts, so anchor the flow to this order.
const ORDER_NUMBER = /ORD-\d{8}-0001/;
const DELIVERED = 'تم التسليم';

async function signIn(app, screen, account, navigationLabel = 'القائمة الرئيسية') {
  await app.open('/');
  await screen.getByRole('banner').getByRole('button', 'الدخول').tap();
  const main = screen.getByRole('main');
  await main.getByLabel('البريد الإلكتروني').fill(account.username);
  await main.getByLabel('كلمة المرور').fill(account.password);
  await main.getByRole('button', 'تسجيل الدخول').tap();
  await expect(screen.getByRole('navigation', navigationLabel)).toBeVisible({ timeout: 15_000 });
}

async function signOut(app, screen, main) {
  await app.open('/');
  await screen.getByRole('banner').getByRole('button', 'حسابي').tap();
  await main.getByRole('button', 'تسجيل الخروج').tap();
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
  await signIn(app, screen, customer, 'التنقل الرئيسي');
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

  await signOut(app, screen, main);
  await signIn(app, screen, branchManager);
  const branchNavigation = screen.getByRole('navigation', 'القائمة الرئيسية');
  await branchNavigation.getByRole('button', 'الإرجاعات والتالف').tap();
  await expect(main.getByRole('heading', 'الإرجاعات والتالف', { level: 1 })).toBeVisible();
  await main.getByLabel('رقم الطلب').fill(orderNumber);
  await main.getByRole('button', 'فتح الطلب').tap();
  await expect(main.getByText('طلب إرجاع مرتبط')).toBeVisible({ timeout: 10_000 });
  await main.getByRole('checkbox', 'فحص القطعة 1: Mosaic Mirror').tap();
  await main.getByRole('checkbox', 'فحص القطعة 2: Mosaic Mirror').tap();
  await main.getByLabel('قرار الوحدة 1: Mosaic Mirror').selectOption({ label: 'قبول وإعادة للسليم' });
  await main.getByLabel('قرار الوحدة 2: Mosaic Mirror').selectOption({ label: 'وعد بإحضارها لاحقاً' });
  await main.getByRole('button', 'حفظ مسودة الفحص').tap();
  await expect(main.getByRole('status').filter({ hasText: 'حُفظت مسودة الفحص' })).toContainText('حُفظت مسودة الفحص', { timeout: 10_000 });
  await main.getByRole('button', 'فتح الفاتورة').tap();
  await expect(main.getByText(/المستحق المحسوب:/)).toBeVisible();
  await expect(main.getByText(/لا توجد ملاحظات/)).toBeVisible();
  await main.getByRole('button', 'تعديل الفحص').tap();
  await main.getByLabel('قرار الوحدة 1: Mosaic Mirror').selectOption({ label: 'قبول وتسجيل كتالف' });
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
  await signIn(app, screen, onlineManager);
  const onlineNavigation = screen.getByRole('navigation', 'القائمة الرئيسية');
  await onlineNavigation.getByRole('button', 'متابعة الإرجاع والمستحقات').tap();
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
  await screen.getByRole('navigation', 'القائمة الرئيسية').getByRole('button', 'متابعة الإرجاع والمستحقات').tap();
  await expectRtlViewport(browser, 390);
  await expect.poll(() => browser.evaluate(() => {
    const sidebar = document.querySelector('[aria-label="القائمة الجانبية"]');
    const bounds = sidebar?.getBoundingClientRect();
    return !bounds || bounds.right <= 0 || bounds.left >= window.innerWidth;
  })).toBe(true);
  await app.screenshot('return-followups-mobile');
});
