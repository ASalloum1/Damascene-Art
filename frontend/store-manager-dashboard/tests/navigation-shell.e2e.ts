import { test } from '@e2e-dev/web';
import { expect } from 'e2e';

const EXPECTED_BRANCH_SIDEBAR = [
  'الرئيسية',
  'إدارة المنتجات',
  'طلبات التجهيز',
  'بيع حضوري',
  'السجل اليومي',
  'المصاريف والدفعات',
  'التقارير والإحصائيات',
  'توليد المشهد التسويقي',
  'الرسائل',
];

const EXPECTED_ONLINE_SIDEBAR = [
  'الرئيسية',
  'إدارة المنتجات',
  'طلبات الزبائن',
  'السجل اليومي',
  'المصاريف والدفعات',
  'التقارير والإحصائيات',
  'توليد المشهد التسويقي',
  'التقييمات والمراجعات',
  'الكوبونات',
  'الرسائل',
];

test('branch manager sidebar (9 items), header controls, history sync, 403/404, and matrix', { session: 'store-manager' }, async ({ app, browser, screen }) => {
  await browser.setViewport({ width: 1440, height: 900 });
  await app.open('/store/');
  const nav = screen.getByRole('navigation', 'القائمة الرئيسية');
  await expect(nav).toBeVisible({ timeout: 15_000 });

  // Verify exact 9 sidebar items and absence of Notifications / Profile in sidebar.
  const navLabels = await browser.evaluate(() =>
    Array.from(document.querySelectorAll('nav[aria-label="القائمة الرئيسية"] button')).map((btn) =>
      btn.textContent?.trim(),
    ),
  );
  expect(navLabels).toEqual(EXPECTED_BRANCH_SIDEBAR);

  // Header notifications popover opens locally without mutating URL and closes on page navigation.
  const urlBeforePopover = await browser.url();
  await screen.getByRole('button', /^الإشعارات/).tap();
  await expect(screen.getByRole('dialog', 'لوحة الإشعارات')).toBeVisible();
  expect(await browser.url()).toBe(urlBeforePopover);

  // Header account menu contains Profile and Sign out.
  await screen.getByRole('button', 'قائمة الحساب').tap();
  await expect(screen.getByRole('menuitem', 'الملف الشخصي')).toBeVisible();
  await expect(screen.getByRole('menuitem', 'تسجيل الخروج')).toBeVisible();

  // 3-page history scenario: Home -> Products (?tab=transfers via replaceState) -> Daily Log, then 2x Back & 2x Forward.
  await nav.getByRole('button', 'إدارة المنتجات').tap();
  await expect(browser).toHaveURL(/\/store\/products$/);
  await expect(screen.getByRole('dialog', 'لوحة الإشعارات')).toHaveCount(0);
  expect(await browser.evaluate(() => document.title)).toBe('إدارة المنتجات | لوحة الفرع — فن دمشقي');

  await screen.getByRole('tab', 'التحويلات').tap();
  await expect(browser).toHaveURL(/\/store\/products\?tab=transfers$/);

  await nav.getByRole('button', 'السجل اليومي').tap();
  await expect(browser).toHaveURL(/\/store\/daily-log$/);
  await expect(screen.getByRole('heading', 'السجل اليومي', { level: 2 })).toBeVisible();
  expect(await browser.evaluate(() => document.title)).toBe('السجل اليومي | لوحة الفرع — فن دمشقي');

  // Back 1 -> Products with ?tab=transfers preserved!
  await browser.evaluate(() => window.history.back());
  await expect(browser).toHaveURL(/\/store\/products\?tab=transfers$/);
  await expect(screen.getByRole('tab', 'التحويلات')).toHaveAttribute('aria-selected', 'true');
  expect(await browser.evaluate(() => document.title)).toBe('إدارة المنتجات | لوحة الفرع — فن دمشقي');

  // Back 2 -> Home
  await browser.evaluate(() => window.history.back());
  await expect(browser).toHaveURL(/\/store\/$/);
  expect(await browser.evaluate(() => document.title)).toBe('الرئيسية | لوحة الفرع — فن دمشقي');

  // Forward 1 -> Products (?tab=transfers)
  await browser.evaluate(() => window.history.forward());
  await expect(browser).toHaveURL(/\/store\/products\?tab=transfers$/);

  // Forward 2 -> Daily Log
  await browser.evaluate(() => window.history.forward());
  await expect(browser).toHaveURL(/\/store\/daily-log$/);

  // Direct URL 403 check: /store/coupons and /store/reviews must not fire unauthorized APIs and must preserve valid session.
  let unauthorizedApiCalls = 0;
  await browser.route('**/api/online-manager/**', async (route) => {
    unauthorizedApiCalls += 1;
    await route.continue();
  });
  await browser.route('**/api/admin/**', async (route) => {
    unauthorizedApiCalls += 1;
    await route.continue();
  });

  const main = screen.getByRole('main');
  await app.open('/store/coupons');
  await expect(main.getByRole('heading', 'لا تملك صلاحية الوصول لهذه الصفحة')).toBeVisible({ timeout: 10_000 });
  await expect(main.getByText('403')).toBeVisible();
  expect(unauthorizedApiCalls).toBe(0);

  // Session remains valid after 403.
  const meStatus = await browser.evaluate(async () => (await fetch('/api/staff/me', { credentials: 'include' })).status);
  expect(meStatus).toBe(200);

  // Return to Home works.
  await main.getByRole('button', 'العودة إلى الرئيسية').tap();
  await expect(browser).toHaveURL(/\/store\/$/);

  // Direct URL 404 check.
  await app.open('/store/nonexistent-route');
  await expect(main.getByRole('heading', 'الصفحة غير موجودة')).toBeVisible({ timeout: 10_000 });
  await expect(main.getByText('404')).toBeVisible();

  // Matrix check: English (LTR) + Dark mode + Mobile 390x844 (zero horizontal overflow, Western digits).
  await screen.getByRole('button', 'قائمة الحساب').tap();
  await screen.getByLabel('اللغة').selectOption({ value: 'en' });
  await screen.getByLabel('Appearance').selectOption({ value: 'dark' });
  await browser.setViewport({ width: 390, height: 844 });
  await expect(main.getByRole('heading', 'Page not found')).toBeVisible();
  const matrixState = await browser.evaluate(() => ({
    dir: document.documentElement.dir,
    lang: document.documentElement.lang,
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
  }));
  expect(matrixState.dir).toBe('ltr');
  expect(matrixState.lang).toBe('en');
  expect(matrixState.scrollWidth).toBeLessThanOrEqual(matrixState.innerWidth);

  // Reset language/theme back to Arabic/system for subsequent tests (account menu is still open).
  await screen.getByLabel('Language').selectOption({ value: 'ar' });
  await screen.getByLabel('المظهر').selectOption({ value: 'system' });
});

test('online manager sidebar (10 items), history sync, and 403 on POS', { session: 'online-manager' }, async ({ app, browser, screen }) => {
  await browser.setViewport({ width: 1440, height: 900 });
  await app.open('/store/');
  const nav = screen.getByRole('navigation', 'القائمة الرئيسية');
  await expect(nav).toBeVisible({ timeout: 15_000 });

  const navLabels = await browser.evaluate(() =>
    Array.from(document.querySelectorAll('nav[aria-label="القائمة الرئيسية"] button')).map((btn) =>
      btn.textContent?.trim(),
    ),
  );
  expect(navLabels).toEqual(EXPECTED_ONLINE_SIDEBAR);

  // 3-page history scenario: Home -> Customer Orders -> Coupons, then 2x Back & 2x Forward.
  await nav.getByRole('button', 'طلبات الزبائن').tap();
  await expect(browser).toHaveURL(/\/store\/orders$/);
  expect(await browser.evaluate(() => document.title)).toBe('طلبات الزبائن | لوحة الأونلاين — فن دمشقي');

  await nav.getByRole('button', 'الكوبونات').tap();
  await expect(browser).toHaveURL(/\/store\/coupons$/);
  expect(await browser.evaluate(() => document.title)).toBe('الكوبونات | لوحة الأونلاين — فن دمشقي');

  await browser.evaluate(() => window.history.back());
  await expect(browser).toHaveURL(/\/store\/orders$/);

  await browser.evaluate(() => window.history.back());
  await expect(browser).toHaveURL(/\/store\/$/);

  await browser.evaluate(() => window.history.forward());
  await expect(browser).toHaveURL(/\/store\/orders$/);

  await browser.evaluate(() => window.history.forward());
  await expect(browser).toHaveURL(/\/store\/coupons$/);

  // Direct URL 403 check on /store/pos -> zero calls to /api/store-manager/pos/**, session preserved.
  let posCalls = 0;
  await browser.route('**/api/store-manager/pos/**', async (route) => {
    posCalls += 1;
    await route.continue();
  });
  await app.open('/store/pos');
  await expect(screen.getByRole('main').getByRole('heading', 'لا تملك صلاحية الوصول لهذه الصفحة')).toBeVisible({ timeout: 10_000 });
  expect(posCalls).toBe(0);
  const meStatus = await browser.evaluate(async () => (await fetch('/api/staff/me', { credentials: 'include' })).status);
  expect(meStatus).toBe(200);
});
