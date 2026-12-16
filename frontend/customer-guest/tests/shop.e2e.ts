import { test } from '@e2e-dev/web';
import { expect } from 'e2e';

// Seeded by backend/database/seeders/CatalogSeeder.php (new_price 95).
const PRODUCT = { name: 'Mosaic Mirror', price: '95 $' };

test('a signed-in customer opens a product from the shop', { session: 'customer' }, async ({ app, screen, agent }) => {
  const header = screen.getByRole('banner');
  const main = screen.getByRole('main');

  await app.open('/');
  // The account trigger shows the customer's name once the session is verified.
  await expect(header.getByRole('button', 'Rama قائمة الحساب')).toBeVisible({ timeout: 10_000 });

  await header.getByRole('navigation', 'التنقل الرئيسي').getByRole('button', 'المتجر').tap();
  await expect(main.getByRole('button', 'الصفحة 2')).toBeVisible();
  await main.getByRole('button', 'الصفحة 2').tap();
  await expect(main.getByRole('button', PRODUCT.name)).toBeVisible();
  await agent.act('Open the product details for {product}', { params: { product: PRODUCT.name } });

  await expect(main.getByRole('heading', PRODUCT.name, { level: 1 })).toBeVisible({ timeout: 10_000 });
  // «منتجات مشابهة» below may list a piece whose old price is also 95 $; the product's own price comes first.
  await expect(main.getByText(PRODUCT.price).first()).toBeVisible();
});
