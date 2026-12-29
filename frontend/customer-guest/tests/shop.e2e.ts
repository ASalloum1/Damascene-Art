import { test } from '@e2e-dev/web';
import { expect } from 'e2e';
import { accountButton, goTo } from './support/header.ts';
import { productLink } from './support/shop.ts';

// Seeded by backend/database/seeders/CatalogSeeder.php (new_price 95).
const PRODUCT = { name: 'Mosaic Mirror', price: '$95' };

test('a signed-in customer opens a product from the shop', { session: 'customer' }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  await app.open('/');
  // The account button carries the customer's name once the session is verified.
  await expect(accountButton(screen, 'Rama')).toBeVisible({ timeout: 10_000 });
  await goTo(screen, 'المتجر');
  await productLink(main, PRODUCT.name).tap();
  await expect(main.getByRole('heading', PRODUCT.name, { level: 1 })).toBeVisible({ timeout: 10_000 });
  // «منتجات مشابهة» below may list a product whose old price is also $95: this is the product's own price.
  await expect(browser.locator('main .buy-price')).toContainText(PRODUCT.price);
});
