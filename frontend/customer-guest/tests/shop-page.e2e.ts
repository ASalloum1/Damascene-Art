import { test } from '@e2e-dev/web';
import { expect } from 'e2e';
import { toast, VISITOR_WISHLIST_TOAST } from './support/toast.ts';

// CatalogSeeder's cheapest product comes after the other seven and the two
// checkout/gallery fixtures when sorted by descending price.
const CANDLE = 'Ramadan Candle Set';
const SHOP = '/shop?min_price=20&sort=price-desc';

test('a saved page beyond the results shows the last valid page in the chosen order', async ({ app, screen }) => {
  await app.open(`${SHOP}&page=99`);
  const main = screen.getByRole('main');
  await expect(main.getByRole('list', 'المنتجات').getByRole('heading')).toHaveText([CANDLE]);
  const pages = main.getByRole('navigation', 'صفحات المنتجات');
  await expect(pages.getByRole('button', 'الصفحة 2')).toHaveAttribute('aria-current', 'page');
  await expect(pages.getByRole('button', 'الصفحة التالية')).toBeDisabled();
});

test('the shop has a three-column grid beside filters and a two-column grid above the phone sheet', async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  await browser.setViewport({ width: 1440, height: 900 });
  await app.open('/shop');
  await expect(main.getByRole('list', 'المنتجات').getByRole('listitem')).toHaveCount(9);
  await expect(main.getByRole('complementary', 'الفلاتر')).toBeVisible();
  // The page's own title is for screen readers: the design shows none.
  await expect(main.getByRole('heading', 'المتجر', { level: 1 })).toHaveCount(1);

  for (const [width, columns] of [[1440, 3], [390, 2]]) {
    if (width === 390) await browser.setViewport({ width, height: 844 });
    const layout = await browser.evaluate(() => {
      const grid = document.querySelector('main ul[aria-label="المنتجات"]')!;
      const sort = document.querySelector('main select')!;
      const cards = Array.from(grid.children);
      return {
        columns: new Set(cards.map((card) => card.getBoundingClientRect().left)).size,
        sortAbove: sort.getBoundingClientRect().bottom <= grid.getBoundingClientRect().top,
        fits: document.documentElement.scrollWidth <= window.innerWidth,
      };
    });
    expect(layout).toEqual({ columns, sortAbove: true, fits: true });
    if (width === 390) {
      await main.getByRole('button', 'الفلاتر').tap();
      await expect(main.getByRole('dialog', 'الفلاتر')).toBeVisible();
    }
    const panelLayout = await browser.evaluate(() => {
      const panel = document.querySelector('main dialog[open]') ?? document.querySelector('main aside')!;
      const bounds = panel.getBoundingClientRect();
      const grid = document.querySelector('main ul[aria-label="المنتجات"]')!.getBoundingClientRect();
      const measure = (node: Element) => {
        const style = getComputedStyle(node);
        return [style.fontSize, style.height];
      };
      return {
        besideGrid: bounds.left >= grid.right && bounds.top < grid.bottom && bounds.bottom > grid.top,
        atBottom: Math.round(bounds.bottom) === window.innerHeight,
        sort: measure(document.querySelector('main select')!),
        fields: [...panel.querySelectorAll('button[aria-expanded], input[type=number]')].map(measure),
        actions: Array.from(panel.querySelectorAll('button'))
          .filter((button) => ['عرض النتائج', 'مسح الفلاتر'].includes(button.textContent.trim()))
          .map((button) => [...measure(button), getComputedStyle(button).borderRadius]),
      };
    });
    if (width === 390) expect(panelLayout.atBottom).toBe(true);
    else expect(panelLayout.besideGrid).toBe(true);
    expect(panelLayout.sort).toEqual(['13px', width === 390 ? '44px' : '34px']);
    expect(panelLayout.fields).toEqual(Array(4).fill(['13px', '34px']));
    expect(panelLayout.actions).toEqual(Array(width === 390 ? 2 : 1).fill(['13px', '32px', '10px']));
  }
});

for (const session of [undefined, 'customer'] as const) {
  test(`${session ?? 'guest'} returns to the same shop page after details and reload`, { session }, async ({ app, browser, screen }) => {
    const main = screen.getByRole('main');
    const grid = main.getByRole('list', 'المنتجات');
    const pages = main.getByRole('navigation', 'صفحات المنتجات');
    const card = grid.getByRole('article').filter({ hasText: CANDLE });
    await app.open(`${SHOP}&variant=C&in_stock=1`);
    if (session) await expect(screen.getByRole('banner').getByRole('button', 'Rama قائمة الحساب')).toBeVisible();
    await expect(grid.getByRole('listitem')).toHaveCount(9);
    await expect(browser).toHaveURL(SHOP);
    await expect(card).toHaveCount(0);
    const history = await browser.evaluate(() => window.history.length);
    await pages.getByRole('button', 'الصفحة التالية').tap();
    await expect(browser).toHaveURL(`${SHOP}&page=2`);
    expect(await browser.evaluate(() => window.history.length)).toBe(history);
    await expect(grid.getByRole('listitem')).toHaveCount(1);
    await expect(card.getByRole('heading', CANDLE)).toBeVisible();
    await expect(card.getByText('مجموعة موسمية')).toBeVisible();
    await expect(card.getByRole('img', '4 من 5 نجوم')).toBeVisible();
    await expect(card.getByText('$29')).toBeVisible();
    await expect(card.getByText('$35')).toBeVisible();
    expect(await browser.evaluate(async () => {
      const image = document.querySelector<HTMLImageElement>('main article img[src$="/storage/ramadan-candle-set.jpg"]');
      await image?.decode();
      const prices = image?.closest('article')?.querySelectorAll('bdi[dir=ltr]') ?? [];
      return {
        loaded: Boolean(image?.naturalWidth),
        struck: Array.from(prices).filter((price) =>
          getComputedStyle(price.parentElement!).textDecorationLine === 'line-through'
        ).map((price) => price.textContent),
      };
    })).toEqual({ loaded: true, struck: ['$35'] });

    // The heart's label names the product and what a press does.
    const save = card.getByRole('button', `إضافة ${CANDLE} إلى المفضلة`);
    const remove = card.getByRole('button', `إزالة ${CANDLE} من المفضلة`);
    await expect(save).toBeEnabled();
    await save.press('Enter');
    if (session) {
      await expect(remove).toBeEnabled();
      await browser.reload();
      await expect(remove).toBeEnabled();
      await remove.press('Space');
      await expect(save).toBeEnabled();
    } else {
      await expect(toast(screen, VISITOR_WISHLIST_TOAST)).toBeVisible();
      await expect(save).toBeEnabled();
    }
    await expect(browser).toHaveURL(`${SHOP}&page=2`);

    // The whole card opens the product, not only its name.
    if (session) await card.tap();
    else await card.getByRole('link', CANDLE).press('Enter');
    await expect(browser).toHaveURL(/\/products\/[1-9]\d*$/);
    await expect(main.getByRole('heading', CANDLE, { level: 1 })).toBeVisible();
    await browser.back();
    await expect(browser).toHaveURL(`${SHOP}&page=2`);
    await expect(card).toBeVisible();
    await browser.reload();
    await expect(browser).toHaveURL(`${SHOP}&page=2`);
    await expect(pages.getByRole('button', 'الصفحة 2')).toHaveAttribute('aria-current', 'page');
    await expect(card).toBeVisible();
  });
}

test('the shop keeps browsing available while categories load and retries the failed query', async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  await browser.addInitScript(() => {
    if (location.pathname === '/shop') localStorage.setItem('damascene.auth.customer.language.v1', 'en');
  });
  const categories = Promise.withResolvers<void>();
  const search = Promise.withResolvers<void>();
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
    await expect(main.getByLabel('Loading products')).toHaveAttribute('aria-busy', 'true');
    search.resolve();
    await expect(main.getByRole('heading', 'Could not load the products')).toBeVisible();
    await expect(main.getByRole('heading', 'No products found')).toHaveCount(0);
    await browser.unroute('**/api/customers/search*');
    await browser.route('**/storage/ramadan-candle-set.jpg', (route) => route.abort());
    await main.getByRole('button', 'Try again').tap();
    await expect(browser).toHaveURL(path);
    await expect(main.getByRole('list', 'Products').getByRole('listitem')).toHaveCount(1);
    await expect(main.getByRole('link', CANDLE)).toBeVisible();
    await expect(main.getByRole('button', `Add ${CANDLE} to your wishlist`)).toBeEnabled();
    // A photo that fails to load gives way to the placeholder icon.
    await expect.poll(() => browser.evaluate(() => document.querySelectorAll('main article img').length)).toBe(0);
  } finally {
    search.resolve();
    categories.resolve();
  }
  await main.getByLabel('Maximum price').fill('1');
  await expect(main.getByRole('heading', 'No products found')).toBeVisible();
  await expect(main.getByRole('button', 'Try again')).toHaveCount(0);
  await main.getByRole('button', 'Clear filters', { visible: true }).tap();
  await expect(main.getByRole('list', 'Products').getByRole('listitem')).toHaveCount(9);
  await expect(browser).toHaveURL('/shop?sort=price-asc');
});

// The same keyboard action must reach the heart on every page that shares the card.
test('card hearts stay independent on home, search, category and similar products', async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  async function checkHeart(name: string) {
    const path = await browser.url();
    await main.getByRole('button', `إضافة ${name} إلى المفضلة`).press('Enter');
    const notice = toast(screen, VISITOR_WISHLIST_TOAST);
    await expect(notice).toBeVisible();
    await expect(browser).toHaveURL(path);
    await notice.getByRole('button', 'إغلاق الإشعار').tap();
    await expect(notice).toHaveCount(0);
    return main.getByRole('link', name);
  }

  await app.open('/');
  await checkHeart('Mosaic Mirror');
  await app.open('/search?q=Copper%20Tray');
  await checkHeart('Copper Tray');
  await app.open('/categories');
  await main.getByRole('link', 'هدايا تقليدية').tap();
  await expect(main.getByRole('heading', 'هدايا تقليدية', { level: 1 })).toBeVisible();
  const tray = await checkHeart('Copper Tray');
  await tray.press('Enter');
  await expect(main.getByRole('heading', 'Copper Tray', { level: 1 })).toBeVisible();
  const lantern = await checkHeart('Damascus Lantern');
  await lantern.press('Enter');
  await expect(main.getByRole('heading', 'Damascus Lantern', { level: 1 })).toBeVisible();
});

test('a product card is one link to its product, and only the heart sits above it', async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  await app.open('/shop');
  const link = main.getByRole('link', 'Copper Tray', { exact: true });
  await expect(link).toHaveAttribute('href', /^\/products\/[1-9]\d*$/);
  await expect(main.getByRole('button', 'معاينة سريعة')).toHaveCount(0);
  await expect(main.getByRole('button', 'إضافة Copper Tray إلى المفضلة')).toHaveCount(1);
  // What a press reaches at the photo, the badge's corner, the price and the heart.
  const reached = await browser.evaluate(() => {
    const card = [...document.querySelectorAll('main article')].find((item) => item.textContent?.includes('Copper Tray'))!;
    const at = (x: number, y: number) => document.elementFromPoint(x, y)?.closest('a, button')?.tagName ?? null;
    card.scrollIntoView({ block: 'center', behavior: 'instant' });
    const box = card.getBoundingClientRect();
    const heart = card.querySelector('button')!.getBoundingClientRect();
    card.querySelector('button')!.focus();
    return {
      corners: [at(box.left + 14, box.top + 14), at(box.right - 14, box.top + 14), at(box.left + 14, box.bottom - 14), at(box.right - 14, box.bottom - 14)],
      heart: at(heart.left + heart.width / 2, heart.top + heart.height / 2),
    };
  });
  expect(reached).toEqual({ corners: ['A', 'A', 'A', 'A'], heart: 'BUTTON' });
});

for (const [name, path, request] of [
  ['the home page', '/', '**/api/customers/search*'],
  ['the shop', '/shop', '**/api/customers/search*'],
  ['the search page', '/search?q=tray', '**/api/customers/search*'],
  ['the categories page', '/categories', '**/api/customers/categories'],
  ['the product page', '/products/1', '**/api/customers/products/details'],
]) {
  test(`a failed load on ${name} shows an error card whose retry loads the page`, async ({ app, browser, screen }) => {
    const main = screen.getByRole('main');
    await browser.route(request, (route) => route.abort());
    await app.open(path);
    const failure = main.getByRole('alert').first();
    await expect(failure.getByRole('heading', /^تعذّر/)).toBeVisible();
    await browser.unroute(request);
    await failure.getByRole('button', 'إعادة المحاولة').tap();
    await expect.poll(() => browser.evaluate(() => document.querySelectorAll('main article a[href]').length)).toBeGreaterThan(0);
    await expect(main.getByRole('alert')).toHaveCount(0);
  });
}

test('a loading card is as tall as the card that replaces it', async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  for (const width of [1440, 390]) {
    await browser.setViewport({ width, height: 900 });
    for (const path of ['/', '/shop', '/search?q=tray']) {
      const held = Promise.withResolvers<void>();
      await browser.route('**/api/customers/search*', async (route) => {
        await held.promise;
        await route.continue();
      });
      const heights = (selector: string) => browser.evaluate((css: string) => [...document.querySelectorAll(css)]
        .map((card) => card.getBoundingClientRect().height), selector);
      let loading: number[] = [];
      try {
        await app.open(path);
        const busy = 'main [aria-busy="true"] [data-product-placeholder]';
        await expect.poll(async () => (await heights(busy)).length).toBeGreaterThan(0);
        await browser.evaluate(() => document.fonts.ready.then(() => undefined));
        loading = await heights(busy);
      } finally {
        held.resolve();
      }
      await expect(main.getByRole('link', 'Copper Tray')).toBeVisible();
      await browser.unroute('**/api/customers/search*');
      const real = await heights('main article:has(a[href^="/products/"])');
      // The shortest real card has a one-line name, like the placeholder.
      expect(Math.abs(Math.min(...real) - loading[0])).toBeLessThan(1);
    }
  }
});

test('on a phone the search shows two products in a row like the shop, and the shop controls fit a finger', async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  await browser.setViewport({ width: 390, height: 844 });
  await app.open('/search?q=tray');
  await expect(main.getByRole('link', 'Copper Tray')).toBeVisible();
  const columns = () => browser.evaluate(() => getComputedStyle(document.querySelector('main article')!.parentElement!)
    .gridTemplateColumns.split(' ').length);
  expect.soft(await columns()).toBe(2);
  await browser.setViewport({ width: 360, height: 844 });
  expect(await columns()).toBe(1);

  await browser.setViewport({ width: 390, height: 844 });
  await app.open('/shop');
  const open = main.getByRole('button', 'الفلاتر');
  await expect(open).toBeVisible();
  const heightOf = (selector: string) => browser.evaluate((css: string) => document.querySelector(css)!.getBoundingClientRect().height, selector);
  expect.soft(await heightOf('main button:has(+ h2)')).toBe(44);
  await open.tap();
  await expect(main.getByRole('dialog', 'الفلاتر')).toBeVisible();
  expect.soft(await browser.evaluate(() => {
    const { width, height } = document.querySelector('main dialog[open] button[aria-label="إغلاق الفلاتر"]')!.getBoundingClientRect();
    return [width, height];
  })).toEqual([44, 44]);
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
      // The breadcrumb belongs to every page and is not part of this check.
      outside: [...document.querySelectorAll('main *:not(nav, nav *, .visually-hidden)')].filter((node) => {
        const box = node.getBoundingClientRect();
        return box.width > 1 && node.textContent?.includes(word) && (box.left < -1 || box.right > window.innerWidth + 1);
      }).map((node) => node.tagName),
      cut: [...document.querySelectorAll('main article, main h1, main h2, main h3')]
        .filter((node) => node.textContent?.includes(word) && node.scrollWidth > node.clientWidth + 1).map((node) => node.tagName),
    }), WORD);
    expect({ path, ...wide }).toEqual({ path, outside: [], cut: [] });
  }
});
