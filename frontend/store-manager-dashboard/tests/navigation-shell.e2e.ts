import { choosePreference, openFromRail } from './support/staffShell.ts';
import { test } from '@e2e-dev/web';
import { expect } from 'e2e';
import { checkPageBasics } from '../../tests/support/pageBasics.mjs';
import { checkPageFocus } from '../../tests/support/pageFocus.mjs';
import { checkPhoneHeader } from '../../tests/support/phoneHeader.mjs';

for (const session of ['store-manager', 'online-manager']) {
  test(`${session} phone header keeps a long title and four touch targets in one row`, { session }, async (fixtures) => {
    await checkPhoneHeader(fixtures, '/store/expenses-vendors', { ar: 'المصاريف والدفعات', en: 'Expenses & Payments' });
  });
}

const EXPECTED_BRANCH_SIDEBAR = [
  'الرئيسية',
  'بيع حضوري',
  'طلبات التجهيز',
  'الرسائل',
  'إدارة المنتجات',
  'توليد المشهد التسويقي',
  'السجل اليومي',
  'المصاريف والدفعات',
  'التقارير والإحصائيات',
];

const EXPECTED_ONLINE_SIDEBAR = [
  'الرئيسية',
  'طلبات العملاء',
  'الرسائل',
  'التقييمات والمراجعات',
  'إدارة المنتجات',
  'الكوبونات',
  'توليد المشهد التسويقي',
  'السجل اليومي',
  'المصاريف والدفعات',
  'التقارير والإحصائيات',
];

async function checkShell(screen, expected: string[], store: string, role: string) {
  await expect(screen.getByRole('link', 'تخطّ إلى المحتوى')).toHaveAttribute('href', '#main-content');
  const banner = screen.getByRole('banner');
  const nav = banner.getByRole('navigation', 'القائمة الرئيسية');
  await expect(nav).toBeVisible({ timeout: 15_000 });
  const links = nav.getByRole('link');
  await expect(links).toHaveCount(expected.length);
  for (const [index, name] of expected.entries()) {
    await expect(links.nth(index)).toHaveAttribute('aria-label', name);
  }
  await expect(nav.getByRole('link', 'الرئيسية')).toHaveAttribute('aria-current', 'page');
  expect((await banner.boundingBox())?.height).toBe(64);
  await expect(screen.getByRole('heading', 'الرئيسية', { level: 1 })).toBeVisible();
  // The phone drawer has the name too; its dialog comes after the rail.
  const brand = banner.getByText('Damascene Art').first();
  await expect(brand).toBeHidden();
  await nav.hover();
  await expect(brand).toBeVisible();
  await banner.getByRole('button', 'قائمة الحساب').hover();
  await expect(brand).toBeHidden();
  await banner.getByRole('button', 'قائمة الحساب').tap();
  const account = banner.getByRole('group', 'قائمة الحساب');
  await expect(account.getByText(store)).toBeVisible();
  // The button names the branch of a branch manager, so the panel says the role; on the online manager's button it stands already (#404).
  const told = expected.includes('بيع حضوري') ? account : banner.getByRole('button', 'قائمة الحساب');
  await expect(told.getByText(role)).toBeVisible();
  await expect(account.getByRole('link', 'الملف الشخصي')).toBeVisible();
  await expect(account.getByRole('button', 'تسجيل الخروج')).toBeVisible();
  await banner.getByRole('button', 'قائمة الحساب').tap();
}

for (const session of ['store-manager', 'online-manager']) {
  test(`${session} uses one dark background across home, catalog, requests and daily log`, { session }, async ({ app, browser, screen }) => {
    await app.open('/store/');
    await choosePreference(screen, 'المظهر', 'داكن');
    const requests = session === 'store-manager' ? 'requests' : 'my-requests';
    const pages = [
      ['', '[data-testid="daily-workbench"]'],
      ['products', '[data-auth-theme] > section[data-approved-theme]'],
      [`products?tab=${requests}`, '[data-auth-theme]'],
      ['daily-log', 'section.daily-log-page'],
    ];
    for (const [path, selector] of pages) {
      await app.open('/store/' + path);
      await expect(browser.locator('[data-staff-theme="dark"] main ' + selector)).toBeVisible();
      const layers = await browser.evaluate((wrapper) => {
        const main = document.querySelector('main')!;
        const backgrounds = [];
        // The page's own box paints the one background; nothing between it and the page's work paints another.
        const page = main.querySelector('[data-page-body]')!;
        for (let node = main.querySelector(wrapper); node && node !== page && node !== main; node = node.parentElement) {
          const color = getComputedStyle(node).backgroundColor;
          if (color !== 'rgba(0, 0, 0, 0)') backgrounds.push(color);
        }
        return backgrounds;
      }, selector);
      expect(layers).toEqual([]);
    }
  });
}

test('a manager gets the font, the tab icon and Arabic hints on the right side', { session: 'store-manager' }, async (fixtures) => {
  await checkPageBasics({ ...fixtures, expect }, '/store/products?tab=inventory');
});

test('a manager opens a page from the sidebar with the focus on it', { session: 'store-manager' }, async (fixtures) => {
  await checkPageFocus({ ...fixtures, expect }, '/store/', ['طلبات التجهيز', 'السجل اليومي', 'الرسائل']);
});

// The till wants the keyboard for its search, but only when nobody else has it (#404).
test('the till takes the focus for its search, never from somebody on the menu', { session: 'store-manager' }, async ({ app, browser, screen }) => {
  await browser.setViewport({ width: 1440, height: 900 });
  const main = screen.getByRole('main');
  const search = main.getByLabel('البحث عن منتج بالاسم');
  const rail = screen.getByRole('navigation', 'القائمة الرئيسية');
  const till = '**/src/pages/PosSalesPage.jsx*';
  for (const waits of [true, false]) {
    const release = Promise.withResolvers<void>();
    await browser.route(till, async (route) => { await release.promise; await route.continue(); });
    try {
      await app.open('/store/');
      await rail.getByRole('link', 'بيع حضوري').tap();
      await expect(main).toHaveAttribute('aria-label', 'بيع حضوري');
      await expect(main).toBeFocused();
      if (!waits) await rail.getByRole('link', 'السجل اليومي').focus();
    } finally {
      release.resolve();
    }
    await expect(search).toBeVisible({ timeout: 15_000 });
    // The list of the branch is there: whatever the till does at its start is done.
    await expect(main.getByRole('button', 'إضافة Mosaic Mirror')).toBeEnabled({ timeout: 15_000 });
    await expect(waits ? search : rail.getByRole('link', 'السجل اليومي')).toBeFocused();
    await browser.unroute(till);
  }
  await browser.keyboard.press('Enter');
  await expect(main).toHaveAttribute('aria-label', 'السجل اليومي');
});

test('branch manager sidebar (9 items), header controls, history sync, 403/404, and matrix', { session: 'store-manager' }, async ({ app, browser, screen }) => {
  await browser.setViewport({ width: 1440, height: 900 });
  await app.open('/store/');
  await checkShell(screen, EXPECTED_BRANCH_SIDEBAR, 'Damascene Art Downtown', 'مدير متجر');

  // Header notifications popover opens locally without mutating URL and closes on page navigation.
  const urlBeforePopover = await browser.url();
  await screen.getByRole('button', /^الإشعارات/).tap();
  await expect(screen.getByRole('dialog', 'لوحة الإشعارات')).toBeVisible();
  expect(await browser.url()).toBe(urlBeforePopover);

  // 3-page history scenario: Home -> Products (?tab=transfers via replaceState) -> Daily Log, then 2x Back & 2x Forward.
  await openFromRail(screen, 'إدارة المنتجات');
  await expect(browser).toHaveURL(/\/store\/products$/);
  await expect(screen.getByRole('dialog', 'لوحة الإشعارات')).toHaveCount(0);
  expect(await browser.evaluate(() => document.title)).toBe('إدارة المنتجات | لوحة الفرع: Damascene Art');

  await screen.getByRole('tab', 'التحويلات').tap();
  await expect(browser).toHaveURL(/\/store\/products\?tab=transfers$/);

  await openFromRail(screen, 'السجل اليومي');
  await expect(browser).toHaveURL(/\/store\/daily-log$/);
  await expect(screen.getByRole('heading', 'السجل اليومي', { level: 1 })).toBeVisible();
  await expect(screen.getByRole('tab', /^البيع والمرتجعات/)).toHaveAttribute('aria-selected', 'true');
  await expect(screen.getByRole('tablist', 'قسم السجل اليومي').getByRole('tab')).toHaveCount(4);
  expect(await browser.evaluate(() => document.title)).toBe('السجل اليومي | لوحة الفرع: Damascene Art');

  // Back 1 -> Products with ?tab=transfers preserved!
  await browser.evaluate(() => window.history.back());
  await expect(browser).toHaveURL(/\/store\/products\?tab=transfers$/);
  await expect(screen.getByRole('tab', 'التحويلات')).toHaveAttribute('aria-selected', 'true');
  expect(await browser.evaluate(() => document.title)).toBe('إدارة المنتجات | لوحة الفرع: Damascene Art');

  // Back 2 -> Home
  await browser.evaluate(() => window.history.back());
  await expect(browser).toHaveURL(/\/store\/$/);
  expect(await browser.evaluate(() => document.title)).toBe('الرئيسية | لوحة الفرع: Damascene Art');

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
  // Category management belongs to the Admin panel (#323): a manager's direct link is 403, not 404.
  await app.open('/store/categories');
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
  await expect(drawer.getByRole('link')).toHaveCount(EXPECTED_BRANCH_SIDEBAR.length);
  await screen.tapAt({ x: 380, y: 200 });
  await expect(drawer).toBeHidden();
  await screen.getByRole('button', 'Open menu').tap();
  await drawer.getByRole('link', 'Products').tap();
  await expect(drawer).toBeHidden();
  await expect(browser).toHaveURL('/store/products');
  await expect(main.getByRole('heading', 'Products', { level: 1 })).toBeVisible({ timeout: 10_000 });
  expect(await browser.evaluate(() => [
    getComputedStyle(document.documentElement).direction,
    getComputedStyle(document.body).direction,
    getComputedStyle(document.querySelector('main')!).direction,
    getComputedStyle(document.querySelector('main h1')!).direction,
  ])).toEqual(['ltr', 'ltr', 'ltr', 'ltr']);
  await screen.getByRole('button', 'Account menu').tap();
  const account = screen.getByRole('group', 'Account menu');
  await expect(account.getByText('Store manager', { exact: true })).toBeVisible();
  await expect(account.getByText('Store Manager One')).toBeVisible();
  await browser.keyboard.press('Escape');

  await choosePreference(screen, 'Language', 'العربية');
  await choosePreference(screen, 'المظهر', 'النظام');
});

test('online manager sidebar (10 items), history sync, and 403 on POS', { session: 'online-manager' }, async ({ app, browser, screen }) => {
  await browser.setViewport({ width: 1440, height: 900 });
  await app.open('/store/');
  await checkShell(screen, EXPECTED_ONLINE_SIDEBAR, 'المتجر الإلكتروني', 'مدير متجر إلكتروني');

  // 3-page history scenario: Home -> Customer Orders -> Coupons, then 2x Back & 2x Forward.
  await openFromRail(screen, 'طلبات العملاء');
  await expect(browser).toHaveURL(/\/store\/orders$/);
  expect(await browser.evaluate(() => document.title)).toBe('طلبات العملاء | لوحة الأونلاين: Damascene Art');

  await openFromRail(screen, 'الكوبونات');
  await expect(browser).toHaveURL(/\/store\/coupons$/);
  expect(await browser.evaluate(() => document.title)).toBe('الكوبونات | لوحة الأونلاين: Damascene Art');

  await browser.evaluate(() => window.history.back());
  await expect(browser).toHaveURL(/\/store\/orders$/);

  await browser.evaluate(() => window.history.back());
  await expect(browser).toHaveURL(/\/store\/$/);

  await browser.evaluate(() => window.history.forward());
  await expect(browser).toHaveURL(/\/store\/orders$/);

  await browser.evaluate(() => window.history.forward());
  await expect(browser).toHaveURL(/\/store\/coupons$/);

  await openFromRail(screen, 'السجل اليومي');
  await expect(screen.getByRole('tab', /^البيع والمرتجعات/)).toHaveAttribute('aria-selected', 'true');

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
