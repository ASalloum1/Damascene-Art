import { test } from '@e2e-dev/web';
import { credentials, expect } from 'e2e';

// Seeded by backend/database/seeders: customer2 is Omar Khaled, and both
// seeded stores start active.
const SEED = {
  customerEmail: 'customer2@example.com',
  store: 'Damascene Art Coast',
};

// Logs in as the admin, like admin.e2e.ts: the suite runs with one worker,
// because each login revokes the account's earlier tokens.
test('an admin lists and creates users, then changes a store status', async ({ app, screen }) => {
  const admin = credentials.user('admin');
  const stamp = Date.now();
  const email = `e2e-user-${stamp}@example.com`;
  const main = screen.getByRole('main');
  const nav = screen.getByRole('navigation');

  // Sign in.
  await app.open('/');
  await screen.getByLabel('البريد الإلكتروني').fill(admin.username);
  await screen.getByLabel('كلمة المرور').fill(admin.password);
  await screen.getByRole('button', 'دخول').tap();
  await expect(main.getByRole('heading', 'لوحة التحكم', { level: 1 })).toBeVisible({ timeout: 10_000 });

  // Users list: GET /api/admin/users.
  await nav.getByRole('button', 'إدارة المستخدمين').tap();
  await expect(main.getByRole('heading', 'إدارة المستخدمين', { level: 1 })).toBeVisible();
  await expect(main.getByText(SEED.customerEmail)).toBeVisible({ timeout: 10_000 });

  // Create: POST /api/admin/users, then the list reloads.
  await main.getByRole('button', 'إضافة مستخدم جديد').tap();
  const userDialog = screen.getByRole('dialog', 'إضافة مستخدم جديد');
  await userDialog.getByLabel('الاسم الأول').fill('Hala');
  await userDialog.getByLabel('اسم العائلة').fill(`Tester ${stamp}`);
  await userDialog.getByLabel('البريد الإلكتروني').fill(email);
  await userDialog.getByLabel('كلمة المرور').fill('password123');
  await userDialog.getByLabel('تأكيد كلمة المرور').fill('password123');
  await userDialog.getByLabel('الدور').selectOption('عميل');
  await userDialog.getByRole('button', 'إنشاء المستخدم').tap();
  await expect(screen.getByRole('dialog')).toHaveCount(0, { timeout: 10_000 });
  const newUserRow = main.getByRole('row').filter({ hasText: email });
  await expect(newUserRow).toBeVisible({ timeout: 10_000 });
  await expect(newUserRow).toContainText('عميل');
  await expect(newUserRow).toContainText('نشط');

  // Stores list: GET /api/admin/stores.
  await nav.getByRole('button', 'إدارة المتاجر').tap();
  const storeCard = main.getByRole('article', SEED.store);
  await expect(storeCard.getByRole('heading', SEED.store)).toBeVisible({ timeout: 10_000 });
  await expect(storeCard.getByText('نشط')).toBeVisible();

  // Disable: POST /api/admin/stores/{store}/status.
  await storeCard.getByRole('button', 'خيارات').tap();
  await screen.getByRole('menuitem', 'تعطيل المتجر').tap();
  await screen.getByRole('dialog', 'تعطيل المتجر').getByRole('button', 'تعطيل').tap();
  await expect(storeCard.getByText('معطّل')).toBeVisible({ timeout: 10_000 });

  // Enable it again so later tests see the seeded state.
  await storeCard.getByRole('button', 'خيارات').tap();
  await screen.getByRole('menuitem', 'تفعيل المتجر').tap();
  await screen.getByRole('dialog', 'تفعيل المتجر').getByRole('button', 'تفعيل').tap();
  await expect(storeCard.getByText('نشط')).toBeVisible({ timeout: 10_000 });
});
