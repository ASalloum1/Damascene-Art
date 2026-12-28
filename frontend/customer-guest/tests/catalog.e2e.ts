import { test } from '@e2e-dev/web';
import { expect } from 'e2e';
import { goTo } from './support/header.ts';
import { cardNames, chooseKind, kindButton, kindList, productLink, searchFor } from './support/shop.ts';

// Seeded by backend/database/seeders/CatalogSeeder.php. «هدايا تقليدية»
// holds Copper Tray (new_price 65) and Damascus Lantern (79); the two cheapest
// products are Ramadan Candle Set (29) and Ceramic Vase (39). Catalog pages
// are public, so these tests run as a guest.
const CATEGORY = 'هدايا تقليدية';
const CATEGORY_PRODUCTS = ['Copper Tray', 'Damascus Lantern'];

test('a guest opens a category from the home page and sees its products', async ({ app, browser, screen }) => {
  await app.open('/');
  await kindButton(screen).tap({ timeout: 10_000 });
  await kindList(screen).getByRole('link', new RegExp(`^${CATEGORY}`)).tap();
  await expect(browser).toHaveURL(/\/shop\?category=\d+$/);
  await expect(screen.getByRole('main').getByRole('heading', CATEGORY, { level: 1 })).toBeVisible({ timeout: 10_000 });
  await expect(cardNames(browser)).toHaveText([...CATEGORY_PRODUCTS].reverse());
});

test('one visit to a product asks for it once', async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  let asked = 0;
  await browser.route('**/api/customers/products/details', async (route) => { asked += 1; await route.continue(); });
  await app.open('/shop');
  await productLink(main, 'Copper Tray').tap();
  await expect(main.getByRole('heading', 'Copper Tray', { level: 1 })).toBeVisible({ timeout: 10_000 });
  await expect(main.getByRole('heading', 'منتجات مشابهة')).toBeVisible({ timeout: 10_000 });
  expect(asked).toBe(1);
});

test('a guest searches for a product, then for nonsense', async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  await app.open('/');
  await searchFor(screen, 'Copper Tray');
  await expect(main.getByRole('searchbox')).toHaveValue('Copper Tray');
  await expect(productLink(main, 'Copper Tray')).toBeVisible({ timeout: 10_000 });
  await expect(main.getByRole('status').filter({ hasText: /نتيجة واحدة للبحث عن/ })).toBeVisible();

  await main.getByRole('searchbox').fill('zzqx-no-such-piece');
  await main.getByRole('button', 'ابحث').tap();
  await expect(main.getByRole('status').filter({ hasText: /لم نجد شيئاً.*zzqx-no-such-piece/ })).toBeVisible({ timeout: 10_000 });
  await expect(cardNames(browser)).toHaveCount(0);
  // It leads on: to a custom order, and to what the shop has.
  await expect(main.getByRole('link', 'اطلب منتجاً مخصصاً')).toHaveAttribute('href', '/custom-order');
  await expect(main.getByRole('navigation', 'أو اختر مما عندنا').getByRole('link', new RegExp(`^${CATEGORY}`))).toBeVisible();
});

test('a guest sorts the shop by price and filters it by category', async ({ app, browser, screen }) => {
  const main = screen.getByRole('main'), names = cardNames(browser);
  await app.open('/');
  await goTo(screen, 'المتجر');
  await expect(names).toHaveCount(15, { timeout: 10_000 });
  await main.getByRole('button', 'تصفية وترتيب').tap();
  await main.getByRole('button', 'الأقل سعراً').tap();
  await expect(names.first()).toHaveText('Ramadan Candle Set');
  await expect(browser.locator('main ul.grid > li').nth(0)).toContainText('$29');
  await expect(browser.locator('main ul.grid > li').nth(1)).toContainText(/Ceramic Vase.*\$39/s);
  await chooseKind(screen, CATEGORY);
  await expect(names).toHaveText(CATEGORY_PRODUCTS);
});

// FR-021: same category first, then the closest price within 20%. In the seeded
// catalog Copper Tray and Damascus Lantern are the two «هدايا تقليدية» products.
test('a product page suggests similar catalog products and opens one', async ({ app, browser, screen }) => {
  const main = screen.getByRole('main'), similar = browser.locator('main .similar .card-name');
  await app.open('/shop');
  await productLink(main, 'Copper Tray').tap();
  await expect(main.getByRole('heading', 'Copper Tray', { level: 1 })).toBeVisible({ timeout: 10_000 });
  await expect(similar.first()).toHaveText('Damascus Lantern', { timeout: 10_000 });
  await expect(similar.filter({ hasText: 'Copper Tray' })).toHaveCount(0);

  await productLink(main, 'Damascus Lantern').tap();
  await expect(main.getByRole('heading', 'Damascus Lantern', { level: 1 })).toBeVisible({ timeout: 10_000 });
  await expect(similar.first()).toHaveText('Copper Tray', { timeout: 10_000 });
  await expect(similar.filter({ hasText: 'Damascus Lantern' })).toHaveCount(0);
});
