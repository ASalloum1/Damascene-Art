import { test } from '@e2e-dev/web';
import { credentials, expect } from 'e2e';

// Seeded by backend/database/seeders/CatalogSeeder.php. The seeded customer
// starts with no in-progress cart, so after one add the cart holds one item.
const PRODUCT = { name: 'Mosaic Mirror' };

test('a signed-in customer adds a product and opens the cart', async ({ app, screen }) => {
  const customer = credentials.user('customer');
  const header = screen.getByRole('banner');
  const main = screen.getByRole('main');

  await app.open('/');
  await header.getByRole('button', 'الدخول').tap();
  await main.getByLabel('البريد الإلكتروني').fill(customer.username);
  await main.getByLabel('كلمة المرور').fill(customer.password);
  await main.getByRole('button', 'تسجيل الدخول').tap();
  await expect(header.getByRole('button', 'حسابي')).toBeVisible({ timeout: 10_000 });

  // The badge comes from GET /api/customers/cart-summary; the cart starts empty.
  await expect(header.getByRole('button', 'السلة — 0 منتج')).toBeVisible();

  await header.getByRole('navigation', 'التنقل الرئيسي').getByRole('button', 'المتجر').tap();
  await main.getByRole('button', PRODUCT.name).tap();
  await expect(main.getByRole('heading', PRODUCT.name, { level: 1 })).toBeVisible({ timeout: 10_000 });

  await main.getByRole('button', 'أضف للسلة').tap();
  await expect(main.getByText('✓ تم إضافة المنتج للسلة بنجاح')).toBeVisible({ timeout: 10_000 });

  const cartButton = header.getByRole('button', 'السلة — 1 منتج');
  await expect(cartButton).toBeVisible({ timeout: 10_000 });
  await expect(cartButton).toHaveText('1');

  await cartButton.tap();
  await expect(main.getByRole('heading', 'سلة المشتريات')).toBeVisible({ timeout: 10_000 });
  // One cart row, and the summary's checkout button (with its icon) renders without crashing.
  await expect(main.getByRole('button', 'حذف المنتج')).toHaveCount(1, { timeout: 10_000 });
  await expect(main.getByText(PRODUCT.name).first()).toBeVisible();
  await expect(main.getByRole('button', 'متابعة الشراء')).toBeVisible();
  await expect(cartButton).toHaveText('1');
});
