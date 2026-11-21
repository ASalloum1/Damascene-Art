import { test } from '@e2e-dev/web';
import { credentials, expect } from 'e2e';

test('an admin reviews a branch request and directly adds a product into the warehouse', async ({ app, screen }) => {
  const admin = credentials.user('admin');
  const pendingProduct = 'E2E Pending Brass Tray';
  const product = `E2E Warehouse Card ${Date.now()}`;
  const main = screen.getByRole('main');

  await app.open('/');
  await main.getByLabel('البريد الإلكتروني').fill(admin.username);
  await main.getByLabel('كلمة المرور').fill(admin.password);
  await main.getByRole('button', 'دخول').tap();
  await expect(main.getByRole('heading', 'لوحة الإدارة', { level: 1 })).toBeVisible({ timeout: 10_000 });

  const navigation = screen.getByRole('navigation');
  await navigation.getByRole('button', 'طلبات المنتجات').tap();
  await expect(main.getByRole('heading', 'طلبات المنتجات', { level: 1 })).toBeVisible({ timeout: 10_000 });
  await main.getByRole('button', /^طلبات تعديل البطاقة/).tap();
  await expect(main.getByText('لا توجد طلبات في هذا القسم')).toBeVisible();
  await main.getByRole('button', /^طلبات الإضافة/).tap();

  const pendingRequest = () => main.getByRole('article').filter({ hasText: pendingProduct });
  await expect(pendingRequest().getByText('بانتظار المراجعة')).toBeVisible({ timeout: 10_000 });
  await expect(pendingRequest()).toContainText('الكمية المطلوبة: ٣');
  await pendingRequest().getByLabel(/السعر المعتمد/).fill('290');
  await pendingRequest().getByRole('button', 'اعتماد الإضافة').tap();
  await expect(pendingRequest().getByText('تم الاعتماد')).toBeVisible({ timeout: 10_000 });
  await expect(pendingRequest()).toContainText('حسمه Admin User');
  await expect(pendingRequest()).toContainText('٠ ← ٣');

  await main.getByRole('button', 'إضافة مباشرة').tap();
  const dialog = screen.getByRole('dialog');
  await dialog.getByLabel('الموقع').selectOption({ label: 'المستودع المركزي · مستودع' });
  await dialog.getByLabel('نوع البطاقة').selectOption({ label: 'بطاقة جديدة' });
  await dialog.getByLabel('اسم الصنف').fill(product);
  await dialog.getByLabel('السعر المعتمد').fill('315');
  await dialog.getByLabel('المادة والمواصفات').fill('نحاس دمشقي، قطعة اختبار للمستودع');
  await dialog.getByLabel('صورة البطاقة').setInputFiles('tests/fixtures/product-request.png');
  await dialog.getByLabel('الكمية').fill('6');
  await dialog.getByRole('button', 'إضافة واعتماد').tap();

  const directRequest = () => main.getByRole('article').filter({ hasText: product });
  await expect(directRequest().getByText('تم الاعتماد')).toBeVisible({ timeout: 10_000 });
  await expect(directRequest()).toContainText('المستودع المركزي');
  await expect(directRequest()).toContainText('حسمه Admin User');
});
