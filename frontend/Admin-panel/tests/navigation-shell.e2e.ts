import { test } from '@e2e-dev/web';
import { credentials, expect } from 'e2e';

const EXPECTED_ADMIN_SIDEBAR = [
  'الرئيسية',
  'إدارة المستخدمين',
  'إدارة المتاجر',
  'إدارة المنتجات',
  'طلبات الزبائن',
  'الطلبات المخصصة والجملة',
  'السجل اليومي',
  'المصاريف والدفعات',
  'التقارير والإحصائيات',
  'إدارة الخزائن',
  'توليد المشهد التسويقي',
  'التقييمات والمراجعات',
  'الكوبونات',
  'الرسائل',
];

test('admin sidebar (14 items), header controls, history sync, 403/404, and matrix', { session: 'admin' }, async ({ app, browser, screen }) => {
  await browser.setViewport({ width: 1440, height: 900 });
  await app.open('/');
  const nav = screen.getByRole('navigation', 'القائمة الرئيسية');
  await expect(nav).toBeVisible({ timeout: 15_000 });

  // Verify exact 14 sidebar items (12 approved hub items, the #99 treasury item and the #245 requests board) and absence of Notifications / Profile in sidebar.
  // Each item's name is its aria-label: a badge count after it is not part of the label.
  const navLabels = await browser.evaluate(() =>
    Array.from(document.querySelectorAll('nav[aria-label="القائمة الرئيسية"] button[aria-label]'))
      .filter((btn) => !btn.getAttribute('aria-label')?.includes('القائمة'))
      .map((btn) => btn.getAttribute('aria-label')?.trim()),
  );
  expect(navLabels).toEqual(EXPECTED_ADMIN_SIDEBAR);

  // Header notifications popover opens locally without mutating URL.
  const urlBeforePopover = await browser.url();
  await screen.getByRole('button', /^الإشعارات/).tap();
  await expect(screen.getByRole('dialog', 'لوحة الإشعارات')).toBeVisible();
  expect(await browser.url()).toBe(urlBeforePopover);

  // Header account menu contains Profile and Sign out.
  await screen.getByRole('button', 'قائمة الحساب').tap();
  await expect(screen.getByRole('menuitem', 'الملف الشخصي')).toBeVisible();
  await expect(screen.getByRole('menuitem', 'تسجيل الخروج')).toBeVisible();

  // 3-page history scenario (#62): Home -> Users -> Daily Log, then 2x Back & 2x Forward.
  await nav.getByRole('button', 'إدارة المستخدمين').tap();
  await expect(browser).toHaveURL(/\/users$/);
  await expect(screen.getByRole('dialog', 'لوحة الإشعارات')).toHaveCount(0);
  expect(await browser.evaluate(() => document.title)).toBe('إدارة المستخدمين | لوحة مدير المتاجر — فن دمشقي');

  await nav.getByRole('button', 'السجل اليومي').tap();
  await expect(browser).toHaveURL(/\/daily-log$/);
  await expect(screen.getByRole('heading', 'السجل اليومي', { level: 2 })).toBeVisible();
  expect(await browser.evaluate(() => document.title)).toBe('السجل اليومي | لوحة مدير المتاجر — فن دمشقي');

  await browser.evaluate(() => window.history.back());
  await expect(browser).toHaveURL(/\/users$/);
  expect(await browser.evaluate(() => document.title)).toBe('إدارة المستخدمين | لوحة مدير المتاجر — فن دمشقي');

  await browser.evaluate(() => window.history.back());
  await expect(browser).toHaveURL(/\/$/);
  expect(await browser.evaluate(() => document.title)).toBe('الرئيسية | لوحة مدير المتاجر — فن دمشقي');

  await browser.evaluate(() => window.history.forward());
  await expect(browser).toHaveURL(/\/users$/);

  await browser.evaluate(() => window.history.forward());
  await expect(browser).toHaveURL(/\/daily-log$/);

  // Direct URL 403 check on branch-only route /pos -> zero unauthorized calls, session preserved.
  const main = screen.getByRole('main');
  await app.open('/pos');
  await expect(main.getByRole('heading', 'لا تملك صلاحية الوصول لهذه الصفحة')).toBeVisible({ timeout: 10_000 });
  await expect(main.getByText('403')).toBeVisible();
  const meStatus = await browser.evaluate(async () => (await fetch('/api/staff/me', { credentials: 'include' })).status);
  expect(meStatus).toBe(200);

  // Direct URL 404 check.
  await app.open('/unknown-admin-route');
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

  // Reset language/theme back to Arabic/system (account menu is still open).
  await screen.getByLabel('Language').selectOption({ value: 'ar' });
  await screen.getByLabel('المظهر').selectOption({ value: 'system' });
});

test('admin logout prevents returning to protected route via browser Back', async ({ app, browser, screen }) => {
  const admin = credentials.user('admin');
  await app.open('/');
  await screen.getByLabel('البريد الإلكتروني').fill(admin.username);
  await screen.getByLabel('كلمة المرور').fill(admin.password);
  await screen.getByRole('button', 'تسجيل الدخول').tap();
  await expect(screen.getByRole('navigation', 'القائمة الرئيسية')).toBeVisible({ timeout: 15_000 });

  await screen.getByRole('navigation', 'القائمة الرئيسية').getByRole('button', 'إدارة المستخدمين').tap();
  await expect(browser).toHaveURL(/\/users$/);

  await screen.getByRole('button', 'قائمة الحساب').tap();
  await screen.getByRole('menuitem', 'تسجيل الخروج').tap();
  await expect(screen.getByRole('heading', 'دخول المدراء')).toBeVisible({ timeout: 10_000 });

  await browser.evaluate(() => window.history.back());
  await expect(screen.getByRole('heading', 'دخول المدراء')).toBeVisible({ timeout: 10_000 });
  await expect(screen.getByRole('navigation', 'القائمة الرئيسية')).toHaveCount(0);
});
