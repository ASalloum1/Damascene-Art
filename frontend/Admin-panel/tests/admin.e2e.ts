import { test } from '@e2e-dev/web';
import { credentials, expect } from 'e2e';

// Seeded by backend/database/seeders plus the Admin E2E settlement fixtures.
const SEED = {
  todayOnlineSales: '907.49 $',
  bestSeller: 'Mosaic Mirror',
  store: 'Damascene Art Downtown',
  category: 'Handmade Decor',
};

test('a logged-out visitor only sees the login screen', async ({ app, screen }) => {
  await app.open('/');

  await expect(screen.getByRole('heading', 'دخول المدراء')).toBeVisible({ timeout: 10_000 });
  await expect(screen.getByRole('navigation')).toHaveCount(0);
});

test('a customer account cannot open the panel', async ({ app, screen }) => {
  const customer = credentials.user('customer');

  await app.open('/');
  await screen.getByLabel('البريد الإلكتروني').fill(customer.username);
  await screen.getByLabel('كلمة المرور').fill(customer.password);
  await screen.getByRole('button', 'تسجيل الدخول').tap();

  await expect(screen.getByRole('alert')).toContainText('هذا الحساب مخصّص للزبائن.', { timeout: 10_000 });
  await expect(screen.getByRole('navigation')).toHaveCount(0);
});

// This independent flow signs out at the end, so it uses its own login rather
// than consuming the reusable business-session fixture.
test('an admin sees real dashboard data and manages a product', async ({ app, screen }) => {
  const admin = credentials.user('admin');
  const product = `E2E Brass Lantern ${Date.now()}`;
  const main = screen.getByRole('main');
  const productRow = () => main.getByRole('row').filter({ hasText: product });

  // Sign in.
  await app.open('/');
  await screen.getByLabel('البريد الإلكتروني').fill(admin.username);
  await screen.getByLabel('كلمة المرور').fill(admin.password);
  await screen.getByRole('button', 'تسجيل الدخول').tap();

  // Dashboard: the role-scoped metric comes from GET /api/admin/dashboard.
  await expect(main.getByRole('heading', /الرئيسية/, { level: 1 })).toBeVisible({ timeout: 10_000 });
  const onlineSales = main.getByTestId('admin-sites-table').getByRole('row').filter({ hasText: 'المتجر الإلكتروني' }).getByRole('button', SEED.todayOnlineSales, { exact: true });
  await expect(onlineSales).toBeVisible({ timeout: 10_000 });
  await expect(onlineSales).toContainText(SEED.todayOnlineSales);

  // Products list: GET /api/admin/products.
  await screen.getByRole('navigation').getByRole('button', 'إدارة المنتجات').tap();
  await expect(main.getByRole('cell', SEED.bestSeller)).toBeVisible({ timeout: 10_000 });

  // Create.
  await main.getByRole('button', 'إضافة منتج').tap();
  await main.getByLabel('اسم المنتج').fill(product);
  await main.getByLabel('اسم المتجر').selectOption(SEED.store);
  await main.getByLabel('التصنيف').selectOption(SEED.category);
  await main.getByLabel('السعر').fill('150');
  await main.getByLabel('الكمية').fill('4');
  await main.getByRole('button', 'إضافة المنتج').tap();
  await expect(main.getByRole('cell', product)).toBeVisible({ timeout: 10_000 });
  await expect(productRow()).toContainText('١٥٠ $');
  await expect(productRow()).toContainText(SEED.category);

  // Edit.
  await productRow().getByRole('button', 'خيارات').tap();
  await screen.getByRole('menuitem', 'تعديل').tap();
  await expect(main.getByLabel('السعر')).toHaveValue('150');
  await main.getByLabel('السعر').fill('175');
  await main.getByLabel('الكمية').fill('6');
  await main.getByRole('button', 'حفظ التغييرات').tap();
  await expect(productRow()).toContainText('١٧٥ $', { timeout: 10_000 });
  await expect(productRow()).toContainText('٦');

  // Delete.
  await productRow().getByRole('button', 'خيارات').tap();
  await screen.getByRole('menuitem', 'حذف').tap();
  await screen.getByRole('dialog').getByRole('button', 'حذف').tap();
  await expect(main.getByRole('cell', product)).toHaveCount(0, { timeout: 10_000 });
  await expect(main.getByRole('cell', SEED.bestSeller)).toBeVisible();

  // Log out.
  await screen.getByRole('button', 'قائمة الحساب').tap();
  await screen.getByRole('menuitem', 'تسجيل الخروج').tap();
  await expect(screen.getByRole('heading', 'دخول المدراء')).toBeVisible();
});
