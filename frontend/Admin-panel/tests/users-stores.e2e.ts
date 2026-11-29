import { test } from '@e2e-dev/web';
import { credentials, expect } from 'e2e';

// Seeded by backend/database/seeders: customer2 is Omar Khaled, and both
// seeded stores start active.
const SEED = {
  customerEmail: 'customer2@example.com',
  onlineManagerEmail: 'online.manager@example.com',
  store: 'Damascene Art Coast',
};

async function expectRtlViewport(browser, width) {
  const viewport = await browser.evaluate(() => ({
    direction: document.documentElement.dir,
    width: window.innerWidth,
    documentWidth: document.documentElement.scrollWidth,
  }));

  expect(viewport.direction).toBe('rtl');
  expect(viewport.width).toBe(width);
  expect(viewport.documentWidth).toBeLessThanOrEqual(width);
}

// Logs in as the admin, like admin.e2e.ts: the suite runs with one worker,
// because each login revokes the account's earlier tokens.
test('an admin lists and creates users, then changes a store status', async ({ app, browser, screen }) => {
  const admin = credentials.user('admin');
  const stamp = Date.now();
  const email = `e2e-user-${stamp}@example.com`;
  const main = screen.getByRole('main');
  const nav = screen.getByRole('navigation');

  await browser.setViewport({ width: 1440, height: 900 });
  // Sign in.
  await app.open('/');
  await screen.getByLabel('البريد الإلكتروني').fill(admin.username);
  await screen.getByLabel('كلمة المرور').fill(admin.password);
  await screen.getByRole('button', 'تسجيل الدخول').tap();
  await expect(main.getByRole('heading', 'لوحة الإدارة', { level: 1 })).toBeVisible({ timeout: 10_000 });
  await expectRtlViewport(browser, 1440);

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

  await browser.setViewport({ width: 390, height: 844 });
  const onlineManagerRow = main.getByRole('row').filter({ hasText: SEED.onlineManagerEmail });
  await expect(onlineManagerRow).toBeVisible({ timeout: 10_000 });
  await expect(onlineManagerRow).toContainText('مدير المتجر الإلكتروني');
  await expect(onlineManagerRow).toContainText('المتجر الإلكتروني');

  // The seeded online manager owns the one online-store assignment. A second
  // unique account must be rejected without replacing that existing manager.
  const attemptedOnlineManagerEmail = `e2e-online-manager-${stamp}@example.com`;
  await main.getByRole('button', 'إضافة مستخدم جديد').tap();
  const onlineManagerDialog = screen.getByRole('dialog', 'إضافة مستخدم جديد');
  await onlineManagerDialog.getByLabel('الاسم الأول').fill('Samar');
  await onlineManagerDialog.getByLabel('اسم العائلة').fill(`Online ${stamp}`);
  await onlineManagerDialog.getByLabel('البريد الإلكتروني').fill(attemptedOnlineManagerEmail);
  await onlineManagerDialog.getByLabel('كلمة المرور').fill('password123');
  await onlineManagerDialog.getByLabel('تأكيد كلمة المرور').fill('password123');
  await onlineManagerDialog.getByLabel('الدور').selectOption('مدير أونلاين');
  await expect(onlineManagerDialog.getByText('سيُربط هذا الحساب تلقائياً بالمتجر الإلكتروني.')).toBeVisible();
  await expectRtlViewport(browser, 390);
  const duplicateManagerResponse = browser.waitForResponse(/\/api\/admin\/users(?:\?|$)/);
  await onlineManagerDialog.getByRole('button', 'إنشاء المستخدم').tap();
  expect((await duplicateManagerResponse).status).toBe(422);
  await expect(screen.getByRole('alert').filter({ hasText: 'تعذّرت إضافة المستخدم' }))
    .toContainText('تعذّرت إضافة المستخدم');
  await expect(onlineManagerDialog).toBeVisible();
  await expect(main.getByRole('row').filter({ hasText: attemptedOnlineManagerEmail })).toHaveCount(0);
  await expect(onlineManagerRow).toContainText('مدير المتجر الإلكتروني');
  await onlineManagerDialog.getByRole('button', 'إلغاء').tap();
  await expect(screen.getByRole('dialog')).toHaveCount(0);

  await browser.setViewport({ width: 1440, height: 900 });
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
