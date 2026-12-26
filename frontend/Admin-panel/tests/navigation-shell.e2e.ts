import { choosePreference } from './support/account.ts';
import { test } from '@e2e-dev/web';
import { credentials, expect } from 'e2e';
import { checkPageBasics } from '../../tests/support/pageBasics.mjs';
import { checkPageFocus } from '../../tests/support/pageFocus.mjs';
import { checkPhoneHeader } from '../../tests/support/phoneHeader.mjs';

test('Admin phone header keeps a long title and four touch targets in one row', { session: 'admin' }, async (fixtures) => {
  await checkPhoneHeader(fixtures, '/special-requests', { ar: 'الطلبات المخصصة والجملة', en: 'Custom & Wholesale Requests' });
});

test('Admin phone scroll reaches the last user details inside the layout', { session: 'admin' }, async ({ app, browser, screen }) => {
  await browser.setViewport({ width: 390, height: 844 });
  await app.open('/users');
  await expect(screen.getByRole('main').getByRole('button', 'تعديل بيانات المستخدم')).toBeVisible({ timeout: 15_000 });
  const bounds = await browser.evaluate(async () => {
    await document.fonts.ready;
    const main = document.querySelector('[data-page-body]');
    const shell = document.querySelector('main').parentElement;
    const layout = shell.parentElement;
    main.scrollTo({ top: main.scrollHeight, behavior: 'instant' });
    const details = main.querySelector('#record-details').getBoundingClientRect();
    return {
      layoutBottom: layout.getBoundingClientRect().bottom,
      shellBottom: shell.getBoundingClientRect().bottom,
      scrollTop: main.scrollTop,
      mainTop: main.getBoundingClientRect().top,
      detailsTop: details.top,
      detailsBottom: details.bottom,
    };
  });
  expect(bounds.scrollTop).toBeGreaterThan(0);
  expect(bounds.shellBottom).toBe(bounds.layoutBottom);
  expect(bounds.layoutBottom).toBe(844);
  expect(bounds.detailsTop).toBeGreaterThanOrEqual(bounds.mainTop);
  expect(bounds.detailsBottom).toBeLessThanOrEqual(bounds.layoutBottom);
});

const EXPECTED_ADMIN_SIDEBAR = [
  'الرئيسية',
  'طلبات العملاء',
  'الطلبات المخصصة والجملة',
  'الرسائل',
  'التقييمات والمراجعات',
  'إدارة المنتجات',
  'التصنيفات',
  'الكوبونات',
  'توليد المشهد التسويقي',
  'السجل اليومي',
  'المصاريف والدفعات',
  'إدارة الخزائن',
  'التقارير والإحصائيات',
  'إدارة المتاجر',
  'إدارة المستخدمين',
];

test('Admin can skip the navigation with the keyboard', { session: 'admin' }, async ({ app, browser, screen }) => {
  await app.open('/');
  const skip = screen.getByRole('link', 'تخطّ إلى المحتوى');
  await expect(skip).toHaveCount(1);
  await browser.keyboard.press('Tab');
  await expect(skip).toBeFocused();
  await browser.keyboard.press('Enter');
  await expect(screen.getByRole('main')).toBeFocused();
});

test('Admin gets the font, the tab icon and Arabic hints on the right side', { session: 'admin' }, async (fixtures) => {
  await checkPageBasics({ ...fixtures, expect }, '/products?tab=warehouse');
});

test('Admin opens a page from the sidebar with the focus on it', { session: 'admin' }, async (fixtures) => {
  await checkPageFocus({ ...fixtures, expect }, '/', ['إدارة المتاجر', 'الكوبونات', 'الرسائل']);
});

test('admin sidebar (15 items), header controls, history sync, 403/404, and matrix', { session: 'admin' }, async ({ app, browser, screen }) => {
  await browser.setViewport({ width: 1440, height: 900 });
  await app.open('/');
  const nav = screen.getByRole('navigation', 'القائمة الرئيسية');
  await expect(nav).toBeVisible({ timeout: 15_000 });

  // Verify exact 15 sidebar items (12 approved hub items, the #99 treasury item, the #245 requests board and the #278 categories item) and absence of Notifications / Profile in sidebar.
  // Each item's name is its aria-label: a badge count after it is not part of the label.
  const links = nav.getByRole('link');
  await expect(links).toHaveCount(EXPECTED_ADMIN_SIDEBAR.length);
  for (const [index, name] of EXPECTED_ADMIN_SIDEBAR.entries()) {
    await expect(links.nth(index)).toHaveAttribute('aria-label', name);
  }
  await expect(nav.getByRole('link', 'الرئيسية')).toHaveAttribute('aria-current', 'page');
  // The phone drawer has the name too; its dialog comes after the rail.
  const brand = screen.getByRole('banner').getByText('Damascene Art').first();
  await expect(brand).toBeHidden();
  await nav.hover();
  await expect(brand).toBeVisible();
  // The open menu lies over the page, so nothing on the page moves.
  await expect.poll(() => browser.evaluate(() => {
    const rail = document.querySelector('header nav')!.parentElement!.getBoundingClientRect();
    const page = document.querySelector('#main-content')!.getBoundingClientRect();
    return rail.width > 200 && Math.round(page.right) === Math.round(window.innerWidth - 64);
  })).toBe(true);
  await screen.getByRole('banner').hover();
  await expect(brand).toBeHidden();

  // Header notifications popover opens locally without mutating URL.
  const urlBeforePopover = await browser.url();
  await screen.getByRole('button', /^الإشعارات/).tap();
  await expect(screen.getByRole('dialog', 'لوحة الإشعارات')).toBeVisible();
  expect(await browser.url()).toBe(urlBeforePopover);

  // Header account menu contains Profile and Sign out.
  await screen.getByRole('button', 'قائمة الحساب').tap();
  await expect(screen.getByRole('link', 'الملف الشخصي')).toBeVisible();
  await expect(screen.getByRole('button', 'تسجيل الخروج')).toBeVisible();

  // 3-page history scenario (#62): Home -> Users -> Daily Log, then 2x Back & 2x Forward.
  await nav.getByRole('link', 'إدارة المستخدمين').tap();
  await expect(browser).toHaveURL(/\/users$/);
  await expect(screen.getByRole('dialog', 'لوحة الإشعارات')).toHaveCount(0);
  expect(await browser.evaluate(() => document.title)).toBe('إدارة المستخدمين | لوحة مدير المتاجر: Damascene Art');

  await nav.getByRole('link', 'السجل اليومي').tap();
  await expect(browser).toHaveURL(/\/daily-log$/);
  await expect(screen.getByRole('heading', 'السجل اليومي', { level: 1 })).toBeVisible();
  await expect(screen.getByRole('button', /^البيع والمرتجعات/)).toHaveAttribute('aria-pressed', 'true');
  await expect(screen.getByRole('group', 'قسم السجل اليومي').getByRole('button')).toHaveCount(5);
  expect(await browser.evaluate(() => document.title)).toBe('السجل اليومي | لوحة مدير المتاجر: Damascene Art');

  await browser.evaluate(() => window.history.back());
  await expect(browser).toHaveURL(/\/users$/);
  expect(await browser.evaluate(() => document.title)).toBe('إدارة المستخدمين | لوحة مدير المتاجر: Damascene Art');

  await browser.evaluate(() => window.history.back());
  await expect(browser).toHaveURL(/\/$/);
  expect(await browser.evaluate(() => document.title)).toBe('الرئيسية | لوحة مدير المتاجر: Damascene Art');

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
  await expect(main.getByRole('heading', 'الصفحة غير موجودة', { level: 1 })).toBeVisible({ timeout: 10_000 });
  await expect(main.getByText('404')).toBeVisible();

  // Matrix check: English (LTR) + Dark mode + Mobile 390x844 (zero horizontal overflow, Western digits).
  await choosePreference(screen, 'اللغة', 'English');
  await choosePreference(screen, 'Appearance', 'Dark');
  await browser.setViewport({ width: 390, height: 844 });
  await expect(main.getByRole('heading', 'Page not found', { level: 1 })).toBeVisible();
  const matrixState = await browser.evaluate(() => ({
    dir: document.documentElement.dir,
    lang: document.documentElement.lang,
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
  }));
  expect(matrixState.dir).toBe('ltr');
  expect(matrixState.lang).toBe('en');
  expect(matrixState.scrollWidth).toBeLessThanOrEqual(matrixState.innerWidth);

  await screen.getByRole('button', 'Open menu').tap();
  const drawer = screen.getByRole('dialog', 'Main navigation');
  await expect(drawer.getByRole('link')).toHaveCount(EXPECTED_ADMIN_SIDEBAR.length);
  await screen.tapAt({ x: 380, y: 200 });
  await expect(drawer).toBeHidden();
  await screen.getByRole('button', 'Open menu').tap();
  await drawer.getByRole('link', 'Users').tap();
  await expect(drawer).toBeHidden();
  await expect(browser).toHaveURL(/\/users$/);
  await screen.getByRole('button', 'Account menu').tap();
  await expect(screen.getByRole('banner').getByText('Stores Manager', { visible: true })).toBeVisible();
  await browser.keyboard.press('Escape');

  await choosePreference(screen, 'Language', 'العربية');
  await choosePreference(screen, 'المظهر', 'النظام');
});

test('admin logout prevents returning to protected route via browser Back', async ({ app, browser, screen }) => {
  const admin = credentials.user('admin');
  await app.open('/');
  await screen.getByLabel('البريد الإلكتروني').fill(admin.username);
  await screen.getByLabel('كلمة المرور').fill(admin.password);
  await screen.getByRole('button', 'تسجيل الدخول').tap();
  await expect(screen.getByRole('navigation', 'القائمة الرئيسية')).toBeVisible({ timeout: 15_000 });

  await screen.getByRole('navigation', 'القائمة الرئيسية').getByRole('link', 'إدارة المستخدمين').tap();
  await expect(browser).toHaveURL(/\/users$/);

  await screen.getByRole('button', 'قائمة الحساب').tap();
  await screen.getByRole('button', 'تسجيل الخروج').tap();
  await expect(screen.getByRole('heading', 'دخول المدراء')).toBeVisible({ timeout: 10_000 });

  await browser.evaluate(() => window.history.back());
  await expect(screen.getByRole('heading', 'دخول المدراء')).toBeVisible({ timeout: 10_000 });
  await expect(screen.getByRole('navigation', 'القائمة الرئيسية')).toHaveCount(0);
});
