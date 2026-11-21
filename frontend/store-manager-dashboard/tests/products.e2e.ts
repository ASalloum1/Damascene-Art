import { test } from '@e2e-dev/web';
import { credentials, expect } from 'e2e';

// Seeded by backend/database/seeders: branch and Online Manager accounts share
// one seeded catalog. This test creates a pending intake, then resolves it as
// the Online Manager through the real login and reviewer page.
test('a branch submits new stock and the Online Manager approves it once', async ({ app, screen }) => {
  const manager = credentials.user('manager');
  const onlineManager = credentials.user('online');
  const product = `E2E Brass Tray ${Date.now()}`;
  const main = screen.getByRole('main');

  await app.open('/');
  await screen.getByRole('banner').getByRole('button', 'الدخول').tap();
  await main.getByLabel('البريد الإلكتروني').fill(manager.username);
  await main.getByLabel('كلمة المرور').fill(manager.password);
  await main.getByRole('button', 'تسجيل الدخول').tap();
  const navigation = screen.getByRole('navigation', 'القائمة الرئيسية');
  await expect(navigation.getByRole('button', 'إدارة المنتجات')).toBeVisible({ timeout: 15_000 });

  await navigation.getByRole('button', 'إدارة المنتجات').tap();
  await expect(main.getByRole('heading', 'إدارة المنتجات', { level: 1 })).toBeVisible({ timeout: 10_000 });
  await main.getByRole('button', 'إضافة صنف جديد').tap();
  const intake = screen.getByRole('dialog');
  await intake.getByLabel('اسم الصنف').fill(product);
  await intake.getByLabel('المادة والمواصفات').fill('نحاس مطروق، حواف محفورة يدويًا');
  await intake.getByLabel('السعر المقترح').fill('240');
  await intake.getByLabel('الكمية الواردة').fill('4');
  await intake.getByLabel('صورة الصنف').setInputFiles('tests/fixtures/product-request.png');
  await intake.getByRole('button', 'إرسال للمراجعة').tap();

  const branchRequest = () => main.getByRole('article').filter({ hasText: product });
  await expect(branchRequest().getByText('بانتظار المراجعة')).toBeVisible({ timeout: 10_000 });
  await expect(branchRequest()).toContainText('كمية واردة: ٤');

  // The account page owns logout; signing in as the next role replaces the
  // current browser session without resetting the shared E2E database.
  await app.open('/');
  await screen.getByRole('banner').getByRole('button', 'حسابي').tap();
  await main.getByRole('button', 'تسجيل الخروج').tap();
  await screen.getByRole('banner').getByRole('button', 'الدخول').tap();
  await main.getByLabel('البريد الإلكتروني').fill(onlineManager.username);
  await main.getByLabel('كلمة المرور').fill(onlineManager.password);
  await main.getByRole('button', 'تسجيل الدخول').tap();

  const onlineNavigation = screen.getByRole('navigation', 'القائمة الرئيسية');
  await expect(onlineNavigation.getByRole('button', 'مراجعة طلبات المنتجات')).toBeVisible({ timeout: 15_000 });
  await onlineNavigation.getByRole('button', 'مراجعة طلبات المنتجات').tap();
  await expect(main.getByRole('heading', 'مراجعة طلبات المنتجات', { level: 1 })).toBeVisible({ timeout: 10_000 });
  const reviewCard = () => main.getByRole('article').filter({ hasText: product });
  await expect(reviewCard().getByText('بانتظار المراجعة')).toBeVisible({ timeout: 10_000 });
  await reviewCard().getByLabel(/السعر المعتمد/).fill('260');
  await reviewCard().getByRole('button', 'اعتماد الإضافة').tap();
  await expect(reviewCard().getByText('تم الاعتماد')).toBeVisible({ timeout: 10_000 });
  await expect(reviewCard()).toContainText('حسمه');
  await expect(reviewCard()).toContainText('٠ ← ٤');
});
