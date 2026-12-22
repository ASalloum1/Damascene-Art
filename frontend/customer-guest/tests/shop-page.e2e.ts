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
  await expect(main.getByRole('heading', 'المتجر')).toHaveCount(0);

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
        fields: [document.querySelector('main select')!, ...panel.querySelectorAll('button[aria-expanded], input[type=number]')].map(measure),
        actions: Array.from(panel.querySelectorAll('button'))
          .filter((button) => ['عرض النتائج', 'مسح الفلاتر'].includes(button.textContent.trim()))
          .map((button) => [...measure(button), getComputedStyle(button).borderRadius]),
      };
    });
    if (width === 390) expect(panelLayout.atBottom).toBe(true);
    else expect(panelLayout.besideGrid).toBe(true);
    expect(panelLayout.fields).toEqual(Array(5).fill(['13px', '34px']));
    expect(panelLayout.actions).toEqual(Array(width === 390 ? 2 : 1).fill(['13px', '32px', '10px']));
  }
});

for (const session of [undefined, 'customer'] as const) {
  test(`${session ?? 'guest'} returns to the same shop page after details and reload`, { session }, async ({ app, browser, screen }) => {
    const main = screen.getByRole('main');
    const grid = main.getByRole('list', 'المنتجات');
    const pages = main.getByRole('navigation', 'صفحات المنتجات');
    const card = grid.getByRole('button', CANDLE);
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
    await expect(card.getByRole('img', CANDLE)).toHaveAttribute('src', /\/storage\/ramadan-candle-set\.jpg$/);
    expect(await browser.evaluate(async () => {
      const image = document.querySelector<HTMLImageElement>('main img[alt="Ramadan Candle Set"]');
      await image?.decode();
      const prices = image?.closest('article')?.querySelectorAll('bdi[dir=ltr]') ?? [];
      return {
        loaded: Boolean(image?.naturalWidth),
        struck: Array.from(prices).filter((price) =>
          getComputedStyle(price.parentElement!).textDecorationLine === 'line-through'
        ).map((price) => price.textContent),
      };
    })).toEqual({ loaded: true, struck: ['$35'] });

    const heart = card.getByRole('button', 'إضافة للمفضلة');
    await expect(heart).toBeEnabled();
    await heart.press('Enter');
    if (session) {
      await expect(heart).toHaveAttribute('aria-pressed', 'true');
      await browser.reload();
      await expect(heart).toHaveAttribute('aria-pressed', 'true');
      await heart.press('Space');
      await expect(heart).toHaveAttribute('aria-pressed', 'false');
    } else {
      await expect(toast(screen, VISITOR_WISHLIST_TOAST)).toBeVisible();
      await expect(heart).toHaveAttribute('aria-pressed', 'false');
    }
    await expect(browser).toHaveURL(`${SHOP}&page=2`);

    if (session) await card.tap();
    else await card.press('Enter');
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
    await expect(main.getByRole('heading', 'Unable to load products')).toBeVisible();
    await expect(main.getByRole('heading', 'No products found')).toHaveCount(0);
    await browser.unroute('**/api/customers/search*');
    await browser.route('**/storage/ramadan-candle-set.jpg', (route) => route.abort());
    await main.getByRole('button', 'Retry').tap();
    await expect(browser).toHaveURL(path);
    await expect(main.getByRole('list', 'Products').getByRole('listitem')).toHaveCount(1);
    const card = main.getByRole('button', CANDLE);
    await expect(card).toBeVisible();
    await expect(card.getByRole('img', CANDLE)).toHaveCount(0);
    await expect(card.getByRole('button', 'Quick view')).toBeEnabled();
  } finally {
    search.resolve();
    categories.resolve();
  }
  await main.getByLabel('Maximum price').fill('1');
  await expect(main.getByRole('heading', 'No products found')).toBeVisible();
  await expect(main.getByRole('button', 'Retry')).toHaveCount(0);
  await main.getByRole('button', 'Clear filters', { visible: true }).tap();
  await expect(main.getByRole('list', 'Products').getByRole('listitem')).toHaveCount(9);
  await expect(browser).toHaveURL('/shop?sort=price-asc');
});

// The same keyboard action must reach the heart on every page that shares the card.
test('card hearts stay independent on home, search, category and similar products', async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  async function checkHeart(name: string) {
    const card = main.getByRole('button', name);
    const path = await browser.url();
    await card.getByRole('button', 'إضافة للمفضلة').press('Enter');
    const notice = toast(screen, VISITOR_WISHLIST_TOAST);
    await expect(notice).toBeVisible();
    await expect(browser).toHaveURL(path);
    await notice.getByRole('button', 'إغلاق الإشعار').tap();
    await expect(notice).toHaveCount(0);
    return card;
  }

  await app.open('/');
  await checkHeart('Mosaic Mirror');
  await app.open('/search?q=Copper%20Tray');
  await checkHeart('Copper Tray');
  await app.open('/categories');
  await main.getByRole('button', 'هدايا تقليدية').tap();
  await expect(main.getByRole('heading', 'هدايا تقليدية', { level: 1 })).toBeVisible();
  const tray = await checkHeart('Copper Tray');
  await tray.getByRole('button', 'معاينة سريعة').press('Enter');
  await expect(main.getByRole('heading', 'Copper Tray', { level: 1 })).toBeVisible();
  const lantern = await checkHeart('Damascus Lantern');
  await lantern.press('Space');
  await expect(main.getByRole('heading', 'Damascus Lantern', { level: 1 })).toBeVisible();
});
