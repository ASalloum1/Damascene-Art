import { test } from '@e2e-dev/web';
import { credentials, expect } from 'e2e';

// Seeded by backend/database/seeders: manager1@example.com runs this store,
// and "Mosaic Mirror" is one of its products.
const SEED = {
  store: 'Damascene Art Downtown',
  product: 'Mosaic Mirror',
};

// One test owns the manager login: every login revokes the account's earlier tokens.
test('a store manager creates, hides and deletes a product', async ({ app, screen }) => {
  const manager = credentials.user('manager');
  const product = `E2E Copper Tray ${Date.now()}`;
  const main = screen.getByRole('main');
  const productRow = () => main.getByRole('row').filter({ hasText: product });

  // Sign in on the customer site's login page; it sends managers to /store/.
  await app.open('/');
  await screen.getByRole('banner').getByRole('button', 'الدخول').tap();
  await main.getByLabel('البريد الإلكتروني').fill(manager.username);
  await main.getByLabel('كلمة المرور').fill(manager.password);
  await main.getByRole('button', 'تسجيل الدخول').tap();
  await expect(screen.getByRole('navigation', 'القائمة الرئيسية')).toBeVisible({ timeout: 15_000 });

  // Products list: GET /api/store-manager/products.
  await screen.getByRole('navigation', 'القائمة الرئيسية').getByRole('button', 'إدارة المنتجات').tap();
  await expect(main.getByRole('heading', 'إدارة المنتجات', { level: 1 })).toBeVisible({ timeout: 10_000 });
  await expect(main.getByRole('cell', SEED.product)).toBeVisible({ timeout: 10_000 });

  // Create: POST /api/store-manager/products, then the list reloads.
  await main.getByRole('button', 'إضافة منتج').tap();
  await main.getByLabel('اسم المنتج').fill(product);
  await main.getByLabel('السعر').fill('150');
  await main.getByLabel('الكمية').fill('4');
  await main.getByRole('button', 'إضافة المنتج').tap();
  await expect(main.getByRole('cell', product)).toBeVisible({ timeout: 10_000 });
  await expect(productRow().getByRole('cell', SEED.store)).toBeVisible();
  await expect(productRow().getByRole('cell', '١٥٠ $')).toBeVisible();
  await expect(productRow().getByRole('cell', 'نشط')).toBeVisible();

  // Hide: POST /api/store-manager/products/{id}/status with "hidden".
  await productRow().getByRole('button', 'خيارات').tap();
  await screen.getByRole('menuitem', 'إخفاء').tap();
  await expect(productRow().getByRole('cell', 'مخفي')).toBeVisible({ timeout: 10_000 });
  await expect(productRow().getByRole('cell', 'نشط')).toHaveCount(0);

  // Delete: DELETE /api/store-manager/products/{id}.
  await productRow().getByRole('button', 'خيارات').tap();
  await screen.getByRole('menuitem', 'حذف').tap();
  await screen.getByRole('dialog').getByRole('button', 'حذف').tap();
  await expect(main.getByRole('cell', product)).toHaveCount(0, { timeout: 10_000 });
  await expect(main.getByRole('cell', SEED.product)).toBeVisible();
});
