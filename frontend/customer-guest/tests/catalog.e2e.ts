import { test } from '@e2e-dev/web';
import { expect } from 'e2e';

// Seeded by backend/database/seeders/CatalogSeeder.php. «هدايا تقليدية»
// holds Copper Tray (new_price 65) and Damascus Lantern (79); the two cheapest
// products are Ramadan Candle Set (29) and Ceramic Vase (39). Catalog pages
// are public, so these tests run as a guest.
const CATEGORY = 'هدايا تقليدية';
const CATEGORY_PRODUCTS = ['Copper Tray', 'Damascus Lantern'];

test('a guest opens a category from the home page and sees its products', async ({ app, screen }) => {
  const main = screen.getByRole('main');

  await app.open('/');
  await main.getByRole('link', CATEGORY).tap();

  await expect(main.getByRole('heading', CATEGORY, { level: 1 })).toBeVisible({ timeout: 10_000 });
  await expect(main.getByRole('link', CATEGORY_PRODUCTS[0])).toBeVisible({ timeout: 10_000 });
});

test('the gold line stands under the middle of a centred title in both languages', async ({ app, browser, screen }) => {
  for (const [language, title] of [['ar', 'روافد الإبداع الشامي'], ['en', 'The crafts of Damascus']] as const) {
    await app.open('/');
    await browser.evaluate((value) => localStorage.setItem('damascene.auth.customer.language.v1', value), language);
    await app.open('/');
    await expect(screen.getByRole('main').getByRole('heading', title)).toBeVisible({ timeout: 10_000 });
    const beside = await browser.evaluate((text) => {
      const heading = [...document.querySelectorAll('main h2')].find((item) => item.textContent === text)!;
      const line = getComputedStyle(heading, '::after');
      const shift = line.transform === 'none' ? 0 : new DOMMatrix(line.transform).e;
      return Math.abs(parseFloat(line.left) + shift + parseFloat(line.width) / 2 - heading.getBoundingClientRect().width / 2);
    }, title);
    expect(beside, language).toBeLessThan(1);
  }
});

test('product detail mount aborts its StrictMode replay request', async ({ app, browser, screen }) => {
  await app.open('/');
  await browser.evaluate(() => {
    const audit = window as typeof window & { productDetailsLifecycle?: { requests: number; aborted: number } };
    const originalFetch = window.fetch.bind(window);
    audit.productDetailsLifecycle = { requests: 0, aborted: 0 };
    window.fetch = (input, init) => {
      const rawUrl = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
      const url = new URL(rawUrl, window.location.href);
      const method = (init?.method ?? (input instanceof Request ? input.method : 'GET')).toUpperCase();
      if (url.pathname === '/api/customers/products/details' && method === 'POST') {
        audit.productDetailsLifecycle!.requests += 1;
        init?.signal?.addEventListener('abort', () => {
          audit.productDetailsLifecycle!.aborted += 1;
        }, { once: true });
      }
      return originalFetch(input, init);
    };
  });

  const header = screen.getByRole('banner');
  const main = screen.getByRole('main');
  await header.getByRole('navigation', 'التنقل الرئيسي').getByRole('link', 'المتجر').tap();
  await expect(main.getByRole('list', 'المنتجات').getByRole('link', 'Copper Tray')).toBeVisible({ timeout: 10_000 });
  await main.getByRole('list', 'المنتجات').getByRole('link', 'Copper Tray').tap();
  await expect(main.getByRole('heading', 'Copper Tray', { level: 1 })).toBeVisible({ timeout: 10_000 });
  const lifecycle = await browser.evaluate(() => (
    (window as typeof window & { productDetailsLifecycle?: { requests: number; aborted: number } }).productDetailsLifecycle
  ));
  expect(lifecycle).toEqual({ requests: 2, aborted: 1 });
});

test('a guest searches for a product, then for nonsense', async ({ app, screen }) => {
  const header = screen.getByRole('banner');
  const main = screen.getByRole('main');

  await app.open('/');
  const search = header.getByRole('searchbox', 'البحث');
  await search.fill('Copper Tray');
  await search.press('Enter');
  await expect(main.getByLabel('ابحث عن منتج')).toHaveValue('Copper Tray');
  await expect(main.getByRole('link', 'Copper Tray')).toBeVisible({ timeout: 10_000 });

  await main.getByLabel('ابحث عن منتج').fill('zzqx-no-such-piece');
  await main.getByRole('button', 'بحث').tap();
  await expect(main.getByRole('heading', 'لا توجد نتائج')).toBeVisible({ timeout: 10_000 });
  await expect(main.getByRole('link', 'Copper Tray')).toHaveCount(0);
});

test('a guest sorts the shop by price and filters it by category', async ({ app, screen }) => {
  const header = screen.getByRole('banner');
  const main = screen.getByRole('main');
  const products = main.getByRole('list', 'المنتجات').getByRole('listitem');

  await app.open('/');
  await header.getByRole('navigation', 'التنقل الرئيسي').getByRole('link', 'المتجر').tap();
  // Eight catalog products plus the checkout and gallery fixtures span two pages.
  await expect(products).toHaveCount(9, { timeout: 10_000 });

  await main.getByLabel('ترتيب حسب').selectOption('السعر: من الأقل إلى الأعلى');
  await expect(products.nth(0).getByRole('link', 'Ramadan Candle Set')).toBeVisible();
  await expect(products.nth(0)).toContainText('$29');
  await expect(products.nth(1).getByRole('link', 'Ceramic Vase')).toBeVisible();
  await expect(products.nth(1)).toContainText('$39');

  const filters = main.getByRole('complementary', 'الفلاتر');
  await filters.getByRole('button', 'التصنيف كل التصنيفات').tap();
  await filters.getByLabel(CATEGORY).check();
  await expect(products).toHaveCount(2, { timeout: 10_000 });
  await expect(products).toContainText(CATEGORY_PRODUCTS);
  await expect(main.getByRole('link', 'Mosaic Mirror')).toHaveCount(0);
});

// FR-021: same category first, then the closest price within 20%. In the seeded
// catalog Copper Tray and Damascus Lantern are the two «هدايا تقليدية» products.
test('a product page suggests similar catalog products and opens one', async ({ app, screen }) => {
  const header = screen.getByRole('banner');
  const main = screen.getByRole('main');
  const similar = main.getByRole('region', 'منتجات مشابهة');

  await app.open('/');
  await header.getByRole('navigation', 'التنقل الرئيسي').getByRole('link', 'المتجر').tap();
  await main.getByRole('list', 'المنتجات').getByRole('link', 'Copper Tray').tap();
  await expect(main.getByRole('heading', 'Copper Tray', { level: 1 })).toBeVisible({ timeout: 10_000 });

  await expect(similar.getByRole('link', 'Damascus Lantern')).toBeVisible({ timeout: 10_000 });
  await expect(similar.getByRole('link', 'Copper Tray')).toHaveCount(0);
  await expect(similar.getByText('صندوق خشب مطعّم بالصدف')).toHaveCount(0);

  await similar.getByRole('link', 'Damascus Lantern').tap();
  await expect(main.getByRole('heading', 'Damascus Lantern', { level: 1 })).toBeVisible({ timeout: 10_000 });
  await expect(similar.getByRole('link', 'Copper Tray')).toBeVisible({ timeout: 10_000 });
  await expect(similar.getByRole('link', 'Damascus Lantern')).toHaveCount(0);
});
