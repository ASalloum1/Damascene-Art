import { expectLimitHint, expectNoLimitHint } from './support/order-limit-hint.ts';
import { checkPurchaseRow } from './support/purchase-row.ts';
import { test, type Browser } from '@e2e-dev/web';
import { credentials, expect } from 'e2e';
import { createStaffJar } from './support/staff-jar.mjs';
import { priceChangeTest } from './support/price-change-fixture.ts';
import { emptyCart } from './support/customer-api.ts';
import { openCartDatabase } from './support/cart-database.ts';

const DETAILS = '**/api/customers/products/details';

async function productPath(baseUrl: string, name: string) {
  const response = await fetch(new URL('/api/customers/products', baseUrl));
  const catalog = await response.json() as { data: { products: { name: string; id: number }[] } };
  const product = catalog.data.products.find((item) => item.name === name);
  if (!product) throw new Error(`Missing seeded product ${name}`);
  return `/products/${product.id}`;
}

priceChangeTest('purchase C uses the discounted unit price, order limit and a fresh quantity on navigation', async ({ app, browser, screen, changeProductPrice }) => {
  const main = screen.getByRole('main');
  const path = await productPath(app.baseUrl, 'Copper Tray');
  await changeProductPrice('Copper Tray', 63.57);
  await app.open('/');
  for (const language of ['ar', 'en']) {
    const english = language === 'en';
    const increase = main.getByRole('button', english ? 'Increase quantity' : 'زيادة الكمية');
    const decrease = main.getByRole('button', english ? 'Decrease quantity' : 'تقليل الكمية');
    const unit = main.getByRole('group', english ? 'Unit price' : 'سعر المنتج');
    const subtotal = browser.locator('main [aria-live="polite"][aria-atomic="true"] strong bdi[dir="ltr"]');
    for (const theme of ['light', 'dark']) {
      await browser.evaluate(({ language, theme }) => {
        localStorage.setItem('damascene.auth.customer.language.v1', language);
        localStorage.setItem('damascene.auth.customer.theme.v1', theme);
      }, { language, theme });
      await browser.setViewport({ width: 1440, height: 900 });
      const [details] = await Promise.all([browser.waitForResponse(DETAILS), app.open(path)]);
      const { max_quantity: max } = (await details.json()).data.product;
      await expect(main.getByRole('region', english ? 'Product images' : 'صور المنتج')).toHaveAttribute('data-auth-theme', theme);
      await expect(unit.getByText('$63.57', { exact: true })).toBeVisible();
      await expect(browser.locator('main [role="group"] s bdi[dir="ltr"]')).toHaveText('$80');
      await expect(main.getByRole('link', english ? '1 review' : 'تقييم واحد')).toBeVisible();
      await expect(decrease).toBeDisabled();
      await expect(subtotal).toHaveText('$63.57');
      await increase.tap();
      await expect(subtotal).toHaveText('$127.14');
      await browser.setViewport({ width: 390, height: 844 });
      await increase.tap();
      await expect(subtotal).toHaveText('$190.71');
      for (let count = 3; count < max; count++) await increase.tap();
      await expect(increase).toBeDisabled();
      await expectLimitHint(main, english ? `Need more than ${max}? Contact us` : `تحتاج أكثر من ${max} قطع؟ تواصل معنا`);
      await checkPurchaseRow(browser, english ? 'Add to wishlist' : 'أضف للمفضلة', english);
      await expect(main.getByRole('region', english ? 'Customer reviews' : 'تقييمات العملاء')).toBeVisible();
      await main.getByRole('region', english ? 'Similar products' : 'منتجات مشابهة').getByRole('button', 'Damascus Lantern').tap();
      await expect(main.getByRole('heading', 'Damascus Lantern', { level: 1 })).toBeVisible();
      await expectNoLimitHint(main);
      await expect(decrease).toBeDisabled();
      await expect(subtotal).toHaveText('$79');
    }
  }
});

test('one online unit has no stepper and adds exactly one, while a product limit stops the selector', { session: 'customer' }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  const single = await productPath(app.baseUrl, 'Gift Basket');
  const capped = await productPath(app.baseUrl, 'Wall Hanging');
  await app.open('/');
  for (const language of ['ar', 'en']) {
    const english = language === 'en';
    await browser.evaluate((lang) => localStorage.setItem('damascene.auth.customer.language.v1', lang), language);
    await app.open(single);
    const add = main.getByRole('button', english ? 'Add to cart' : 'أضف للسلة');
    await expect(add).toBeEnabled();
    const plus = main.getByRole('button', english ? 'Increase quantity' : 'زيادة الكمية');
    await expect(plus).toHaveCount(0);
    await expect(main.getByRole('button', english ? 'Decrease quantity' : 'تقليل الكمية')).toHaveCount(0);
    await expectLimitHint(main, english ? 'Need more than one piece? Contact us' : 'تحتاج أكثر من قطعة؟ تواصل معنا');
    await checkPurchaseRow(browser, english ? 'Add to wishlist' : 'أضف للمفضلة', english);
    try {
      const [added] = await Promise.all([browser.waitForResponse('**/api/customers/product-carts'), add.tap()]);
      expect(added.status).toBe(201);
      expect((await added.json()).data.product_cart).toMatchObject({ count: 1, max_quantity: 1 });
    } finally {
      await emptyCart(browser);
    }
    await app.open(capped);
    await plus.tap();
    await expectNoLimitHint(main);
    await plus.tap();
    await expect(plus).toBeDisabled();
    await expectLimitHint(main, english ? 'Need more than 3? Contact us' : 'تحتاج أكثر من 3 قطع؟ تواصل معنا');
  }
});

test('a sold-out product disables purchase and a low balance keeps the same policy limit', async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  const increase = main.getByRole('button', 'زيادة الكمية');
  const soldOutPath = await productPath(app.baseUrl, 'E2E Sold Out Teapot');
  const [soldOut] = await Promise.all([browser.waitForResponse(DETAILS), app.open(soldOutPath)]);
  const policyLimit = (await soldOut.json()).data.product.max_quantity;
  await expect(main.getByRole('heading', 'E2E Sold Out Teapot', { level: 1 })).toBeVisible();
  await expect(main.getByText('غير متوفر', { exact: true })).toBeVisible();
  await expect(main.getByText('لم تُقيَّم بعد').first()).toBeVisible();
  await expect(main.getByRole('button', 'أضف للسلة')).toBeDisabled();
  await expect(increase).toBeDisabled();
  await expect(main.getByRole('button', 'تقليل الكمية')).toBeDisabled();
  await expect(main.getByRole('group', 'الكمية')).toContainText('0');
  await expect(main.getByText('مجموع المنتجات')).toHaveCount(0);
  const bowlPath = await productPath(app.baseUrl, 'Limited Quantity Bowl');
  // Checkout can leave one bowl, which deliberately hides the stepper.
  // Exercise the smallest multi-unit balance and restore the previous stock.
  const db = openCartDatabase();
  const balance = db.prepare(`
    SELECT b.id, b.quantity FROM store_stock_balances b
    JOIN products p ON p.id = b.product_id WHERE p.name = ? AND b.quantity > 0
  `).get('Limited Quantity Bowl')!;
  const stock = db.prepare('UPDATE store_stock_balances SET quantity = ? WHERE id = ?');
  try {
    stock.run(2, balance.id);
    const [bowl] = await Promise.all([browser.waitForResponse(DETAILS), app.open(bowlPath)]);
    expect((await bowl.json()).data.product.max_quantity).toBe(policyLimit);
    await increase.tap();
    await increase.tap();
    await expect(increase).toBeEnabled();
    await expect(main.getByText('$285', { exact: true })).toBeVisible();
    for (let count = 3; count < policyLimit; count++) await increase.tap();
    await expect(increase).toBeDisabled();
    await expectLimitHint(main, `تحتاج أكثر من ${policyLimit} قطع؟ تواصل معنا`);
  } finally {
    stock.run(balance.quantity, balance.id);
    db.close();
  }
});

test('a customer sees the gallery primary first in both languages and themes', { session: 'customer' }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  const header = screen.getByRole('banner');

  await browser.setViewport({ width: 1440, height: 900 });
  await app.open('/?gallery-preferences=initial');
  await browser.evaluate(() => {
    localStorage.setItem('damascene.auth.customer.language.v1', 'en');
    localStorage.setItem('damascene.auth.customer.theme.v1', 'dark');
  });
  await app.open('/?gallery-preferences=english-dark');

  // Header B follows the interface language (#253), so its English navigation names are English.
  await header.getByRole('navigation', 'Main navigation').getByRole('button', 'Shop').tap();
  const productCard = main.getByRole('list', 'Products').getByRole('button', 'Copper Tray');
  await expect(productCard).toBeVisible({ timeout: 10_000 });
  const legacyCardImage = await productCard.getByRole('img', 'Copper Tray').getAttribute('src');
  const [detailsResponse] = await Promise.all([
    browser.waitForResponse('**/api/customers/products/details'),
    productCard.tap(),
  ]);
  expect(detailsResponse.status).toBe(200);
  const product = (await detailsResponse.json()).data.product;
  expect(product.images).toHaveLength(2);
  expect(product.image).toBe(product.images[0]);
  expect(new URL(legacyCardImage!, 'http://customer.test').pathname).toBe(new URL(product.image).pathname);

  const gallery = main.getByRole('region', 'Product images');
  await expect(gallery).toHaveAttribute('lang', 'en');
  await expect(gallery).toHaveAttribute('data-auth-theme', 'dark');
  const englishImageSrc = await gallery.getByTestId('product-gallery-primary').getAttribute('src');
  expect(englishImageSrc).toContain(new URL(product.images[0]).pathname);
  const primaryImageLoaded = await browser.evaluate(async () => {
    const image = document.querySelector('[data-testid="product-gallery-primary"]');
    if (!(image instanceof HTMLImageElement)) return false;
    await image.decode().catch(() => undefined);
    return image.complete && image.naturalWidth > 0;
  });
  expect(primaryImageLoaded).toBe(true);
  await expect(gallery.getByRole('tablist')).toHaveCount(0);
  const enlarge = gallery.getByRole('button', 'Enlarge Copper Tray, photo 1');
  await expect(enlarge.getByRole('img', 'Copper Tray, photo 1')).toBeVisible();
  const counter = browser.locator('main bdi[dir="ltr"][aria-live="polite"]');
  await expect(counter).toHaveText('1 / 2');
  await gallery.getByRole('button', 'Previous photo').tap();
  await expect(counter).toHaveText('2 / 2');
  await gallery.getByRole('button', 'Next photo').tap();
  await expect(counter).toHaveText('1 / 2');
  await enlarge.press('End');
  const second = gallery.getByRole('button', 'Enlarge Copper Tray, photo 2');
  await second.press('Enter');
  const dialog = screen.getByRole('dialog', 'Copper Tray');
  await expect(dialog.getByRole('img', 'Copper Tray, photo 2')).toHaveAttribute('src',
    await gallery.getByTestId('product-gallery-primary').getAttribute('src'));
  await dialog.getByRole('button', 'Next photo').tap();
  await expect(dialog.getByRole('tab', 'Image 1')).toHaveAttribute('aria-selected', 'true');
  await dialog.getByRole('tab', 'Image 2').tap();
  await browser.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(second).toBeFocused();
  await expect(counter).toHaveText('2 / 2');
  expect(await gallery.getByTestId('product-gallery-primary').getAttribute('src')).toContain(new URL(product.images[1]).pathname);

  await browser.evaluate(() => {
    localStorage.setItem('damascene.auth.customer.language.v1', 'ar');
    localStorage.setItem('damascene.auth.customer.theme.v1', 'light');
  });
  await app.open('/?gallery-preferences=arabic-light');
  await header.getByRole('navigation', 'التنقل الرئيسي').getByRole('button', 'المتجر').tap();
  const arabicProductCard = main.getByRole('list', 'المنتجات').getByRole('button', 'Copper Tray');
  const [arabicDetailsResponse] = await Promise.all([
    browser.waitForResponse('**/api/customers/products/details'),
    arabicProductCard.tap(),
  ]);
  const arabicProduct = (await arabicDetailsResponse.json()).data.product;
  const arabicGallery = main.getByRole('region', 'صور المنتج');
  await expect(arabicGallery).toHaveAttribute('lang', 'ar');
  await expect(arabicGallery).toHaveAttribute('data-auth-theme', 'light');
  const arabicImageSrc = await arabicGallery.getByTestId('product-gallery-primary').getAttribute('src');
  expect(arabicImageSrc).toContain(new URL(arabicProduct.images[0]).pathname);
  expect(arabicProduct.image).toBe(arabicProduct.images[0]);
  // Thumbnail labels use Western digits 0–9 in Arabic too.
  await expect(arabicGallery.getByRole('tablist')).toHaveCount(0);
  await arabicGallery.getByRole('button', 'تكبير Copper Tray، صورة 1').tap();
  const thumbnails = dialog.getByRole('tablist', 'صور المنتج');
  await expect(thumbnails.getByRole('tab', 'صورة 1', { exact: true })).toHaveAttribute('aria-selected', 'true');
  await expect(thumbnails.getByRole('tab', 'صورة 2', { exact: true })).toBeVisible();
  await thumbnails.getByRole('tab', 'صورة 2').tap();
  await dialog.getByRole('button', 'إغلاق').tap();
  await expect(arabicGallery.getByRole('img', 'Copper Tray، صورة 2')).toBeVisible();
  await expect(counter).toHaveText('2 / 2');

  // Contact always carries the primary image, even while the second one is selected.
  for (let count = 1; count < arabicProduct.max_quantity; count++) await main.getByRole('button', 'زيادة الكمية').tap();
  await main.getByRole('link', 'تواصل معنا').tap();
  const form = main.getByRole('form', 'رسالة جديدة إلى فريق الدعم');
  await expect(form.getByText(new URL(arabicProduct.images[0]).pathname.split('/').pop()!)).toBeVisible();
  await form.getByRole('button', 'إزالة الصورة').tap();
  await expect(form.getByRole('button', 'إرفاق صورة')).toBeVisible();
});

test('one image can be enlarged, invalid galleries use the legacy image then a placeholder', async ({ app, browser, screen }) => {
  const path = await productPath(app.baseUrl, 'Mosaic Mirror');
  const gallery = screen.getByRole('region', 'صور المنتج');
  const dialog = screen.getByRole('dialog', 'Mosaic Mirror');
  const [response] = await Promise.all([browser.waitForResponse(DETAILS), app.open(path)]);
  const { product } = (await response.json()).data;
  expect(product.images).toHaveLength(1);
  const photo = gallery.getByRole('button', 'تكبير Mosaic Mirror، صورة 1');
  await photo.tap();
  await expect(dialog.getByRole('img', 'Mosaic Mirror، صورة 1')).toBeVisible();
  await expect(dialog.getByRole('button')).toHaveCount(1);
  await expect(dialog.getByRole('tablist')).toHaveCount(0);
  await expect(browser.locator('[role="dialog"] bdi[aria-live]')).toHaveCount(0);
  await browser.keyboard.press('Escape');
  await expect(photo).toBeFocused();
  await expect(gallery.getByRole('button')).toHaveCount(1);
  await expect(gallery.getByRole('tablist')).toHaveCount(0);
  await expect(browser.locator('main bdi[aria-live]')).toHaveCount(0);

  // Exercise old payloads against the same seeded detail and a real image URL.
  let legacy = product.image;
  await browser.route(DETAILS, async (route) => {
    const body = await (await route.fetch()).json();
    Object.assign(body.data.product, { images: [null, '', '  '], image: legacy });
    await route.fulfill({ json: body });
  });
  await browser.reload();
  await expect(photo).toBeVisible();
  expect(await gallery.getByRole('img').getAttribute('src')).toContain(new URL(legacy).pathname);
  legacy = null;
  await browser.reload();
  await expect(screen.getByRole('heading', 'Mosaic Mirror', { level: 1 })).toBeVisible();
  await expect(screen.getByTestId('product-gallery-primary')).toHaveCount(0);
  await expect(screen.getByRole('img', 'لا توجد صورة للمنتج')).toBeVisible();
  await expect(gallery).toHaveCount(0);
  await expect(screen.getByRole('button', /تكبير|الصورة التالية|الصورة السابقة/)).toHaveCount(0);
});

// Dispatch touch events at exact CSS-pixel distances, including the click some
// browsers synthesize after touchend. Pan-y must remain available to the browser.
async function swipe(browser: Browser, dx: number, dy = 0, fingers = 1) {
  const result = await browser.evaluate(({ dx, dy, fingers }) => {
    const target = document.querySelector('[role="dialog"] img[alt]:not([alt=""])')
      ?? document.querySelector('[data-testid="product-gallery-primary"]')!;
    const touch = (id: number, x: number, y: number) => new Touch({ identifier: id, target, clientX: x, clientY: y });
    const first = touch(1, 150, 150);
    const touches = fingers === 1 ? [first] : [first, touch(2, 170, 150)];
    const send = (name: string, touches: Touch[], changedTouches: Touch[]) =>
      target.dispatchEvent(new TouchEvent(name, { bubbles: true, cancelable: true, touches, changedTouches }));
    target.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerType: 'touch' }));
    const end = touch(1, 150 + dx, 150 + dy);
    const unblocked = send('touchstart', touches, touches) && send('touchmove', [end], [end]) && send('touchend', [], [end]);
    if (fingers === 1 && Math.abs(dx) >= 36 && Math.abs(dx) > Math.abs(dy)) {
      target.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 }));
    }
    return { unblocked, action: getComputedStyle(target.parentElement!).touchAction };
  }, { dx, dy, fingers });
  expect(result.unblocked).toBe(true);
  expect(result.action).toContain('pan-y');
}

for (const language of ['ar', 'en'] as const) {
  test(`mobile gallery follows ${language} swipe and key directions on the page and in zoom`, async ({ app, browser, screen }) => {
    const english = language === 'en';
    const theme = english ? 'light' : 'dark';
    await browser.setViewport({ width: 390, height: 844 });
    await browser.addInitScript(({ language, theme }) => {
      if (location.origin === 'null') return;
      localStorage.setItem('damascene.auth.customer.language.v1', language);
      localStorage.setItem('damascene.auth.customer.theme.v1', theme);
    }, { language, theme });
    const path = await productPath(app.baseUrl, 'Copper Tray');
    await app.open(path);
    const gallery = screen.getByRole('region', english ? 'Product images' : 'صور المنتج');
    await expect(gallery).toHaveAttribute('dir', english ? 'ltr' : 'rtl');
    await expect(gallery).toHaveAttribute('data-auth-theme', theme);
    const counter = browser.locator('main bdi[dir="ltr"][aria-live="polite"]');
    await expect(counter).toHaveText('1 / 2');
    await swipe(browser, english ? -60 : 60);
    await expect(counter).toHaveText('2 / 2');
    await expect(screen.getByRole('dialog')).toHaveCount(0);

    // Two images alone cannot distinguish next from previous. Exercise a third
    // URL and a repeated primary without changing the shared seed.
    await browser.route(DETAILS, async (route) => {
      const body = await (await route.fetch()).json();
      const [first, second] = body.data.product.images;
      body.data.product.images = [first, second, first, first + '?detail'];
      await route.fulfill({ json: body });
    });
    await browser.reload();
    await expect(counter).toHaveText('1 / 3');
    const next = english ? -36 : 36;
    await swipe(browser, next, 0, 2);
    await swipe(browser, next * 35 / 36);
    await swipe(browser, next, 36);
    await swipe(browser, next, 48);
    await expect(counter).toHaveText('1 / 3');
    await swipe(browser, next, 35);
    await expect(counter).toHaveText('2 / 3');
    await expect(screen.getByRole('dialog')).toHaveCount(0);
    const zoom = gallery.getByRole('button', english ? /^Enlarge/ : /^تكبير/);
    const forward = english ? 'ArrowRight' : 'ArrowLeft';
    const back = english ? 'ArrowLeft' : 'ArrowRight';
    await zoom.press(forward);
    await expect(counter).toHaveText('3 / 3');
    await zoom.press('Home');
    await expect(counter).toHaveText('1 / 3');
    await zoom.press(back);
    await expect(counter).toHaveText('3 / 3');
    await zoom.press('Enter');
    const dialog = screen.getByRole('dialog', 'Copper Tray');
    const tabs = dialog.getByRole('tab');
    await expect(tabs).toHaveCount(3);
    await swipe(browser, next);
    await expect(tabs.nth(0)).toHaveAttribute('aria-selected', 'true');
    await swipe(browser, -next);
    await expect(tabs.nth(2)).toHaveAttribute('aria-selected', 'true');
    await tabs.nth(2).press('Home');
    await expect(tabs.nth(0)).toBeFocused();
    await browser.keyboard.press(forward);
    await expect(tabs.nth(1)).toBeFocused();
    await expect(browser.locator('[role="dialog"] bdi[dir="ltr"][aria-live="polite"]')).toHaveText('2 / 3');
    await browser.keyboard.press('Escape');
    await expect(zoom).toBeFocused();
    await expect(counter).toHaveText('2 / 3');
  });
}

test('a guest can retry failed details and a missing product opens the 404 page', async ({ app, browser, screen }) => {
  const path = await productPath(app.baseUrl, 'Copper Tray');
  const held = Promise.withResolvers<void>();
  await browser.addInitScript(() => {
    if (location.origin !== 'null') localStorage.setItem('damascene.auth.customer.language.v1', 'en');
  });
  await browser.route(DETAILS, async (route) => {
    await held.promise;
    await route.fulfill({ status: 503, json: {} });
  });
  try {
    await app.open(path);
    await expect(browser.locator('main [aria-busy="true"][aria-label="Loading product"]')).toBeVisible();
    await expect(screen.getByTestId('product-gallery-primary')).toHaveCount(0);
  } finally {
    held.resolve();
  }
  await expect(screen.getByRole('heading', 'Unable to load product')).toBeVisible();
  await browser.unroute(DETAILS);
  await screen.getByRole('button', 'Retry').tap();
  await expect(screen.getByRole('button', 'Enlarge Copper Tray, photo 1')).toBeVisible();
  // A staff session finds the inactive category fixture without signing in the visitor.
  const staff = createStaffJar(app.baseUrl);
  await staff.login(credentials.user('admin').username, process.env.E2E_USER_ADMIN_PASSWORD || 'password123');
  const catalog = await (await staff.request('/api/admin/categories')).json();
  const hidden = catalog.data.categories.flatMap((category) => category.preview_products)
    .find((item) => item.name === 'E2E Paused Brocade Scarf');
  for (const [id, status] of [[hidden.id, 404], [999999, 422]]) {
    const [response] = await Promise.all([browser.waitForResponse(DETAILS), app.open(`/products/${id}`)]);
    expect(response.status).toBe(status);
    await expect(screen.getByRole('heading', 'Page not found')).toBeVisible();
    await expect(screen.getByTestId('product-gallery-primary')).toHaveCount(0);
  }
});

test('returning before similar product details arrive resets the selection and ignores the late body', async ({ app, browser, screen }) => {
  const path = await productPath(app.baseUrl, 'Copper Tray');
  const main = screen.getByRole('main');
  await app.open(path);
  const gallery = main.getByRole('region', 'صور المنتج');
  await gallery.getByRole('button', 'الصورة التالية').tap();
  await expect(gallery.getByRole('img', 'Copper Tray، صورة 2')).toBeVisible();
  await expect(main.getByRole('region', 'تقييمات العملاء')).toBeVisible();
  // Hold a completed response after JSON parsing, when cancelling fetch alone
  // can no longer prevent a late update.
  await browser.evaluate(() => {
    const json = Response.prototype.json;
    Response.prototype.json = async function () {
      const body = await json.call(this);
      if (this.url.endsWith('/api/customers/products/details')) {
        Response.prototype.json = json;
        await new Promise<void>((resolve) => {
          window.addEventListener('release-details', () => resolve(), { once: true });
          document.documentElement.dataset.detailsReady = 'true';
        });
      }
      return body;
    };
  });
  await main.getByRole('region', 'منتجات مشابهة').getByRole('button', 'Damascus Lantern').tap();
  await expect.poll(() => browser.evaluate(() => document.documentElement.dataset.detailsReady)).toBe('true');
  await expect(browser.locator('main [aria-busy="true"][aria-label="جاري تحميل المنتج"]')).toBeVisible();
  await expect(gallery).toHaveCount(0);
  await browser.back();
  const first = gallery.getByRole('img', 'Copper Tray، صورة 1');
  await expect(first).toBeVisible();
  const source = await first.getAttribute('src');
  await browser.evaluate(async () => {
    window.dispatchEvent(new Event('release-details'));
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  });
  await expect(first).toHaveAttribute('src', source);
  await expect(main.getByRole('heading', 'Copper Tray', { level: 1 })).toBeVisible();
  await expect(main.getByRole('button', 'أضف للسلة')).toBeVisible();
});

test('an in-stock product shows availability without a shipping time in either language', async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  await browser.setViewport({ width: 1440, height: 900 });
  await app.open('/?shipping-copy=initial');
  await browser.evaluate(() => {
    localStorage.setItem('damascene.auth.customer.language.v1', 'ar');
    localStorage.setItem('damascene.auth.customer.theme.v1', 'light');
  });
  await app.open('/?shipping-copy=arabic-light');
  // Find the seeded in-stock product regardless of its position in the newest-first shop.
  await screen.getByRole('banner').getByRole('searchbox', 'البحث').press('Enter');
  await main.getByLabel('ابحث عن منتج').fill('Mosaic Mirror');
  await main.getByRole('button', 'بحث').tap();
  const [details] = await Promise.all([
    browser.waitForResponse('**/api/customers/products/details'),
    main.getByRole('button', 'Mosaic Mirror').tap(),
  ]);
  expect(details.status).toBe(200);
  const product = (await details.json()).data.product;
  expect(product.in_stock).toBe(true);
  expect(product).not.toHaveProperty('amount');
  for (const language of ['ar', 'en'] as const) {
    if (language === 'en') {
      await browser.evaluate(() => localStorage.setItem('damascene.auth.customer.language.v1', 'en'));
      await browser.reload();
    }
    await expect(main.getByRole('heading', 'Mosaic Mirror', { level: 1 })).toBeVisible();
    const stock = language === 'ar' ? 'متوفر' : 'In stock';
    await expect.soft(main.getByText(stock, { exact: true })).toBeVisible();
    await expect.soft(main).not.toContainText(/يُ?شحن خلال|أيام عمل|ships? within|business days|[٠-٩]|—/i);
    const wishlist = language === 'ar' ? 'أضف للمفضلة' : 'Add to wishlist';
    // The product's own button comes first; the suggested products' cards have one each too.
    await expect(main.getByRole('button', wishlist, { exact: true }).first()).toBeVisible();
    await checkPurchaseRow(browser, wishlist, language === 'en');
  }
});
