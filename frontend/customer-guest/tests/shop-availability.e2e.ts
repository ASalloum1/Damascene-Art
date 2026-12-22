import { test } from '@e2e-dev/web';
import { expect } from 'e2e';
import { customerRequest } from './support/customer-api.ts';

// Newest first, from the gallery, checkout and catalog seeders. The sold-out
// product is seeded last, so it would displace Wooden Box on the first page.
const SOLD_OUT = 'E2E Sold Out Teapot';
const FIRST_PAGE = [
  'E2E Scene Gallery Product',
  'Limited Quantity Bowl',
  'Gift Basket',
  'Ramadan Candle Set',
  'Wall Hanging',
  'Ceramic Vase',
  'Damascus Lantern',
  'Copper Tray',
  'Wooden Box',
];

for (const session of [undefined, 'customer'] as const) {
  test(`${session ?? 'guest'} sees every available product once across shop pages, after clearing filters and on an old link`, { session }, async ({ app, browser, screen }) => {
    const main = screen.getByRole('main');
    const cards = main.getByRole('list', 'المنتجات').getByRole('listitem');
    const names = cards.getByRole('heading', { visible: true });
    const next = main.getByRole('navigation', 'صفحات المنتجات').getByRole('button', 'الصفحة التالية');

    async function expectBothPages(path: string) {
      await expect(browser).toHaveURL(path);
      await expect(cards).toHaveCount(9);
      await expect(names).toHaveText(FIRST_PAGE);
      await next.tap();
      await expect(browser).toHaveURL(`${path}${path.includes('?') ? '&' : '?'}page=2`);
      await expect(cards).toHaveCount(1);
      await expect(names).toHaveText(['Mosaic Mirror']);
      await expect(next).toBeDisabled();
    }

    // The page also hides zero stock. Check the actual shop response so that
    // client-side filtering alone cannot mask a server regression.
    const [search] = await Promise.all([
      browser.waitForResponse('**/api/customers/search'),
      app.open('/shop'),
    ]);
    const account = session ? 'Rama قائمة الحساب' : 'الدخول قائمة الحساب';
    await expect(screen.getByRole('banner').getByRole('button', account)).toBeVisible();

    // The request picker still lists visible sold-out products (ADR 0041).
    const catalog = await customerRequest(browser, '/api/customers/products');
    expect(catalog.status).toBe(200);
    const teapot = catalog.body.data.products.find((product: { name: string }) => product.name === SOLD_OUT);
    expect(teapot).toMatchObject({ in_stock: false });
    expect(teapot).not.toHaveProperty('amount');
    expect(search.status).toBe(200);
    const { data } = await search.json<{ data: { products: { name: string }[] } }>();
    expect(data.products.map((product) => product.name)).not.toContain(SOLD_OUT);
    await expectBothPages('/shop');

    const filters = main.getByRole('complementary', 'الفلاتر');
    await filters.getByLabel('أعلى سعر').fill('30');
    await expect(names).toHaveText(['Ramadan Candle Set']);
    await filters.getByRole('button', 'مسح الفلاتر').tap();
    await expectBothPages('/shop');

    await app.open('/shop?in_stock=0&store=2&store_id=1&min_price=20');
    await expectBothPages('/shop?min_price=20');
  });
}
