import { test } from '@e2e-dev/web';
import { credentials, expect } from 'e2e';

// Rama (customer1@example.com, CustomerActivitySeeder.php) keeps the Copper Tray
// in her wishlist, which customer-session-lifecycle.e2e.ts reads. This test adds
// the Mosaic Mirror and removes it again, so her list ends as it started.
const MIRROR = { name: 'Mosaic Mirror', page: 'الصفحة ٢' };
const WISHLIST_ROW = '**/api/customers/wish-lists/*';

test('a customer removes a product from the wishlist, and it stays removed after a reload', async ({ app, browser, screen }) => {
  const header = screen.getByRole('banner');
  const main = screen.getByRole('main');
  const customer = credentials.user('customer');

  await app.open('/');
  await header.getByRole('button', 'الدخول').tap();
  await main.getByLabel('البريد الإلكتروني').fill(customer.username);
  await main.getByLabel('كلمة المرور').fill(customer.password);
  await main.getByRole('button', 'تسجيل الدخول').tap();
  await expect(header.getByRole('button', 'حسابي')).toBeVisible({ timeout: 10_000 });

  await header.getByRole('navigation', 'التنقل الرئيسي').getByRole('button', 'المتجر').tap();
  await main.getByRole('button', MIRROR.page).tap();
  await main.getByRole('list', 'المنتجات').getByRole('button', MIRROR.name).tap();
  await expect(main.getByRole('heading', MIRROR.name, { level: 1 })).toBeVisible({ timeout: 10_000 });
  await main.getByRole('button', 'أضف للمفضلة').tap();
  await expect(main.getByText('تم إضافة المنتج للمفضلة بنجاح', { exact: false })).toBeVisible({ timeout: 10_000 });

  await header.getByRole('button', 'المفضلة').tap();
  await expect(main.getByRole('heading', 'قائمة المفضلة')).toBeVisible();
  const remove = main.getByRole('button', `إزالة ${MIRROR.name} من المفضلة`);
  await expect(remove).toBeVisible({ timeout: 10_000 });

  // A failed removal keeps the product and says so.
  await browser.route(WISHLIST_ROW, (route) => (
    route.request.method === 'DELETE' ? route.fulfill({ status: 500, json: { message: 'Server Error' } }) : route.fallback()
  ));
  await remove.tap();
  await expect(main.getByRole('alert').getByText('تعذّرت إزالة المنتج من المفضلة، حاول مرة أخرى.')).toBeVisible({ timeout: 10_000 });
  await expect(remove).toBeVisible();
  await browser.unroute(WISHLIST_ROW);

  const [removed] = await Promise.all([
    browser.waitForResponse(WISHLIST_ROW),
    remove.tap(),
  ]);
  expect(removed.status).toBe(200);
  await expect(remove).toHaveCount(0);
  await expect(main.getByRole('alert')).toHaveCount(0);

  await browser.reload();
  await expect(main.getByRole('button', 'إزالة Copper Tray من المفضلة')).toBeVisible({ timeout: 10_000 });
  await expect(remove).toHaveCount(0);
});
