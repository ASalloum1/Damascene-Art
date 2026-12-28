import { test } from '@e2e-dev/web';
import { credentials, expect } from 'e2e';

const PRODUCT_NAME = 'Copper Tray';
const CHECKOUT_PRODUCT = 'Wooden Box';
const CATEGORY = 'هدايا تقليدية';

test('Contact keeps guest preferences in the store header and its controls inside the viewport', async ({ app, browser, screen }) => {
  const header = screen.getByRole('banner');
  await browser.setViewport({ width: 1440, height: 900 });
  await app.open('/contact');
  await expect(screen.getByRole('main').getByRole('heading', 'تواصل معنا')).toBeVisible();
  await expect(screen.getByRole('main').getByRole('radiogroup')).toHaveCount(0);
  for (const language of ['ar', 'en']) {
    const arabic = language === 'ar';
    await browser.setViewport({ width: 1440, height: 900 });
    const menu = header.getByRole('button', arabic ? /قائمة الحساب/ : /Account menu/);
    await menu.tap();
    await expect(header.getByRole('link', arabic ? 'تسجيل الدخول' : 'Sign in')).toBeVisible();
    await expect(header.getByRole('link', arabic ? 'إنشاء حساب' : 'Create account')).toBeVisible();
    await expect(header.getByRole('radiogroup', arabic ? 'المظهر' : 'Appearance')).toBeVisible();
    await browser.keyboard.press('Escape');
    await expect(menu).toHaveAttribute('aria-expanded', 'false');
    for (const width of [1440, 1280, 1100, 1099, 1024, 768, 390, 320]) {
      await browser.setViewport({ width, height: 900 });
      if (width >= 1100) {
        await expect(header.getByRole('searchbox', arabic ? 'البحث' : 'Search')).toBeVisible();
        const search = browser.locator('header[role="banner"] form[role="search"]');
        await expect(search.getByRole('link', arabic ? 'البحث بالصورة' : 'Search by photo')).toBeVisible();
        await expect(menu).toBeVisible();
      } else {
        await expect(header.getByRole('button', arabic ? 'فتح القائمة' : 'Open menu')).toBeVisible();
      }
      expect(await browser.evaluate(async () => {
        await document.fonts.ready;
        const bounds = Array.from(document.querySelectorAll('header[role="banner"] :is(a, button, input)'),
          (control) => control.getBoundingClientRect());
        return document.documentElement.scrollWidth === window.innerWidth
          && bounds.every(({ left, right }) => left >= 0 && right <= window.innerWidth);
      })).toBe(true);
    }
    if (arabic) {
      await header.getByRole('button', 'فتح القائمة').tap();
      await screen.getByRole('dialog', 'القائمة').getByRole('radio', 'English').tap();
      await screen.getByRole('dialog', 'Menu').getByRole('button', 'Close menu').tap();
    }
  }
  await browser.setViewport({ width: 1100, height: 900 });
  await header.getByRole('link', 'Search by photo').tap();
  await expect(browser).toHaveURL('/visual-search');
});

test('3 pages, back twice, forward twice stay consistent for URL, title, nav, and content', async ({ app, browser, screen }) => {
  const header = screen.getByRole('banner');
  const main = screen.getByRole('main');
  const nav = header.getByRole('navigation', 'التنقل الرئيسي');

  await app.open('/');
  await expect(browser).toHaveURL('/');
  await expect(browser).toHaveTitle('الرئيسية | Damascene Art');
  await expect(nav.getByRole('link', 'الرئيسية')).toHaveAttribute('aria-current', 'page');

  // Page 2: Shop
  await nav.getByRole('link', 'المتجر').tap();
  await expect(browser).toHaveURL('/shop');
  await expect(main.getByRole('heading', 'كل المنتجات', { level: 2 })).toBeVisible({ timeout: 10_000 });
  await expect(browser).toHaveTitle('المتجر | Damascene Art');
  await expect(nav.getByRole('link', 'المتجر')).toHaveAttribute('aria-current', 'page');

  // Page 3: Product details with numeric ID
  await main.getByRole('list', 'المنتجات').getByRole('link', PRODUCT_NAME).tap();
  await expect(main.getByRole('heading', PRODUCT_NAME, { level: 1 })).toBeVisible({ timeout: 10_000 });
  const productPath = await browser.evaluate(() => window.location.pathname);
  expect(productPath).toMatch(/^\/products\/[1-9]\d*$/);
  await expect(browser).toHaveTitle(`${PRODUCT_NAME} | Damascene Art`);
  await expect(nav.getByRole('link', 'المتجر')).toHaveAttribute('aria-current', 'page');

  // Back 1 -> Shop
  await browser.back();
  await expect(browser).toHaveURL('/shop');
  await expect(main.getByRole('list', 'المنتجات')).toBeVisible({ timeout: 10_000 });
  await expect(browser).toHaveTitle('المتجر | Damascene Art');
  await expect(nav.getByRole('link', 'المتجر')).toHaveAttribute('aria-current', 'page');

  // Back 2 -> Home
  await browser.back();
  await expect(browser).toHaveURL('/');
  await expect(browser).toHaveTitle('الرئيسية | Damascene Art');
  await expect(nav.getByRole('link', 'الرئيسية')).toHaveAttribute('aria-current', 'page');

  // Forward 1 -> Shop
  await browser.forward();
  await expect(browser).toHaveURL('/shop');
  await expect(main.getByRole('list', 'المنتجات')).toBeVisible({ timeout: 10_000 });
  await expect(browser).toHaveTitle('المتجر | Damascene Art');
  await expect(nav.getByRole('link', 'المتجر')).toHaveAttribute('aria-current', 'page');

  // Forward 2 -> Product
  await browser.forward();
  await expect(browser).toHaveURL(productPath);
  await expect(main.getByRole('heading', PRODUCT_NAME, { level: 1 })).toBeVisible({ timeout: 10_000 });
  await expect(browser).toHaveTitle(`${PRODUCT_NAME} | Damascene Art`);
  await expect(nav.getByRole('link', 'المتجر')).toHaveAttribute('aria-current', 'page');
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
  const footer = screen.getByRole('contentinfo');
  const place = () => browser.evaluate(() => Math.round(window.scrollY));
  const toFooter = () => browser.evaluate(() => {
    window.scrollTo({ top: document.documentElement.scrollHeight, behavior: 'instant' });
    return Math.round(window.scrollY);
  });

  for (const width of [1440, 390]) {
    await browser.setViewport({ width, height: 700 });
    await app.open('/shop');
    await expect(main.getByRole('list', 'المنتجات').getByRole('listitem')).toHaveCount(9, { timeout: 10_000 });
    const left = await toFooter();
    expect(left).toBeGreaterThan(400);
    await footer.getByRole('link', 'الأسئلة الشائعة').tap();
    await expect(main.getByRole('heading', 'الأسئلة الشائعة', { level: 1 })).toBeVisible();
    await expect.poll(place).toBe(0);

    await browser.back();
    await expect(main.getByRole('list', 'المنتجات').getByRole('listitem')).toHaveCount(9, { timeout: 10_000 });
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

test('filters, search query, scene tabs use replaceState and drawers stay outside history', async ({ app, browser, screen }) => {
  const header = screen.getByRole('banner');
  const main = screen.getByRole('main');
  const nav = header.getByRole('navigation', 'التنقل الرئيسي');

  await app.open('/');
  await nav.getByRole('link', 'المتجر').tap();
  const products = main.getByRole('list', 'المنتجات').getByRole('listitem');
  await expect(products).toHaveCount(9, { timeout: 10_000 });

  const historyLenBeforeFilters = await browser.evaluate(() => window.history.length);

  await main.getByLabel('ترتيب حسب').selectOption('السعر: من الأقل إلى الأعلى');
  const filters = main.getByRole('complementary', 'الفلاتر');
  await filters.getByRole('button', 'التصنيف كل التصنيفات').tap();
  await filters.getByLabel(CATEGORY).check();
  await expect(products).toHaveCount(2, { timeout: 10_000 });

  const filteredSearch = await browser.evaluate(() => window.location.search);
  expect(filteredSearch).toMatch(/category=[1-9]\d*/);
  expect(filteredSearch).toContain('sort=price-asc');
  expect(await browser.evaluate(() => window.history.length)).toBe(historyLenBeforeFilters);

  // Reloading preserves filters from URL.
  await browser.reload();
  await expect(products).toHaveCount(2, { timeout: 10_000 });
  expect(await browser.evaluate(() => window.location.search)).toBe(filteredSearch);

  // Opening a product and pressing Back restores the filtered shop URL and state.
  await main.getByRole('list', 'المنتجات').getByRole('link', PRODUCT_NAME).tap();
  await expect(main.getByRole('heading', PRODUCT_NAME, { level: 1 })).toBeVisible({ timeout: 10_000 });
  await browser.back();
  await expect(products).toHaveCount(2, { timeout: 10_000 });
  expect(await browser.evaluate(() => window.location.search)).toBe(filteredSearch);

  // One Back returns directly to Home (filters did not stack history entries).
  await browser.back();
  await expect(browser).toHaveURL('/');

  // Search query uses replaceState and survives reload.
  await header.getByRole('searchbox', 'البحث').press('Enter');
  await expect(browser).toHaveURL('/search');
  const historyLenBeforeSearch = await browser.evaluate(() => window.history.length);
  await main.getByLabel('ابحث عن منتج').fill(PRODUCT_NAME);
  await main.getByRole('button', 'بحث').tap();
  await expect(main.getByRole('link', PRODUCT_NAME)).toBeVisible({ timeout: 10_000 });
  expect(await browser.evaluate(() => window.location.search)).toBe('?q=Copper+Tray');
  expect(await browser.evaluate(() => window.history.length)).toBe(historyLenBeforeSearch);
  await browser.reload();
  await expect(main.getByRole('link', PRODUCT_NAME)).toBeVisible({ timeout: 10_000 });

  // Chatbot drawer does not push history and closes automatically on navigation.
  const historyLenBeforeDrawer = await browser.evaluate(() => window.history.length);
  const urlBeforeDrawer = await browser.evaluate(() => window.location.href);
  const chatbotFab = screen.getByRole('button', 'المساعد الذكي، Damascene Art');
  await chatbotFab.tap();
  await expect(chatbotFab).toHaveAttribute('aria-expanded', 'true', { timeout: 10_000 });
  const drawer = screen.getByRole('dialog', 'نافذة المساعد الذكي');
  await expect(drawer).toBeVisible();
  await browser.evaluate(async () => {
    const drawer = document.getElementById('chatbot-drawer')!;
    await Promise.all(drawer.getAnimations().map(animation => animation.finished));
  });
  expect(await browser.evaluate(() => window.history.length)).toBe(historyLenBeforeDrawer);
  expect(await browser.evaluate(() => window.location.href)).toBe(urlBeforeDrawer);

  // The open drawer covers Shop on short desktop screens. Contact stays beside it.
  await nav.getByRole('link', 'تواصل').tap();
  await expect(browser).toHaveURL('/contact');
  await expect(chatbotFab).toHaveAttribute('aria-expanded', 'false', { timeout: 10_000 });
  await expect(drawer).toHaveCount(0);
});

test('choosing a scene photo keeps the URL and history unchanged, and a reload opens the editor cleanly', { session: 'customer' }, async ({ app, browser, screen }) => {
  const header = screen.getByRole('banner');
  const main = screen.getByRole('main');
  // Every page load records its uncaught errors and console errors, so the reload below is checked too.
  await browser.addInitScript(`(() => {
    window.__sceneErrors = [];
    window.addEventListener('error', (event) => window.__sceneErrors.push(String(event.message)));
    window.addEventListener('unhandledrejection', (event) => window.__sceneErrors.push(String(event.reason)));
    const consoleError = console.error.bind(console);
    console.error = (...args) => { window.__sceneErrors.push(args.map(String).join(' ')); consoleError(...args); };
  })()`);

  await app.open('/');
  await expect(header.getByRole('button', 'Rama قائمة الحساب')).toBeVisible({ timeout: 10_000 });
  await header.getByRole('navigation', 'التنقل الرئيسي').getByRole('link', 'محرّر المشهد').tap();
  await expect(browser).toHaveURL('/scene-editor');
  await expect(main.getByRole('heading', 'محرّر المشهد')).toBeVisible({ timeout: 10_000 });

  // A′ (#255): the page has no source tabs, so the chosen photo is page state, not URL state.
  // Picking a catalog product writes nothing to the URL and adds no history entry.
  const historyLenBeforeSource = await browser.evaluate(() => window.history.length);
  await main.getByRole('button', 'اختيار من الكتالوج').tap();
  await screen.getByRole('dialog', 'اختر منتجاً من الكتالوج').getByRole('option', PRODUCT_NAME).tap();
  await expect(main.getByRole('img', PRODUCT_NAME)).toBeVisible({ timeout: 10_000 });
  expect(await browser.evaluate(() => window.location.pathname + window.location.search)).toBe('/scene-editor');
  expect(await browser.evaluate(() => window.history.length)).toBe(historyLenBeforeSource);

  // A reload keeps the route and opens the editor without errors.
  await browser.reload();
  await expect(main.getByRole('heading', 'محرّر المشهد')).toBeVisible({ timeout: 10_000 });
  expect(await browser.evaluate(() => window.location.pathname + window.location.search)).toBe('/scene-editor');
  await expect(main.getByRole('button', 'اختيار من الكتالوج')).toBeEnabled();
  expect(await browser.evaluate(() => window.__sceneErrors)).toEqual([]);

  await browser.back();
  await expect(browser).toHaveURL('/');
});

test('login replaces /login and logout blocks Back to protected pages without protected API calls', async ({ app, browser, screen }) => {
  const customer = credentials.user('customer');
  const header = screen.getByRole('banner');
  const main = screen.getByRole('main');

  await app.open('/');
  await header.getByRole('link', 'السلة فارغة').tap();
  await expect(browser).toHaveURL('/login');
  await expect(main.getByRole('heading', 'تسجيل الدخول')).toBeVisible({ timeout: 10_000 });

  await main.getByLabel('البريد الإلكتروني').fill(customer.username);
  await main.getByLabel('كلمة المرور').fill(customer.password);
  await main.getByRole('button', 'تسجيل الدخول').tap();
  await expect(browser).toHaveURL('/cart');
  await expect(main.getByRole('heading', 'سلة المشتريات')).toBeVisible({ timeout: 10_000 });

  // Back from intended protected destination skips /login and returns to Home.
  await browser.back();
  await expect(browser).toHaveURL('/');

  // Visit protected pages, then sign out.
  await header.getByRole('button', /^(?!الدخول ).+ قائمة الحساب$/).tap();
  await header.getByRole('link', 'حسابي').tap();
  await expect(browser).toHaveURL('/account');
  await expect(main.getByRole('heading', 'حسابي')).toBeVisible({ timeout: 10_000 });

  await main.getByRole('button', /^طلباتي/).tap();
  await expect(browser).toHaveURL('/orders');
  await expect(main.getByRole('heading', 'طلباتي')).toBeVisible({ timeout: 10_000 });

  let protectedReadsAfterLogout = 0;
  await browser.route(/\/api\/customers\/(profile|orders)/, async (route) => {
    protectedReadsAfterLogout += 1;
    await route.continue();
  });

  await header.getByRole('button', /^(?!الدخول ).+ قائمة الحساب$/).tap();
  await header.getByRole('button', 'تسجيل الخروج').tap();
  await expect(browser).toHaveURL('/');
  await expect(header.getByRole('button', 'الدخول قائمة الحساب')).toBeVisible({ timeout: 10_000 });
  protectedReadsAfterLogout = 0;

  // Pressing Back toward /account must redirect to /login with replaceState and zero protected API calls.
  await browser.back();
  await expect(browser).toHaveURL('/login');
  await expect(main.getByRole('heading', 'تسجيل الدخول')).toBeVisible({ timeout: 10_000 });
  expect(protectedReadsAfterLogout).toBe(0);
});

test('checkout replaces /checkout with /confirmation so Back returns to /cart', { session: 'customer' }, async ({ app, browser, screen }) => {
  const header = screen.getByRole('banner');
  const main = screen.getByRole('main');

  await app.open('/');
  await expect(header.getByRole('button', 'Rama قائمة الحساب')).toBeVisible({ timeout: 10_000 });

  await header.getByRole('navigation', 'التنقل الرئيسي').getByRole('link', 'المتجر').tap();
  await main.getByRole('list', 'المنتجات').getByRole('link', CHECKOUT_PRODUCT).tap();
  await expect(main.getByRole('heading', CHECKOUT_PRODUCT, { level: 1 })).toBeVisible({ timeout: 10_000 });
  await main.getByRole('button', 'أضف للسلة').tap();
  await expect(main.getByText('✓ أُضيف المنتج إلى السلة')).toBeVisible({ timeout: 10_000 });

  await header.getByRole('link', /^السلة: (منتج واحد|منتجان|[1-9]\d* منتجات)$/).tap();
  await expect(browser).toHaveURL('/cart');
  await expect(main.getByRole('heading', 'سلة المشتريات')).toBeVisible({ timeout: 10_000 });

  await main.getByRole('button', 'إتمام الطلب').tap();
  await expect(browser).toHaveURL('/checkout');
  await expect(main.getByRole('heading', 'إتمام الطلب')).toBeVisible({ timeout: 10_000 });

  const placeOrderButton = main.getByRole('button', 'تأكيد الطلب');
  await expect(placeOrderButton).toBeEnabled({ timeout: 10_000 });
  await placeOrderButton.tap();

  await expect(browser).toHaveURL('/confirmation');
  await expect(main.getByRole('heading', 'شكراً لك! تم تأكيد طلبك', { level: 1 })).toBeVisible({ timeout: 10_000 });
  await expect(browser).toHaveTitle('تأكيد الطلب | Damascene Art');

  // Back from confirmation must NOT return to /checkout; it goes to /cart.
  await browser.back();
  await expect(browser).toHaveURL('/cart');
  await expect(main.getByRole('heading', 'سلة المشتريات')).toBeVisible({ timeout: 10_000 });
});

test('404 keeps the storefront shell and offers one way home in Arabic/light and English/dark/mobile', async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');

  async function checkCard(title: string, description: string, action: string) {
    await expect(main.getByText('404', { exact: true })).toBeVisible({ timeout: 10_000 });
    const card = main.getByRole('region', title);
    expect.soft({
      header: await screen.getByRole('banner').isVisible(),
      heading: await card.getByRole('heading', title).isVisible(),
      description: await card.getByText(description, { exact: true }).isVisible(),
      buttons: await main.getByRole('button').allTextContents(),
      footer: await screen.getByRole('contentinfo').isVisible(),
    }).toEqual({ header: true, heading: true, description: true, buttons: [action], footer: true });
    // A framed card with the shop's gold button. The staff panels have a page of their own.
    expect.soft(await browser.evaluate(() => {
      const button = document.querySelector('main [data-route-status="404"] button')!;
      const card = getComputedStyle(button.parentElement!);
      const probe = document.body.appendChild(document.createElement('i'));
      probe.style.backgroundColor = 'var(--color-gold)';
      const gold = getComputedStyle(probe).backgroundColor;
      probe.remove();
      return { frame: card.borderTopWidth, surface: card.backgroundColor !== 'rgba(0, 0, 0, 0)', goldButton: getComputedStyle(button).backgroundColor === gold };
    })).toEqual({ frame: '1px', surface: true, goldButton: true });
  }

  // Arabic + Light desktop
  await browser.setViewport({ width: 1440, height: 900 });
  await app.open('/unknown-storefront-route');
  await expect(browser).toHaveURL('/unknown-storefront-route');
  await checkCard('الصفحة غير موجودة', 'الرابط الذي طلبته غير معرّف أو لم يعد متاحاً.', 'العودة إلى الرئيسية');
  await expect(browser).toHaveTitle('الصفحة غير موجودة (404) | Damascene Art');
  await app.screenshot('storefront-404-arabic-light');
  await browser.setViewport({ width: 390, height: 844 });
  await checkCard('الصفحة غير موجودة', 'الرابط الذي طلبته غير معرّف أو لم يعد متاحاً.', 'العودة إلى الرئيسية');
  await main.getByRole('button', 'العودة إلى الرئيسية').tap();
  await expect(browser).toHaveURL('/');

  // Switch to English + Dark + Mobile (390x844)
  await browser.setViewport({ width: 390, height: 844 });
  await browser.emulateMedia({ colorScheme: 'dark' });
  await app.open('/login');
  await screen.getByRole('banner').getByRole('button', 'فتح القائمة').tap();
  await screen.getByRole('dialog', 'القائمة').getByRole('radio', 'English').tap();
  const drawer = screen.getByRole('dialog', 'Menu');
  await drawer.getByRole('radio', 'Dark').tap();
  await drawer.getByRole('button', 'Close menu').tap();

  await app.open('/unknown-storefront-route');
  await checkCard('Page not found', 'The page you requested does not exist or has been moved.', 'Return to Home');
  await expect(browser).toHaveTitle('Page Not Found (404) | Damascene Art');
  const headingContrast = await browser.evaluate(() => {
    const heading = document.querySelector('main [data-route-status="404"] h1');
    const surface = heading?.parentElement;
    if (!heading || !surface) return 0;
    const luminance = (color: string) => {
      const values = (color.match(/[\d.]+/g) || []).slice(0, 3).map(Number)
        .map((value) => value / 255).map((value) => value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4);
      return values[0] * 0.2126 + values[1] * 0.7152 + values[2] * 0.0722;
    };
    const foreground = luminance(getComputedStyle(heading).color);
    const background = luminance(getComputedStyle(surface).backgroundColor);
    return (Math.max(foreground, background) + 0.05) / (Math.min(foreground, background) + 0.05);
  });
  expect.soft(headingContrast).toBeGreaterThanOrEqual(4.5);
  await expect.poll(() => browser.evaluate(() => {
    const heading = document.querySelector('main [data-route-status="404"] h1');
    return heading ? getComputedStyle(heading).opacity : '0';
  })).toBe('1');
  await app.screenshot('storefront-404-english-dark-mobile');
  expect(await browser.evaluate(() => ({
    lang: document.documentElement.lang,
    dir: document.documentElement.dir,
    colorScheme: getComputedStyle(document.querySelector('.auth-theme-surface')!).colorScheme,
    noOverflow: document.documentElement.scrollWidth <= window.innerWidth,
  }))).toEqual({
    lang: 'en',
    dir: 'ltr',
    colorScheme: 'dark',
    noOverflow: true,
  });

  // On tall screens the flex layout has space left over below the 60vh status. It keeps the dark page's colour.
  await browser.setViewport({ width: 1440, height: 1080 });
  expect(await browser.evaluate(() => {
    const colorAt = (x: number, y: number) => {
      for (let node = document.elementFromPoint(x, y); node; node = node.parentElement) {
        const color = getComputedStyle(node).backgroundColor;
        if (color !== 'rgba(0, 0, 0, 0)') return color;
      }
      return 'none';
    };
    const status = document.querySelector('main [data-route-status="404"]')!.getBoundingClientRect();
    return {
      besideTheCard: colorAt(status.left + 5, status.top + status.height / 2),
      aboveTheFooter: colorAt(innerWidth / 2, document.querySelector('footer')!.getBoundingClientRect().top - 1),
    };
  })).toEqual({ besideTheCard: 'rgb(17, 21, 40)', aboveTheFooter: 'rgb(17, 21, 40)' });
  await browser.setViewport({ width: 390, height: 844 });
  await main.getByRole('button', 'Return to Home').tap();
  await expect(browser).toHaveURL('/');
  await expect(browser).toHaveTitle('Home | Damascene Art');
});
