import { test } from '@e2e-dev/web';
import { expect } from 'e2e';
import { signInAs } from './support/account.ts';
import { cartLink, fromAccount, goTo, guestButton, accountButton, banner, lookIn, openMenu, openSearch, readIn, themeButton } from './support/header.ts';
import { confirmOrder } from './support/checkout.ts';
import { problemsAtBothSizes } from './support/looks.ts';

const PRODUCT_NAME = 'Copper Tray';
const CHECKOUT_PRODUCT = 'Wooden Box';
const CATEGORY = 'هدايا تقليدية';

test('the header keeps a visitor\'s ways and choices on every width, and its controls inside the screen', async ({ app, browser, screen }) => {
  const header = banner(screen);
  await browser.setViewport({ width: 1440, height: 900 });
  await app.open('/contact');
  await expect(screen.getByRole('main').getByRole('heading', { level: 1 })).toBeVisible();
  for (const language of ['ar', 'en'] as const) {
    const arabic = language === 'ar';
    await browser.setViewport({ width: 1440, height: 900 });
    if (!arabic) await readIn(screen, 'en');
    // The page itself has no choice of language or theme: they stand in the header only.
    await expect(screen.getByRole('main').getByRole('button', /^(English|العربية|الوضع الداكن|Dark theme)$/)).toHaveCount(0);
    const menu = guestButton(screen);
    await menu.tap();
    await expect(header.getByRole('link', arabic ? 'تسجيل الدخول' : 'Sign in')).toBeVisible();
    await expect(header.getByRole('link', arabic ? 'إنشاء حساب' : 'Create account')).toBeVisible();
    // The theme is a button of its own beside the language, and not in this list too.
    await expect(themeButton(screen, 'dark')).toHaveCount(1);
    await browser.keyboard.press('Escape');
    await expect(menu).toHaveAttribute('aria-expanded', 'false');
    for (const width of [1440, 1280, 1100, 1024, 768, 390, 320]) {
      await browser.setViewport({ width, height: 900 });
      // From where the words leave the row, the menu button holds them.
      await expect(header.getByRole('navigation', arabic ? 'أقسام الموقع' : 'Site').or(header.getByRole('button', arabic ? 'القائمة' : 'Menu'))).toBeVisible();
      await expect(cartLink(screen, 0)).toBeVisible();
      expect(await browser.evaluate(async () => {
        await document.fonts.ready;
        const outside = Array.from(document.querySelectorAll('header:not(main *) :is(a, button, input)')).filter((control) => {
          const { left, right, width } = control.getBoundingClientRect();
          return width > 0 && (left < 0 || right > window.innerWidth);
        });
        return { sideways: document.documentElement.scrollWidth > window.innerWidth, outside: outside.map((control) => control.outerHTML.slice(0, 120)) };
      }), `${language} at ${width}px`).toEqual({ sideways: false, outside: [] });
    }
    const sheet = await openMenu(screen);
    await expect(sheet.getByRole('link', arabic ? 'ابحث بصورة' : 'Search with a photo')).toHaveAttribute('href', '/visual-search');
    await sheet.getByRole('button', arabic ? 'إغلاق' : 'Close').tap();
  }
  await openMenu(screen).then((sheet) => sheet.getByRole('link', 'Search with a photo').tap());
  await expect(browser).toHaveURL('/visual-search');
});

test('3 pages, back twice, forward twice stay consistent for URL, title, nav, and content', async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  const shop = banner(screen).getByRole('navigation', 'أقسام الموقع').getByRole('link', 'المتجر', { exact: true });
  const atHome = async () => {
    await expect(browser).toHaveURL('/');
    await expect(browser).toHaveTitle('Damascene Art');
    await expect(shop).not.toHaveAttribute('aria-current');
  };
  const inShop = async () => {
    await expect(browser).toHaveURL('/shop');
    await expect(main.getByRole('heading', 'المتجر', { level: 1 })).toBeVisible({ timeout: 10_000 });
    await expect(main.getByRole('link', new RegExp(`^${PRODUCT_NAME}`))).toBeVisible({ timeout: 10_000 });
    await expect(browser).toHaveTitle('المتجر | Damascene Art');
    await expect(shop).toHaveAttribute('aria-current', 'page');
  };
  let productPath = '';
  const atProduct = async () => {
    await expect(main.getByRole('heading', PRODUCT_NAME, { level: 1 })).toBeVisible({ timeout: 10_000 });
    productPath ||= await browser.evaluate(() => window.location.pathname);
    expect(productPath).toMatch(/^\/products\/[1-9]\d*$/);
    await expect(browser).toHaveURL(productPath);
    await expect(browser).toHaveTitle(`${PRODUCT_NAME} | Damascene Art`);
    // A product is inside the shop, and is not the shop's own page.
    await expect(shop).toHaveAttribute('aria-current', 'true');
  };

  await app.open('/');
  await atHome();
  await goTo(screen, 'المتجر');
  await inShop();
  await main.getByRole('link', new RegExp(`^${PRODUCT_NAME}`)).tap();
  await atProduct();

  await browser.back();
  await inShop();
  await browser.back();
  await atHome();
  await browser.forward();
  await inShop();
  await browser.forward();
  await atProduct();
});

test('a category is inside the shop, and addresses from before lead to what is there now', async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  await app.open('/search');
  await main.getByRole('navigation', 'أو اختر نوعاً').getByRole('link', new RegExp(CATEGORY)).tap();
  await expect(browser).toHaveURL(/\/categories\/\d+$/);
  await expect(main.getByRole('heading', CATEGORY, { level: 1 })).toBeVisible({ timeout: 10_000 });
  await expect(browser).toHaveTitle(`${CATEGORY} | Damascene Art`);
  await expect(banner(screen).getByRole('navigation', 'أقسام الموقع').getByRole('link', 'المتجر', { exact: true })).toHaveAttribute('aria-current', 'true');

  for (const [before, now] of [['/tracking', '/orders'], ['/tracking/7', '/orders/7']]) {
    await app.open(before);
    await expect(browser).toHaveURL(now);
    await expect(main.getByRole('heading', 'طلباتي', { level: 1 })).toBeVisible();
  }
});

test('the skip link moves to the content and leaves the page as it is', async ({ app, browser, screen }) => {
  await app.open('/products/1');
  const title = () => browser.evaluate(() => document.title);
  await expect.poll(title).toMatch(/^Mosaic Mirror/);
  await browser.evaluate(() => window.scrollTo({ top: 600, behavior: 'instant' }));

  await screen.getByRole('link', 'انتقل إلى المحتوى').focus();
  await browser.keyboard.press('Enter');
  await expect(screen.getByRole('main')).toBeFocused();
  await expect.poll(() => browser.evaluate(() => Math.round(window.scrollY))).toBe(0);
  expect(await title()).toMatch(/^Mosaic Mirror/);
  expect(await browser.evaluate(() => location.pathname + location.hash)).toBe('/products/1');
});

test('a page opens at its top, and Back returns to the place left on the page before', async ({ app, browser, screen }) => {
  // The page's content comes later than the page, as on a phone's connection.
  await browser.route('**/api/**', async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 300));
    await route.continue();
  });
  const main = screen.getByRole('main');
  const products = main.getByRole('link', new RegExp(`^${CHECKOUT_PRODUCT}`));
  const footer = screen.getByRole('contentinfo');
  const place = () => browser.evaluate(() => Math.round(window.scrollY));
  // The footer of a phone is higher than its screen: the link is brought into view here, so that the press moves nothing.
  const toFooter = () => browser.evaluate(() => {
    document.querySelector('footer a[href="/faq"]')!.scrollIntoView({ block: 'center', behavior: 'instant' });
    return Math.round(window.scrollY);
  });

  for (const width of [1440, 390]) {
    await browser.setViewport({ width, height: 700 });
    await app.open('/shop');
    await expect(products).toBeVisible({ timeout: 10_000 });
    const left = await toFooter();
    expect(left).toBeGreaterThan(400);
    await footer.getByRole('link', 'الأسئلة الشائعة').tap();
    await expect(main.getByRole('heading', 'الأسئلة الشائعة', { level: 1 })).toBeVisible();
    await expect.poll(place).toBe(0);

    await browser.back();
    await expect(products).toBeVisible({ timeout: 10_000 });
    await expect.poll(place).toBe(left);

    await browser.forward();
    await expect(main.getByRole('heading', 'الأسئلة الشائعة', { level: 1 })).toBeVisible();
    await expect.poll(place).toBe(0);
    // The link of the page already open goes to its top.
    await toFooter();
    await footer.getByRole('link', 'الأسئلة الشائعة').tap();
    await expect.poll(place).toBe(0);
  }
});

test('filters, search words and the assistant add nothing to the history', async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  const products = browser.locator('ul.grid > li:not([aria-hidden])');
  const address = () => browser.evaluate(() => ({ search: window.location.search, entries: window.history.length }));

  await app.open('/');
  await goTo(screen, 'المتجر');
  await expect(main.getByRole('link', new RegExp(`^${PRODUCT_NAME}`))).toBeVisible({ timeout: 10_000 });
  const { entries } = await address();

  await main.getByRole('button', 'تصفية وترتيب').tap();
  await main.getByRole('button', 'الأقل سعراً').tap();
  await main.getByRole('button', /^التصنيف/).tap();
  await main.getByRole('navigation', 'التصنيفات').getByRole('link', new RegExp(`^${CATEGORY}`)).tap();
  await expect(products).toHaveCount(2, { timeout: 10_000 });
  const filtered = await address();
  expect(filtered.search).toMatch(/category=[1-9]\d*/);
  expect(filtered.search).toContain('sort=price-asc');
  expect(filtered.entries).toBe(entries);

  // A reload keeps the filters, and so does Back from a product.
  await browser.reload();
  await expect(products).toHaveCount(2, { timeout: 10_000 });
  expect((await address()).search).toBe(filtered.search);
  await expect(main.getByRole('button', 'الأقل سعراً')).toHaveAttribute('aria-pressed', 'true');
  await main.getByRole('link', new RegExp(`^${PRODUCT_NAME}`)).tap();
  await expect(main.getByRole('heading', PRODUCT_NAME, { level: 1 })).toBeVisible({ timeout: 10_000 });
  await browser.back();
  await expect(products).toHaveCount(2, { timeout: 10_000 });
  expect((await address()).search).toBe(filtered.search);
  // One Back leaves the shop, however often it was filtered.
  await browser.back();
  await expect(browser).toHaveURL('/');

  // The search window is no step back. The words of the page with all the results are in its address, for a reload, and are none either.
  const home = await address();
  const field = await openSearch(screen);
  await field.fill('Wooden');
  expect(await address()).toEqual(home);
  await field.press('Enter');
  await expect(browser).toHaveURL('/search?q=Wooden');
  const before = await address();
  await main.getByRole('searchbox').fill(PRODUCT_NAME);
  await main.getByRole('button', 'ابحث').tap();
  await expect(products).toHaveCount(1, { timeout: 10_000 });
  expect(await address()).toEqual({ search: '?q=Copper+Tray', entries: before.entries });
  await browser.reload();
  await expect(main.getByRole('link', new RegExp(`^${PRODUCT_NAME}`))).toBeVisible({ timeout: 10_000 });

  // The assistant opens beside the page it is asked on, and another page starts without it.
  await browser.setViewport({ width: 1440, height: 900 });
  const searched = await address();
  const button = screen.getByRole('button', 'المساعد الذكي، Damascene Art');
  const assistant = screen.getByRole('dialog', 'نافذة المساعد الذكي');
  await button.tap();
  await expect(button).toHaveAttribute('aria-expanded', 'true');
  await expect(assistant).toBeVisible({ timeout: 10_000 });
  expect(await address()).toEqual(searched);
  await goTo(screen, 'تواصل معنا');
  await expect(browser).toHaveURL('/contact');
  await expect(button).toHaveAttribute('aria-expanded', 'false');
  await expect(assistant).toHaveCount(0);
});

test('choosing a product for the room keeps the address and the history, and a reload opens the page cleanly', { session: 'customer' }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  // Every page load records its uncaught errors and console errors, so the reload below is checked too.
  await browser.addInitScript(`(() => {
    window.__sceneErrors = [];
    window.addEventListener('error', (event) => window.__sceneErrors.push(String(event.message)));
    window.addEventListener('unhandledrejection', (event) => window.__sceneErrors.push(String(event.reason)));
    const consoleError = console.error.bind(console);
    console.error = (...args) => { window.__sceneErrors.push(args.map(String).join(' ')); consoleError(...args); };
  })()`);
  const address = () => browser.evaluate(() => ({ at: window.location.pathname + window.location.search, entries: window.history.length }));

  await app.open('/');
  await expect(accountButton(screen)).toBeVisible({ timeout: 10_000 });
  await goTo(screen, 'المنتج في غرفتك');
  await expect(browser).toHaveURL('/scene-editor');
  await expect(browser).toHaveTitle('المنتج في غرفتك | Damascene Art');
  const product = main.getByRole('region', 'المنتج', { exact: true });
  const before = await address();
  await product.getByRole('button', 'اختر منتجاً').tap();
  await screen.getByRole('dialog', 'أي منتج تريد أن تراه؟').getByRole('button', new RegExp(PRODUCT_NAME)).tap();
  await expect(product.getByText(PRODUCT_NAME, { exact: true })).toBeVisible({ timeout: 10_000 });
  expect(await address()).toEqual({ at: '/scene-editor', entries: before.entries });

  await browser.reload();
  await expect(product).toBeVisible({ timeout: 10_000 });
  expect((await address()).at).toBe('/scene-editor');
  await expect(main.getByRole('button', 'اصنع الصورة')).toBeEnabled();
  expect(await browser.evaluate(() => window.__sceneErrors)).toEqual([]);
  await browser.back();
  await expect(browser).toHaveURL('/');
});

test('signing in leaves no step of its own, and after signing out Back shows nothing of the account and asks for nothing of it', async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  await app.open('/');
  await cartLink(screen, 0).tap();
  await expect(browser).toHaveURL('/cart');
  await main.getByRole('link', 'تسجيل الدخول').tap();
  await expect(browser).toHaveURL('/login');
  await signInAs(screen, 'customer');
  await expect(browser).toHaveURL('/cart');
  await expect(main.getByRole('heading', 'سلتك', { level: 1 })).toBeVisible({ timeout: 10_000 });
  await expect(main.getByRole('link', 'تسجيل الدخول')).toHaveCount(0);
  // One Back leaves the cart: neither the sign-in page nor the page that asked for it is in between.
  await browser.back();
  await expect(browser).toHaveURL('/');

  await fromAccount(screen, 'حسابي');
  await expect(browser).toHaveURL('/account');
  await main.getByRole('navigation', 'أقسام حسابك').getByRole('link', /^طلباتي/).tap();
  await expect(browser).toHaveURL('/orders');
  await expect(main.getByRole('heading', 'طلباتي', { level: 1 })).toBeVisible({ timeout: 10_000 });

  let privateReads = 0;
  await browser.route(/\/api\/customers\/(profile|orders)/, async (route) => {
    privateReads += 1;
    await route.continue();
  });
  await fromAccount(screen, 'تسجيل الخروج');
  await expect(browser).toHaveURL('/');
  await expect(guestButton(screen)).toBeVisible({ timeout: 10_000 });
  privateReads = 0;
  await browser.back();
  await expect(browser).toHaveURL('/account');
  await expect(main.getByRole('link', 'تسجيل الدخول')).toBeVisible({ timeout: 10_000 });
  await expect(main.getByRole('heading', { level: 1 })).toHaveText('حسابي');
  expect(privateReads).toBe(0);
});

test('Back from the page that thanks for an order opens the cart, not the checkout', { session: 'customer' }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  await app.open('/');
  await expect(accountButton(screen)).toBeVisible({ timeout: 10_000 });
  await goTo(screen, 'المتجر');
  await main.getByRole('link', new RegExp(`^${CHECKOUT_PRODUCT}`)).tap();
  await expect(main.getByRole('heading', CHECKOUT_PRODUCT, { level: 1 })).toBeVisible({ timeout: 10_000 });
  await main.getByRole('button', 'أضف إلى السلة').tap();
  await expect(main.getByText(/^صار في سلتك/)).toBeVisible({ timeout: 10_000 });
  await cartLink(screen).tap();
  await expect(browser).toHaveURL('/cart');
  await main.getByRole('link', 'إتمام الطلب').tap();
  await expect(browser).toHaveURL('/checkout');
  await expect(browser).toHaveTitle('إتمام الطلب | Damascene Art');

  await confirmOrder(screen);
  await expect(browser).toHaveURL('/confirmation');
  await expect(browser).toHaveTitle('تأكيد الطلب | Damascene Art');
  await browser.back();
  await expect(browser).toHaveURL('/cart');
  await expect(main.getByText('سلتك فارغة.')).toBeVisible({ timeout: 10_000 });
});

test('an address that leads nowhere keeps the site around it and says where to go, in both languages and themes', async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  const says = async (title: string, line: string, ways: [name: string, to: string][]) => {
    await expect(main.getByRole('heading', title, { level: 1 })).toBeVisible({ timeout: 10_000 });
    await expect(main.getByText(line, { exact: true })).toBeVisible();
    for (const [name, to] of ways) await expect(main.getByRole('link', name, { exact: true })).toHaveAttribute('href', to);
    await expect(banner(screen)).toBeVisible();
    await expect(screen.getByRole('contentinfo')).toBeVisible();
  };
  const arabic: [string, string][] = [['تسوّق المنتجات', '/shop'], ['ابحث عن منتج', '/search'], ['الصفحة الرئيسية', '/']];

  await app.open('/unknown-storefront-route');
  await says('لا توجد صفحة هنا', 'الرابط غير صحيح، أو أن الصفحة نُقلت.', arabic);
  await expect(browser).toHaveTitle('الصفحة غير موجودة (404) | Damascene Art');
  expect(await problemsAtBothSizes(browser, 'no such page', 'ar', 'light', '/unknown-storefront-route')).toEqual([]);

  // A product, a category and a page of ours that never was: the address stays, and the words name what is missing.
  for (const [address, title, tab] of [
    ['/products/abc', 'لم نجد هذا المنتج', 'المنتج غير موجود (404)'], ['/products/999999', 'لم نجد هذا المنتج', 'المنتج غير موجود (404)'],
    ['/categories/xyz', 'لم نجد هذه الفئة', 'الفئة غير موجودة (404)'], ['/categories/999999', 'لم نجد هذه الفئة', 'الفئة غير موجودة (404)'],
    ['/orders/requests/7', 'لا توجد صفحة هنا', 'الصفحة غير موجودة (404)'],
  ]) {
    await app.open(address);
    await expect(main.getByRole('heading', title, { level: 1 })).toBeVisible({ timeout: 10_000 });
    await expect(browser).toHaveURL(address);
    await expect(browser).toHaveTitle(`${tab} | Damascene Art`);
    await expect(main.getByRole('link', 'تسوّق المنتجات', { exact: true })).toHaveAttribute('href', '/shop');
  }

  await browser.setViewport({ width: 1280, height: 900 });
  await readIn(screen, 'en');
  await lookIn(screen, 'dark');
  await app.open('/unknown-storefront-route');
  await says('No page here', 'The link is wrong, or the page has moved.', [['Shop the products', '/shop'], ['Search for a product', '/search'], ['Home page', '/']]);
  await expect(browser).toHaveTitle('Page Not Found (404) | Damascene Art');
  expect(await problemsAtBothSizes(browser, 'no such page', 'en', 'dark', '/unknown-storefront-route')).toEqual([]);
  await main.getByRole('link', 'Home page', { exact: true }).tap();
  await expect(browser).toHaveURL('/');
  await expect(browser).toHaveTitle('Damascene Art');
});
