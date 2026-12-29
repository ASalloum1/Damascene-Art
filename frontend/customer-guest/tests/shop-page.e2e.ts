import { test } from '@e2e-dev/web';
import { expect } from 'e2e';
import { accountButton } from './support/header.ts';
import { card, cardNames, heart, kindButton, productLink } from './support/shop.ts';
import { toast, VISITOR_WISHLIST_TOAST } from './support/toast.ts';

const CANDLE = 'Ramadan Candle Set';
const SHOP = '/shop?min_price=20&sort=price-asc';
const gridOf = (browser: import('@e2e-dev/web').Browser) => browser.evaluate(() => {
  const grid = document.querySelector('main ul.grid')!;
  return {
    columns: new Set([...grid.children].map((one) => Math.round(one.getBoundingClientRect().left))).size,
    toolsAbove: document.querySelector('.shop-tools')!.getBoundingClientRect().bottom <= grid.getBoundingClientRect().top,
    fits: document.documentElement.scrollWidth <= window.innerWidth,
  };
});

// Owner, 2026-12-25: four products in a row on a computer, two on a phone.
test('the shop shows four products in a row on a computer and two on a phone, under its tools', async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  await browser.setViewport({ width: 1440, height: 900 });
  await app.open('/shop');
  await expect(cardNames(browser)).toHaveCount(15);
  await expect(main.getByRole('heading', 'المتجر', { level: 1 })).toBeVisible();
  expect(await gridOf(browser)).toEqual({ columns: 4, toolsAbove: true, fits: true });
  await browser.setViewport({ width: 390, height: 844 });
  expect(await gridOf(browser)).toEqual({ columns: 2, toolsAbove: true, fits: true });
  await main.getByRole('button', 'تصفية وترتيب').tap();
  await expect(main.getByRole('group', 'السعر')).toBeVisible();
  expect(await gridOf(browser)).toEqual({ columns: 2, toolsAbove: true, fits: true });
});

for (const session of [undefined, 'customer'] as const) {
  test(`${session ?? 'guest'} returns to the same shop after details and reload`, { session }, async ({ app, browser, screen }) => {
    const main = screen.getByRole('main'), candle = card(browser, CANDLE), save = heart(main, CANDLE);
    await app.open(`${SHOP}&variant=C&in_stock=1`);
    if (session) await expect(accountButton(screen, 'Rama')).toBeVisible();
    await expect(cardNames(browser)).toHaveCount(15);
    await expect(browser).toHaveURL(SHOP);
    await expect(cardNames(browser).first()).toHaveText(CANDLE);
    await expect(candle.getByText('4 من 5', { exact: true })).toBeVisible();
    await expect(candle.getByText('$29')).toBeVisible();
    await expect(candle.getByText('$35')).toBeVisible();
    expect(await browser.evaluate(async () => {
      const image = document.querySelector<HTMLImageElement>('main ul.grid img[src$="/storage/ramadan-candle-set.jpg"]');
      await image?.decode();
      return { loaded: Boolean(image?.naturalWidth), struck: [...image?.closest('a')?.querySelectorAll('s') ?? []].map((price) => price.textContent) };
    })).toEqual({ loaded: true, struck: ['$35'] });

    // The heart names the product, and says by its state whether it is saved.
    await expect(save).toHaveAttribute('aria-pressed', 'false');
    await save.press('Enter');
    if (session) {
      await expect(save).toHaveAttribute('aria-pressed', 'true');
      await expect(toast(screen, 'أُضيف المنتج إلى المفضلة.')).toBeVisible();
      await browser.reload();
      await expect(save).toHaveAttribute('aria-pressed', 'true');
      await save.press('Space');
      await expect(save).toHaveAttribute('aria-pressed', 'false');
      await expect(toast(screen, 'أُزيل المنتج من المفضلة.')).toBeVisible();
    } else {
      // It asks a visitor to sign in, and Back brings them to the same shop.
      await expect(toast(screen, VISITOR_WISHLIST_TOAST)).toBeVisible();
      await expect(browser).toHaveURL('/login');
      await browser.back();
      await expect(save).toHaveAttribute('aria-pressed', 'false');
    }
    await expect(browser).toHaveURL(SHOP);

    // The whole card opens the product, not only its name.
    if (session) await candle.getByText('$29').tap();
    else await productLink(main, CANDLE).press('Enter');
    await expect(browser).toHaveURL(/\/products\/[1-9]\d*$/);
    await expect(main.getByRole('heading', CANDLE, { level: 1 })).toBeVisible();
    await browser.back();
    await expect(browser).toHaveURL(SHOP);
    await expect(cardNames(browser).first()).toHaveText(CANDLE);
    await browser.reload();
    await expect(browser).toHaveURL(SHOP);
    await expect(cardNames(browser).first()).toHaveText(CANDLE);
    await expect(main.getByRole('button', 'الأقل سعراً')).toHaveAttribute('aria-pressed', 'true');
  });
}

test('the shop stays usable while the categories load, and tries again after a failure', async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  await browser.addInitScript(() => {
    if (location.pathname === '/shop') localStorage.setItem('damascene.auth.customer.language.v1', 'en');
  });
  const categories = Promise.withResolvers<void>(), search = Promise.withResolvers<void>();
  await browser.route('**/api/customers/categories', async (route) => {
    await categories.promise;
    await route.continue();
  });
  await browser.route('**/api/customers/search*', async (route) => {
    await search.promise;
    await route.abort();
  });
  const path = '/shop?max_price=30&sort=price-asc';
  try {
    await app.open(path);
    await expect(main.getByText('The products are on their way…')).toBeVisible();
    await expect(browser.locator('main .card-wait').first()).toBeVisible();
    search.resolve();
    const failure = main.getByRole('alert').filter({ hasText: 'The products did not arrive from the server.' });
    await expect(failure).toBeVisible();
    await expect(main.getByText('No products match this choice.')).toHaveCount(0);
    await browser.unroute('**/api/customers/search*');
    await browser.route('**/storage/ramadan-candle-set.jpg', (route) => route.abort());
    await failure.getByRole('button', 'Try again').tap();
    await expect(browser).toHaveURL(path);
    await expect(cardNames(browser)).toHaveText([CANDLE]);
    await expect(main.getByRole('button', `Add ${CANDLE} to your wishlist`)).toBeVisible();
    await expect(failure).toHaveCount(0);
  } finally {
    search.resolve();
    categories.resolve();
  }
  await main.getByLabel(/^To/).fill('1');
  await expect(main.getByText('No products match this choice.')).toBeVisible();
  await expect(main.getByRole('button', 'Try again')).toHaveCount(0);
  await main.getByRole('button', 'Show all products').tap();
  await expect(cardNames(browser)).toHaveCount(15);
  await expect(browser).toHaveURL('/shop?sort=price-asc');
});

// The same keyboard action must reach the heart on every page that shares the card. A visitor is asked to sign in.
test('card hearts stay independent on home, search, category and similar products', async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  async function checkHeart(name: string) {
    const path = await browser.evaluate(() => location.pathname + location.search);
    await heart(main, name).press('Enter');
    const notice = toast(screen, VISITOR_WISHLIST_TOAST);
    await expect(notice).toBeVisible();
    await expect(browser).toHaveURL('/login');
    await notice.getByRole('button', 'إغلاق الإشعار').tap();
    await expect(notice).toHaveCount(0);
    await browser.back();
    await expect(browser).toHaveURL(path);
    await expect(heart(main, name)).toHaveAttribute('aria-pressed', 'false');
  }

  await app.open('/');
  await expect(main.getByRole('heading', 'على الرفّ الآن')).toBeVisible({ timeout: 10_000 });
  await checkHeart('Ramadan Candle Set');
  await app.open('/search?q=Copper%20Tray');
  await checkHeart('Copper Tray');
  await app.open('/categories');
  await main.getByRole('link', /^هدايا تقليدية/).tap();
  await expect(main.getByRole('heading', 'هدايا تقليدية', { level: 1 })).toBeVisible();
  await checkHeart('Copper Tray');
  await productLink(main, 'Copper Tray').press('Enter');
  await expect(main.getByRole('heading', 'Copper Tray', { level: 1 })).toBeVisible();
  await checkHeart('Damascus Lantern');
  await productLink(main, 'Damascus Lantern').press('Enter');
  await expect(main.getByRole('heading', 'Damascus Lantern', { level: 1 })).toBeVisible();
});

test('a product card is one link to its product, and only the heart sits above it', async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  await app.open('/shop');
  await expect(productLink(main, 'Copper Tray')).toHaveAttribute('href', /^\/products\/[1-9]\d*$/);
  await expect(heart(main, 'Copper Tray')).toHaveCount(1);
  // What a press reaches in the four corners, on the price and on the heart.
  const reached = await browser.evaluate(() => {
    const item = [...document.querySelectorAll('main .card-item')].find((one) => one.textContent?.includes('Copper Tray'))!;
    const at = (x: number, y: number) => document.elementFromPoint(x, y)?.closest('a, button')?.tagName ?? null;
    const middle = (one: Element) => { const { left, top, width, height } = one.getBoundingClientRect(); return at(left + width / 2, top + height / 2); };
    item.scrollIntoView({ block: 'center', behavior: 'instant' });
    const box = item.getBoundingClientRect(), saves = item.querySelector('button')!;
    const [start, end] = saves.getBoundingClientRect().left < box.left + box.width / 2 ? [box.right - 14, box.left + 8] : [box.left + 14, box.right - 8];
    return { corners: [at(start, box.top + 14), at(end, box.top + 6), at(start, box.bottom - 14), at(end, box.bottom - 14)], price: middle(item.querySelector('.card-price')!), heart: middle(saves) };
  });
  expect(reached).toEqual({ corners: ['A', 'A', 'A', 'A'], price: 'A', heart: 'BUTTON' });
});

// The words that a failed page says, and the button beside them. `also`: what else would show the page without the failed request.
for (const [name, path, requests, says, again] of [
  ['the home page', '/', ['**/api/customers/search*'], /لم تصل المنتجات من الخادم\./, 'حاول مجدداً'],
  ['the shop', '/shop', ['**/api/customers/search*'], /لم تصل المنتجات من الخادم\./, 'حاول مجدداً'],
  ['the search page', '/search?q=tray', ['**/api/customers/search*'], /تعذّر البحث الآن/, 'إعادة المحاولة'],
  ['the page of the categories', '/categories', ['**/api/customers/categories'], /\S/, 'إعادة المحاولة'],
  ['a product page', '/products/1', ['**/api/customers/products/details', '**/api/customers/search*'], /تعذّر تحميل المنتج/, 'إعادة المحاولة'],
] as const) {
  test(`a failed load on ${name} says so, and its button loads the page`, async ({ app, browser, screen }) => {
    const main = screen.getByRole('main');
    for (const request of requests) await browser.route(request, (route) => route.abort());
    await app.open(path);
    const retry = main.getByRole('button', again);
    await expect(retry).toBeVisible({ timeout: 10_000 });
    await expect(main.getByText(says).first()).toBeVisible();
    // The browser's own English words for a broken connection stay in the log.
    await expect(main).not.toContainText(/fetch|network/i);
    for (const request of requests) await browser.unroute(request);
    await retry.tap();
    await expect.poll(() => browser.evaluate(() => document.querySelectorAll('main :is(.card, .kd-band, .piece-buy .buy-price)').length)).toBeGreaterThan(0);
    await expect(retry).toHaveCount(0);
  });
}

test('on a phone the search shows two products in a row like the shop, and the controls of the shop fit a finger', async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  await browser.setViewport({ width: 390, height: 844 });
  await app.open('/search?q=tray');
  await expect(productLink(main, 'Copper Tray')).toBeVisible();
  const columns = () => browser.evaluate(() => getComputedStyle(document.querySelector('main ul.grid')!).gridTemplateColumns.split(' ').length);
  expect(await columns()).toBe(2);
  await browser.setViewport({ width: 320, height: 844 });
  expect(await columns()).toBe(2);

  await browser.setViewport({ width: 390, height: 844 });
  await app.open('/shop');
  await expect(cardNames(browser)).toHaveCount(15);
  await main.getByRole('button', 'تصفية وترتيب').tap();
  await kindButton(screen).tap();
  const small = await browser.evaluate(() => [...document.querySelectorAll('.shop-tools :is(button, a, label:has(input)), .card-item button')]
    .map((one) => ({ text: one.textContent?.trim() || one.getAttribute('aria-label'), height: Math.round(one.getBoundingClientRect().height) })).filter(({ height }) => height < 44));
  expect(small).toEqual([]);
});

test('the photos of the products come as small copies, and no request for a photo is refused', async ({ app, browser }) => {
  await app.open('/shop');
  await expect(cardNames(browser)).toHaveCount(15, { timeout: 10_000 });
  await browser.keyboard.press('End');
  const photos = () => browser.evaluate(() => [...document.querySelectorAll<HTMLImageElement>('main .card-item img')]
    .filter((one) => one.getAttribute('src')!.startsWith('/storage/product-images/')).map((one) => (one.naturalWidth ? new URL(one.currentSrc).pathname.replace(/^.*(?=-\d+\.webp$)/, '') : 'waiting')));
  await expect.poll(async () => { const all = await photos(); return all.length > 0 && all.every((name) => /^-(480|960)\.webp$/.test(name)); }, { timeout: 15_000 }).toBe(true);
  const refused = await browser.evaluate(() => (performance.getEntriesByType('resource') as PerformanceResourceTiming[])
    .filter(({ name, responseStatus }) => name.includes('/storage/') && responseStatus >= 400).map(({ name, responseStatus }) => `${responseStatus} ${new URL(name).pathname}`));
  expect(refused).toEqual([]);
});

test('a long unbroken word stays inside its card on every catalog page', async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  const WORD = 'Handmadedamascenemotherofpearlinlaidwalnutjewelleryboxwithdrawer';
  await browser.setViewport({ width: 390, height: 844 });
  // Every name the catalog sends becomes one word without a place to break.
  await browser.route(/\/api\/customers\/(search|categories|products)/, async (route) => {
    const upstream = await route.fetch();
    const body = JSON.stringify(await upstream.json()).replace(/"(name|name_en|english_name|category)":"[^"]*"/g, `"$1":"${WORD}"`);
    await route.fulfill({ status: upstream.status, json: JSON.parse(body) });
  });
  for (const path of ['/', '/shop', '/search?q=tray', '/categories', '/products/1']) {
    await app.open(path);
    await expect(main.getByText(WORD).first()).toBeVisible();
    const wide = await browser.evaluate((word: string) => ({
      sideways: document.documentElement.scrollWidth > window.innerWidth,
      outside: [...document.querySelectorAll('main *:not(.sr)')].filter((node) => {
        const box = node.getBoundingClientRect();
        return box.width > 1 && node.textContent?.includes(word) && (box.left < -1 || box.right > window.innerWidth + 1);
      }).map((node) => `${node.tagName}.${node.className}`),
      cut: [...document.querySelectorAll('main :is(.card, .kd-band, h1, h2, h3)')]
        .filter((node) => node.textContent?.includes(word) && node.scrollWidth > node.clientWidth + 1).map((node) => `${node.tagName}.${node.className}`),
    }), WORD);
    expect({ path, ...wide }).toEqual({ path, sideways: false, outside: [], cut: [] });
  }
});
