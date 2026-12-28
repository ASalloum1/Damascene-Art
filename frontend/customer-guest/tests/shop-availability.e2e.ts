import { test } from '@e2e-dev/web';
import { expect } from 'e2e';
import { customerRequest } from './support/customer-api.ts';
import { accountButton, guestButton } from './support/header.ts';
import { cardNames, CATALOG, SCENE_PRODUCTS } from './support/shop.ts';

// The sold-out product is seeded last, so it would stand first.
const SOLD_OUT = 'E2E Sold Out Teapot';
const EVERY = [...CATALOG, ...SCENE_PRODUCTS];

for (const session of [undefined, 'customer'] as const) {
  test(`${session ?? 'guest'} sees every available product once in the shop, after clearing filters and on an old link`, { session }, async ({ app, browser, screen }) => {
    const main = screen.getByRole('main');
    const names = cardNames(browser);

    // The page also hides zero stock. Check the actual shop response so that
    // client-side filtering alone cannot mask a server regression.
    const [search] = await Promise.all([
      browser.waitForResponse('**/api/customers/search'),
      app.open('/shop'),
    ]);
    await expect(session ? accountButton(screen, 'Rama') : guestButton(screen)).toBeVisible();

    // The request picker still lists visible sold-out products (ADR 0041).
    const catalog = await customerRequest(browser, '/api/customers/products');
    expect(catalog.status).toBe(200);
    const teapot = catalog.body.data.products.find((product: { name: string }) => product.name === SOLD_OUT);
    expect(teapot).toMatchObject({ in_stock: false });
    expect(teapot).not.toHaveProperty('amount');
    expect(search.status).toBe(200);
    const { data } = await search.json<{ data: { products: { name: string }[] } }>();
    expect(data.products.map((product) => product.name)).not.toContain(SOLD_OUT);
    await expect(names).toHaveText(EVERY);
    await expect(main.getByText('15 منتجاً', { exact: true })).toBeVisible();

    await main.getByRole('button', 'تصفية وترتيب').tap();
    await main.getByLabel(/^إلى/).fill('30');
    await expect(names).toHaveText(['Ramadan Candle Set']);
    await main.getByRole('button', 'مسح التصفية').tap();
    await expect(names).toHaveText(EVERY);
    await expect(browser).toHaveURL('/shop');

    await app.open('/shop?in_stock=0&store=2&store_id=1&min_price=20&page=2');
    await expect(browser).toHaveURL('/shop?min_price=20');
    await expect(names).toHaveText(EVERY);
  });
}
