import { test, type Browser } from '@e2e-dev/web';
import { credentials, expect } from 'e2e';
import type { Screen } from 'e2e';
import { openCartDatabase } from './support/cart-database.ts';
import { emptyCart } from './support/customer-api.ts';
import { saveLook } from './support/looks.ts';
import { expectLimitHint, expectNoLimitHint } from './support/order-limit-hint.ts';
import { priceChangeTest } from './support/price-change-fixture.ts';
import { card, productLink } from './support/shop.ts';
import { createStaffJar } from './support/staff-jar.mjs';

const DETAILS = '**/api/customers/products/details';

async function productPath(baseUrl: string, name: string) {
  const response = await fetch(new URL('/api/customers/products', baseUrl));
  const catalog = await response.json() as { data: { products: { name: string; id: number }[] } };
  const product = catalog.data.products.find((item) => item.name === name);
  if (!product) throw new Error(`Missing seeded product ${name}`);
  return `/products/${product.id}`;
}

/** The controls of a product's page (src/pages/PiecePage.tsx) and of its photos at full size (src/parts/Pictures.tsx). */
function controls(browser: Browser, screen: Screen, name: string, english = false) {
  const main = screen.getByRole('main'), say = (ar: string, en: string) => (english ? en : ar);
  const viewer = screen.getByRole('dialog', name);
  return {
    main, price: browser.locator('main .buy-price'), said: browser.locator('main .buy-said'), chosen: browser.locator('main .stepper output'),
    more: main.getByRole('button', say('أكثر', 'More'), { exact: true }), fewer: main.getByRole('button', say('أقل', 'Fewer'), { exact: true }),
    add: main.getByRole('button', say('أضف إلى السلة', 'Add to cart')),
    /** The large photo: its button, and the photo that is shown. */
    photo: main.getByRole('button', say('كبّر الصورة', 'Enlarge the picture')), shown: browser.locator('main .piece-main img:not([alt=""])'),
    small: (at: number, of: number) => main.getByRole('button', say(`الصورة ${at} من ${of}`, `Picture ${at} of ${of}`)),
    viewer, large: browser.locator('dialog.pictures[open] img:not([alt=""])'), at: browser.locator('dialog.pictures[open] [aria-live="polite"]'),
    next: viewer.getByRole('button', say('الصورة التالية', 'Next picture')), before: viewer.getByRole('button', say('الصورة السابقة', 'Previous picture')), close: viewer.getByRole('button', say('إغلاق', 'Close')),
  };
}
const limit = (most: number, english = false) => (most === 1 ? (english ? 'Need more than one? Contact us' : 'تحتاج أكثر من واحد؟ تواصل معنا') : english ? `Need more than ${most}? Contact us` : `تحتاج أكثر من ${most}؟ تواصل معنا`);

priceChangeTest('buying uses the discounted unit price, the limit of one order and a fresh quantity on the next product', async ({ app, browser, screen, changeProductPrice }) => {
  const path = await productPath(app.baseUrl, 'Copper Tray');
  await changeProductPrice('Copper Tray', 63.57);
  await app.open('/');
  for (const [language, theme] of [['ar', 'light'], ['ar', 'dark'], ['en', 'light'], ['en', 'dark']] as const) {
    const english = language === 'en', page = controls(browser, screen, 'Copper Tray', english), { main, more, fewer, said } = page;
    await saveLook(browser, language, theme);
    await browser.setViewport({ width: 1440, height: 900 });
    const [details] = await Promise.all([browser.waitForResponse(DETAILS), app.open(path)]);
    const { max_quantity: most } = (await details.json()).data.product;
    await expect(page.price).toHaveText('$63.57$80');
    await expect(browser.locator('main .buy-price s')).toHaveText('$80');
    await expect(main.getByRole('link', english ? /out of 5 \(1 review\)/ : /من 5 \(تقييم واحد\)/)).toHaveAttribute('href', /#reviews$/);
    // One product has no sum of its own: from two on it stands beside the buttons.
    await expect(fewer).toHaveAttribute('aria-disabled', 'true');
    await expect(said).not.toContainText('$');
    await more.tap();
    await expect(said).toContainText('$127.14');
    await browser.setViewport({ width: 390, height: 844 });
    await more.tap();
    await expect(said).toContainText('$190.71');
    expect(await browser.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    for (let count = 3; count < most; count++) await more.tap();
    await expect(more).toHaveAttribute('aria-disabled', 'true');
    await expect(page.chosen).toHaveText(String(most));
    await expectLimitHint(main, limit(most, english));
    // At the limit another press changes nothing.
    await more.press('Enter');
    await expect(page.chosen).toHaveText(String(most));
    await productLink(main, 'Damascus Lantern').tap();
    await expect(main.getByRole('heading', 'Damascus Lantern', { level: 1 })).toBeVisible();
    await expectNoLimitHint(main);
    await expect(page.chosen).toHaveText('1');
    await expect(page.price).toContainText('$79');
    await expect(said).not.toContainText('$');
  }
});

test('one online unit has no stepper and adds exactly one, while a product limit stops the selector', { session: 'customer' }, async ({ app, browser, screen }) => {
  const single = await productPath(app.baseUrl, 'Gift Basket'), capped = await productPath(app.baseUrl, 'Wall Hanging');
  await app.open('/');
  for (const language of ['ar', 'en'] as const) {
    const english = language === 'en', { main, more, fewer, add } = controls(browser, screen, 'Gift Basket', english);
    await saveLook(browser, language, 'light');
    await Promise.all([browser.waitForResponse(DETAILS), app.open(single)]);
    await expectLimitHint(main, limit(1, english));
    for (const button of [more, fewer]) await expect(button).toHaveCount(0);
    try {
      const [added] = await Promise.all([browser.waitForResponse('**/api/customers/product-carts'), add.tap()]);
      expect(added.status).toBe(201);
      expect((await added.json()).data.product_cart).toMatchObject({ count: 1, max_quantity: 1 });
      await expect(main.getByText(english ? /It is in your cart\./ : /صار في سلتك\./)).toBeVisible();
    } finally {
      await emptyCart(browser);
    }
    await app.open(capped);
    await more.tap();
    await expectNoLimitHint(main);
    await more.tap();
    await expect(more).toHaveAttribute('aria-disabled', 'true');
    await expectLimitHint(main, limit(3, english));
  }
});

test('a sold-out product offers no purchase and a low balance keeps the same policy limit', async ({ app, browser, screen }) => {
  const { main, more, add, chosen, said, price } = controls(browser, screen, 'E2E Sold Out Teapot');
  const soldOutPath = await productPath(app.baseUrl, 'E2E Sold Out Teapot');
  const [soldOut] = await Promise.all([browser.waitForResponse(DETAILS), app.open(soldOutPath)]);
  const policyLimit = (await soldOut.json()).data.product.max_quantity;
  await expect(main.getByRole('heading', 'E2E Sold Out Teapot', { level: 1 })).toBeVisible();
  await expect(main.getByText('غير متوفر حالياً', { exact: true }).first()).toBeVisible();
  await expect(main.getByText(/^لا تقييمات لهذا المنتج بعد/)).toBeVisible();
  await expect(main.getByRole('link', 'اطلبه كطلب مخصص')).toHaveAttribute('href', soldOutPath.replace('/products/', '/custom-order?product='));
  for (const gone of [add, chosen, price]) await expect(gone).toHaveCount(0);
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
    await more.tap();
    await more.tap();
    await expect(more).not.toHaveAttribute('aria-disabled', 'true');
    await expect(said).toContainText('$285');
    for (let count = 3; count < policyLimit; count++) await more.tap();
    await expect(more).toHaveAttribute('aria-disabled', 'true');
    await expectLimitHint(main, limit(policyLimit));
  } finally {
    stock.run(balance.quantity, balance.id);
    db.close();
  }
});

test('a customer sees the first photo first, on the card and on the page, and turns them in both languages', { session: 'customer' }, async ({ app, browser, screen }) => {
  await browser.setViewport({ width: 1440, height: 900 });
  await app.open('/');
  for (const [language, theme] of [['en', 'dark'], ['ar', 'light']] as const) {
    const page = controls(browser, screen, 'Copper Tray', language === 'en'), { main, photo, shown, small, viewer, large, at } = page;
    await saveLook(browser, language, theme);
    await app.open('/shop');
    await expect(card(browser, 'Copper Tray')).toBeVisible();
    const cardPhoto = await browser.evaluate(() => [...document.querySelectorAll('main ul.grid > li')].find((one) => one.textContent?.includes('Copper Tray'))!.querySelector('img')!.getAttribute('src'));
    const [answer] = await Promise.all([browser.waitForResponse(DETAILS), productLink(main, 'Copper Tray').tap()]);
    expect(answer.status).toBe(200);
    const { product } = (await answer.json()).data;
    expect(product.images).toHaveLength(2);
    expect(product.image).toBe(product.images[0]);
    const [first, second] = product.images.map((address: string) => new URL(address).pathname);
    expect(new URL(cardPhoto!, 'http://customer.test').pathname).toBe(first);
    await expect(shown).toHaveAttribute('src', new RegExp(`${first}$`));
    expect(await browser.evaluate(async () => {
      const image = document.querySelector<HTMLImageElement>('main .piece-main img:not([alt=""])')!;
      await image.decode().catch(() => undefined);
      return image.complete && image.naturalWidth > 0;
    })).toBe(true);

    // The small photos choose the large one.
    await expect(small(1, 2)).toHaveAttribute('aria-pressed', 'true');
    await small(2, 2).tap();
    await expect(small(2, 2)).toHaveAttribute('aria-pressed', 'true');
    await expect(shown).toHaveAttribute('src', new RegExp(`${second}$`));
    // Full size opens on the photo that is shown, and the page keeps the one it was left on.
    await photo.press('Enter');
    await expect(at).toHaveText('2 / 2');
    await expect(large).toHaveAttribute('src', new RegExp(`${second}$`));
    await page.next.tap();
    await expect(at).toHaveText('1 / 2');
    await page.before.tap();
    await expect(at).toHaveText('2 / 2');
    await page.before.tap();
    await expect(large).toHaveAttribute('src', new RegExp(`${first}$`));
    await browser.keyboard.press('Escape');
    await expect(viewer).toHaveCount(0);
    await expect(photo).toBeFocused();
    await expect(shown).toHaveAttribute('src', new RegExp(`${first}$`));
    await expect(small(1, 2)).toHaveAttribute('aria-pressed', 'true');
  }

  // Beside the question about a larger quantity stands the way to the store, which knows the product.
  const { main, more } = controls(browser, screen, 'Copper Tray');
  while (await more.getAttribute('aria-disabled') !== 'true') await more.tap();
  await main.getByRole('link', 'تواصل معنا').tap();
  await expect(browser).toHaveURL(/\/contact\?product=\d+$/);
  // The product's own photo is with the message already.
  await expect(main.getByText('e2e-scene-gallery-primary.png')).toBeVisible();
  await expect(main.getByRole('button', 'إزالة الصورة')).toBeVisible();
});

test('one photo can be enlarged, a product without a list of photos shows its one photo, and without any it says so', async ({ app, browser, screen }) => {
  const path = await productPath(app.baseUrl, 'Mosaic Mirror');
  const { main, photo, shown, viewer, large, next, before, close } = controls(browser, screen, 'Mosaic Mirror');
  const [response] = await Promise.all([browser.waitForResponse(DETAILS), app.open(path)]);
  const { product } = (await response.json()).data;
  expect(product.images).toHaveLength(1);
  await expect(main.getByRole('button', /^الصورة \d/)).toHaveCount(0);
  await photo.tap();
  await expect(large).toBeVisible();
  // Nothing to turn: only going closer and closing.
  for (const turn of [next, before]) await expect(turn).toHaveCount(0);
  await expect(viewer.getByRole('button', 'اقترب')).toBeVisible();
  await close.tap();
  await expect(viewer).toHaveCount(0);
  await expect(photo).toBeFocused();

  // Exercise old payloads against the same seeded detail and a real image URL.
  let legacy = product.image;
  await browser.route(DETAILS, async (route) => {
    const body = await (await route.fetch()).json();
    Object.assign(body.data.product, { images: [null, '', '  '], image: legacy });
    await route.fulfill({ json: body });
  });
  await Promise.all([browser.waitForResponse(DETAILS), browser.reload()]);
  await expect(shown).toHaveAttribute('src', new RegExp(`${new URL(legacy).pathname}$`));
  legacy = null;
  await browser.reload();
  await expect(main.getByRole('heading', 'Mosaic Mirror', { level: 1 })).toBeVisible();
  await expect(main.getByText('لا توجد صورة لهذا المنتج بعد')).toBeVisible();
  await expect(photo).toHaveCount(0);
  await expect(shown).toHaveCount(0);
});

/**
 * One finger, or two, over the shown photo, and the click that some browsers send after it. The finger is made up, so the
 * browser cannot capture it for the photo; everything else goes the way of a real one.
 */
async function swipe(browser: Browser, dx: number, dy = 0, fingers = 1) {
  const action = await browser.evaluate(({ dx, dy, fingers }) => {
    const photo = document.querySelector('dialog.pictures[open] img:not([alt=""])') ?? document.querySelector('main .piece-main img:not([alt=""])')!;
    const { left, top, width, height } = photo.getBoundingClientRect(), x = left + width / 2, y = top + height / 2;
    const button = photo.closest('button')!;
    button.setPointerCapture = () => {};
    const send = (name: string, across: number, along: number, pointerId = 7) => photo.dispatchEvent(new PointerEvent(name, { bubbles: true, cancelable: true, pointerType: 'touch', isPrimary: pointerId === 7, pointerId, clientX: x + across, clientY: y + along }));
    send('pointerdown', 0, 0);
    if (fingers === 2) send('pointerdown', 20, 0, 8);
    send('pointermove', dx / 2, dy / 2);
    send('pointermove', dx, dy);
    if (fingers === 2) send('pointerup', 20, 0, 8);
    send('pointerup', dx, dy);
    // A finger that goes along the page scrolls it, and then no browser sends a click.
    if (fingers === 1 && Math.abs(dx) > Math.abs(dy)) button.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, detail: 1 }));
    return getComputedStyle(photo.closest('.slides')!).touchAction;
  }, { dx, dy, fingers });
  // The way up and down the page stays the browser's.
  expect(action).toContain('pan-y');
}

for (const language of ['ar', 'en'] as const) {
  test(`on a phone the photos follow a finger and the keys in ${language}, on the page and at full size`, async ({ app, browser, screen }) => {
    const english = language === 'en', page = controls(browser, screen, 'Copper Tray', english), { photo, viewer, at, small } = page;
    await browser.setViewport({ width: 390, height: 844 });
    await app.open('/faq');
    await saveLook(browser, language, english ? 'light' : 'dark');
    // Two photos alone cannot tell the next one from the one before, so a third one joins them. The same address twice is one photo.
    await browser.route(DETAILS, async (route) => {
      const body = await (await route.fetch()).json();
      const [first, second] = body.data.product.images;
      body.data.product.images = [first, second, first, new URL('/storage/ceramic-vase.jpg', first).href];
      await route.fulfill({ json: body });
    });
    await app.open(await productPath(app.baseUrl, 'Copper Tray'));
    const shows = (one: number) => expect(small(one, 3)).toHaveAttribute('aria-pressed', 'true');
    await shows(1);
    const next = english ? -36 : 36;
    await swipe(browser, next, 0, 2); // two fingers enlarge the page
    await swipe(browser, next * 35 / 36); // too short a way
    await swipe(browser, next, 36); // as much along the page as across
    await swipe(browser, next, 48);
    await shows(1);
    await swipe(browser, next, 35);
    await shows(2);
    await swipe(browser, -next);
    await shows(1);
    // After the first photo, the other way, comes the last one. And no swipe was taken for a press.
    await swipe(browser, -next);
    await shows(3);
    await expect(viewer).toHaveCount(0);

    await photo.press('Enter');
    await expect(at).toHaveText('3 / 3');
    await swipe(browser, next);
    await expect(at).toHaveText('1 / 3');
    await swipe(browser, -next);
    await expect(at).toHaveText('3 / 3');
    const [forward, back] = english ? ['ArrowRight', 'ArrowLeft'] : ['ArrowLeft', 'ArrowRight'];
    for (const [key, shown] of [['Home', 1], [forward, 2], ['End', 3], [forward, 1], [back, 3], [back, 2]] as const) {
      await browser.keyboard.press(key);
      await expect(at).toHaveText(`${shown} / 3`);
    }
    await browser.keyboard.press('Escape');
    await expect(photo).toBeFocused();
    await shows(2);
  });
}

test('a guest can retry failed details, and a missing product says so on its own address', async ({ app, browser, screen }) => {
  const path = await productPath(app.baseUrl, 'Copper Tray');
  const { main, photo } = controls(browser, screen, 'Copper Tray', true);
  const held = Promise.withResolvers<void>();
  await app.open('/faq');
  await saveLook(browser, 'en', 'light');
  // The list of the shop would show the product without its own answer, so it does not arrive either.
  for (const request of [DETAILS, '**/api/customers/search*']) {
    await browser.route(request, async (route) => {
      await held.promise;
      await route.fulfill({ status: 503, json: {} });
    });
  }
  try {
    await app.open(path);
    await expect(browser.locator('main [aria-busy="true"]')).toContainText('The product is on its way…');
    await expect(photo).toHaveCount(0);
  } finally {
    held.resolve();
  }
  await expect(main.getByRole('heading', 'Could not load the product')).toBeVisible();
  for (const request of [DETAILS, '**/api/customers/search*']) await browser.unroute(request);
  await main.getByRole('button', 'Try again').tap();
  await expect(photo).toBeVisible();
  // A staff session finds the inactive category fixture without signing in the visitor.
  const staff = createStaffJar(app.baseUrl);
  await staff.login(credentials.user('admin').username, process.env.E2E_USER_ADMIN_PASSWORD || 'password123');
  const catalog = await (await staff.request('/api/admin/categories')).json();
  const hidden = catalog.data.categories.flatMap((category) => category.preview_products)
    .find((item) => item.name === 'E2E Paused Brocade Scarf');
  for (const [id, status] of [[hidden.id, 404], [999999, 422]]) {
    const [response] = await Promise.all([browser.waitForResponse(DETAILS), app.open(`/products/${id}`)]);
    expect(response.status).toBe(status);
    await expect(main.getByRole('heading', 'We could not find this product')).toBeVisible();
    await expect(browser).toHaveURL(`/products/${id}`);
    await expect(photo).toHaveCount(0);
  }
});

test('going back before the next product has arrived shows the first one, whatever arrives late', async ({ app, browser, screen }) => {
  const { main, photo, shown, small, add } = controls(browser, screen, 'Copper Tray');
  await app.open(await productPath(app.baseUrl, 'Copper Tray'));
  await small(2, 2).tap();
  await expect(small(2, 2)).toHaveAttribute('aria-pressed', 'true');
  await expect(main.getByRole('heading', 'آراء العملاء')).toBeVisible();
  // Hold a completed response after it was read, when cancelling fetch alone
  // can no longer prevent a late update.
  await browser.evaluate(() => {
    const text = Response.prototype.text;
    Response.prototype.text = async function () {
      const body = await text.call(this);
      if (this.url.endsWith('/api/customers/products/details')) {
        Response.prototype.text = text;
        await new Promise<void>((resolve) => {
          window.addEventListener('release-details', () => resolve(), { once: true });
          document.documentElement.dataset.detailsReady = 'true';
        });
      }
      return body;
    };
  });
  await productLink(main, 'Damascus Lantern').tap();
  await expect.poll(() => browser.evaluate(() => document.documentElement.dataset.detailsReady)).toBe('true');
  await browser.back();
  await expect(main.getByRole('heading', 'Copper Tray', { level: 1 })).toBeVisible();
  await expect(small(1, 2)).toHaveAttribute('aria-pressed', 'true');
  const source = await shown.getAttribute('src');
  await browser.evaluate(async () => {
    window.dispatchEvent(new Event('release-details'));
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  });
  await expect(shown).toHaveAttribute('src', source!);
  await expect(main.getByRole('heading', 'Copper Tray', { level: 1 })).toBeVisible();
  await expect(photo).toBeVisible();
  await expect(add).toBeVisible();
});

test('a product on sale promises no shipping time in either language', async ({ app, browser, screen }) => {
  const { main } = controls(browser, screen, 'Mosaic Mirror');
  await app.open('/');
  for (const [language, add, terms] of [['ar', 'أضف إلى السلة', 'الدفع عند الاستلام.'], ['en', 'Add to cart', 'You pay when it arrives.']] as const) {
    await saveLook(browser, language, 'light');
    const [details] = await Promise.all([browser.waitForResponse(DETAILS), app.open(await productPath(app.baseUrl, 'Mosaic Mirror'))]);
    const { product } = (await details.json()).data;
    expect(product.in_stock).toBe(true);
    expect(product).not.toHaveProperty('amount');
    await expect(main.getByRole('heading', 'Mosaic Mirror', { level: 1 })).toBeVisible();
    await expect(main.getByRole('button', add)).toBeEnabled();
    await expect(main.getByText(terms)).toBeVisible();
    await expect(main).not.toContainText(/يُ?شحن خلال|أيام عمل|ships? within|business days|[٠-٩]|—/i);
  }
});
