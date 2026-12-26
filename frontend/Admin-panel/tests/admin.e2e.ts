import { test } from '@e2e-dev/web';
import { credentials, expect } from 'e2e';

// Seeded by backend/database/seeders plus the Admin E2E settlement fixtures.
const SEED = {
  // $934.80 sold online today, less the $320 that branches paid back on online orders: what the sales report says too (#404).
  todayOnlineNetSales: '$614.80',
  todayReturns: '$320',
  bestSeller: 'Mosaic Mirror',
  category: 'ديكور يدوي',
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

  await expect(screen.getByRole('alert')).toContainText('هذا الحساب مخصّص للعملاء.', { timeout: 10_000 });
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
  const sites = main.getByTestId('admin-sites-table');
  await expect(sites.getByRole('row').filter({ hasText: 'المتجر الإلكتروني' }).getByRole('cell').first()).toHaveText(SEED.todayOnlineNetSales, { timeout: 10_000 });
  await expect(sites.getByRole('row').filter({ hasText: 'المجموع' }).getByRole('cell').nth(1)).toHaveText(SEED.todayReturns);

  // Products list: GET /api/admin/products.
  await screen.getByRole('navigation').getByRole('link', 'إدارة المنتجات').tap();
  // Newest cards come first, and the category seed adds cards newer than the catalog seed.
  await main.getByLabel('عدد الصفوف في الصفحة').selectOption('50');
  await expect(main.getByRole('row').filter({ hasText: SEED.bestSeller }).getByRole('cell').first()).toContainText(SEED.bestSeller, { timeout: 10_000 });

  // QR labels (#129): two row toggles open the selection bar, whose review window lists both products.
  await main.getByRole('button', `تحديد ملصق QR للمنتج ${SEED.bestSeller}`).tap();
  await main.getByRole('button', 'تحديد ملصق QR للمنتج Wooden Box').tap();
  const qrSelection = main.getByRole('region', 'تحديد ملصقات QR');
  await expect(qrSelection).toContainText('محدّد منتجان لطباعة ملصقات QR');
  await qrSelection.getByRole('button', 'مراجعة وطباعة (2)').tap();
  const qrReview = screen.getByRole('dialog', 'طباعة ملصقات QR لعدة منتجات (4 ملصقات)');
  await expect(qrReview.getByRole('listitem')).toHaveCount(2);
  await qrReview.getByRole('button', 'إغلاق').tap();
  await qrSelection.getByRole('button', 'إلغاء تحديد الكل').tap();
  await expect(qrSelection).toHaveCount(0);

  // Create: the approved add window (#86) adds a new card straight into a location.
  await main.getByRole('button', 'إضافة منتج').tap();
  const intake = screen.getByRole('dialog', 'إضافة منتج جديد');
  await intake.getByRole('button', 'منطقة رفع صور المنتج: اسحب الصور أو انقر للاختيار').setInputFiles('tests/fixtures/product-request.png');
  await intake.getByLabel('اسم المنتج').fill(product);
  await intake.getByLabel('السعر المعتمد').fill('150');
  await intake.getByLabel('المادة والمواصفات').fill('نحاس دمشقي');
  await intake.getByLabel('الكمية المتاحة').fill('4');
  await intake.getByLabel('الموقع').selectOption({ label: 'المستودع المركزي' });
  // The approved searchable category picker (#278) opens its list outside the window.
  await intake.getByLabel('التصنيف (اختياري)').tap();
  const categoryList = screen.getByRole('listbox');
  // It lists the staff categories (#325): «غير مصنف» first, and an inactive one marked «موقف», still selectable.
  await expect(categoryList.getByRole('option').first()).toContainText('غير مصنف');
  await expect(categoryList.getByRole('option', /^أقمشة دامسكو \(موقف\)/)).toBeEnabled();
  await categoryList.getByRole('option', new RegExp(`^${SEED.category}`)).tap();
  await intake.getByRole('button', 'إضافة واعتماد مباشرة').tap();
  await expect(productRow()).toBeVisible({ timeout: 10_000 });
  await expect(productRow()).toContainText('$150');
  await expect(productRow()).toContainText('4 قطع');
  await expect(productRow()).toContainText(SEED.category);

  // Edit: the card's price, keeping its category. Categories are catalog-wide (ADR 0043), so there is
  // no store field. The edit window's category picker waits for spec #157's #249 branch (owner, 2026-12-17).
  await productRow().getByRole('button', 'خيارات').tap();
  await screen.getByRole('menuitem', 'تعديل المنتج وصوره').tap();
  const edit = screen.getByRole('dialog', `تعديل المنتج وصوره: ${product}`);
  await expect(edit.getByLabel('السعر')).toHaveValue('150');
  await edit.getByLabel('السعر').fill('175');
  await expect(edit.getByLabel('المتجر')).toHaveCount(0);
  await edit.getByRole('button', 'حفظ التعديلات').tap();
  await expect(productRow()).toContainText('$175', { timeout: 10_000 });
  await expect(productRow()).toContainText(SEED.category);

  // More stock arrives as a batch for the existing card.
  await productRow().getByRole('button', 'خيارات').tap();
  await screen.getByRole('menuitem', 'إضافة كمية').tap();
  const batch = screen.getByRole('dialog', 'إضافة كمية لمنتج موجود');
  await batch.getByLabel('الكمية').fill('2');
  await batch.getByLabel('الموقع').selectOption({ label: 'المستودع المركزي' });
  await batch.getByRole('button', 'إضافة واعتماد مباشرة').tap();
  await expect(productRow()).toContainText('6 قطع', { timeout: 10_000 });

  // Delete.
  await productRow().getByRole('button', 'خيارات').tap();
  await screen.getByRole('menuitem', 'حذف').tap();
  await screen.getByRole('dialog').getByRole('button', 'حذف').tap();
  await expect(productRow()).toHaveCount(0, { timeout: 10_000 });
  await expect(main.getByRole('row').filter({ hasText: SEED.bestSeller })).toBeVisible();

  // Log out.
  await screen.getByRole('button', 'قائمة الحساب').tap();
  await screen.getByRole('button', 'تسجيل الخروج').tap();
  await expect(screen.getByRole('heading', 'دخول المدراء')).toBeVisible();
});
