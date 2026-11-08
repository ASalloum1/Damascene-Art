import { test } from '@e2e-dev/web';
import { credentials, expect } from 'e2e';

// Seeded by backend/database/seeders/CatalogSeeder.php (new_price 95).
const PRODUCT = { name: 'Mosaic Mirror', price: '95 $' };

test('a signed-in customer opens a product from the shop', async ({ app, screen, agent }) => {
  const customer = credentials.user('customer');
  const header = screen.getByRole('banner');
  const main = screen.getByRole('main');

  await app.open('/');
  await header.getByRole('button', 'الدخول').tap();
  await main.getByLabel('البريد الإلكتروني').fill(customer.username);
  await main.getByLabel('كلمة المرور').fill(customer.password);
  await main.getByRole('button', 'تسجيل الدخول').tap();
  // The navbar swaps its sign-in button for the account button once the login succeeds.
  await expect(header.getByRole('button', 'حسابي')).toBeVisible({ timeout: 10_000 });

  await header.getByRole('navigation', 'التنقل الرئيسي').getByRole('button', 'المتجر').tap();
  await expect(main.getByRole('button', PRODUCT.name)).toBeVisible();
  await agent.act('Open the product details for {product}', { params: { product: PRODUCT.name } });

  await expect(main.getByRole('heading', PRODUCT.name, { level: 1 })).toBeVisible({ timeout: 10_000 });
  await expect(main.getByText(PRODUCT.price)).toBeVisible();
});
