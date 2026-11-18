import { test } from '@e2e-dev/web';
import { credentials, expect } from 'e2e';

// Seeded by backend/database/seeders: four orders worth 587.49 in total,
// including the #71 fulfillment order; "Mosaic Mirror" sold three times,
// and Rama Ali's original order is delivered.
const SEED = {
  totalSales: '٥٨٧.٤٩ $',
  bestSeller: 'Mosaic Mirror',
  customer: 'Rama Ali',
  deliveredLabel: 'تم التسليم',
  store: 'Damascene Art Downtown',
  category: 'Handmade Decor',
};

test('a logged-out visitor only sees the login screen', async ({ app, screen }) => {
  await app.open('/');

  await expect(screen.getByRole('heading', 'تسجيل الدخول')).toBeVisible({ timeout: 10_000 });
  await expect(screen.getByRole('navigation')).toHaveCount(0);
});

test('a customer account cannot open the panel', async ({ app, screen }) => {
  const customer = credentials.user('customer');

  await app.open('/');
  await screen.getByLabel('البريد الإلكتروني').fill(customer.username);
  await screen.getByLabel('كلمة المرور').fill(customer.password);
  await screen.getByRole('button', 'دخول').tap();

  await expect(screen.getByRole('alert')).toContainText('هذا الحساب ليس حساب مشرف', { timeout: 10_000 });
  await expect(screen.getByRole('navigation')).toHaveCount(0);
});

// One test owns the admin login: every login revokes the account's earlier tokens.
test('an admin sees real dashboard data and manages a product', async ({ app, screen }) => {
  const admin = credentials.user('admin');
  const product = `E2E Brass Lantern ${Date.now()}`;
  const main = screen.getByRole('main');
  const productRow = () => main.getByRole('row').filter({ hasText: product });

  // Sign in.
  await app.open('/');
  await screen.getByLabel('البريد الإلكتروني').fill(admin.username);
  await screen.getByLabel('كلمة المرور').fill(admin.password);
  await screen.getByRole('button', 'دخول').tap();

  // Dashboard: values come from GET /api/admin/dashboard and /analytics.
  await expect(main.getByRole('heading', 'لوحة الإدارة', { level: 1 })).toBeVisible({ timeout: 10_000 });
  await expect(main.getByText(SEED.totalSales)).toBeVisible({ timeout: 10_000 });
  await expect(main.getByText(SEED.bestSeller)).toBeVisible();
  await expect(main.getByRole('row').filter({ hasText: new RegExp(`${SEED.customer}.*${SEED.deliveredLabel}`) }))
    .toContainText(SEED.deliveredLabel);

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
  await screen.getByRole('button', 'تسجيل الخروج').tap();
  await expect(screen.getByRole('heading', 'تسجيل الدخول')).toBeVisible();
});
